import {createPageCreationService, inspectPageCreation, type PageCreationRequest} from "./page-creation";
import {assertNoPageHistoryRotation} from "./page-history-barrier";
import {createPluginRequestHost} from "./cli-plugin-requests";
import {runInstalledWorkflow, type InstalledWorkflowOptions} from "./installed-workflow-host";
import {resolveInstalledWorkflowLocation, ensureInstalledWorkflowRuntime} from "./installed-workflow-location";
import {acquireExecutionLease,type ExecutionLease} from "./execution-lease";
import {assertPageCreationIdle} from "./execution-idle";
import {SettingsWriter} from "./settings-writer";
import {catalogTransaction} from "./catalog-transaction";
import {registerWorkPage, type PagePreparationScope} from "./work-pages";
import {executionCoordinator} from "./execution-coordinator";
import type {RunCheckpoint} from "./execution-journal";
import * as fs from "fs";
import {prepareWorkflowDefinition} from "./workflow-definition";
import {preflightInstalledWorkflow} from "./workflow-preflight";
import {standaloneTaskWorkflow} from "./standalone-task";
import {selectCodeStep} from "./workflow-code-step";
import {inspectPageHistorySource, type PageHistorySourceAssessment} from "./page-history-source";
import {reviewPageHistory,type PageHistoryReviewRequest,type PageHistoryReviewResult} from "./page-history-review";

