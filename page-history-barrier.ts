import * as fs from "fs";
import * as path from "path";
import {verifyArchivePagePermit,type ArchivePagePermit} from "./page-archive-permit";
import {assertCompletedArchive} from "./page-archive-finalize";

/** A durable rotation reservation is never an idle-history exception.
 * Even an empty directory, dangling link or purported committed manifest closes
 * normal mutation admission. Only an identified recovery/continuation protocol
 * may eventually interpret that evidence; callers cannot supply exclusions.
 *
 * A sibling archive is also durable transaction evidence. Removing/renaming the
 * runtime marker cannot erase its claims, including before marker publication.
 * Until an identified continuation protocol validates those claims, even a
 * purported committed archive keeps ordinary producers closed.
 *
 * Ordinary checks do not acquire/release a lease. Completed separation is
 * verified from retained private bytes, never from its directory name alone.
 * An internal, object-identity Page capability revalidates its pinned
 * evidence without removing either claim; it is not an ordinary idle exception.
 * Read-only inspection stays independent. This check grants
 * no lease-recovery authority; identified rotation recovery needs its own
 * legitimate-owner protocol before apply can be enabled.
 */
export function assertNoPageHistoryRotation(runtime:string,permit?:ArchivePagePermit):void {
  if(permit)verifyArchivePagePermit(runtime,permit);
  let blocked=false;
  try { fs.lstatSync(path.join(runtime,"page-history-rotation"));blocked=!permit; }
  catch(error) {
    if((error as NodeJS.ErrnoException).code!=="ENOENT")blocked=true;
    // Unreadable evidence is not proof that a transaction is absent.
  }
  if(!blocked){
    let directory:fs.Dir|undefined;
    try {
      directory=fs.opendirSync(path.dirname(runtime));
      let count=0;
      for(let entry=directory.readSync();entry;entry=directory.readSync()){
        if(++count>1024){blocked=true;break;}
        if(entry.name.startsWith("page-history-archive-")&&entry.name!==permit?.sibling){blocked=true;break;}
        if(entry.name.startsWith("completed-page-history-"))assertCompletedArchive(runtime,entry.name);
      }
    }catch(error){
      // An absent installation has no archives; access errors are uncertainty.
      if((error as NodeJS.ErrnoException).code!=="ENOENT")blocked=true;
    }finally{directory?.closeSync();}
  }
  if(!blocked)return;
  throw Object.assign(new Error("Page history rotation requires inspection and recovery before starting or changing work"),{
    code:"PAGE_HISTORY_ROTATION_PENDING",
  });
}
