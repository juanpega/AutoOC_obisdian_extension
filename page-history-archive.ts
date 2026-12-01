import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import type {ExecutionLease} from "./execution-lease";
import {validArchiveDecision,type ArchiveDecision} from "./page-archive-contract";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {catalogTransaction} from "./catalog-transaction";
import {reviewPageHistory,validPageHistoryReviewRequest} from "./page-history-review";
import {assertNoPageHistoryRotation} from "./page-history-barrier";
import {queuedPageReceipt,readPageCreationRecords,inspectPageCreation,type createPageCreationService} from "./page-creation";
import {withStandaloneArchiveOwner} from "./standalone-pages";
import {gitIn,assertPageDirectoryAvailable,WORKTREE_FOLDER} from "./work-pages";
import {acquireArchivePagePermit,type ArchivePagePermit} from "./page-archive-permit";

interface ArchiveOwner {
  observationProof?:string;
  lease:ExecutionLease;installationDirectory?:string;settings?:any;
  reserve:()=>{assertCurrent:()=>void;release:()=>void};
  pages:ReturnType<typeof createPageCreationService>;
  install?:(permit:ArchivePagePermit)=>void;
}

/** Internal handoff, not public apply/recovery authority. The caller must retain
 * its observation/catalog transaction until adoption, then release only those
 * two reservations before flushing. Persistent claims and the lease stay held. */
export async function prepareArchivePageContinuation(vault:string,owner:ArchiveOwner,sourceId:string,
  planHash:string,reviewHash:string,current:()=>void) {
  need(owner.install,"This owner does not support scoped archive continuation");
  current();owner.lease.assertOwned();
  const grant=await acquireArchivePagePermit(vault,owner.lease,sourceId,planHash,reviewHash,current);
  try{
    const record=readPageCreationRecords(owner.lease.directory).find(r=>r.requestId===grant.permit.requestId);
    need(record&&record.pageId===grant.permit.pageId,"Missing accepted continuation");
    owner.install!(grant.permit);
    await owner.pages.adoptAccepted(record!.request,grant.permit.pageId,current);
    let result:ReturnType<typeof inspectPageCreation>|undefined;
    return {permit:grant.permit,release:grant.release,flush:async()=>{
      // Reusing this handle observes the same native identity. It never submits
      // or re-adopts a final/uncertain receipt, even after response loss.
      assertNoPageHistoryRotation(owner.lease.directory,grant.permit);
      if(result)return inspectPageCreation(owner.lease.directory,grant.permit.requestId);
      await owner.pages.flush();
      assertNoPageHistoryRotation(owner.lease.directory,grant.permit);
      const observed=inspectPageCreation(owner.lease.directory,grant.permit.requestId);
      need(observed.status!=="queued","Release archive observation before native flush");
      result=observed;return observed;
    }};
  }catch(error){grant.release();throw error;}
}

