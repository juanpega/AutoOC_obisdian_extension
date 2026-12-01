import * as fs from "fs";
import * as path from "path";
import {randomUUID} from "crypto";
import {observeCheckpoint} from "./checkpoint-observation";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {checkpointUncertainties} from "./execution-journal";
import {assertNoSettingsRecovery} from "./settings-writer";
import {readPageCreationRecords} from "./page-creation";
import {validateWorkPages} from "./work-pages";
import {catalogTransaction} from "./catalog-transaction";
import type {ExecutionLease} from "./execution-lease";
import {readResetReceipt,resetHash,resetReceiptFile,runtimeIdentity,type ResetReceipt} from "./history-reset-receipt";

type Selection={vault:string;installationDirectory?:string};
async function collect(s:Selection){
  const l=resolveInstalledWorkflowLocation(s.vault,s.installationDirectory),rt=l.runtimeDirectory;
  assertNoSettingsRecovery(l.installationDirectory);
  const location=runtimeIdentity(rt),catalog=fs.readFileSync(l.configurationFile,"utf8"),settings=JSON.parse(catalog);
  if(!Array.isArray(settings.tasks)||!Array.isArray(settings.workflows))throw new Error("Invalid history catalog");
  validateWorkPages(settings);
  const blockers:string[]=[],checks:(()=>void)[]=[],tokens=new Map<string,string>();
  const previous=readResetReceipt(rt),prior=new Map(previous?.entries),entries=new Map(prior);
  if(settings.pageTerminalClaims?.length||settings.workPages?.some((p:any)=>p.worktreeRemoval?.status==="pending"))blockers.push("page-reservation");
  for(const entry of [...settings.tasks,...settings.workflows]){
    if(entry.status==="running"||entry.pendingCodexApproval||entry.legacyExecution&&!entry.legacyExecution.finishedAt||
      entry.steps?.some((step:any)=>step.status==="running"))blockers.push(`catalog:${entry.id}`);
  }
  const requests=()=>readPageCreationRecords(rt);
  const pages=JSON.stringify(requests());
  for(const r of JSON.parse(pages)){
    if(!(r.stage==="completed"||r.stage==="created"&&r.registered&&!r.request.launch||
      r.stage==="blocked"&&!r.preparedEnvironment&&!r.page&&!r.registered&&!r.launchRunId))blockers.push(`page-request:${r.requestId}`);
  }
  const names=()=>fs.readdirSync(rt).filter(n=>/^[a-zA-Z0-9-]+\.json$/.test(n)||n.endsWith(".tmp")||
    n.endsWith(".write-lock")||n==="lease-recovery.lock").sort();
  const files=names();let retained=0,unknown=0;
  for(const file of files){
    if(file==="update-pending.json"||!file.endsWith(".json")){blockers.push("pending-write");continue}
    const id=file.slice(0,-5),o=await observeCheckpoint(rt,id);
    const state=o.checkpoint,h=resetHash(o.text);tokens.set(id,h);checks.push(o.assertCurrent);
    if(state.phase==="ready"||state.phase==="in_flight"||
      (!state.disposition&&!state.abandonment&&checkpointUncertainties(state).length)){blockers.push(`run:${id}`);continue}
    if(entries.get(id)===h)continue;
    // Keep references needed by active projections, Page history or receipts.
    // Do not require old workflow definitions to classify an unreferenced run.
    if(catalog.includes(id)||pages.includes(id)){retained++;continue}
    entries.set(id,h);if(state.disposition||state.abandonment)unknown++;
  }
  if(entries.size>4096)throw new Error("History reset inventory exceeds limit");
  const selected=[...entries].sort(([a],[b])=>a<b?-1:a>b?1:0);
  const reviewHash=resetHash(JSON.stringify([location,resetHash(catalog),resetHash(pages),[...tokens],selected,blockers]));
  const current=()=>{
    assertNoSettingsRecovery(l.installationDirectory);
    if(JSON.stringify(location)!==JSON.stringify(runtimeIdentity(rt))||JSON.stringify(names())!==JSON.stringify(files)||
      catalog!==fs.readFileSync(l.configurationFile,"utf8")||pages!==JSON.stringify(requests())||
      JSON.stringify(previous)!==JSON.stringify(readResetReceipt(rt)))throw new Error("History changed; review again");
    for(const check of checks)check();
  };
  current();
  return {l,current,receipt:{schemaVersion:1,location,reviewHash,entries:selected} as ResetReceipt,
    result:{reviewHash,blockers,retained,unknown,newlySelected:selected.filter(([id,h])=>prior.get(id)!==h).length}};
}
export async function planHistoryReset(selection:Selection){return (await collect(selection)).result}

/** One durable rename publishes the selected generation. A crash before it
 * leaves every old claim operational; after it, replay observes the receipt.
 * The original journals/snapshots are never deleted or rewritten. */
export async function applyHistoryReset(s:Selection,expected:string,lease:ExecutionLease,assertIdle:()=>void){
  if(!/^[a-f0-9]{64}$/.test(expected))throw new Error("Invalid history reset review hash");
  const l=resolveInstalledWorkflowLocation(s.vault,s.installationDirectory),rt=l.runtimeDirectory;
  const owner=()=>{lease.assertOwned();if(fs.realpathSync.native(lease.directory)!==fs.realpathSync.native(rt))throw new Error("Wrong reset owner");assertIdle()};
  return catalogTransaction(l.configurationFile,async()=>{
    owner();
    if(readResetReceipt(rt)?.reviewHash===expected)return {status:"already-applied",reviewHash:expected};
    const p=await collect(s);
    if(p.result.blockers.length)throw new Error(`Reset blocked: ${p.result.blockers.join(", ")}`);
    if(p.result.reviewHash!==expected)throw new Error("History changed; review again");
    const file=resetReceiptFile(rt),temp=file+"."+randomUUID()+".tmp";
    const fd=fs.openSync(temp,"wx",0o600);
    try{
      try{fs.writeFileSync(fd,JSON.stringify(p.receipt));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
      p.current();owner();fs.renameSync(temp,file);
      if(process.platform!=="win32"){const dir=fs.openSync(path.dirname(file),"r");try{fs.fsyncSync(dir)}finally{fs.closeSync(dir)}}
    }finally{try{fs.unlinkSync(temp)}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e}}
    return {status:"applied",reviewHash:expected,archived:p.result.newlySelected};
  });
}
