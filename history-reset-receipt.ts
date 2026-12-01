import * as fs from "fs";
import * as path from "path";
import {createHash} from "crypto";

export const resetHash=(value:string|Buffer)=>createHash("sha256").update(value).digest("hex");
export const resetReceiptFile=(runtime:string)=>path.join(path.dirname(runtime),"history-reset-receipt.json");
export function runtimeIdentity(runtime:string){
  const stat=fs.lstatSync(runtime,{bigint:true});
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error("Invalid runtime identity");
  return [fs.realpathSync.native(runtime),String(stat.dev),String(stat.ino),String(stat.birthtimeNs)];
}
export type ResetReceipt={schemaVersion:1;location:string[];reviewHash:string;entries:[string,string][]};
export function readResetReceipt(runtime:string):ResetReceipt|undefined{
  const file=resetReceiptFile(runtime);
  let stat:fs.Stats;
  try{stat=fs.lstatSync(file)}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return;throw e}
  if(!stat.isFile()||stat.nlink!==1||stat.size>1024*1024)throw new Error("Invalid history reset receipt");
  const r=JSON.parse(fs.readFileSync(file,"utf8"));
  if(r.schemaVersion!==1||JSON.stringify(r.location)!==JSON.stringify(runtimeIdentity(runtime))||
    !/^[a-f0-9]{64}$/.test(r.reviewHash)||!Array.isArray(r.entries)||r.entries.length>4096||
    r.entries.some((e:unknown)=>!Array.isArray(e)||e.length!==2||typeof e[0]!=="string"||
      !/^[a-zA-Z0-9-]{1,256}$/.test(e[0])||typeof e[1]!=="string"||!/^[a-f0-9]{64}$/.test(e[1]))||
    new Set(r.entries.map((e:string[])=>e[0])).size!==r.entries.length)throw new Error("Invalid or foreign history reset receipt");
  return r;
}