// Narrow foreground implementation; unsupported inventory is an error, never an exclusion.
const need=(condition:unknown,reason:string)=>{if(!condition)throw new Error(reason)};
const sha=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");
const digest=(o:unknown)=>sha(JSON.stringify(o));
const regular=(p:string,max=16*1024*1024)=>{
  const s=fs.lstatSync(p);need(s.isFile()&&s.nlink===1&&s.size<=max&&fs.realpathSync(p)===p,"Unsafe archive input");
  return fs.readFileSync(p);
};
const dir=(p:string)=>{need(fs.realpathSync(p)===p&&fs.lstatSync(p).isDirectory(),"Unsafe archive directory");return p};
const present=(p:string)=>{try{fs.lstatSync(p);return true}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return false;throw e}};
const sync=(p:string)=>{const fd=fs.openSync(p,"r");try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}};
const write=(p:string,b:string|Buffer)=>{fs.writeFileSync(p,b,{flag:"wx",mode:0o600});sync(p);sync(path.dirname(p))};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
type Row=[string,string];
function inventory(rt:string,exceptions:Set<string>){
  const rows:Row[]=[],dirs:string[]=[];let count=0,total=0;
  const walk=(prefix:string)=>{for(const n of fs.readdirSync(dir(path.resolve(rt,prefix))).sort()){
    need(++count<=512,"Archive inventory too large");const rel=prefix+n;if(exceptions.has(rel))continue;
    const p=path.join(rt,rel);if(fs.lstatSync(p).isDirectory()){
      need(!prefix&&(/^(?:timings|page-requests)$/.test(n)||/^cli-[a-f0-9-]{36}$/.test(n)),"Unsupported runtime directory");
      dirs.push(rel);walk(rel+"/");continue;
    }
    need(prefix==="timings/"?/^timing-[a-f0-9-]{36}\.json$/.test(n):prefix==="page-requests/"?/^[a-f0-9]{64}\.json$/.test(n):
      !prefix&&/^(?:[a-f0-9-]{36}(?:\.stop)?\.json|disposition-[a-f0-9-]{36}-\d+\.snapshot|plugin-observation-[a-f0-9-]{36}\.proof)$/.test(n),"Unsupported runtime file");
    const b=regular(p);total+=b.length;need(total<=64*1024*1024,"Archive bytes exceed bound");rows.push([rel,sha(b)]);
  }};walk("");return {rows,dirs};
}
function identity(p:string){const st=fs.statSync(dir(p),{bigint:true});return [p,String(st.dev),String(st.ino)]}
async function gitBinding(repo:string,base:string){
  const git=(...args:string[])=>gitIn(repo,args),common=path.resolve(repo,await git("rev-parse","--git-common-dir"));
  return digest([identity(repo),identity(common),await git("show-ref"),await git("worktree","list","--porcelain","-z"),
    await git("rev-parse","--verify","--end-of-options",base+"^{commit}"),await git("ls-files","--stage","-z"),
    present(repo+"/.gitignore")?sha(regular(repo+"/.gitignore")):null]);
}
export function readArchiveDecision(file:string):ArchiveDecision {
  const bytes=regular(file,48000);
  try{return JSON.parse(bytes.toString());}
  catch{throw new Error("Invalid archive decision JSON");}
}
export async function archivePageHistoryCommand(command:string,vault:string,q:ArchiveDecision,owner?:ArchiveOwner):Promise<any>{
  if((command==="recover-page-archive"||command==="apply-page-archive")&&process.platform==="linux"&&validArchiveDecision(command,q)){
    const loc=resolveInstalledWorkflowLocation(vault,owner?.installationDirectory);
    const {inspectPageHistoryArchive}=await import("./page-history-archive-inspection");
    const seen=await inspectPageHistoryArchive(vault,q.requestId,loc.installationDirectory);
    // Explicit recovery can continue the verified retirement prefix only while
    // the same owner holds the lease and no native submission exists.
    const pending=(s:typeof seen)=>s.archiveIntegrity==="verified"&&
      (s.stage==="retiring"||s.stage==="retired")&&!s.continuation&&s.planHash===q.planHash&&s.reviewHash===q.reviewHash;
    const recovering=command==="recover-page-archive"&&!!owner&&pending(seen);
    if((recovering||command==="apply-page-archive"&&seen.status==="no-archive")&&
      readPageCreationRecords(loc.runtimeDirectory).some(r=>r.requestId===q.requestId&&r.stage==="blocked")){
      const apply=async(held:ArchiveOwner)=>{
        const initial=await inspectPageHistoryArchive(loc.vault,q.requestId,loc.installationDirectory);
        if(recovering){
          held.lease.assertOwned();
          const archive=path.join(loc.installationDirectory,"page-history-archive-"+sha(q.requestId));
          need(pending(initial)&&regular(path.join(archive,"owner"),4096).equals(
            regular(path.join(loc.runtimeDirectory,"execution.lock","owner.json"),4096)),"Recovery requires the exact retained owner");
        }else need(initial.status==="no-archive","Archive changed before fresh apply; inspect the retained operation");
        const receipt=await runArchivePageHistoryTransaction(command,loc.vault,q,held);
        if(!receipt.created)return receipt;
        return archivePageHistoryCommand("recover-page-archive",loc.vault,q,held);
      };
      return owner?apply(owner):withStandaloneArchiveOwner(loc.vault,(lease,pages,reserve,install)=>
        apply({lease,pages,reserve,install,installationDirectory:loc.installationDirectory}),loc.installationDirectory);
    }
    if(seen.stage==="registration-observed"||seen.stage==="finalized"){
      need(seen.archiveIntegrity==="verified"&&seen.reviewHash===q.reviewHash&&seen.planHash===q.planHash,"Archive decision changed");
      const completed=seen.stage==="finalized",ar=path.join(loc.installationDirectory,
        (completed?"completed-page-history-":"page-history-archive-")+sha(q.requestId));
      const plan=JSON.parse(regular(path.join(ar,"plan"),256*1024).toString());
      need(digest(plan)===q.planHash&&same(plan.sel,{requestId:q.requestId,selectedRunIds:[...q.selectedRunIds].sort()}),"Archive selection changed");
      const {sealArchiveReturn,finishArchiveReturn,inspectCompletedReturn}=await import("./page-archive-finalize");
      if(!completed){
        if(!owner)return withStandaloneArchiveOwner(loc.vault,(lease,pages,reserve,install)=>
          archivePageHistoryCommand(command,loc.vault,q,{lease,pages,reserve,install,installationDirectory:loc.installationDirectory}),loc.installationDirectory);
        const obs=owner.reserve(),retained={lease:owner.lease,installationDirectory:loc.installationDirectory,assertCurrent:obs.assertCurrent};
        try{await catalogTransaction(loc.configurationFile,async()=>{
          const seal=await sealArchiveReturn(loc.vault,q.requestId,q.planHash!,retained);
          await finishArchiveReturn(loc.vault,q.requestId,seal.sealHash,retained);
        })}finally{obs.release()}
      }
      const result=inspectCompletedReturn(loc.vault,q.requestId,loc.installationDirectory);
      need(result.planHash===q.planHash&&result.reviewHash===q.reviewHash,"Archive completion changed");
      return {...result,created:true};
    }
  }
  // Native receipt acceptance now retains this owner's service and both durable
  // claims. Dispatch/registration and legitimate-owner restart still need their
  // own scoped authority; accepting a queued receipt is not a created Page.
  if(command==="apply-page-archive"||command==="recover-page-archive"){
    throw Object.assign(new Error("Page history archive application is unavailable: scoped continuation and restart recovery are not verified; preserve originals and use read-only inspection"),{
      code:"PAGE_HISTORY_ARCHIVE_UNAVAILABLE",
    });
  }
  return runArchivePageHistoryTransaction(command,vault,q,owner);
}

