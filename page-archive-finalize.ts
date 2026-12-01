import * as fs from "fs";
import * as path from "path";
import {createHash,randomUUID} from "crypto";
import {isDeepStrictEqual as same} from "util";
import {acquireExecutionLease,type ExecutionLease} from "./execution-lease";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {readPageCreationRecords} from "./page-creation";
import {gitIn,verifyWorkPageEnvironment,validateWorkPages,WORKTREE_FOLDER,WORKTREE_IGNORE} from "./work-pages";

const hash=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const ok=(b:unknown)=>{if(!b)throw new Error("Archive completion proof inconsistent; preserve both claims and inspect")};
const exists=(p:string)=>{try{fs.lstatSync(p);return true}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return false;throw e}};
function stamp(p:string,dir=false){
  const s=fs.lstatSync(p,{bigint:true});ok(fs.realpathSync(p)===p&&(dir?s.isDirectory():s.isFile()&&s.nlink===BigInt(1)));
  return [s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(":");
}
const sync=(p:string)=>{const fd=fs.openSync(p,"r");try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}};
function names(p:string){
  const s=stamp(p,true),a:string[]=[],d=fs.opendirSync(p);
  try{for(let e=d.readSync();e;e=d.readSync()){ok(a.length<1024);a.push(e.name)}}finally{d.closeSync()}
  ok(stamp(p,true)===s);return a.sort();
}
function read(p:string,max=200000){
  const s=stamp(p);ok(fs.statSync(p).size<=max);const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{const t=fs.fstatSync(fd,{bigint:true});ok([t.dev,t.ino,t.mode,t.nlink,t.size,t.mtimeNs,t.ctimeNs].join(":")===s);
    const b=fs.readFileSync(fd);ok(b.length===Number(t.size)&&stamp(p)===s);return b}finally{fs.closeSync(fd)}
}
function paths(vault:string,id:string,pkg?:string){
  ok(process.platform==="linux"&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(id));
  const l=resolveInstalledWorkflowLocation(vault,pkg),rt=l.runtimeDirectory,key=hash(id);
  return {...l,id,key,active:l.installationDirectory+"/page-history-archive-"+key,
    done:l.installationDirectory+"/completed-page-history-"+key,marker:rt+"/page-history-rotation"};
}
type Location=ReturnType<typeof paths>;
const sealName="/return-intent.json",markerName="/retained-rotation";
function tree(ar:string){
  const rows:string[][]=[],pinned:[string,string,boolean][]=[];let total=0;
  const walk=(relative:string)=>{
    const d=ar+relative;pinned.push([d,stamp(d,true),true]);
    for(const n of names(d)){
      const rel=relative+"/"+n,f=ar+rel;
      if(rel===sealName||rel===markerName)continue;
      if(rel==="/bytes"){walk(rel);continue}
      const s=stamp(f);const b=read(f,16*1024*1024);total+=b.length;ok(total<=96*1024*1024);
      const digest=hash(b);if(relative==="/bytes")ok(n===digest);
      rows.push([rel,digest]);pinned.push([f,s,false]);
    }
  };walk("");
  return {digest:hash(JSON.stringify(rows)),check:()=>{for(const [f,s,d] of pinned)ok(stamp(f,d)===s)}};
}
function onlyClaim(l:Location){
  ok(same(names(l.installationDirectory).filter(n=>n.startsWith("page-history-archive-")),[path.basename(l.active)]));
}
function operational(l:Location,plan:any,target:string,ownerToken?:string){
  const rt=l.runtimeDirectory,left=new Map<string,string>(plan.rows),dirs=new Set<string>(plan.dirs),pins:[string,string,boolean][]=[];
  for(const n of plan.retire)ok(left.delete(n));
  left.set(path.relative(rt,target),hash(read(target)));
  let count=0,total=0,checkMailbox:(()=>void)|undefined;
  const walk=(prefix:string)=>{
    const root=path.resolve(rt,prefix);pins.push([root,stamp(root,true),true]);
    for(const n of names(root)){
      ok(++count<=1024);const rel=prefix+n,f=path.join(rt,rel);
      if(!prefix&&(n==="execution.lock"||n==="page-history-rotation"))continue; // exact lease and marker are checked separately
      if(!prefix&&ownerToken&&n==="cli-"+ownerToken){
        // The serialized owner atomically replaces "host" for each heartbeat.
        // Pin the mailbox identity and descriptor capabilities, not heartbeat timestamps.
        const identify=()=>{
          const dir=fs.lstatSync(f,{bigint:true});
          ok(dir.isDirectory()&&fs.realpathSync(f)===f);
          const fd=fs.openSync(f+"/host",fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
          let descriptor;
          try{const s=fs.fstatSync(fd);ok(s.isFile()&&s.nlink<=1&&s.size>0&&s.size<=8192);
            descriptor=JSON.parse(fs.readFileSync(fd,"utf8"));
          }finally{fs.closeSync(fd)}
          const {heartbeatAt,...host}=descriptor;
          ok(host.owner===ownerToken&&host.pid===process.pid&&host.protocol===1&&host.pageHistoryArchive===1&&Number.isFinite(heartbeatAt));
          return [String(dir.dev),String(dir.ino),host];
        };
        const initial=identify();checkMailbox=()=>ok(same(initial,identify()));continue;
      }
      if(!prefix&&/^abandoned-lease-[a-f0-9-]{36}$/.test(n)){
        ok(same(names(f),["owner.json"]));const owner=JSON.parse(read(f+"/owner.json",4096).toString());
        ok(owner.schemaVersion===1&&n==="abandoned-lease-"+owner.token&&Number.isSafeInteger(owner.pid)&&owner.pid>0&&Number.isFinite(Date.parse(owner.createdAt)));
        pins.push([f,stamp(f,true),true],[f+"/owner.json",stamp(f+"/owner.json"),false]);continue;
      }
      if(dirs.delete(rel)){walk(rel+"/");continue}
      const expected=left.get(rel);ok(expected);const s=stamp(f),b=read(f,16*1024*1024);
      total+=b.length;ok(total<=64*1024*1024+200000&&hash(b)===expected);left.delete(rel);pins.push([f,s,false]);
    }
  };walk("");ok(!left.size&&!dirs.size);
  return ()=>{checkMailbox?.();for(const [f,s,dir] of pins)ok(stamp(f,dir)===s)};
}
async function prove(l:Location,ar:string,marker:string,current:()=>void,ownerToken?:string){
  current();onlyClaim(l);
  const history=tree(ar),plan=JSON.parse(read(ar+"/plan",256*1024).toString()),qb=read(ar+"/queued"),q=JSON.parse(qb.toString());
  ok(read(marker).equals(qb)&&plan.sel.requestId===l.id&&plan.successor===q.requestId&&plan.stablePage===q.pageId&&!q.request.launch);
  const src=l.runtimeDirectory+"/"+planSource(l),dst=l.runtimeDirectory+"/page-requests/"+hash(q.requestId)+".json";
  const inventoryCheck=operational(l,plan,dst,ownerToken);
  const files=[src,dst,l.configurationFile,marker],stamps=files.map(f=>stamp(f));
  const records=readPageCreationRecords(l.runtimeDirectory),r=records.find(x=>x.requestId===q.requestId);
  if(!r?.page||!r.preparedEnvironment)throw new Error("Missing registered native continuation");
  const p=r.page,repo=q.request.repository,expectedDir=path.join(repo,WORKTREE_FOLDER,q.pageId);
  ok(r.stage==="created"&&r.registered===true&&same(r,{...q,stage:"created",preparedEnvironment:r.preparedEnvironment,page:p,registered:true})&&
     r.pageId===p.id&&p.kind==="worktree"&&p.repository===repo&&p.directory===expectedDir&&p.branch===q.request.branch&&
     same(r.preparedEnvironment,{kind:"worktree",directory:expectedDir,repository:repo,branch:p.branch,baseCommit:p.baseCommit}));
  const source=records.find(x=>x.requestId===l.id);ok(source?.stage==="blocked"&&source.registered!==true&&source.pageId!==p.id);
  const catalog=JSON.parse(read(l.configurationFile,16*1024*1024).toString());validateWorkPages(catalog);
  ok(same(catalog.workPages.filter((row:any)=>row.id===p.id||row.directory===p.directory||
    row.repository===repo&&row.branch===p.branch),[p]));
  ok(q.request.requirementText===undefined?!p.requirementFile:same(p.requirementFile,{path:".autooc/requirement.md",sha256:hash(q.request.requirementText)}));
  // Cold proof of the exact native append, not merely "one matching Page".
  ok(same(catalog.workPages[catalog.workPages.length-1],p));
  const prior={...catalog,workPages:catalog.workPages.slice(0,-1)},previous=[prior];
  if(!prior.workPages.length){const omitted={...prior};delete omitted.workPages;previous.push(omitted)}
  ok(previous.some(c=>[JSON.stringify(c),JSON.stringify(c,null,2)].some(text=>[text,text+"\n"].some(b=>hash(b)===plan.catalog))));
  const common=path.resolve(repo,await gitIn(repo,["rev-parse","--git-common-dir"]));
  const admin=await gitIn(expectedDir,["rev-parse","--absolute-git-dir"]);
  const tracked=[expectedDir+"/.git",admin+"/HEAD",admin+"/gitdir",admin+"/commondir",admin+"/locked",
    common+"/refs/heads/"+p.branch,common+"/packed-refs",repo+"/.gitignore",common+"/index",...(p.requirementFile?[expectedDir+"/.autooc/requirement.md"]:[])];
  const signature=(f:string)=>exists(f)?stamp(f):null,gitStamps=tracked.map(signature);
  const checkOtherWriters=()=>{ok(!exists(l.configurationFile+".write-lock")&&!exists(path.join(l.runtimeDirectory,"lease-recovery.lock"))&&
    !exists(path.join(l.runtimeDirectory,"update-pending.json"))&&!exists(common+"/refs/heads/"+p.branch+".lock"))};
  checkOtherWriters();await verifyWorkPageEnvironment(p);current();
  const rows=(await gitIn(repo,["worktree","list","--porcelain","-z"])).split("\0\0").map(b=>b.split("\0"));
  const linked=rows.filter(b=>b.includes("worktree "+expectedDir)||b.includes("branch refs/heads/"+p.branch));
  ok(linked.length===1&&linked[0].includes("worktree "+expectedDir)&&linked[0].includes("branch refs/heads/"+p.branch)&&
    linked[0].includes("HEAD "+p.baseCommit)&&!linked[0].some(s=>/^(?:locked|prunable)(?: |$)/.test(s))&&
    await gitIn(repo,["rev-parse","--verify","--end-of-options",q.request.base+"^{commit}"])===p.baseCommit&&
    await gitIn(expectedDir,["rev-parse","HEAD"])===p.baseCommit);
  const physical=(d:string)=>{stamp(d,true);const s=fs.statSync(d,{bigint:true});return [d,String(s.dev),String(s.ino)]};
  // Reconstruct the reviewed Git binding by subtracting exactly the single new
  // worktree/ref. Accept only a byte-hash match with the public plan's preimage.
  const refs=(await gitIn(repo,["show-ref"])).split("\n"),newRef=p.baseCommit+" refs/heads/"+p.branch;
  ok(refs.filter(line=>line===newRef).length===1);
  const preGit=[physical(repo),physical(common),refs.filter(line=>line!==newRef).join("\n"),
    rows.filter(b=>b!==linked[0]).map(b=>b.join("\0")).join("\0\0"),p.baseCommit,await gitIn(repo,["ls-files","--stage","-z"])];
  const ign=repo+"/.gitignore",candidates:(string|null)[]=[];
  if(exists(ign)){
    const b=read(ign);candidates.push(hash(b));
    for(const nl of ["\n","\r\n"]){
      const suffix=Buffer.from(WORKTREE_IGNORE+nl);
      if(b.length>=suffix.length&&b.subarray(b.length-suffix.length).equals(suffix)){
        const pre=b.subarray(0,b.length-suffix.length);candidates.push(hash(pre));
        if(!pre.length)candidates.push(null);
        else if(pre.subarray(-nl.length).equals(Buffer.from(nl)))candidates.push(hash(pre.subarray(0,pre.length-nl.length)));
      }
    }
  }else candidates.push(null);
  ok(candidates.some(ig=>hash(JSON.stringify([...preGit,ig]))===plan.git));
  const proof={schemaVersion:1,sourceId:l.id,requestId:q.requestId,pageId:p.id,reviewHash:plan.reviewHash,planHash:hash(JSON.stringify(plan)),
    historyHash:history.digest,markerHash:hash(qb),receiptHash:hash(read(dst)),sourceHash:hash(read(src)),catalogHash:hash(read(l.configurationFile,16*1024*1024)),
    git:[physical(repo),physical(common),physical(expectedDir),p.baseCommit,p.branch]};
  const check=()=>{current();onlyClaim(l);checkOtherWriters();inventoryCheck();history.check();files.forEach((f,i)=>ok(stamp(f)===stamps[i]));tracked.forEach((f,i)=>ok(signature(f)===gitStamps[i]))};
  check();return {proof,check};
}
const planSource=(l:Location)=>"page-requests/"+l.key+".json";
/** Historical lookup after return never takes the live owner's lease, or repeats effects. */
export function inspectCompletedReturn(vault:string,sourceId:string,pkg?:string){
  const l=paths(vault,sourceId,pkg);ok(!exists(l.active));stamp(l.done,true);
  const seal=read(l.done+sealName),proof=JSON.parse(seal.toString());
  ok(proof.schemaVersion===1&&proof.sourceId===sourceId&&proof.requestId==="continue-"+l.key&&
    /^[a-f0-9-]{36}$/.test(proof.pageId)&&/^[a-f0-9]{64}$/.test(proof.reviewHash)&&/^[a-f0-9]{64}$/.test(proof.planHash));
  const history=tree(l.done),plan=JSON.parse(read(l.done+"/plan",256*1024).toString());
  ok(proof.markerHash===hash(read(l.done+markerName))&&proof.markerHash===hash(read(l.done+"/queued"))&&history.digest===proof.historyHash&&
    hash(JSON.stringify(plan))===proof.planHash&&plan.stablePage===proof.pageId&&plan.reviewHash===proof.reviewHash&&plan.sel.requestId===sourceId);
  history.check();ok(read(l.done+sealName).equals(seal)&&!exists(l.active));
  return {status:"finalized" as const,sourceId,pageId:proof.pageId as string,requestId:proof.requestId as string,sealHash:hash(seal),planHash:proof.planHash as string,reviewHash:proof.reviewHash as string,archivedFiles:plan.rows.length as number};
}

/** Ordinary producers must verify separation, not trust a completed directory name.
 * Historical verification never claims current Git/catalog idleness or ownership. */
export function assertCompletedArchive(runtime:string,name:string):void {
  ok(/^completed-page-history-[a-f0-9]{64}$/.test(name));
  const pkg=path.dirname(runtime),ar=path.join(pkg,name);
  const plan=JSON.parse(read(ar+"/plan",256*1024).toString());
  ok(Array.isArray(plan.locIdentity)&&plan.locIdentity.length===3&&
    plan.locIdentity[1]?.[0]===pkg&&plan.locIdentity[2]?.[0]===runtime);
  const l=paths(plan.locIdentity[0]?.[0],plan.sel?.requestId,pkg);
  ok(l.runtimeDirectory===runtime&&path.basename(l.done)===name);
  inspectCompletedReturn(l.vault,l.id,pkg);
}

/** Cold restart from an already-created receipt. Both claims remain in force. */
type ReturnOwner={lease:ExecutionLease;installationDirectory?:string;assertCurrent:()=>void};
function currentOwner(l:Location,owner?:ReturnOwner){
  if(owner){ok(owner.lease.directory===l.runtimeDirectory);owner.lease.assertOwned();owner.assertCurrent()}
  const lease=owner?.lease??acquireExecutionLease(l.runtimeDirectory);
  return {check:()=>{lease.assertOwned();owner?.assertCurrent()},release:()=>{if(!owner)lease.release()}};
}
export async function sealArchiveReturn(vault:string,sourceId:string,planHash:string,owner?:ReturnOwner){
  ok(/^[a-f0-9]{64}$/.test(planHash));const l=paths(vault,sourceId,owner?.installationDirectory),lease=currentOwner(l,owner);
  try{
    const {inspectPageHistoryArchive}=await import("./page-history-archive-inspection");
    const inspected=await inspectPageHistoryArchive(vault,sourceId,owner?.installationDirectory);
    ok(inspected.stage==="registration-observed"&&inspected.planHash===planHash&&inspected.archiveIntegrity==="verified");
    const saved=l.active+markerName,pending=exists(l.marker);ok(pending!==exists(saved)&&!exists(l.done));
    const {proof,check:last}=await prove(l,l.active,pending?l.marker:saved,lease.check,owner?.lease.token);
    ok(proof.planHash===planHash&&proof.reviewHash===inspected.reviewHash);
    const data=JSON.stringify(proof);
    if(exists(l.active+sealName)){ok(read(l.active+sealName).equals(Buffer.from(data)));last()}
    else{
      ok(pending);
      const tmp=l.installationDirectory+"/.return-intent-"+randomUUID();
      fs.writeFileSync(tmp,data,{flag:"wx",mode:0o600});sync(tmp);last();ok(!exists(l.active+sealName));
      fs.renameSync(tmp,l.active+sealName);sync(l.active);sync(l.installationDirectory);
    }
    return {status:"sealed",sourceId,pageId:proof.pageId,sealHash:hash(data)};
  }finally{lease.release()}
}
/** Restartable, foreground only, no page submission, launch, lease recovery or deletion. */
export async function finishArchiveReturn(vault:string,sourceId:string,sealHash:string,owner?:ReturnOwner){
  ok(/^[a-f0-9]{64}$/.test(sealHash));const l=paths(vault,sourceId,owner?.installationDirectory);
  const completed=(replay:boolean)=>{
    const r=inspectCompletedReturn(vault,sourceId,owner?.installationDirectory);ok(r.sealHash===sealHash);sync(l.installationDirectory);
    return {...r,replay};
  };
  if(exists(l.done))return completed(true);
  const lease=currentOwner(l,owner);
  try{
    const active=exists(l.active);ok(active!==exists(l.done));const ar=active?l.active:l.done;
    stamp(ar,true);const seal=read(ar+sealName);ok(hash(seal)===sealHash);
    const proof=JSON.parse(seal.toString());ok(proof.schemaVersion===1&&proof.sourceId===sourceId);
    if(active){
      for(let i=0;i<2;i++){
        ok(!exists(l.done));const pending=exists(l.marker),saved=ar+markerName;ok(pending!==exists(saved));
        const {inspectPageHistoryArchive}=await import("./page-history-archive-inspection");
        const seen=await inspectPageHistoryArchive(vault,sourceId,owner?.installationDirectory);
        ok(seen.stage==="registration-observed"&&seen.planHash===proof.planHash&&seen.reviewHash===proof.reviewHash);
        const fresh=await prove(l,ar,pending?l.marker:saved,lease.check,owner?.lease.token);
        ok(same(fresh.proof,proof)&&read(ar+sealName).equals(seal));fresh.check();
        if(pending){
          fs.renameSync(l.marker,saved);sync(ar);sync(l.runtimeDirectory); // sibling still blocks everyone
        }else{
          ok(!exists(l.done)&&!exists(l.marker));fs.renameSync(ar,l.done);sync(l.installationDirectory);break;
        }
      }
    }
    lease.check();return completed(!active);
  }finally{lease.release()}
}
