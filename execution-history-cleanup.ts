import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {physicalPath} from "./path-identity";
import {resolveExecutionHistoryRetention,captureExecutionHistoryPolicy} from "./execution-history";
import {readExecutionCheckpoint, checkpointUncertainties, type RunCheckpoint} from "./execution-journal";
import {SettingsWriter, assertNoSettingsRecovery} from "./settings-writer";
import {observeCheckpoint} from "./checkpoint-observation";
import {catalogTransaction, type CatalogTransaction} from "./catalog-transaction";
import type {ExecutionLease} from "./execution-lease";
import {validateWorkPages, pageExecutionId} from "./work-pages";
import {prepareWorkflowDefinition} from "./workflow-definition";

type Selection = {vault:string;installationDirectory?:string;mode:"manual"|"automatic"};
type Row = {runId:string;reason:string};
type Eligible = {runId:string;files:string[]};
export interface HistoryCleanupResult {deleted:string[];skipped:Row[];failed:Row[]}
const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
function tree(runtime:string) {
  const files=new Map<string,{bytes:Buffer;identity:string}>();
  const directories=new Map<string,string>();
  const visit=(relative:string)=>{
    const full=path.join(runtime,relative),st=fs.lstatSync(full);
    if(!st.isDirectory() || st.isSymbolicLink())throw new Error("History inventory requires regular runtime directories");
    const names=fs.readdirSync(full).sort();
    directories.set(relative,JSON.stringify([st.dev,st.ino,names]));
    for(const name of names) {
      const entry=path.join(relative,name);
      // The owner validates its own lock, which changes independently of history.
      if(entry==="execution.lock")continue;
      const file=path.join(runtime,entry),stat=fs.lstatSync(file);
      if(stat.isSymbolicLink())throw new Error("History inventory preserves linked evidence; inspect unsafe paths");
      if(stat.isDirectory()){visit(entry);continue;}
      if(!stat.isFile() || stat.nlink!==1)throw new Error("History inventory preserves non-regular or shared evidence");
      const bytes=fs.readFileSync(file);
      files.set(entry,{bytes,identity:JSON.stringify([stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs,digest(bytes)])});
    }
  };
  visit("");return {files,directories};
}
function sameTree(before:ReturnType<typeof tree>,after:ReturnType<typeof tree>) {
  return JSON.stringify([...before.directories])===JSON.stringify([...after.directories]) &&
    JSON.stringify([...before.files].map(([p,v])=>[p,v.identity]))===JSON.stringify([...after.files].map(([p,v])=>[p,v.identity]));
}
async function inventory(selection:Selection,writer:SettingsWriter) {
  const location=resolveInstalledWorkflowLocation(selection.vault,selection.installationDirectory);
  const catalog=await writer.loadAsync(location.configurationFile);
  resolveExecutionHistoryRetention(catalog);
  if(!Array.isArray(catalog.tasks) || !Array.isArray(catalog.workflows))throw new Error("Invalid history catalog");
  validateWorkPages(catalog);assertNoSettingsRecovery(location.installationDirectory);
  const entries=tree(location.runtimeDirectory),states=new Map<string,RunCheckpoint>(),skipped:Row[]=[];
  for(const name of entries.files.keys()) {
    if(!/^[a-zA-Z0-9-]+\.json$/.test(name))continue;
    const runId=name.slice(0,-5);
    try{states.set(runId,readExecutionCheckpoint(location.runtimeDirectory,runId));}
    catch{skipped.push({runId,reason:"Unknown or invalid journal; inspect preserved evidence"});}
  }
  const references=new Set<string>();
  const referenceText=(text:string,except?:string)=>{for(const id of states.keys())if(id!==except && text.includes(id))references.add(id);};
  // Saved Page display rows are the ONLY references that may be removed.
  const {pageRuns,...required}=catalog;
  referenceText(JSON.stringify(required));
  const timingFiles=new Map<string,string[]>();
  for(const [name,entry] of entries.files) {
    const text=entry.bytes.toString("utf8");
    if(states.has(name.slice(0,-5)) && name===name.slice(0,-5)+".json") {referenceText(text,name.slice(0,-5));continue;}
    if(name.startsWith("timings"+path.sep)) {
      let value:any;try{value=JSON.parse(text);}catch{/* Unknown diagnostics remain references. */}
      if(value?.schemaVersion===1 && value.finished===true && states.has(value.runId) && /^timing-[a-f0-9-]{36}\.json$/.test(path.basename(name))) {
        timingFiles.set(value.runId,[...(timingFiles.get(value.runId)||[]),name]);continue;
      }
    }
    // Definitions are handled with their own journal below, but references to
    // other runs in them still protect those journals.
    const definition=/^page-definitions[\\/]([a-zA-Z0-9-]+)\.json$/.exec(name);
    referenceText(text,definition?.[1]);
  }
  const eligible:Eligible[]=[];
  // A copied journal may be readable, but cannot supersede the current local output.
  const {retainResolvedExecutions:_retention,...localIdentity}=captureExecutionHistoryPolicy(catalog,location);
  const localRuns=new Set([...states].filter(([,state])=>state.historyPolicy &&
    Object.entries(localIdentity).every(([key,value])=>(state.historyPolicy as any)[key]===value)).map(([id])=>id));
  for(const [runId,state] of states) {
    let reason="";
    const policy=state.historyPolicy,rows=(pageRuns||[]).filter((row:any)=>row.runId===runId);
    if(!policy || !localRuns.has(runId))reason="Missing or foreign installation policy; evidence preserved";
    else if(!["completed","failed"].includes(state.phase) || state.abandonment || state.disposition || checkpointUncertainties(state).length)reason="Pending, uncertain or recovery-dependent execution";
    else if(references.has(runId))reason="Required catalog, request, receipt or recovery reference";
    else if(!state.createdAt || [...states.values()].some(other=>other.workflowId===state.workflowId && !other.createdAt) ||
      ![...states.values()].some(other=>localRuns.has(other.runId) && other.workflowId===state.workflowId && other.createdAt && Date.parse(other.createdAt)>Date.parse(state.createdAt!)))reason="Current/latest output for this execution stream";
    else if(selection.mode==="automatic" && policy.retainResolvedExecutions)reason="Run was admitted with history retention enabled";
    else if(rows.length>1 || rows.some((row:any)=>row.workflowId!==state.workflowId || row.phase!==state.phase || row.revision!==state.revision || row.uncertain))reason="Page history identity, revision or state needs inspection";
    else if(rows.some((row:any)=>[...(catalog.workPages||[]),...(catalog.deletedWorkPages||[]).map((entry:any)=>entry.page)]
      .some((page:any)=>page.id===row.pageId && page.worktreeRemoval?.status==="pending")))reason="Page removal/recovery review still depends on this history";
    const files=[runId+".json",...(timingFiles.get(runId)||[])],definition=path.join("page-definitions",runId+".json");
    if(!reason && state.workflowId.startsWith("@page:")) {
      try {
        const snapshot=JSON.parse(entries.files.get(definition)!.bytes.toString("utf8")),row=rows[0];
        if(!row || snapshot.pageId!==row.pageId || snapshot.sourceId!==row.sourceId || snapshot.task!==row.task ||
            pageExecutionId(row.pageId,row.sourceId,row.task)!==state.workflowId ||
            prepareWorkflowDefinition(snapshot.definition.workflow,snapshot.definition.tasks,{...snapshot.definition.settings,workflows:snapshot.definition.workflows}).hash!==state.definitionHash)throw new Error("mismatch");
        files.push(definition);
      }catch{reason="Page definition or historical row cannot be verified";}
    } else if(!reason && entries.files.has(definition))reason="Unexpected Page definition; evidence preserved";
    if(reason)skipped.push({runId,reason});else eligible.push({runId,files});
  }
  await writer.assertUnchanged(location.configurationFile);
  return {location,catalog,entries,eligible,skipped};
}
export async function inspectExecutionHistory(selection:Selection) {
  const value=await inventory(selection,new SettingsWriter());
  return {eligible:value.eligible,skipped:value.skipped,reviewHash:reviewHash(value)};
}
function reviewHash(value:Awaited<ReturnType<typeof inventory>>) {
  return digest(Buffer.from(JSON.stringify([value.location,value.catalog,[...value.entries.directories],
    [...value.entries.files].map(([name,file])=>[name,file.identity])])));
}

