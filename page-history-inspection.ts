import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {readPageCreationRecords} from "./page-creation";
import {inspectPageCreationHistory} from "./execution-idle";
import {pageHistoryCheck, validPageHistoryAssessment, type PageHistoryAssessment} from "./page-history-assessment";
import {readSettingsTextAsync,settingsFingerprint} from "./settings-writer";
import {WORKTREE_FOLDER,type PagePreparationScope} from "./work-pages";

/** Detect evidence changes across the asynchronous catalog read. This bounded
 * observation is not a locked snapshot and never follows historical paths.
 */
function historyFingerprint(runtime:string):string {
  const rows:unknown[]=[],hash=createHash("sha256");
  let entries=0,bytes=0;
  const observe=(directory:string,nested=false)=>{
    const parent=fs.lstatSync(directory);
    if(!parent.isDirectory() || parent.isSymbolicLink() || fs.realpathSync(directory)!==directory)throw new Error();
    const names=fs.readdirSync(directory).sort();
    entries+=names.length;
    if(entries>512)throw new Error();
    rows.push([path.relative(runtime,directory),names]);
    for(const name of names){
      const file=path.join(directory,name);
      if(!nested && ["page-definitions","page-requests"].includes(name)){observe(file,true);continue;}
      if(!nested && !name.endsWith(".json") && !name.endsWith(".snapshot"))continue;
      const stat=fs.lstatSync(file);
      bytes+=stat.size;
      if(!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1 ||
        stat.size>16*1024*1024 || bytes>64*1024*1024)throw new Error();
      rows.push([path.relative(runtime,file),createHash("sha256").update(fs.readFileSync(file)).digest("hex")]);
    }
  };
  observe(runtime);
  return hash.update(JSON.stringify(rows)).digest("hex");
}

/** A persisted-state observation, not a current-owner safety/eligibility proof.
 * It neither acquires a lease nor writes a receipt, queue, catalog or journal.
 */
export async function inspectPageHistory(vault:string,requestId:string) {
  const location=resolveInstalledWorkflowLocation(vault);
  const find=()=>readPageCreationRecords(location.runtimeDirectory).find(record=>record.requestId===requestId);
  const record=find();
  if(!record)throw new Error("No retained Page creation request exists for history inspection");
  const originalBytes=JSON.stringify(record),request=record.request;
  const scope:PagePreparationScope=request.mode==="create" ? {
    creating:true,pageId:record.pageId,vault:location.vault,repository:request.repository,
    branch:request.branch,directory:path.join(request.repository!,WORKTREE_FOLDER,record.pageId)
  } : {pageId:record.pageId,directory:request.directory!,vault:location.vault};
  const incomplete=(reason:"INVENTORY_INCOMPLETE"|"PENDING_WRITE"):PageHistoryAssessment=>({
    schemaVersion:1,complete:false,runs:[],checks:[pageHistoryCheck("inventory","unavailable",reason)]
  });
  let assessment:PageHistoryAssessment;
  try {
    const pending=()=>[".write-lock",".write-intent"].some(suffix=>fs.existsSync(location.configurationFile+suffix)) ||
      fs.readdirSync(location.installationDirectory).some(name=>name.startsWith(path.basename(location.configurationFile)+".") && name.endsWith(".tmp")) ||
      fs.readdirSync(location.runtimeDirectory).some(name=>name.endsWith(".tmp") || name.endsWith(".write-lock") ||
        name==="update-pending.json" || name==="lease-recovery.lock");
    if(pending())assessment=incomplete("PENDING_WRITE");
    else {
      const evidence=historyFingerprint(location.runtimeDirectory);
      const text=await readSettingsTextAsync(location.configurationFile);
      if(text===null)throw new Error();
      const settings=JSON.parse(text);
      assessment=inspectPageCreationHistory(location.runtimeDirectory,settings,scope);
      const currentFingerprint=await settingsFingerprint(location.configurationFile);
      const currentRecord=JSON.stringify(find());
      if(pending())assessment=incomplete("PENDING_WRITE");
      else if(currentFingerprint!==createHash("sha256").update(text).digest("hex") ||
        currentRecord!==originalBytes || historyFingerprint(location.runtimeDirectory)!==evidence)assessment=incomplete("INVENTORY_INCOMPLETE");
    }
  } catch {assessment=incomplete("INVENTORY_INCOMPLETE");}
  if(!validPageHistoryAssessment(assessment))throw new Error("Invalid Page history assessment; evidence preserved");
  const historyCodes=["PAGE_HISTORY_IDENTITY_UNPROVEN","PAGE_HISTORY_DEPENDENCY","PAGE_HISTORY_RESOURCE_CONFLICT","PAGE_HISTORY_EVIDENCE_INVALID"];
  return {schemaVersion:1,requestId:record.requestId,
    original:{pageId:record.pageId,status:record.stage,created:record.registered===true,
      ...(record.errorCode && historyCodes.includes(record.errorCode) ? {errorCode:record.errorCode} : {})},
    assessmentSource:"persisted_read_only" as const,authorizesCreation:false as const,assessment};
}
