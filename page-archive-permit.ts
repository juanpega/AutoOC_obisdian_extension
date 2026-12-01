import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import type {ExecutionLease} from "./execution-lease";
import {WORKTREE_FOLDER} from "./work-pages";

/** Internal, revocable authority for one already accepted receipt. Never a CLI flag. */
export interface ArchivePagePermit {
  readonly runtime:string; readonly sibling:string; readonly requestId:string; readonly pageId:string;
  readonly repository:string; readonly directory:string; readonly branch:string;
}
const permits=new WeakMap<object,{check:()=>void;registration:(file:string,previous:any,next:any)=>void}>();
const sha=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");
const fail=():never=>{throw new Error("Scoped continuation evidence changed");};
const stamp=(file:string)=>{
  const stat=fs.lstatSync(file,{bigint:true});
  if(stat.isSymbolicLink()||fs.realpathSync(file)!==file||
      !stat.isDirectory()&&(!stat.isFile()||stat.nlink!==BigInt(1)))fail();
  return [stat.dev,stat.ino,stat.mode,stat.nlink,stat.size,stat.mtimeNs,stat.ctimeNs].join(":");
};
function read(file:string,max=200000):Buffer {
  const before=stamp(file),stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>max)fail();
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
    const opened=fs.fstatSync(fd,{bigint:true});
    if([opened.dev,opened.ino,opened.mode,opened.nlink,opened.size,opened.mtimeNs,opened.ctimeNs].join(":")!==before)fail();
    const bytes=fs.readFileSync(fd);
    if(bytes.length!==stat.size||stamp(file)!==before)fail();
    return bytes;
  }finally{fs.closeSync(fd);}
}
function names(directory:string):string[] {
  const before=stamp(directory),handle=fs.opendirSync(directory),result:string[]=[];
  try{
    for(let entry=handle.readSync();entry;entry=handle.readSync()){
      if(result.length>=520)fail();result.push(entry.name);
    }
  }finally{handle.closeSync();}
  if(stamp(directory)!==before)fail();
  return result.sort();
}
export async function acquireArchivePagePermit(vault:string,lease:ExecutionLease,sourceId:string,
  planHash:string,reviewHash:string,current:()=>void) {
  current();lease.assertOwned();
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(sourceId)||
      !/^[a-f0-9]{64}$/.test(planHash)||!/^[a-f0-9]{64}$/.test(reviewHash))fail();
  const runtime=lease.directory,pkg=path.dirname(runtime),sibling="page-history-archive-"+sha(sourceId);
  const archive=path.join(pkg,sibling),marker=path.join(runtime,"page-history-rotation");
  // Pin all evidence before the asynchronous integrity observer and keep the
  // marker throughout Git/registration. Ordinary producers never borrow this grant.
  const files=[archive,...names(archive).map(n=>path.join(archive,n)),
    ...names(path.join(archive,"bytes")).map(n=>path.join(archive,"bytes",n)),
    path.join(runtime,"page-requests",sha(sourceId)+".json"),marker];
  const stamps=files.map(stamp);
  const catalogFile=path.join(pkg,"data.json"),catalogStamp=stamp(catalogFile);
  const catalogBytes=read(catalogFile,16*1024*1024),catalog=JSON.parse(catalogBytes.toString("utf8"));
  const {inspectPageHistoryArchive}=await import("./page-history-archive-inspection");
  const seen=await inspectPageHistoryArchive(vault,sourceId,pkg);current();lease.assertOwned();
  if(seen.status!=="observed"||seen.stage!=="reservation-observed"||
      seen.planHash!==planHash||seen.reviewHash!==reviewHash||seen.continuation?.status!=="queued"||
      seen.continuation.recordedCreated)fail();
  const plan=JSON.parse(read(path.join(archive,"plan"),256*1024).toString("utf8"));
  if(sha(catalogBytes)!==plan.catalog||stamp(catalogFile)!==catalogStamp)fail();
  const queuedText=read(path.join(archive,"queued")).toString("utf8"),queued=JSON.parse(queuedText);
  if(queued.owner!==lease.token||read(marker).toString("utf8")!==queuedText)fail();
  const {requestId,pageId}=seen.continuation!,target=path.join(runtime,"page-requests",sha(requestId)+".json");
  const repository=fs.realpathSync(queued.request.repository),directory=path.join(repository,WORKTREE_FOLDER,pageId);
  const params=JSON.stringify(queued.request),permit=Object.freeze({runtime,sibling,requestId,pageId,
    repository,directory,branch:queued.request.branch as string});
  let publishedCatalog:{hash:string;page:string;stamp?:string}|undefined;
  const check=()=>{
    lease.assertOwned();
    if(files.some((file,i)=>stamp(file)!==stamps[i]))fail();
    const record=JSON.parse(read(target).toString("utf8"));
    if(record.requestId!==requestId||record.pageId!==pageId||record.requestHash!==queued.requestHash||
        JSON.stringify(record.request)!==params||record.owner!==lease.token||record.request.launch||
        !Array.isArray(record.waitForRuns)||record.waitForRuns.length||
        !["queued","preparing","environment","created","blocked","needs-review"].includes(record.stage))fail();
    const intent=record.preparedEnvironment,page=record.page,request=queued.request;
    if(intent&&(intent.kind!=="worktree"||intent.directory!==directory||intent.repository!==repository||
        intent.branch!==permit.branch||!/^[a-f0-9]{40,64}$/.test(intent.baseCommit)))fail();
    if(["preparing","environment","created"].includes(record.stage)&&!intent)fail();
    if(["environment","created"].includes(record.stage)&&!page)fail();
    if(page){
      if(!intent||page.id!==pageId||page.kind!=="worktree"||page.directory!==directory||page.repository!==repository||
          page.branch!==permit.branch||page.baseCommit!==intent.baseCommit||page.name!==request.name||
          page.objective!==request.objective||page.requirementId!==request.requirementId||
          !Array.isArray(page.workflowIds)||page.workflowIds.length||!Array.isArray(page.taskIds)||page.taskIds.length||
          Object.keys(page).some(key=>!["id","name","objective","kind","directory","repository","branch","baseCommit",
            "workflowIds","taskIds","requirementId","requirementFile"].includes(key)))fail();
      if(page.requirementFile&&(request.requirementText===undefined||
          page.requirementFile.path!==".autooc/requirement.md"||page.requirementFile.sha256!==sha(request.requirementText)))fail();
    }
    const now=stamp(catalogFile);
    if(now!==catalogStamp){
      // Only this grant's immutable, exact native Page append may replace the
      // reviewed bytes. An idle catalog with edited definitions is still stale.
      const approved=publishedCatalog;
      if(!approved)return fail();
      if(JSON.stringify(page)!==approved.page)fail();
      if(now!==approved.stamp){
        if(sha(read(catalogFile,16*1024*1024))!==approved.hash)fail();
        approved.stamp=now;
      }
    }
  };
  const registration=(file:string,previous:any,next:any)=>{
    check();
    if(file!==catalogFile||!previous||!next||JSON.stringify(previous)!==JSON.stringify(catalog))fail();
    const record=JSON.parse(read(target).toString("utf8")),pages=previous.workPages||[],page=next.workPages?.[pages.length];
    if(record.stage!=="environment"||record.registered||!record.page||!page||
        page.id!==pageId||pages.some((p:any)=>p.id===pageId)||JSON.stringify(page)!==JSON.stringify(record.page)||
        JSON.stringify({...previous,workPages:[...pages,page]})!==JSON.stringify(next))fail();
    const approved={hash:sha(JSON.stringify(next,null,2)),page:JSON.stringify(page)};
    if(publishedCatalog&&(publishedCatalog.hash!==approved.hash||publishedCatalog.page!==approved.page))fail();
    publishedCatalog??=approved;
  };
  check();permits.set(permit,{check,registration});
  return {permit,release:()=>{permits.delete(permit);}};
}
export function verifyArchivePagePermit(runtime:string,permit:ArchivePagePermit):void {
  const state=permits.get(permit);
  if(!state||runtime!==permit.runtime)fail();
  state!.check();
}
export function assertArchivePageRegistration(permit:ArchivePagePermit,file:string,previous:unknown,next:unknown):void {
  const state=permits.get(permit);if(!state)fail();
  state!.registration(file,previous,next);
}
