import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";
import {validPageHistoryReviewRequest} from "./page-history-review";
import {queuedPageReceipt,validPageCreationRequest} from "./page-creation";

const sha=(value:string|Buffer)=>createHash("sha256").update(value).digest("hex");
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const need=(value:unknown)=>{if(!value)throw new Error("Unverified archive evidence");};
const hex=(value:unknown)=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const requestPattern=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
const evidenceName=/^(?:[a-f0-9-]{36}(?:\.stop)?\.json|disposition-[a-f0-9-]{36}-\d+\.snapshot|plugin-observation-[a-f0-9-]{36}\.proof|timings\/timing-[a-f0-9-]{36}\.json|page-requests\/[a-f0-9]{64}\.json)$/;
const directoryName=/^(?:timings|page-requests|cli-[a-f0-9-]{36})$/;
const signature=(s:fs.BigIntStats)=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].map(String).join(":");

export interface PageHistoryArchiveInspection {
  schemaVersion:1;requestId:string;status:"observed"|"inspection-required"|"no-archive";
  stage?:"prepared"|"retiring"|"retired"|"reservation-observed"|"registration-observed"|"continuation-observed"|"finalized";
  sealHash?:string;
  archiveIntegrity:"verified"|"unverified";planHash?:string;reviewHash?:string;
  archivedFiles?:number;retiredFiles?:number;
  continuation?:{requestId:string;pageId:string;status:string;recordedCreated:boolean};
  authorizesCreation:false;recoveryAvailable:false;effectsVerified:false;nextAction:string;
}

/**
 * Persisted-state observation only. No lease, mailbox, catalog migration, Git
 * probe or replay: this remains usable when startup/mutation admission is closed.
 * A matching hash proves bytes, not consent, semantic eligibility or lost effects.
 */
