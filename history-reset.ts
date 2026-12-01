import * as fs from "fs";
import {observeCheckpoint} from "./checkpoint-observation";
import {checkpointUncertainties} from "./execution-journal";
import {resolveInstalledWorkflowLocation} from "./installed-workflow-location";

type Blocker={reason:"unfinished-write"|"invalid-journal"|"unfinished-run"|"unresolved-effect"|"inventory-changed";runId?:string};

/** Snapshot of journals only. Neither an idle-owner proof nor permission to mutate. */
export async function inspectHistoryReset(vault:string,installationDirectory?:string){
  const {runtimeDirectory}=resolveInstalledWorkflowLocation(vault,installationDirectory);
  const names=async()=>{
    try{return (await fs.promises.readdir(runtimeDirectory)).filter(n=>
      /^[a-zA-Z0-9-]+\.json$/.test(n)||n.endsWith(".tmp")||n.endsWith(".write-lock")).sort()}
    catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e}
  };
  const before=await names(),blockers:Blocker[]=[],checks:Array<()=>void>=[];
  let resolved=0,unknown=0;
  for(const name of before){
    if(name==="update-pending.json"||!name.endsWith(".json")){
      blockers.push({reason:"unfinished-write"});continue;
    }
    const runId=name.slice(0,-5);
    try{
      const observed=await observeCheckpoint(runtimeDirectory,runId),state=observed.checkpoint;
      checks.push(observed.assertCurrent);
      if(state.phase==="ready"||state.phase==="in_flight")blockers.push({reason:"unfinished-run",runId});
      else if(state.abandonment||state.disposition)unknown++;
      else if(checkpointUncertainties(state).length)blockers.push({reason:"unresolved-effect",runId});
      else resolved++;
    }catch{blockers.push({reason:"invalid-journal",runId})}
  }
  try{
    if(JSON.stringify(before)!==JSON.stringify(await names()))throw new Error();
    for(const check of checks)check();
  }catch{blockers.push({reason:"inventory-changed"})}
  return {status:blockers.length?"blocked":"observed",scope:"journals",resolved,unknown,blockers,readOnly:true};
}
