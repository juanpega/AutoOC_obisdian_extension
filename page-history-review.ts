import * as path from "path";
import * as fs from "fs";
import {createHash} from "crypto";
import {captureJsonStructure,cloneCapturedJson,matchesJsonStructure,hashJsonCooperatively} from "./cooperative-json";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {inspectPageHistorySource} from "./page-history-source";
import {observePageHistoryRotationEvidence} from "./page-history-semantics";
import {readPageCreationRecords} from "./page-creation";
import {assertIdleCatalog} from "./execution-idle";
import {checkpointUncertainties} from "./execution-journal";
import {assertPageDirectoryAvailable,assertPageBranchAvailable,validateWorkPages,WORKTREE_FOLDER} from "./work-pages";

export interface PageHistoryReviewRequest {requestId:string;selectedRunIds:string[]}
const id=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/,runId=/^[a-zA-Z0-9-]{1,256}$/,sha=/^[a-f0-9]{64}$/;
const reasons=["ROTATION_REQUEST_INVALID","ROTATION_OWNER_CHANGED","ROTATION_SOURCE_UNVERIFIED",
  "ROTATION_EVIDENCE_INVALID","ROTATION_LOCAL_REFERENCE","ROTATION_LOCAL_ACTIVITY","ROTATION_RESOURCE_CONFLICT",
  "ROTATION_INVENTORY_INCOMPLETE","ROTATION_OBSERVATION_CHANGED","ROTATION_DEFINITION_AMBIGUOUS",
  "ROTATION_DEFINITION_CHANGED","ROTATION_DEFINITION_PRESENT","ROTATION_STREAM_CHANGED","ROTATION_SUCCESSOR_UNRESOLVED"] as const;
type ReviewReason=typeof reasons[number];
const nextAction="Preserve the original request and history. Resolve the reported local condition, then repeat owner-managed review; no rotation or creation is authorized.";
class ReviewBlocked extends Error {constructor(readonly reason:ReviewReason){super(reason);}}
const deny=(reason:ReviewReason):never=>{throw new ReviewBlocked(reason);};
const keys=(value:any,allowed:string[])=>value && typeof value==="object" && !Array.isArray(value) && Object.keys(value).every(key=>allowed.includes(key));
export function validPageHistoryReviewRequest(value:any):value is PageHistoryReviewRequest {
  return !!(keys(value,["requestId","selectedRunIds"]) && typeof value.requestId==="string" && id.test(value.requestId) &&
    Array.isArray(value.selectedRunIds) && value.selectedRunIds.length>0 && value.selectedRunIds.length<=128 &&
    value.selectedRunIds.every((item:any)=>typeof item==="string" && runId.test(item)) &&
    new Set(value.selectedRunIds).size===value.selectedRunIds.length);
}
export type PageHistoryReviewResult={schemaVersion:1;authorizesCreation:false;applyAvailable:false;sourceRequestId:string} & (
  {status:"blocked";reason:ReviewReason;nextAction:string} |
  {status:"reviewed";reviewHash:string;pageId:string;selectedRunIds:string[];closureRunIds:string[];
    sourceHash:string;settingsHash:string;evidenceHash:string;operationalHash:string;unknownEffectsPreserved:true});