export async function inspectPageHistoryArchive(vault:string,requestId:string,installationDirectory?:string):Promise<PageHistoryArchiveInspection> {
  if(typeof requestId!=="string"||!requestPattern.test(requestId))throw new Error("Invalid archive inspection request ID");
  const result:PageHistoryArchiveInspection={schemaVersion:1,requestId,status:"inspection-required",archiveIntegrity:"unverified",
    authorizesCreation:false,recoveryAvailable:false,effectsVerified:false,
    nextAction:"Preserve archive, original receipts and ownership evidence. Apply/recovery remain unavailable; do not replay creation or remove internal files."};
  try {
    const loc=resolveInstalledWorkflowLocation(vault,installationDirectory),runtime=loc.runtimeDirectory;
    const archive=path.join(loc.installationDirectory,"page-history-archive-"+sha(requestId));
    const marker=path.join(runtime,"page-history-rotation"),checks:Array<()=>void>=[];
    let total=0;
    const exists=(file:string)=>{try{fs.lstatSync(file);return true;}catch(error){if((error as NodeJS.ErrnoException).code==="ENOENT")return false;throw error;}};
    const remember=(file:string,s:fs.BigIntStats)=>checks.push(()=>need(signature(fs.lstatSync(file,{bigint:true}))===signature(s)));
    const directory=(file:string)=>{
      const stat=fs.lstatSync(file,{bigint:true});
      need(stat.isDirectory()&&!stat.isSymbolicLink()&&fs.realpathSync(file)===file);remember(file,stat);
    };
    const absent=(file:string)=>{need(!exists(file));checks.push(()=>need(!exists(file)));};
    const names=(file:string)=>{
      directory(file);const found:string[]=[];
      const handle=fs.opendirSync(file);
      try{for(let entry=handle.readSync();entry;entry=handle.readSync()){need(found.length<520);found.push(entry.name);}}
      finally{handle.closeSync();}
      return found.sort();
    };
    const read=async(file:string,max=16*1024*1024)=>{
      directory(path.dirname(file));const before=fs.lstatSync(file,{bigint:true});
      need(before.isFile()&&!before.isSymbolicLink()&&before.nlink===BigInt(1)&&before.size<=BigInt(max));
      const handle=await fs.promises.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
      try{
        need(signature(await handle.stat({bigint:true}))===signature(before));
        const chunks:Buffer[]=[];let size=0;
        for(;;){
          const buffer=Buffer.alloc(64*1024),{bytesRead}=await handle.read(buffer,0,buffer.length,null);
          if(!bytesRead)break;
          size+=bytesRead;total+=bytesRead;need(size<=max&&total<=160*1024*1024);chunks.push(buffer.subarray(0,bytesRead));
        }
        need(BigInt(size)===before.size&&signature(await handle.stat({bigint:true}))===signature(before));
        remember(file,before);checks[checks.length-1]();return Buffer.concat(chunks,size);
      }finally{await handle.close();}
    };
    directory(loc.vault);directory(loc.installationDirectory);
    if(!exists(archive)){
      if(exists(path.join(loc.installationDirectory,"completed-page-history-"+sha(requestId)))){
        const {inspectCompletedReturn}=await import("./page-archive-finalize");
        const r=inspectCompletedReturn(vault,requestId,installationDirectory);
        return {...result,status:"observed",stage:"finalized",archiveIntegrity:"verified",planHash:r.planHash,reviewHash:r.reviewHash,
          archivedFiles:r.archivedFiles,sealHash:r.sealHash,continuation:{requestId:r.requestId,pageId:r.pageId,status:"created",recordedCreated:true},
          nextAction:"Archive completion was recorded. Inspect current Page status separately; this historical receipt authorizes no work."};
      }
      absent(archive);absent(marker);checks.forEach(check=>check());
      return {...result,status:"no-archive",nextAction:"No archive for this request was observed. Inspect the original Page request and current history; this does not authorize creation."};
    }
    const entries=names(archive),plan=JSON.parse((await read(path.join(archive,"plan"),256*1024)).toString("utf8"));
    need(plan&&same(Object.keys(plan).sort(),["v","sel","reviewHash","locIdentity","catalog","git","rows","dirs","retire","sourceFile","successor","stablePage"].sort())&&plan.v===1);
    need(validPageHistoryReviewRequest(plan.sel)&&plan.sel.requestId===requestId&&hex(plan.reviewHash)&&hex(plan.catalog)&&hex(plan.git));
    const identity=(file:string)=>{directory(file);const stat=fs.statSync(file,{bigint:true});return [file,String(stat.dev),String(stat.ino)];};
    need(same(plan.locIdentity,[loc.vault,loc.installationDirectory,runtime].map(identity)));
    const sourceFile="page-requests/"+sha(requestId)+".json",successor="continue-"+sha(requestId);
    const pageId=plan.reviewHash.slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");
    need(plan.sourceFile===sourceFile&&plan.successor===successor&&plan.stablePage===pageId);
    need(Array.isArray(plan.rows)&&plan.rows.length>0&&plan.rows.length<=512&&plan.rows.every((row:any)=>
      Array.isArray(row)&&row.length===2&&typeof row[0]==="string"&&evidenceName.test(row[0])&&hex(row[1])));
    const rows=new Map<string,string>(plan.rows);need(rows.size===plan.rows.length&&rows.has(sourceFile));
    need(Array.isArray(plan.dirs)&&plan.dirs.length<=512&&new Set(plan.dirs).size===plan.dirs.length&&
      plan.dirs.every((name:any)=>typeof name==="string"&&directoryName.test(name)));
    need(Array.isArray(plan.retire)&&plan.retire.length>0&&plan.retire.length<=rows.size&&new Set(plan.retire).size===plan.retire.length&&
      plan.retire.every((name:any)=>typeof name==="string"&&rows.has(name)&&!name.startsWith("page-requests/")));
    const planHash=sha(JSON.stringify(plan)),copies=path.join(archive,"bytes"),hashes=[...new Set(rows.values())].sort();
    need(same(names(copies),hashes));
    let archivedSource:Buffer|undefined;
    for(const hash of hashes){
      const bytes=await read(path.join(copies,hash));need(sha(bytes)===hash);
      if(rows.get(sourceFile)===hash)archivedSource=bytes;
    }
    const source=JSON.parse(archivedSource!.toString("utf8"));
    need(source?.schemaVersion===1&&validPageCreationRequest(source.request)&&source.requestId===requestId&&source.request.requestId===requestId&&
      source.stage==="blocked"&&source.request.mode==="create"&&!source.request.launch&&!source.page&&!source.registered&&
      !source.preparedEnvironment&&!source.launchRunId&&!source.launchPhase&&!source.registrationOnly&&!source.recoveryHistory);
    need(source.requestHash===queuedPageReceipt(source.request,source.owner,[]).requestHash);
    need(sha(await read(path.join(runtime,sourceFile),200000))===rows.get(sourceFile));
    const queuedBytes=await read(path.join(archive,"queued"),200000),queued=JSON.parse(queuedBytes.toString("utf8"));
    const expected=queuedPageReceipt({...source.request,requestId:successor},queued.owner,[],pageId);
    expected.createdAt=queued.createdAt;
    need(same(queued,expected)&&Number.isFinite(Date.parse(queued.createdAt)));
    const owner=JSON.parse((await read(path.join(archive,"owner"),4096)).toString("utf8"));
    need(owner?.schemaVersion===1&&typeof owner.token==="string"&&/^[a-f0-9-]{36}$/.test(owner.token)&&
      owner.token===queued.owner&&Number.isSafeInteger(owner.pid)&&owner.pid>0&&Number.isFinite(Date.parse(owner.createdAt)));
    need(plan.retire.every((name:string)=>!name.startsWith("plugin-observation-")||name===`plugin-observation-${owner.token}.proof`));
    const sealed=entries.includes("return-intent.json"),moved=entries.includes("retained-rotation");
    need(!moved||sealed&&!exists(marker));
    if(sealed){
      const proof=JSON.parse((await read(path.join(archive,"return-intent.json"),8192)).toString("utf8"));
      need(proof.schemaVersion===1&&proof.sourceId===requestId&&proof.requestId===successor&&proof.pageId===pageId&&
        proof.planHash===planHash&&proof.reviewHash===plan.reviewHash&&proof.markerHash===sha(queuedBytes)&&proof.sourceHash===rows.get(sourceFile));
    }
    const allowed=new Set(["plan","bytes","queued","owner","return-intent.json","retained-rotation",...plan.retire.map((_:string,i:number)=>"step-"+i)]);
    need(entries.every(name=>allowed.has(name)));
    let retired=0,unmarked=false,presentAfterMissing=false;
    for(const [i,name] of (plan.retire as string[]).entries()){
      const step=path.join(archive,"step-"+i),file=path.join(runtime,name);
      if(exists(step)){
        need(!unmarked&&(await read(step,64)).toString()===sha(JSON.stringify([planHash,i,name,rows.get(name)])));
      }else{absent(step);unmarked=true;need(exists(file));}
      if(exists(file)){
        need(sha(await read(file))===rows.get(name));presentAfterMissing=true;
      }else{
        absent(file);need(!unmarked&&!presentAfterMissing);retired++;
      }
    }
    const target=path.join(runtime,"page-requests",sha(successor)+".json");
    let stage:NonNullable<PageHistoryArchiveInspection["stage"]>="prepared";
    let continuation:PageHistoryArchiveInspection["continuation"];
    if(exists(marker)||moved){
      need((await read(moved?path.join(archive,"retained-rotation"):marker,200000)).equals(queuedBytes));
      stage=retired===plan.retire.length?"retired":"retiring";
      if(exists(target)){
        need(retired===plan.retire.length);
        const native=JSON.parse((await read(target,200000)).toString("utf8"));
        // Receipt publication and dispatch are separate boundaries. Under the
        // marker only the exact, effect-free acceptance is a valid observation.
        if(native.stage==="created"){
          need(native.registered===true&&native.preparedEnvironment&&native.page?.id===pageId&&
            same(native,{...queued,stage:"created",preparedEnvironment:native.preparedEnvironment,page:native.page,registered:true}));
          continuation={requestId:successor,pageId,status:"created",recordedCreated:true};stage="registration-observed";
        }else{
          need(!sealed&&same(native,queued));
          continuation={requestId:successor,pageId,status:"queued",recordedCreated:false};stage="reservation-observed";
        }
      }else {need(!sealed);absent(target)}
    }else{
      need(!sealed);
      absent(marker);
      if(exists(target)){
        need(retired===plan.retire.length);
        const native=JSON.parse((await read(target,200000)).toString("utf8"));
        need(native?.schemaVersion===1&&same(native.request,queued.request)&&native.requestHash===queued.requestHash&&native.requestId===successor&&
          native.pageId===pageId&&["queued","preparing","environment","created","launching","completed","blocked","needs-review"].includes(native.stage));
        continuation={requestId:successor,pageId,status:native.stage,recordedCreated:native.registered===true};stage="continuation-observed";
      }else{absent(target);need(retired===0&&!entries.some(name=>name.startsWith("step-")));}
    }
    // Not a locked snapshot: reject any observed metadata drift across awaits.
    checks.forEach(check=>check());
    return {...result,status:"observed",stage,archiveIntegrity:"verified",planHash,reviewHash:plan.reviewHash,
      archivedFiles:rows.size,retiredFiles:retired,continuation};
  }catch{return result;} // Never return parser excerpts, paths or private evidence.
}