export async function deleteExecutionHistory(options:Selection & {
  lease:ExecutionLease;writer?:SettingsWriter;
  expectedReviewHash?:string;
  onCommitted?:(catalog:any,version:ReturnType<SettingsWriter["confirmedVersion"]>,transaction:CatalogTransaction)=>Promise<void>;
}):Promise<HistoryCleanupResult> {
  const location=resolveInstalledWorkflowLocation(options.vault,options.installationDirectory);
  const assertOwner=(saving=false)=>{
    options.lease.assertOwned();
    const current=resolveInstalledWorkflowLocation(options.vault,options.installationDirectory);
    if(physicalPath(options.lease.directory)!==current.runtimeDirectory || JSON.stringify(current)!==JSON.stringify(location))throw new Error("History cleanup owner or installation changed");
    assertNoSettingsRecovery(location.installationDirectory);
    if(fs.readdirSync(location.runtimeDirectory).some(name=>name==="update-pending.json" || name.endsWith(".tmp") || name.endsWith(".write-lock")))throw new Error("Unfinished runtime write or update requires inspection before history cleanup");
    if(!saving && fs.readdirSync(location.installationDirectory).some(name=>name.startsWith("data.json.")))throw new Error("Settings write evidence requires inspection before history cleanup");
  };
  assertOwner();
  const writer=options.writer||new SettingsWriter();
  return catalogTransaction(location.configurationFile,async transaction=>{
    assertOwner();
    let observed=await inventory(options,writer);
    if(options.expectedReviewHash!==undefined && options.expectedReviewHash!==reviewHash(observed))throw new Error("History review changed; reopen Delete previous history before confirming");
    const initial=observed,result:HistoryCleanupResult={deleted:[],skipped:observed.skipped,failed:[]};
    for(const original of initial.eligible) {
      const candidate=observed.eligible.find(row=>row.runId===original.runId);
      if(!candidate){result.skipped.push({runId:original.runId,reason:"Eligibility changed during cleanup; inspect again"});continue;}
      if(candidate.files.some(file=>observed.entries.files.get(file)?.identity!==initial.entries.files.get(file)?.identity)) {
        result.skipped.push({runId:candidate.runId,reason:"Evidence changed during cleanup; inspect again"});continue;
      }
      try {
        const checkpoint=await observeCheckpoint(location.runtimeDirectory,candidate.runId);
        await checkpoint.assertUnchanged();await writer.assertUnchanged(location.configurationFile);
        assertOwner();
        if(!sameTree(observed.entries,tree(location.runtimeDirectory)))throw new Error("History evidence or references changed; inspect again");
        // Remove display-only references durably BEFORE unlinking any artifact.
        const rows=observed.catalog.pageRuns||[];
        if(rows.some((row:any)=>row.runId===candidate.runId)) {
          const next={...observed.catalog,pageRuns:rows.filter((row:any)=>row.runId!==candidate.runId)};
          await writer.save(location.configurationFile,()=>next,()=>{
            assertOwner(true);checkpoint.assertCurrent();
            if(!sameTree(observed.entries,tree(location.runtimeDirectory)))throw new Error("History evidence changed before catalog save");
          });
          observed.catalog=next;
          await options.onCommitted?.(next,writer.confirmedVersion(location.configurationFile),transaction);
        }
        await writer.assertUnchanged(location.configurationFile);
        assertOwner();checkpoint.assertCurrent();
        if(!sameTree(observed.entries,tree(location.runtimeDirectory)))throw new Error("History evidence changed before deletion");
        const expected={files:new Map(observed.entries.files),directories:new Map(observed.entries.directories)};
        // Synchronous final checks/unlinks cannot interleave with another host
        // callback. Delete the journal last; never recursively remove runtime.
        for(const name of [...candidate.files].reverse()) {
          assertOwner();
          const catalogStat=fs.lstatSync(location.configurationFile);
          if(!catalogStat.isFile() || catalogStat.isSymbolicLink() || catalogStat.nlink!==1 ||
              digest(fs.readFileSync(location.configurationFile))!==writer.confirmedVersion(location.configurationFile).textHash)throw new Error("History catalog changed immediately before deletion");
          if(!sameTree(expected,tree(location.runtimeDirectory)))throw new Error("History references changed immediately before deletion");
          fs.unlinkSync(path.join(location.runtimeDirectory,name));
          expected.files.delete(name);
          const parent=path.dirname(name)==="."?"":path.dirname(name),identity=JSON.parse(expected.directories.get(parent)!);
          identity[2]=identity[2].filter((entry:string)=>entry!==path.basename(name));
          expected.directories.set(parent,JSON.stringify(identity));
        }
        result.deleted.push(candidate.runId);
        // Only a fully successful deletion permits a new read set. A partial
        // failure stops the action; no blind retry of its remaining artifacts.
        observed=await inventory(options,writer);
      }catch(error){result.failed.push({runId:candidate.runId,reason:String(error)});break;}
    }
    return result;
  });
}

// Maintenance is not an execution effect. Never turn a completed workflow into
// a retryable failure because history could not be removed.
export async function maintainExecutionHistory(options:Parameters<typeof deleteExecutionHistory>[0], current:RunCheckpoint):Promise<HistoryCleanupResult|undefined> {
  if(!["completed","failed"].includes(current.phase) || current.abandonment || current.disposition || checkpointUncertainties(current).length)return;
  try {
    const result=await deleteExecutionHistory(options);
    return result.deleted.length || result.failed.length ? result : undefined;
  } catch(error) {
    return {deleted:[],skipped:[],failed:[{runId:current.runId,reason:String(error)}]};
  }
}