export function validPageHistoryReviewResult(value:any,request:PageHistoryReviewRequest):value is PageHistoryReviewResult {
  if(!value || value.schemaVersion!==1 || value.authorizesCreation!==false || value.applyAvailable!==false ||
    value.sourceRequestId!==request.requestId)return false;
  if(value.status==="blocked")return keys(value,["schemaVersion","authorizesCreation","applyAvailable","sourceRequestId","status","reason","nextAction"]) &&
    reasons.includes(value.reason) && value.nextAction===nextAction;
  return value.status==="reviewed" && keys(value,["schemaVersion","authorizesCreation","applyAvailable","sourceRequestId","status",
    "reviewHash","pageId","selectedRunIds","closureRunIds","sourceHash","settingsHash","evidenceHash","operationalHash","unknownEffectsPreserved"]) &&
    value.unknownEffectsPreserved===true && /^[a-f0-9-]{36}$/.test(value.pageId) &&
    ["reviewHash","sourceHash","settingsHash","evidenceHash","operationalHash"].every(key=>typeof value[key]==="string" && sha.test(value[key])) &&
    JSON.stringify(value.selectedRunIds)===JSON.stringify([...request.selectedRunIds].sort()) &&
    Array.isArray(value.closureRunIds) && value.closureRunIds.length<=512 && value.closureRunIds.every((item:any)=>typeof item==="string" && runId.test(item)) &&
    JSON.stringify(value.closureRunIds)===JSON.stringify([...new Set(value.closureRunIds)].sort()) &&
    value.selectedRunIds.every((item:string)=>value.closureRunIds.includes(item));
}
/** Read-only administrative review. There is intentionally no apply capability
 * until the shared transaction barriers and recoverable archive are implemented.
 * Hosts must hold their actual observation reservation for this entire call. */
