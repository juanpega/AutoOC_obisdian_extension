import * as path from "path";
import {createHash} from "crypto";
import {TextDecoder} from "util";
import {setImmediate} from "timers";
import {observePageHistoryEvidence} from "./page-history-evidence";
import {parseCooperatively, captureJsonStructure, cloneCapturedJson, matchesJsonStructure, hashJsonCooperatively} from "./cooperative-json";
import {validateExecutionCheckpoint, assertCheckpointSnapshot, checkpointUncertainties, type RunCheckpoint} from "./execution-journal";
import {prepareWorkflowDefinitionAsync} from "./workflow-definition";
import {validateStopRequest} from "./workflow-stop";

const invalid=()=>new Error("Cannot validate retained Page history; preserve originals and inspect evidence");
const runPattern=/^[a-zA-Z0-9-]{1,80}$/;
export interface PageHistorySemanticRun {
  runId:string;selected:boolean;definitionHash:string;frozenDefinitionVerified:boolean;
  definitionProof:"frozen"|"catalog_hash"|"unverified";
  classification:"foreign_unknown"|"local_unknown"|"unresolved"|"resolved";
}
export type RotationEvidenceReason="ROTATION_EVIDENCE_INVALID"|"ROTATION_INVENTORY_INCOMPLETE"|
  "ROTATION_DEFINITION_AMBIGUOUS"|"ROTATION_DEFINITION_CHANGED"|"ROTATION_DEFINITION_PRESENT"|
  "ROTATION_STREAM_CHANGED"|"ROTATION_SUCCESSOR_UNRESOLVED";
class RotationEvidenceError extends Error {
  constructor(readonly reason:RotationEvidenceReason){super("Cannot validate retained Page history; preserve originals and inspect evidence");}
}
const refuseRotation=(reason:RotationEvidenceReason):never=>{throw new RotationEvidenceError(reason);};

/** Rotation-only integrity/availability observation. This is deliberately NOT a
 * policy switch on the ordinary semantic observer or an admission exception.
 * Absence carries no definition proof, independence, activity proof or consent.
 * The owner must separately inventory every local claim and operational subtree.
 */
