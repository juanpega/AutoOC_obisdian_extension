import * as path from "path";
import * as fs from "fs";
import { validateExecutionCheckpoint, assertCheckpointSnapshot, type RunCheckpoint } from "./execution-journal";
import { readSettingsTextAsync, settingsFingerprint } from "./settings-writer";
import { hashTextCooperatively, parseCooperatively } from "./cooperative-json";

// Per-operation observations only. No global/TTL cache: every publication must
// revalidate its entire read set, including shared task/workflow bindings.
export async function observeCheckpoint(directory:string,runId:string) {
  if(!/^[a-zA-Z0-9-]+$/.test(runId))throw new Error("Invalid execution identity");
  const evidence:Array<{file:string;stat:fs.Stats;hash:string}>=[];
  const assertCurrent=()=>{
    for(const {file,stat} of evidence) {
      const current=fs.lstatSync(file);
      if(!current.isFile() || current.isSymbolicLink() || current.nlink!==1 || current.dev!==stat.dev || current.ino!==stat.ino ||
          current.size!==stat.size || current.mtimeMs!==stat.mtimeMs || current.ctimeMs!==stat.ctimeMs)throw new Error("Execution checkpoint or snapshot changed during observation");
    }
  };
  const read=async(file:string)=>{
    const stat=fs.lstatSync(file);
    if(!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1)throw new Error("Unsafe execution checkpoint or snapshot");
    const text=await readSettingsTextAsync(file);
    if(text===null)throw new Error("Execution checkpoint or snapshot is absent");
    const hash=await hashTextCooperatively(text);
    evidence.push({file,stat,hash});assertCurrent();
    return {text,hash};
  };
  const {text}=await read(path.join(directory,runId+".json"));
  let checkpoint:RunCheckpoint;
  try {checkpoint=await parseCooperatively(text);} catch {throw new Error("Cannot read valid execution checkpoint");}
  validateExecutionCheckpoint(checkpoint);
  if(checkpoint.runId!==runId)throw new Error("Execution identity changed");
  for(const kind of ["abandonment","disposition"] as const) {
    const decision=checkpoint[kind];
    if(!decision)continue;
    const snapshot=path.join(directory,decision.snapshot),original=await read(snapshot);
    if(kind==="disposition" && (original.hash!==checkpoint.disposition!.snapshotHash ||
        await settingsFingerprint(snapshot)!==original.hash))throw new Error("Disposition snapshot changed");
    const prior=await parseCooperatively(original.text);
    assertCheckpointSnapshot(checkpoint,kind,prior);
  }
  assertCurrent();
  return {checkpoint,text,assertCurrent,async assertUnchanged(){
    for(const {file,hash} of evidence) {
      if(await settingsFingerprint(file)!==hash)throw new Error("Execution checkpoint or snapshot changed during observation");
    }
    assertCurrent();
  }};
}