export async function reviewPageHistory(owner:{vault:string;installationDirectory?:string;settings:any;ownerToken:string;assertCurrent:()=>void},
  request:PageHistoryReviewRequest):Promise<PageHistoryReviewResult> {
  const base={schemaVersion:1 as const,authorizesCreation:false as const,applyAvailable:false as const,sourceRequestId:request?.requestId};
  try {
    if(!validPageHistoryReviewRequest(request))deny("ROTATION_REQUEST_INVALID");
    const captured=captureJsonStructure(owner.settings),settings=cloneCapturedJson(captured);
    const persisted:Array<{file:string;stat:fs.Stats}>=[];
    const check=()=>{
      try{owner.assertCurrent();}catch{deny("ROTATION_OWNER_CHANGED");}
      if(!matchesJsonStructure(owner.settings,captured))deny("ROTATION_OBSERVATION_CHANGED");
      for(const {file,stat} of persisted){
        const now=fs.lstatSync(file);
        if(now.dev!==stat.dev || now.ino!==stat.ino || now.mode!==stat.mode || now.nlink!==stat.nlink ||
          now.size!==stat.size || now.mtimeMs!==stat.mtimeMs || now.ctimeMs!==stat.ctimeMs)
          deny("ROTATION_OBSERVATION_CHANGED");
      }
    };
    check();
    const location=resolveInstalledWorkflowLocation(owner.vault,owner.installationDirectory),runtime=location.runtimeDirectory;
    for(const file of [location.installationDirectory,location.configurationFile]){
      const stat=fs.lstatSync(file);
      if(stat.isSymbolicLink() || (file===location.configurationFile ? !stat.isFile() || stat.nlink!==1 : !stat.isDirectory()))
        deny("ROTATION_EVIDENCE_INVALID");
      persisted.push({file,stat});
    }
    const source=await inspectPageHistorySource(location.vault,request.requestId,{installationDirectory:location.installationDirectory,assertCurrent:check});
    check();if(source.status!=="verified_pre_git")throw new ReviewBlocked("ROTATION_SOURCE_UNVERIFIED");
    const selected=[...request.selectedRunIds].sort();
    const evidence=await observePageHistoryRotationEvidence(runtime,selected,check,settings);check();
    const closure=new Set(evidence.closureRunIds);
    // Inspect strings everywhere, including embedded identities and Code bindings.
    // A conservative false positive is preferable to silently missing a reference.
    const references=(value:unknown)=>{
      const strings=captureJsonStructure(value).strings;
      if(strings.some(text=>[...closure].some(identity=>text.includes(identity))))deny("ROTATION_LOCAL_REFERENCE");
    };
    references(settings);
    validateWorkPages(settings);
    // No retained terminal claim is released or inferred dead by this operation.
    if(settings.pageTerminalClaims?.length)deny("ROTATION_LOCAL_ACTIVITY");
    for(const state of evidence.states.values()){
      if(state.steps.some(step=>step.branch || step.approval))deny("ROTATION_RESOURCE_CONFLICT");
      if(!closure.has(state.runId)){
        if(state.phase!=="completed" || state.disposition || state.abandonment || checkpointUncertainties(state).length)deny("ROTATION_LOCAL_ACTIVITY");
        references(state);
      }
    }
    try{assertIdleCatalog(settings,evidence.states);}catch{deny("ROTATION_LOCAL_ACTIVITY");}
    const records=readPageCreationRecords(runtime),original=records.find(record=>record.requestId===request.requestId)!;
    for(const record of records)references(record);
    const directory=path.join(original.request.repository!,WORKTREE_FOLDER,original.pageId);
    // Reuse normal directory and branch claims, including deleted-page evidence.
    const resources={...settings,workPages:[...(settings.workPages || []),...(settings.deletedWorkPages || []).map((entry:any)=>entry.page)]};
    try{
      assertPageDirectoryAvailable(resources,directory);
      await assertPageBranchAvailable(resources,original.request.repository!,original.request.branch!);
    }catch{deny("ROTATION_RESOURCE_CONFLICT");}
    check();
    const operational=await observeOperational(runtime,owner.ownerToken,evidence.states,check);
    const settingsHash=await hashJsonCooperatively(settings);check();
    const finalSource=await inspectPageHistorySource(location.vault,request.requestId,{installationDirectory:location.installationDirectory,assertCurrent:check});
    check();
    if(finalSource.status!=="verified_pre_git" || JSON.stringify(finalSource.proof)!==JSON.stringify(source.proof) ||
      source.proof.evidenceHash!==evidence.evidenceHash)deny("ROTATION_OBSERVATION_CHANGED");
    const finalOperational=await observeOperational(runtime,owner.ownerToken,evidence.states,check);
    if(finalOperational.hash!==operational.hash)deny("ROTATION_OBSERVATION_CHANGED");
    operational.assertUnchanged();finalOperational.assertUnchanged();evidence.assertUnchanged();check();
    // Observation hashes include owner mailbox directory names. Keep those for
    // race detection above, not the deterministic review identity across owners.
    // The exact complete evidence bytes and classified operational content remain
    // bound separately; this is not a caller-supplied exclusion mechanism.
    const {journalsHash:_journals,evidenceHash:_evidence,...stableSource}=source.proof;
    const sourceHash=await hashJsonCooperatively(stableSource);
    const evidenceHash=await hashJsonCooperatively([evidence.contentHash,evidence.runs,evidence.catalogHash]);
    const binding={sourceHash,settingsHash,evidenceHash,operationalHash:operational.hash,
      selectedRunIds:selected,closureRunIds:evidence.closureRunIds,pageId:source.proof.pageId};
    const reviewHash=await hashJsonCooperatively(binding);
    operational.assertUnchanged();finalOperational.assertUnchanged();evidence.assertUnchanged();check();
    return {...base,status:"reviewed",...binding,reviewHash,unknownEffectsPreserved:true};
  }catch(error){
    const reason=error instanceof ReviewBlocked ? error.reason :
      reasons.includes((error as any)?.reason) ? (error as any).reason as ReviewReason : "ROTATION_EVIDENCE_INVALID";
    return {...base,status:"blocked",reason,nextAction};
  }
}

