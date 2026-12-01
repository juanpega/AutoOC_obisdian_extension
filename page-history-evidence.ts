import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";
import {setImmediate} from "timers";

const invalid=()=>new Error("Cannot inventory retained Page evidence; preserve originals and repeat inspection");
const CHUNK=64*1024,MAX_ENTRIES=512,MAX_FILE=16*1024*1024,MAX_BYTES=64*1024*1024;
const stamp=(stat:fs.BigIntStats)=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(":");

/** Private byte inventory, NOT evidence validation, dependency classification or
 * eligibility. Includes root names and root JSON/snapshots plus the complete flat
 * Page-definition/creation-receipt directories. Other runtime subtrees are NOT
 * traversed. Callers must separately inventory their operational claims.
 * Never follows any path read from historical content. Returns no private names.
 */
export async function observePageHistoryEvidence(runtime:string,assertCurrent:()=>void,
  visit?:(relative:string,bytes:Buffer|null,hash:string,assertUnchanged:()=>void)=>Promise<void>):Promise<{
  hash:string;contentHash:string;files:number;bytes:number;
}> {
  const checkpoint=async()=>{
    assertCurrent();
    await new Promise<void>(resolve=>setImmediate(resolve));
    assertCurrent();
  };
  const directory=async(file:string)=>{
    assertCurrent();
    const stat=await fs.promises.lstat(file,{bigint:true});
    if(!stat.isDirectory() || stat.isSymbolicLink() || await fs.promises.realpath(file)!==file)throw invalid();
    assertCurrent();return stat;
  };
  let entries=0,files=0,bytes=0;
  const rows:unknown[]=[],contentRows:unknown[]=[],buffer=Buffer.alloc(CHUNK);
  const observe=async(parent:string,nested=false)=>{
    const parentBefore=await directory(parent),names:string[]=[];
    // Do not materialize an unbounded readdir result before enforcing the cap.
    const stream=await fs.promises.opendir(parent);
    for await(const entry of stream){
      if(++entries>MAX_ENTRIES)throw invalid();
      names.push(entry.name);
      await checkpoint();
    }
    names.sort();rows.push([path.relative(runtime,parent),names]);
    if(visit){
      const assertUnchanged=()=>{
        assertCurrent();
        const current=fs.lstatSync(parent,{bigint:true});
        if(!current.isDirectory() || current.isSymbolicLink() || stamp(current)!==stamp(parentBefore) ||
          fs.realpathSync(parent)!==parent)throw invalid();
      };
      // Include empty directories in later synchronous observation checks.
      await visit(path.relative(runtime,parent),null,"",assertUnchanged);await checkpoint();assertUnchanged();
    }
    for(const name of names){
      await checkpoint();
      if(stamp(await directory(parent))!==stamp(parentBefore))throw invalid();
      const file=path.join(parent,name);
      if(!nested && ["page-definitions","page-requests"].includes(name)){await observe(file,true);continue;}
      if(!nested && !name.endsWith(".json") && !name.endsWith(".snapshot"))continue;
      const before=await fs.promises.lstat(file,{bigint:true});
      if(!before.isFile() || before.isSymbolicLink() || before.nlink!==BigInt(1) ||
        before.size>BigInt(MAX_FILE) || before.size>BigInt(MAX_BYTES-bytes))throw invalid();
      const handle=await fs.promises.open(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      try{
        const opened=await handle.stat({bigint:true});
        if(!opened.isFile() || opened.nlink!==BigInt(1) || stamp(opened)!==stamp(before))throw invalid();
        const hash=createHash("sha256"),chunks:Buffer[]=[];let size=0;
        while(size<Number(before.size)){
          await checkpoint();
          const read=await handle.read(buffer,0,Math.min(CHUNK,Number(before.size)-size),size);
          if(!read.bytesRead)throw invalid();
          hash.update(buffer.subarray(0,read.bytesRead));
          if(visit)chunks.push(Buffer.from(buffer.subarray(0,read.bytesRead)));
          size+=read.bytesRead;
        }
        await checkpoint();
        const after=await handle.stat({bigint:true}),current=await fs.promises.lstat(file,{bigint:true});
        if(current.isSymbolicLink() || current.nlink!==BigInt(1) || after.nlink!==BigInt(1) ||
          stamp(after)!==stamp(before) || stamp(current)!==stamp(before))throw invalid();
        const relative=path.relative(runtime,file),fileHash=hash.digest("hex");
        rows.push([relative,size,fileHash]);
        contentRows.push([relative,size,fileHash]);
        files++;bytes+=size;
        if(visit){
          const assertUnchanged=()=>{
            assertCurrent();
            const current=fs.lstatSync(file,{bigint:true}),parentCurrent=fs.lstatSync(parent,{bigint:true});
            if(!current.isFile() || current.isSymbolicLink() || current.nlink!==BigInt(1) || stamp(current)!==stamp(before) ||
              !parentCurrent.isDirectory() || parentCurrent.isSymbolicLink() || stamp(parentCurrent)!==stamp(parentBefore) ||
              fs.realpathSync(parent)!==parent)throw invalid();
          };
          await visit(relative,Buffer.concat(chunks,size),fileHash,assertUnchanged);await checkpoint();assertUnchanged();
        }
      }finally{await handle.close();}
    }
    if(stamp(await directory(parent))!==stamp(parentBefore))throw invalid();
  };
  assertCurrent();
  await observe(runtime);
  await checkpoint();
  return {hash:createHash("sha256").update(JSON.stringify(rows)).digest("hex"),
    contentHash:createHash("sha256").update(JSON.stringify(contentRows)).digest("hex"),files,bytes};
}