/** Internal transaction implementation. Not exported by the shared runtime or
 * advertised as an available apply API: restart/finalization remain gated above. */
export async function runArchivePageHistoryTransaction(command:string,vault:string,q:ArchiveDecision,owner?:ArchiveOwner):Promise<any>{
  need(process.platform==="linux","Archive is only validated on Linux");
  const planning=command==="plan-page-archive",recovery=command==="recover-page-archive";
  need(validArchiveDecision(command,q),"Invalid archive decision");
  const sel={requestId:q.requestId,selectedRunIds:q.selectedRunIds};
  need(validPageHistoryReviewRequest(sel)&&/^[a-f0-9]{64}$/.test(q.reviewHash)&&
    (planning||/^[a-f0-9]{64}$/.test(q.planHash||""))&&Object.keys(q).length===(planning?3:4),"Invalid archive decision");
  sel.selectedRunIds=[...sel.selectedRunIds].sort();
  const loc=resolveInstalledWorkflowLocation(vault,owner?.installationDirectory),rt=loc.runtimeDirectory,bar=rt+"/page-history-rotation",
    ar=loc.installationDirectory+"/page-history-archive-"+sha(q.requestId),sourceFile="page-requests/"+sha(q.requestId)+".json",
    successor="continue-"+sha(q.requestId),target=rt+"/page-requests/"+sha(successor)+".json";
  if(!owner)return withStandaloneArchiveOwner(loc.vault,(lease,pages,reserve,install)=>
    runArchivePageHistoryTransaction(command,loc.vault,q,{lease,pages,reserve,install,installationDirectory:loc.installationDirectory}),
    loc.installationDirectory);
  if(!planning)need(owner.install,"This owner does not support scoped archive continuation");
  const lease=owner.lease;
  need(lease.directory===rt,"Archive owner location mismatch");
  const ignored=()=>new Set(["execution.lock",...(owner?["cli-"+lease.token]:[])]);
  let answer:any,dispatch:Awaited<ReturnType<typeof prepareArchivePageContinuation>>|undefined;
  try{
    const obs=owner.reserve();const check=()=>{lease.assertOwned();obs.assertCurrent()};
    try{await catalogTransaction(loc.configurationFile,async()=>{
      check();const locIdentity=[loc.vault,loc.installationDirectory,rt].map(identity);
      const original=readPageCreationRecords(rt).find(r=>r.requestId===q.requestId);
      need(original&&original.stage==="blocked"&&original.request.mode==="create"&&!original.request.launch,"Unsupported source receipt");
      const repo=original!.request.repository!,base=original!.request.base!,request={...original!.request,requestId:successor};
      const stablePage=q.reviewHash.slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");
      const checkSuccessor=()=>{
        const settings=JSON.parse(regular(loc.configurationFile).toString());
        const pages=[...(settings.workPages||[]),...(settings.deletedWorkPages||[]).map((r:any)=>r.page)];
        const destination=path.join(repo,WORKTREE_FOLDER,stablePage);
        need(!pages.some(p=>p.id===stablePage)&&!readPageCreationRecords(rt).some(r=>r.pageId===stablePage||r.requestId===successor)&&
          !present(destination),"Successor identity or worktree already reserved");
        assertPageDirectoryAvailable({...settings,workPages:pages},destination);
      };
      let plan:any,record:any;
      const preparatory=present(ar)&&!present(bar)&&!present(target);
      if(!present(ar)||preparatory){
        need(!recovery||preparatory,"No retained archive to recover");
        if(preparatory){
          need(recovery,"Preparation pending: explicit recovery required");
          dir(ar);need(fs.readdirSync(ar).every(n=>["plan","bytes","owner","queued"].includes(n)),"Unexpected preparation evidence");
        }
        assertNoPageHistoryRotation(rt);
        const recheck=async()=>{
          const live=await reviewPageHistory({vault:loc.vault,installationDirectory:loc.installationDirectory,settings:owner?.settings||JSON.parse(regular(loc.configurationFile).toString()),ownerToken:lease.token,assertCurrent:check},sel);
          if(live.status!=="reviewed"||live.reviewHash!==q.reviewHash)throw new Error("Stale or blocked native review");
          return live;
        };
        const live=await recheck();checkSuccessor();const inv=inventory(rt,ignored()),closure=new Set(live.closureRunIds);
        const retire=inv.rows.filter(([n])=>(n===`plugin-observation-${lease.token}.proof`&&owner?.observationProof===path.join(rt,n))||[...closure].some(id=>n===id+".json"||n===id+".stop.json"||
          n.startsWith("disposition-"+id+"-")||n.startsWith("timings/")&&JSON.parse(regular(rt+"/"+n).toString()).runId===id)).map(([n])=>n);
        need(retire.length>0&&!present(target),"Continuation already exists or no reviewed history");
        plan={v:1,sel,reviewHash:q.reviewHash,locIdentity,catalog:sha(regular(loc.configurationFile)),git:await gitBinding(repo,base),...inv,retire,sourceFile,successor,stablePage};
        const planHash=digest(plan);await recheck();check();
        if(planning){answer={status:"planned",requestId:q.requestId,reviewHash:q.reviewHash,planHash,closureRuns:closure.size,files:inv.rows.length,unknownEffectsPreserved:true};return}
        need(q.planHash===planHash,"Stale archive plan");
        if(!preparatory){fs.mkdirSync(ar,{mode:0o700});sync(loc.installationDirectory)}
        const ensure=(p:string,b:string|Buffer)=>{if(present(p))need(regular(p).equals(Buffer.from(b)),"Preparation evidence mismatch");else write(p,b)};
        ensure(ar+"/plan",JSON.stringify(plan));
        if(!present(ar+"/bytes")){fs.mkdirSync(ar+"/bytes",{mode:0o700});sync(ar)}
        dir(ar+"/bytes");need(fs.readdirSync(ar+"/bytes").every(h=>inv.rows.some(([,v])=>v===h)&&sha(regular(ar+"/bytes/"+h))===h),"Preparation preimage mismatch");
        for(const [n,h] of inv.rows){check();const b=regular(rt+"/"+n);need(sha(b)===h,"Source changed before archive");const p=ar+"/bytes/"+h;
          if(!present(p))write(p,b);need(sha(regular(p))===h,"Archived bytes changed")}
        record=present(ar+"/queued")?JSON.parse(regular(ar+"/queued").toString()):queuedPageReceipt(request,lease.token,[],stablePage);
        ensure(ar+"/owner",regular(rt+"/execution.lock/owner.json"));
        const expected=queuedPageReceipt(request,lease.token,[],stablePage);expected.createdAt=record.createdAt;
        need(same(expected,record),"Preparation receipt mismatch");
        ensure(ar+"/queued",JSON.stringify(record));
        // Publication of the guard precedes any operational retirement.
        await recheck();checkSuccessor();check();write(bar,regular(ar+"/queued"));
      }else{
        need(!planning,"Archive already initiated");dir(ar);plan=JSON.parse(regular(ar+"/plan").toString());
        need(q.planHash===digest(plan)&&q.reviewHash===plan.reviewHash&&same(plan.sel,sel)&&same(plan.locIdentity,locIdentity),"Archive identity mismatch");
        record=JSON.parse(regular(ar+"/queued").toString());
      }
      need(record.pageId===stablePage&&record.requestId===successor&&same(record.request,JSON.parse(JSON.stringify(queuedPageReceipt(request,record.owner,[],stablePage).request)))&&
        record.stage==="queued"&&same(record.waitForRuns,[])&&same(Object.keys(record).sort(),Object.keys(queuedPageReceipt(request,record.owner,[],stablePage)).sort())&&
        record.requestHash===queuedPageReceipt(request,record.owner,[],stablePage).requestHash,"Invalid archived continuation");
      dir(ar+"/bytes");for(const [,h] of plan.rows)need(sha(regular(ar+"/bytes/"+h))===h,"Archive integrity mismatch");
      need(sha(regular(rt+"/"+sourceFile))===new Map<string,string>(plan.rows).get(sourceFile),"Original receipt changed");
      if(!present(bar)){
        const existing=readPageCreationRecords(rt).find(r=>r.requestId===successor);
        need(existing&&existing.pageId===stablePage&&existing.requestHash===record.requestHash,"Incomplete archive: preserve evidence");
        // A missing dispatch acknowledgement never authorizes submit or replay.
        // Even a queued receipt is only observed here, not executable authority.
        answer=inspectPageCreation(rt,successor);return;
      }
      need(same(regular(bar).toString(),regular(ar+"/queued").toString()),"Barrier identity mismatch");
      const exceptions=ignored();exceptions.add("page-history-rotation");
      if(record.owner!==lease.token){
        need(recovery,"Pending archive; explicit recover-page-archive required");
        const old="abandoned-lease-"+record.owner;
        // A cooperative stop releases its lease; a real crash leaves official recovery evidence.
        if(present(rt+"/"+old)){dir(rt+"/"+old);need(same(fs.readdirSync(rt+"/"+old),["owner.json"])&&
          sha(regular(rt+"/"+old+"/owner.json"))===sha(regular(ar+"/owner")),"Recovered owner changed");exceptions.add(old)}
      }
      need(sha(regular(loc.configurationFile))===plan.catalog&&await gitBinding(repo,base)===plan.git,"Git or catalog changed");
      const inv=inventory(rt,exceptions),actual=new Map(inv.rows);
      need(same(inv.dirs,plan.dirs)&&inv.rows.every(([n,h])=>plan.rows.some(([name,v]:Row)=>name===n&&v===h)),"Changed operational inventory");
      const todo=plan.retire as string[],absent=todo.filter(n=>!actual.has(n));
      need(same(absent,todo.slice(0,absent.length))&&plan.rows.every(([n]:Row)=>actual.has(n)||absent.includes(n)),"Unexplained missing history");
      checkSuccessor();
      const hashes=new Map<string,string>(plan.rows);let unmarked=false;
      for(const [i,n] of todo.entries()){
        const step=ar+"/step-"+i;if(!present(step)){need(actual.has(n),"Missing pre-effect intent");unmarked=true;continue}
        need(!unmarked&&regular(step).toString()===digest([q.planHash,i,n,hashes.get(n)]),"Invalid retirement prefix");
      }
      for(let i=0;i<todo.length;i++){check();const n=todo[i],p=rt+"/"+n,h=new Map<string,string>(plan.rows).get(n)!,
        step=ar+"/step-"+i,key=digest([q.planHash,i,n,h]);
        if(present(step))need(regular(step).toString()===key,"Invalid retirement intent");else{
          need(actual.has(n),"Missing pre-effect intent");write(step,key)}
        if(!actual.has(n))continue;
        need(sha(regular(p))===h&&sha(regular(ar+"/bytes/"+h))===h,"Preimage changed");check();fs.unlinkSync(p);sync(path.dirname(p));
      }
      check();need(!present(target)&&sha(regular(loc.configurationFile))===plan.catalog&&await gitBinding(repo,base)===plan.git,"Changed handoff dependencies");
      const final=inventory(rt,exceptions);need(same(final.dirs,plan.dirs)&&same(final.rows,plan.rows.filter(([n]:Row)=>!todo.includes(n))),"Final inventory changed");
      checkSuccessor();check();dir(path.dirname(target));need(!present(target),"Continuation collision");
      const ack=await owner.pages.acceptArchiveReservation(q.requestId,request,stablePage,sha(regular(bar)),check);
      need(ack.status==="queued"&&!ack.created&&ack.pageId===stablePage&&ack.requestId===successor,"Invalid native reservation receipt");
      exceptions.add("page-requests/"+sha(successor)+".json");
      need(await gitBinding(repo,base)===plan.git&&sha(regular(loc.configurationFile))===plan.catalog&&
        same(inventory(rt,exceptions),final),"Dependencies changed during durable acceptance");
      check();
      need(same(readPageCreationRecords(rt).find(r=>r.requestId===successor),record)&&
        same(inspectPageCreation(rt,successor),ack),"Native acceptance changed");
      // Install/adopt under the retained observation and catalog transaction.
      // Never flush here: native registration uses that same catalog transaction.
      dispatch=await prepareArchivePageContinuation(loc.vault,owner!,q.requestId,q.planHash!,q.reviewHash,check);
      check();answer=ack;
    })}finally{obs.release()}
   if(dispatch)answer=await dispatch.flush();
   need(answer,"Unresolved history archive");
   return answer;
  }finally{dispatch?.release()}
}
