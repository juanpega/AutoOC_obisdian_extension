import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {readPageCreationRecords} from "./page-creation";
import {physicalPath} from "./path-identity";
import {readSettingsTextAsync, settingsFingerprint} from "./settings-writer";
import {gitIn, validateWorkPages, WORKTREE_FOLDER} from "./work-pages";
import {checkpointUncertainties} from "./execution-journal";
import {observePageHistoryEvidence} from "./page-history-evidence";
import {observePageHistorySemantics} from "./page-history-semantics";
import {parseCooperatively, hashTextCooperatively} from "./cooperative-json";

type SourceReason = "SOURCE_NOT_PRE_GIT" | "SOURCE_EFFECT_PRESENT" | "SOURCE_RECEIPT_CONFLICT" |
  "SOURCE_PENDING_WRITE" | "SOURCE_EVIDENCE_INVALID" | "SOURCE_GIT_UNAVAILABLE" |
  "SOURCE_DEPENDENCY" | "SOURCE_OBSERVATION_CHANGED" | "SOURCE_OWNER_CHANGED";
const actions:Record<SourceReason,string> = {
  SOURCE_NOT_PRE_GIT:"Inspect the original request through its existing inspection/recovery route; do not replay it.",
  SOURCE_EFFECT_PRESENT:"Inspect retained Page and Git effects before any continuation; do not remove them.",
  SOURCE_RECEIPT_CONFLICT:"Inspect the conflicting retained creation request; a new ID cannot replace it.",
  SOURCE_PENDING_WRITE:"Use the supported interrupted-write or update inspection procedure before retrying.",
  SOURCE_EVIDENCE_INVALID:"Preserve the source evidence and inspect its integrity before any continuation.",
  SOURCE_GIT_UNAVAILABLE:"Restore verifiable access to the original local repository before review.",
  SOURCE_DEPENDENCY:"Inspect the original parent execution; continuation requires verified successful parents.",
  SOURCE_OBSERVATION_CHANGED:"Repeat read-only inspection after the source stops changing; do not apply this observation.",
  SOURCE_OWNER_CHANGED:"Repeat review under the current idle owner; this observation cannot authorize continuation."
};
export interface PageHistorySourceProof {
  requestId:string; requestHash:string; pageId:string; requirementId?:string; requirementTextHash?:string;
  installationHash:string; repositoryHash:string; catalogHash:string; receiptsHash:string; receiptHash:string;
  gitHash:string; baseCommit:string; journalsHash:string; evidenceHash:string;
}
export type PageHistorySourceAssessment =
  {schemaVersion:1;status:"verified_pre_git";authorizesCreation:false;proof:PageHistorySourceProof} |
  {schemaVersion:1;status:"blocked";authorizesCreation:false;reason:SourceReason;nextAction:string};