export async function observePageHistoryRotationEvidence(runtime:string,selectedRunIds:readonly string[],
  assertCurrent:()=>void,catalog:any) {
  let ownerFailed=false,ownerError:unknown;
  const check=()=>{try{assertCurrent();}catch(error){ownerFailed=true;ownerError=error;throw error;}};
  try{
    check();
    if(!Array.isArray(selectedRunIds) || !selectedRunIds.length)throw invalid();
    if(!catalog || !Array.isArray(catalog.workflows) || !Array.isArray(catalog.tasks))throw invalid();
    if(catalog.workflows.length>128 || catalog.tasks.length>512)refuseRotation("ROTATION_INVENTORY_INCOMPLETE");
    const captured=captureJsonStructure(catalog),retained=cloneCapturedJson(captured);
    const identities=new Set<string>();
    for(const workflow of retained.workflows){
      if(!workflow || typeof workflow.id!=="string" || !workflow.id || !Array.isArray(workflow.steps))throw invalid();
      if(identities.has(workflow.id))refuseRotation("ROTATION_DEFINITION_AMBIGUOUS");
      identities.add(workflow.id);
    }
    const taskIdentities=new Set<string>();
    for(const task of retained.tasks){
      if(!task || typeof task.id!=="string" || !task.id)throw invalid();
      if(taskIdentities.has(task.id))refuseRotation("ROTATION_DEFINITION_AMBIGUOUS");
      taskIdentities.add(task.id);
    }
    const current=()=>{check();if(!matchesJsonStructure(catalog,captured))throw invalid();};
    const result=await observeSemantics(runtime,selectedRunIds,current,retained,true);
    const streams=new Map<string,string>();
    for(const id of selectedRunIds){
      const state=result.states.get(id)!;
      if(!state?.disposition || state.disposition.runtimeDirectory===runtime || state.abandonment ||
        state.workflowId.startsWith("@"))throw invalid();
      if(streams.has(state.workflowId) && streams.get(state.workflowId)!==state.definitionHash)
        refuseRotation("ROTATION_STREAM_CHANGED");
      streams.set(state.workflowId,state.definitionHash);
    }
    const closure=[...result.states.values()].filter(state=>
      streams.has(state.workflowId) || [...streams.values()].includes(state.definitionHash));
    const known=(value:object,keys:string[])=>{
      if(Object.keys(value).some(key=>!keys.includes(key)))throw invalid();
    };
    for(const state of closure){
      if(streams.get(state.workflowId)!==state.definitionHash)refuseRotation("ROTATION_STREAM_CHANGED");
      // Unknown schema extensions may contain references/claims. Do not turn
      // permissive checkpoint readability into administrative rotation authority.
      known(state,["schemaVersion","runId","workflowId","definitionHash","revision","createdAt",
        "historyPolicy","phase","disposition","abandonment","nextStepId","steps"]);
      if(state.historyPolicy)known(state.historyPolicy,["schemaVersion","retainResolvedExecutions",
        "vault","installationDirectory","runtimeDirectory","vaultIdentity","installationIdentity","runtimeIdentity"]);
      if(state.disposition)known(state.disposition,["at","reason","outcome","acknowledgedUnknownEffects",
        "previousRevision","snapshot","snapshotHash","vault","installationDirectory","runtimeDirectory",
        "vaultIdentity","installationIdentity","runtimeIdentity","workflowId","runId","definitionHash","causes"]);
      for(const step of state.steps){
        known(step,["stepId","status","output","startedAt","finishedAt","codexThreadId","codexTurnId",
          "branch","result","evaluations","approval"]);
        if(step.result)known(step.result,["succeeded","output","cancelled"]);
        if(step.branch)known(step.branch,["directory","name"]);
        if(step.approval)known(step.approval,["token","ownerToken","requestId","kind","summary"]);
        for(const evaluation of step.evaluations || [])known(evaluation,["key","status","output"]);
      }
      if(!selectedRunIds.includes(state.runId) &&
        (state.phase!=="completed" || state.disposition || state.abandonment || checkpointUncertainties(state).length))
        refuseRotation("ROTATION_SUCCESSOR_UNRESOLVED");
    }
    // This first rotation subset is specifically absent definitions. Keep exact
    // reconstruction in observePageHistorySemantics; a present/changed identity
    // must never silently fall back to the absent policy.
    const prepared=new Map<string,string>();
    for(const workflow of retained.workflows){
      current();
      const definition=await prepareWorkflowDefinitionAsync(workflow,retained.tasks,retained);
      current();prepared.set(workflow.id,definition.hash);
    }
    for(const [identity,hash] of streams){
      if(prepared.has(identity))refuseRotation(prepared.get(identity)===hash?
        "ROTATION_DEFINITION_PRESENT":"ROTATION_DEFINITION_CHANGED");
      if([...prepared.values()].includes(hash))refuseRotation("ROTATION_DEFINITION_AMBIGUOUS");
    }
    if(closure.some(state=>result.runs.find(run=>run.runId===state.runId)!.frozenDefinitionVerified))
      refuseRotation("ROTATION_DEFINITION_PRESENT");
    const closureRunIds=closure.map(state=>state.runId).sort();
    const runs=result.runs.map(run=>({...run,...(closureRunIds.includes(run.runId)?
      {definitionAvailability:"absent" as const}:{})}));
    const assertUnchanged=()=>{current();result.assertUnchanged();};
    assertUnchanged();
    return {...result,runs,closureRunIds,assertUnchanged,
      hash:createHash("sha256").update(JSON.stringify(["absent-main-rotation-v1",result.hash,closureRunIds,runs])).digest("hex")};
  }catch(error){
    if(ownerFailed)throw ownerError;
    if(error instanceof RotationEvidenceError)throw error;
    return refuseRotation("ROTATION_EVIDENCE_INVALID");
  }
}
/** Internal evidence validation, NOT eligibility, independence or archival consent.
 * All present evidence is checked, including unselected runs. No historical path
 * is probed. Operational subtrees and local resource/dependency claims still need
 * a separate owner-bound inventory before a reviewed plan can be offered.
 */