// Operational directories are not evidence of absent activity. They are checked
// in addition to the actual host/coordinator reservation, never instead of it.
async function observeOperational(runtime:string,ownerToken:string,states:Map<string,unknown>,check:()=>void){
  const rows:unknown[]=[],observed:Array<{file:string;stat:fs.Stats}>=[];
  let entries=0,total=0;
  const remember=async(file:string,directory=false)=>{
    check();const stat=await fs.promises.lstat(file);
    if(stat.isSymbolicLink() || (directory ? !stat.isDirectory() || await fs.promises.realpath(file)!==file :
      !stat.isFile() || stat.nlink!==1 || stat.size>524288))deny("ROTATION_INVENTORY_INCOMPLETE");
    observed.push({file,stat});check();return stat;
  };
  const names=async(directory:string)=>{
    await remember(directory,true);const result:string[]=[],handle=await fs.promises.opendir(directory);
    try{for(;;){const entry=await handle.read();if(!entry)break;if(++entries>1024)deny("ROTATION_INVENTORY_INCOMPLETE");result.push(entry.name);check();}}
    finally{await handle.close();}
    return result.sort();
  };
  const json=async(file:string)=>{
    const stat=await remember(file);total+=stat.size;if(total>8*1024*1024)deny("ROTATION_INVENTORY_INCOMPLETE");
    const handle=await fs.promises.open(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    let bytes:Buffer;
    try{
      const opened=await handle.stat();
      if(!opened.isFile() || opened.nlink!==1 || opened.dev!==stat.dev || opened.ino!==stat.ino ||
        opened.size!==stat.size || opened.mtimeMs!==stat.mtimeMs || opened.ctimeMs!==stat.ctimeMs)
        deny("ROTATION_OBSERVATION_CHANGED");
      bytes=Buffer.alloc(stat.size);
      let offset=0;
      while(offset<bytes.length){
        check();const read=await handle.read(bytes,offset,Math.min(65536,bytes.length-offset),offset);
        if(!read.bytesRead)deny("ROTATION_OBSERVATION_CHANGED");
        offset+=read.bytesRead;
      }
    }finally{await handle.close();}
    check();
    const hash=createHash("sha256").update(bytes).digest("hex");rows.push([path.relative(runtime,file),hash]);
    try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{ return deny("ROTATION_INVENTORY_INCOMPLETE");}
  };
  for(const name of await names(runtime)){
    const file=path.join(runtime,name);
    if(name==="execution.lock")continue; // owner.assertCurrent verifies its exact identity
    if(name==="page-requests" || name==="page-definitions" || /^[a-zA-Z0-9-]+(?:\.stop)?\.json$/.test(name) ||
      /^(disposition|abandonment)-[a-zA-Z0-9-]+\.snapshot$/.test(name))continue; // semantic/source byte inventory
    if(/^plugin-observation-[a-f0-9-]{36}\.proof$/.test(name)){
      const proof=await json(file);
      if(!keys(proof,["schemaVersion","token","journalHash"]) || proof.schemaVersion!==1 ||
        name!==`plugin-observation-${proof.token}.proof` || !sha.test(proof.journalHash))deny("ROTATION_INVENTORY_INCOMPLETE");
    }else if(name==="timings"){
      for(const child of await names(file)){
        if(!/^timing-[a-f0-9-]{36}\.json$/.test(child))deny("ROTATION_INVENTORY_INCOMPLETE");
        const timing=await json(path.join(file,child));
        if(timing.schemaVersion!==1 || child!==`timing-${timing.attemptId}.json` || timing.finished!==true ||
          !Number.isFinite(timing.startedAt) || !Number.isFinite(timing.updatedAt) ||
          timing.runId!==undefined && !states.has(timing.runId) ||
          !timing.phases || typeof timing.phases!=="object" || !Array.isArray(timing.spans) ||
          Object.values(timing.phases).some((metric:any)=>!metric || metric.active!==0) ||
          timing.spans.some((span:any)=>!span || span.active!==false))deny("ROTATION_LOCAL_ACTIVITY");
      }
    }else if(/^cli-[a-f0-9-]{36}$/.test(name)){
      if(name===`cli-${ownerToken}`)continue; // actual owner queue enforces exclusion
      if((await names(file)).length)deny("ROTATION_INVENTORY_INCOMPLETE");
    }else deny("ROTATION_INVENTORY_INCOMPLETE");
  }
  const assertUnchanged=()=>{
    check();
    for(const {file,stat} of observed){
      const now=fs.lstatSync(file);
      if(now.dev!==stat.dev || now.ino!==stat.ino || now.mode!==stat.mode || now.nlink!==stat.nlink ||
        now.size!==stat.size || now.mtimeMs!==stat.mtimeMs || now.ctimeMs!==stat.ctimeMs)deny("ROTATION_OBSERVATION_CHANGED");
    }
  };
  assertUnchanged();return {hash:await hashJsonCooperatively(rows),assertUnchanged};
}