const digest=(value:string|Buffer)=>createHash("sha256").update(value).digest("hex");
class SourceBlocked extends Error {constructor(readonly reason:SourceReason){super(reason);}}
const deny=(reason:SourceReason):never=>{throw new SourceBlocked(reason);};
const present=(file:string)=>{try{fs.lstatSync(file);return true;}catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT")return false;throw error;}};
function directoryIdentity(directory:string):string {
  const stat=fs.lstatSync(directory);
  if(!stat.isDirectory() || stat.isSymbolicLink() || physicalPath(directory)!==directory)deny("SOURCE_EVIDENCE_INVALID");
  return digest(JSON.stringify([directory,stat.dev,stat.ino]));
}
function receiptSnapshot(runtime:string):{hash:string;files:Map<string,string>} {
  directoryIdentity(runtime);
  const directory=path.join(runtime,"page-requests");directoryIdentity(directory);
  const names=fs.readdirSync(directory).sort();let total=0;
  if(names.length>512)deny("SOURCE_EVIDENCE_INVALID");
  const files=new Map<string,string>();
  const rows=names.map(name=>{
    if(!/^[a-f0-9]{64}\.json$/.test(name))deny("SOURCE_EVIDENCE_INVALID");
    const file=path.join(directory,name),stat=fs.lstatSync(file);total+=stat.size;
    if(!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1 || stat.size>200000 || total>16*1024*1024)deny("SOURCE_EVIDENCE_INVALID");
    const hash=digest(fs.readFileSync(file));files.set(name,hash);return [name,hash];
  });
  return {hash:digest(JSON.stringify(rows)),files};
}
/** Internal D3 prerequisite only. Not an eligibility plan, owner proof or archive authorization.
 * Observes the original refusal and actual local Git effects without acquiring a lease or writing.
 * A later owner-bound review must revalidate this proof alongside ALL activity/history/resource proofs.
 */
export async function inspectPageHistorySource(vault:string,requestId:string,options:{
  installationDirectory?:string;assertCurrent?:()=>void;
}={}):Promise<PageHistorySourceAssessment> {
  try {
    const assertCurrent=()=>{try{options.assertCurrent?.();}catch{deny("SOURCE_OWNER_CHANGED");}};
    const checked=async<T>(action:()=>Promise<T>):Promise<T>=>{
      assertCurrent();const result=await action();assertCurrent();return result;
    };
    const probe=(directory:string,args:string[])=>checked(()=>gitIn(directory,args));
    const observeEvidence=(runtime:string)=>checked(()=>observePageHistoryEvidence(runtime,assertCurrent));
    assertCurrent();
    const location=resolveInstalledWorkflowLocation(vault,options.installationDirectory),runtime=location.runtimeDirectory;
    const installationHash=digest(JSON.stringify([directoryIdentity(location.vault),directoryIdentity(location.installationDirectory),directoryIdentity(runtime)]));
    const pending=()=>[".write-lock",".write-intent"].some(suffix=>present(location.configurationFile+suffix)) ||
      fs.readdirSync(location.installationDirectory).some(name=>name.startsWith("data.json.") && name.endsWith(".tmp")) ||
      fs.readdirSync(runtime).some(name=>name.endsWith(".tmp") || name.endsWith(".write-lock") || ["update-pending.json","lease-recovery.lock"].includes(name));
    if(pending())deny("SOURCE_PENDING_WRITE");
    const evidence=await observeEvidence(runtime);
    const receipts=receiptSnapshot(runtime),receiptsHash=receipts.hash,records=readPageCreationRecords(runtime);
    const record=records.find(item=>item.requestId===requestId);
    if(!record || record.stage!=="blocked" || record.errorCode!=="PAGE_HISTORY_IDENTITY_UNPROVEN" || record.request.mode!=="create" ||
      record.page!==undefined || record.registered!==undefined && record.registered!==false ||
      record.preparedEnvironment!==undefined || record.launchRunId!==undefined || record.launchPhase!==undefined ||
      record.registrationOnly!==undefined || record.recoveryHistory!==undefined || record.diagnostic!==undefined)deny("SOURCE_NOT_PRE_GIT");
    const source=record!,request=source.request;
    // Empty selection validates the full present evidence without authorizing
    // separation of any run. The eventual reviewed plan must bind its selection.
    const semantics=await checked(()=>observePageHistorySemantics(runtime,[],assertCurrent)),journalsHash=semantics.hash;
    for(const state of semantics.states.values()){
      if(state.workflowId.startsWith("@page:"+source.pageId+":"))deny("SOURCE_EFFECT_PRESENT");
    }
    for(const id of source.waitForRuns){
      const parent=semantics.states.get(id);
      if(!parent)deny("SOURCE_EVIDENCE_INVALID");
      if(parent!.phase!=="completed" || checkpointUncertainties(parent!).length)deny("SOURCE_DEPENDENCY");
    }
    const configStat=fs.lstatSync(location.configurationFile);
    if(configStat.nlink!==1 || configStat.size>64*1024*1024)deny("SOURCE_EVIDENCE_INVALID");
    const text=await checked(()=>readSettingsTextAsync(location.configurationFile));
    if(text===null)deny("SOURCE_EVIDENCE_INVALID");
    const settings=await checked(()=>parseCooperatively(text!));validateWorkPages(settings);
    const catalogHash=await checked(()=>hashTextCooperatively(text!));
    const pages=[...(settings.workPages || []),...(settings.deletedWorkPages || []).map((entry:any)=>entry.page)];
    if(pages.some(page=>page.id===source.pageId) || settings.pageRuns?.some((row:any)=>row.pageId===source.pageId))deny("SOURCE_EFFECT_PRESENT");
    const observeGit=async()=>{
      try {
        const repository=physicalPath(request.repository!);
        if(physicalPath(await probe(repository,["rev-parse","--show-toplevel"]))!==repository)deny("SOURCE_GIT_UNAVAILABLE");
        const common=physicalPath(path.resolve(repository,await probe(repository,["rev-parse","--git-common-dir"])));
        const repositoryHash=digest(JSON.stringify([directoryIdentity(repository),directoryIdentity(common)]));
        await probe(repository,["check-ref-format","--branch",request.branch!]);
        const baseCommit=await probe(repository,["rev-parse","--verify","--end-of-options",request.base+"^{commit}"]);
        if(!/^[a-f0-9]{40,64}$/.test(baseCommit))deny("SOURCE_GIT_UNAVAILABLE");
        const refs=await probe(repository,["for-each-ref","--format=%(refname)%00%(objectname)"]);
        const worktrees=await probe(repository,["worktree","list","--porcelain","-z"]);
        if(refs.split("\n").some(line=>line.split("\0")[0]==="refs/heads/"+request.branch) ||
          worktrees.split("\0").some(field=>field==="branch refs/heads/"+request.branch))deny("SOURCE_EFFECT_PRESENT");
        let destination=repository;
        for(const part of [...WORKTREE_FOLDER.split("/"),source.pageId]){
          destination=path.join(destination,part);
          if(present(destination)){
            if(part===source.pageId)deny("SOURCE_EFFECT_PRESENT");
            directoryIdentity(destination);
          }
        }
        return {repository,repositoryHash,baseCommit,gitHash:digest(JSON.stringify([repositoryHash,baseCommit,refs,worktrees]))};
      } catch(error){if(error instanceof SourceBlocked)throw error;return deny("SOURCE_GIT_UNAVAILABLE");}
    };
    const git=await observeGit();
    for(const other of records){
      if(other.requestId===source.requestId)continue;
      // A retained request is not released just because its current stage is blocked.
      if(other.pageId===source.pageId || request.requirementId && other.request.requirementId===request.requirementId)deny("SOURCE_RECEIPT_CONFLICT");
      if(other.request.mode==="create" && other.request.branch===request.branch){
        try {
          const repository=physicalPath(other.request.repository!);
           const common=physicalPath(path.resolve(repository,await probe(repository,["rev-parse","--git-common-dir"])));
          const identity=digest(JSON.stringify([directoryIdentity(git.repository),directoryIdentity(common)]));
          if(identity===git.repositoryHash)deny("SOURCE_RECEIPT_CONFLICT");
        } catch(error){if(error instanceof SourceBlocked)throw error;deny("SOURCE_EVIDENCE_INVALID");}
      }
    }
    const finalCatalogHash=await checked(()=>settingsFingerprint(location.configurationFile));
    const finalGit=await observeGit();
    const finalEvidence=await observeEvidence(runtime);
    if(pending())deny("SOURCE_PENDING_WRITE");
    // Reobserve the catalog after the Git probes, too. This remains a bounded
    // observation, not a writer exclusion mechanism; owner revalidation is mandatory.
    const finalConfig=fs.lstatSync(location.configurationFile);
    if(!finalConfig.isFile() || finalConfig.isSymbolicLink() || finalConfig.nlink!==1 || finalConfig.size>64*1024*1024)deny("SOURCE_EVIDENCE_INVALID");
    const currentCatalogHash=await checked(()=>settingsFingerprint(location.configurationFile));
    if(pending())deny("SOURCE_PENDING_WRITE");
    try{semantics.assertUnchanged();}catch(error){
      if(error instanceof SourceBlocked)throw error;
      deny("SOURCE_OBSERVATION_CHANGED");
    }
    if(finalCatalogHash!==catalogHash || currentCatalogHash!==catalogHash || receiptSnapshot(runtime).hash!==receiptsHash ||
      finalEvidence.hash!==semantics.evidenceHash || finalEvidence.hash!==evidence.hash ||
      finalGit.gitHash!==git.gitHash ||
      installationHash!==digest(JSON.stringify([directoryIdentity(location.vault),directoryIdentity(location.installationDirectory),directoryIdentity(runtime)])))
      deny("SOURCE_OBSERVATION_CHANGED");
    assertCurrent();
    return {schemaVersion:1,status:"verified_pre_git",authorizesCreation:false,proof:{
      requestId:source.requestId,requestHash:source.requestHash,pageId:source.pageId,
      ...(request.requirementId ? {requirementId:request.requirementId} : {}),
      ...(request.requirementText!==undefined ? {requirementTextHash:digest(request.requirementText)} : {}),
      installationHash,repositoryHash:git.repositoryHash,catalogHash,receiptsHash,
      receiptHash:receipts.files.get(digest(source.requestId)+".json")!,
      gitHash:git.gitHash,baseCommit:git.baseCommit,journalsHash,evidenceHash:evidence.hash
    }};
  } catch(error) {
    const reason=error instanceof SourceBlocked ? error.reason : "SOURCE_EVIDENCE_INVALID";
    return {schemaVersion:1,status:"blocked",authorizesCreation:false,reason,nextAction:actions[reason]};
  }
}