export async function observePageHistorySemantics(runtime:string,selectedRunIds:readonly string[],assertCurrent:()=>void,catalog?:any) {
  return observeSemantics(runtime,selectedRunIds,assertCurrent,catalog,false);
}
async function observeSemantics(runtime:string,selectedRunIds:readonly string[],assertCurrent:()=>void,catalog:any,rotation:boolean) {
  // Owner failures are propagated to the internal caller, which redacts them.
  let ownerError:unknown,ownerFailed=false;
  const check=()=>{try{assertCurrent();}catch(error){ownerFailed=true;ownerError=error;throw error;}};
  const checked=async<T>(operation:()=>Promise<T>)=>{
    check();const result=await operation();check();return result;
  };
  try{
    check();
    if(!Array.isArray(selectedRunIds) || selectedRunIds.length>128 ||
      selectedRunIds.some(id=>typeof id!=="string" || !runPattern.test(id)) ||
      new Set(selectedRunIds).size!==selectedRunIds.length)throw invalid();
    const selected=new Set(selectedRunIds);
    // The owner supplies its catalog; no caller may supply a replacement definition
    // or a claimed matching hash. Bind the ENTIRE catalog, not only execution defaults.
    const captured=catalog===undefined?undefined:captureJsonStructure(catalog);
    const retainedCatalog=captured?cloneCapturedJson(captured):undefined;
    const catalogHash=retainedCatalog===undefined?undefined:await checked(()=>hashJsonCooperatively(retainedCatalog));
    const assertCatalog=()=>{if(captured && !matchesJsonStructure(catalog,captured))throw invalid();};
    const assertions:Array<()=>void>=[];
    const states=new Map<string,RunCheckpoint>(),snapshots=new Map<string,{value:unknown;hash:string}>();
    const stops=new Set<string>();
    const definitions=new Map<string,{hash:string;workflowId:string;pageId?:string;sourceId?:string;task?:boolean;pageIdentity?:string;workPage?:any}>();
    const evidence=await checked(()=>observePageHistoryEvidence(runtime,check,async(relative,bytes,hash,assertUnchanged)=>{
      assertions.push(assertUnchanged);
      if(bytes===null)return;
      const parts=relative.split(path.sep);
      if(parts[0]==="page-requests")return; // Validated by readPageCreationRecords in the source review.
      const value=await checked(()=>parseCooperatively(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
      if(parts.length===1){
        if(relative.endsWith(".stop.json")){
          const id=relative.slice(0,-10);
          if(!runPattern.test(id) || !value || Object.keys(value).some(key=>!["schemaVersion","runId","requestId"].includes(key)))throw invalid();
          validateStopRequest(value,id);stops.add(id);return;
        }
        validateExecutionCheckpoint(value);
        if(!runPattern.test(value.runId))throw invalid();
        if(relative.endsWith(".snapshot")){snapshots.set(relative,{value,hash});return;}
        if(relative!==value.runId+".json" || states.size>=128)throw invalid();
        states.set(value.runId,value);return;
      }
      if(parts.length!==2 || parts[0]!=="page-definitions" || !parts[1].endsWith(".json"))throw invalid();
      const id=parts[1].slice(0,-5),saved=value?.definition;
      if(!runPattern.test(id) || !saved || !Array.isArray(saved.tasks) || !saved.settings)throw invalid();
      const definition=await checked(()=>prepareWorkflowDefinitionAsync(saved.workflow,saved.tasks,{...saved.settings,workflows:saved.workflows}));
      if(saved.hash!==definition.hash)throw invalid();
      definitions.set(id,{hash:definition.hash,workflowId:definition.workflow.id,
        pageId:value.pageId,sourceId:value.sourceId,task:value.task,pageIdentity:value.pageIdentity,workPage:definition.workflow.workPage});
    }));
    const usedSnapshots=new Set<string>(),runs:PageHistorySemanticRun[]=[];
    for(const [id,state] of [...states].sort(([a],[b])=>a.localeCompare(b))){
      await checked(()=>new Promise<void>(resolve=>setImmediate(resolve)));
      for(const kind of ["abandonment","disposition"] as const){
        const decision=state[kind];if(!decision)continue;
        const snapshot=snapshots.get(decision.snapshot);
        if(!snapshot || usedSnapshots.has(decision.snapshot) ||
          kind==="disposition" && snapshot.hash!==state.disposition!.snapshotHash)throw invalid();
        assertCheckpointSnapshot(state,kind,snapshot.value);usedSnapshots.add(decision.snapshot);
      }
      const frozen=definitions.get(id);
      let definitionProof:PageHistorySemanticRun["definitionProof"]=frozen?"frozen":"unverified";
      if(selected.has(id) && !frozen && !rotation){
        // Published Main executions do not persist Page definitions. The initial
        // supported reconstruction subset is intentionally inert: one plain delay,
        // no tasks/nesting/branches/paths/code. A hash match is integrity evidence
        // only; it is NOT independence, activity proof, resource release or consent.
        if(!state.disposition || state.disposition.runtimeDirectory===runtime ||
          state.workflowId.startsWith("@") || !retainedCatalog || !Array.isArray(retainedCatalog.workflows) ||
          !Array.isArray(retainedCatalog.tasks))throw invalid();
        const matches=retainedCatalog.workflows.filter((workflow:any)=>workflow.id===state.workflowId);
        if(matches.length!==1)throw invalid();
        const definition=await checked(()=>prepareWorkflowDefinitionAsync(matches[0],retainedCatalog.tasks,retainedCatalog));
        const workflow=definition.workflow,step=workflow.steps[0] as any;
        if(definition.hash!==state.definitionHash || definition.tasks.length || definition.workflows?.length ||
          Object.keys(workflow).some(key=>!["id","name","description","scheduleType","steps","disabled"].includes(key)) ||
          workflow.scheduleType!==undefined && workflow.scheduleType!=="manual" ||
          workflow.steps.length!==1 || !step || step.stepKind!=="delay" ||
          Object.keys(step).some(key=>!["id","stepKind","delayValue","delayUnit","disabled"].includes(key)) ||
          !Number.isFinite(step.delayValue) || step.delayValue<0 ||
          !["seconds","minutes","hours"].includes(step.delayUnit))throw invalid();
        definitionProof="catalog_hash";
      }
      if(frozen){
        if(frozen.hash!==state.definitionHash || frozen.workflowId!==state.workflowId)throw invalid();
        const match=/^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
        if(match ? frozen.pageId!==match[1] || frozen.sourceId!==match[3] || frozen.task!==(match[2]==="task") ||
          frozen.workPage?.id!==match[1] || frozen.pageIdentity!==frozen.workPage?.identity :
          [frozen.pageId,frozen.sourceId,frozen.task,frozen.pageIdentity,frozen.workPage].some(value=>value!==undefined))throw invalid();
      }
      const unknown=!!state.disposition || !!state.abandonment;
      const classification=state.disposition && state.disposition.runtimeDirectory!==runtime ? "foreign_unknown" :
        unknown ? "local_unknown" : ["ready","in_flight"].includes(state.phase) || checkpointUncertainties(state).length ? "unresolved" : "resolved";
      runs.push({runId:id,selected:selected.has(id),definitionHash:state.definitionHash,frozenDefinitionVerified:!!frozen,definitionProof,classification});
    }
    if(usedSnapshots.size!==snapshots.size || [...definitions.keys()].some(id=>!states.has(id)) ||
      [...stops].some(id=>!states.has(id)) ||
      [...selected].some(id=>!states.has(id)))throw invalid();
    // Includes names, exact bytes and all frozen/receipt files; a visitor may
    // yield long enough for an earlier file to change, so reobserve the full set.
    const final=await checked(()=>observePageHistoryEvidence(runtime,check));
    if(final.hash!==evidence.hash)throw invalid();
    const assertUnchanged=()=>{check();assertCatalog();for(const assert of assertions)assert();check();};
    assertUnchanged();
    const hash=createHash("sha256").update(JSON.stringify([evidence.hash,[...selected].sort(),runs,catalogHash])).digest("hex");
    check();
    return {authorizesCreation:false as const,hash,evidenceHash:evidence.hash,contentHash:evidence.contentHash,...(catalogHash?{catalogHash}:{}),runs,states,assertUnchanged};
  }catch{
    if(ownerFailed)throw ownerError;
    throw invalid();
  }
}