/** The foreground CLI remains the only owner, including requests made by its tasks. */
async function withPageHost<T>(vault:string,action:(run:(options:InstalledWorkflowOptions)=>Promise<RunCheckpoint>,pages:ReturnType<typeof createPageCreationService>,
  reviewSource:(requestId:string)=>Promise<PageHistorySourceAssessment>,
  reviewHistory:(request:PageHistoryReviewRequest)=>Promise<PageHistoryReviewResult>,lease:ExecutionLease,
  reserveHistory:()=>{assertCurrent:()=>void;release:()=>void})=>Promise<T>,installationDirectory?:string,exclusive?:{permit?:import("./page-archive-permit").ArchivePagePermit}) {
  const location=resolveInstalledWorkflowLocation(vault,installationDirectory);ensureInstalledWorkflowRuntime(location);
  const lease=acquireExecutionLease(location.runtimeDirectory),writer=new SettingsWriter();
  let host:ReturnType<typeof createPluginRequestHost>|undefined,timer:ReturnType<typeof setInterval>|undefined;
  let drainArchive:(()=>Promise<void>)|undefined;
  let abort:(()=>void)|undefined;
  try {
  let running=false,reserved=false,closed=false,pollFailure:unknown;
  let historyObservation:symbol|undefined;
  let preparationScope:PagePreparationScope|undefined;
  let preparationCatalog:any;
  const runs=new Set<string>(),controller=new AbortController();
  const run=async(options:InstalledWorkflowOptions)=>{
    if(historyObservation)throw new Error("Standalone history observation excludes execution");
    running=true;
    try{return await runInstalledWorkflow({...options,lease,catalogWriter:writer,
      onCheckpoint:async(state,catalog,presentation,transaction)=>{runs.add(state.runId);await options.onCheckpoint?.(state,catalog,presentation,transaction);}});}
    finally{running=false;runs.clear();}
  };
  // Reuse this foreground owner's lease/coordinator/writer; never start another host.
  // This internal observation neither creates a plan nor authorizes archival.
  const reserveHistory=()=>{
    const token=Symbol();
    const assertHost=(held:boolean)=>{
      lease.assertOwned();
      if(closed || pollFailure || controller.signal.aborted || running || writer.hasPendingWrites ||
        reserved!==held || (held ? historyObservation!==token : !!historyObservation))
        throw new Error("Standalone history observation requires the current idle owner");
    };
    assertHost(false);
    const observation=executionCoordinator(lease).reserveHistoryObservation();
    historyObservation=token;reserved=true;
    const assertCurrent=()=>{assertHost(true);observation.assertCurrent();};
    return {assertCurrent,release:()=>{
      if(historyObservation===token){historyObservation=undefined;reserved=false;}
      observation.release();
    }};
  };
  const observeHistory=async<T>(action:(assertCurrent:()=>void)=>Promise<T>)=>{
    const observation=reserveHistory();
    try {const result=await action(observation.assertCurrent);observation.assertCurrent();return result;}
    finally {observation.release();}
  };
  const reviewSource=(requestId:string)=>observeHistory(assertCurrent=>inspectPageHistorySource(location.vault,requestId,{
    installationDirectory:location.installationDirectory,assertCurrent,
  }));
  const reviewHistory=(request:PageHistoryReviewRequest)=>observeHistory(async assertCurrent=>{
    const settings=await writer.loadAsync(location.configurationFile);assertCurrent();
    return reviewPageHistory({vault:location.vault,installationDirectory:location.installationDirectory,
      settings,ownerToken:lease.token,assertCurrent},request);
  });
  const permitFor=(id?:string)=>id!==undefined&&exclusive?.permit?.pageId===id?exclusive.permit:undefined;
  const pages=createPageCreationService({lease,location,continuationPermit:permitFor,busy:()=>running || reserved,activeRuns:()=>{
    if(running && !runs.size)throw new Error("Wait for the foreground execution identity before submitting page creation");return [...runs];
  },
    assertOpen:()=>{lease.assertOwned();if(closed || pollFailure)throw new Error("Standalone page host is closed");},
    reserve:scope=>{if(running || reserved)throw new Error("Standalone work is active");lease.assertOwned();if(!scope)throw new Error("Page creation requires a resource scope");preparationScope={...scope,vault:location.vault};reserved=true;return()=>{reserved=false;preparationScope=undefined;preparationCatalog=undefined;};},
    assertPreparationCurrent:scope=>{
      lease.assertOwned();
      if(closed || pollFailure || controller.signal.aborted || running || writer.hasPendingWrites ||
          !reserved || !preparationScope || !preparationCatalog || scope.pageId!==preparationScope.pageId)
        throw new Error("Page creation reservation is missing or changed");
      assertPageCreationIdle(location.runtimeDirectory,preparationCatalog,preparationScope,permitFor(scope.pageId));
    },
    catalog:async()=>{const config=await writer.loadAsync(location.configurationFile);if(!reserved || !preparationScope)throw new Error("Page creation reservation is missing");assertPageCreationIdle(location.runtimeDirectory,config,preparationScope,permitFor(preparationScope.pageId));preparationCatalog=config;return config;},
    register:page=>catalogTransaction(location.configurationFile,async()=>{
      const config=await writer.loadAsync(location.configurationFile);
      lease.assertOwned();if(!reserved || !preparationScope)throw new Error("Page creation reservation is missing");
      const permit=permitFor(page.id);
      assertPageCreationIdle(location.runtimeDirectory,config,preparationScope,permit);
      await registerWorkPage(config,page,()=>writer.save(location.configurationFile,()=>config,undefined,undefined,permit),
        ()=>{lease.assertOwned();assertPageCreationIdle(location.runtimeDirectory,config,preparationScope!,permit);});
      executionCoordinator(lease).catalogVersion=writer.confirmedVersion(location.configurationFile);
    }),
    launch:(selection,pageId,signal,onCheckpoint)=>run({vault,installationDirectory:location.installationDirectory,...selection,pageId,newExecution:true,redact:s=>s,signal,onCheckpoint}),
  });
  // Archive orchestration retains this very lease and native Page service.
  // No mailbox pump or ordinary queue drain may run alongside its observation.
  if(exclusive){
    drainArchive=()=>pages.drain();
    try{return await action(run,pages,reviewSource,reviewHistory,lease,reserveHistory);}
    finally{closed=true;pages.close();}
  }
  host=createPluginRequestHost(lease,async()=>{throw new Error("This foreground owner accepts page preparation requests; use create-page with launch instead of recursive run");},undefined,()=>({}),{pages,reviewHistory});
  timer=setInterval(()=>{void host!.poll().catch(error=>{pollFailure=error;controller.abort();host!.close();});},50);
  abort=()=>{controller.abort();host!.close();};
  process.on("SIGINT",abort);process.on("SIGTERM",abort);
  try {
    const result=await action(options=>run({...options,signal:options.signal || controller.signal}),pages,reviewSource,reviewHistory,lease,reserveHistory);
    if(pollFailure)throw pollFailure;
    await host.poll();await host.drain();await pages.flush();
    return result;
  } finally {
    closed=true;
  }
  } finally {
    if(timer)clearInterval(timer);
    if(abort){process.off("SIGINT",abort);process.off("SIGTERM",abort);}
    host?.close();
    // Unconfirmed publication deliberately retains the lease for the official recovery path.
    await host?.drain();await drainArchive?.();await writer.drain();lease.release();
  }
}
export async function runStandaloneWorkflowWithPages(options:InstalledWorkflowOptions){
  const location=resolveInstalledWorkflowLocation(options.vault,options.installationDirectory);
  assertNoPageHistoryRotation(location.runtimeDirectory);
  // Preserve the existing first-run boundary: invalid definitions must not create
  // a runtime merely to advertise a mailbox. The actual host repeats this shared
  // preflight under its lease before allowing any workflow effects.
  if(!fs.existsSync(location.runtimeDirectory) && (!options.pageId || options.pageId==="main")){
    const config=await new SettingsWriter().loadAsync(location.configurationFile);
    if(!config || !Array.isArray(config.tasks) || !Array.isArray(config.workflows))throw new Error("Invalid AutoOC catalog");
    let workflow=options.taskId ? standaloneTaskWorkflow(options.taskId) : config.workflows.find((w:any)=>w.id===options.workflowId);
    if(!workflow)throw new Error("Missing workflow identity");
    if(options.stepId)workflow=selectCodeStep(workflow,options.stepId);
    preflightInstalledWorkflow(prepareWorkflowDefinition(workflow,config.tasks,config),location.vault);
  }
  return withPageHost(options.vault,run=>run(options),options.installationDirectory);
}
export async function createStandalonePage(vault:string,request:PageCreationRequest,recover=false,expectedPageId?:string){
  assertNoPageHistoryRotation(resolveInstalledWorkflowLocation(vault).runtimeDirectory);
  await withPageHost(vault,async(_run,pages)=>{await pages.submit(request,recover,expectedPageId);await pages.flush();});
  return inspectPageCreation(resolveInstalledWorkflowLocation(vault).runtimeDirectory,request.requestId);
}
export async function reviewStandalonePageHistory(vault:string,request:PageHistoryReviewRequest){
  return withPageHost(vault,(_run,_pages,_source,review)=>review(request));
}
/** Internal owner boundary. Only a verified, exact-Page capability can authorize
 * its native continuation; ordinary admission and public archive gates stay strict. */
export function withStandaloneArchiveOwner<T>(vault:string,action:(lease:ExecutionLease,pages:ReturnType<typeof createPageCreationService>,
  reserve:()=>{assertCurrent:()=>void;release:()=>void},install:(permit:import("./page-archive-permit").ArchivePagePermit)=>void)=>Promise<T>,installationDirectory?:string){
  const exclusive:{permit?:import("./page-archive-permit").ArchivePagePermit}={};
  return withPageHost(vault,(_run,pages,_source,_review,lease,reserve)=>action(lease,pages,reserve,permit=>{
    if(exclusive.permit)throw new Error("Continuation permit already installed");
    exclusive.permit=permit;
  }),installationDirectory,exclusive);
}
