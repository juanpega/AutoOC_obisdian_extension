import { assertWorkflowEnabled } from "./catalog-availability";
import {assertNoPageHistoryRotation} from "./page-history-barrier";
import {captureExecutionHistoryPolicy} from "./execution-history";
import {maintainExecutionHistory} from "./execution-history-cleanup";
import { selectCodeStep } from "./workflow-code-step";
import {executionPresentation, type ExecutionPresentation} from "./execution-presentation";
import { catalogTransaction, type CatalogTransaction } from "./catalog-transaction";
import { executionCoordinator, type ExecutionAdmission } from "./execution-coordinator";
import { samePhysicalPath } from "./path-identity";
import { runPageWorkflow } from "./page-workflow";
import { assertNoPageTerminal } from "./work-pages";
import * as fs from "fs";
import * as path from "path";
import { SettingsWriter, type ObservedVersion } from "./settings-writer";
import { prepareWorkflowDefinition } from "./workflow-definition";
import { createWorkflowTaskAdapter } from "./workflow-task-adapters";
import { runCodeWorkflowHost, type WorkflowTaskOutput } from "./code-workflow-host";
import { persistWorkflowProgress, type PersistedWorkflowCatalog } from "./workflow-catalog-progress";
import { acquireExecutionLease, type ExecutionLease } from "./execution-lease";
import { readExecutionCheckpoint, type RunCheckpoint } from "./execution-journal";
import { readStopRequest } from "./workflow-stop";
import { standaloneTaskWorkflow } from "./standalone-task";
import { preflightInstalledWorkflow } from "./workflow-preflight";
import { validateProgressBinding } from "./workflow-progress";
import { createWorkflowEvaluator } from "./workflow-evaluation";
import type { VaultMutationBatchFactory } from "./code-vault-mutations";
import type { InteractiveTaskTerminalOptions, InteractiveTaskTerminalRequest } from "./interactive-task-terminal";
import { isOpenCodeTask } from "./opencode-profile";
import { resolveInstalledWorkflowLocation, ensureInstalledWorkflowRuntime } from "./installed-workflow-location";
import type { TimingContext } from "./execution-timing";

const preparingInstallations = new Set<string>();

// Shared installed-catalog entry point. The caller must authorize this vault
// and its trusted Code capabilities. No discovery by name or implicit retry.
export interface InstalledWorkflowOptions {
  timing?:TimingContext;
  vault: string;
  installationDirectory?: string;
  workflowId?: string;
  taskId?: string;
  stepId?: string;
  pageId?: string;
  resumeRunId?: string;
  publicationRecovery?: {revision:number;journalHash:string;definitionHash:string};
  newExecution?: boolean;
  reconcile?: boolean;
  signal?: AbortSignal;
  maxSteps?: number;
  redact: (output:string) => string;
  lease?: ExecutionLease;
  onCheckpoint?: (checkpoint:RunCheckpoint, catalog?:PersistedWorkflowCatalog, presentation?:ExecutionPresentation, transaction?:CatalogTransaction)=>Promise<void>;
  onTaskOutput?: (event:WorkflowTaskOutput)=>void;
  vaultMutations?: VaultMutationBatchFactory;
  catalogWriter?: SettingsWriter;
  catalogVersion?: ()=>ObservedVersion;
  launchInteractiveTerminal?: (request:InteractiveTaskTerminalRequest)=>Promise<void>;
  // Opt in at presentation boundaries. The default result remains a reusable
  // durable checkpoint for runtime callers and strict progress validation.
  includePresentation?: boolean;
}
export async function runInstalledWorkflow(options: InstalledWorkflowOptions) {
  if (!path.isAbsolute(options.vault) || !!options.workflowId === !!options.taskId) throw new Error("Explicit vault and exactly one workflow or task identity required");
  if (options.stepId !== undefined && (!options.workflowId || !options.stepId)) throw new Error("A code step requires its parent workflow identity");
  if (options.newExecution && (options.resumeRunId || options.reconcile)) throw new Error("New execution cannot also resume or reconcile");
  if (options.pageId && options.pageId !== "main") return runPageWorkflow(options);
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  const {vault, configurationFile, runtimeDirectory} = location;
  assertNoPageHistoryRotation(runtimeDirectory);
  // Reject a foreign reservation before reading the catalog or creating runtime.
  // The caller retains its lease, including on failure.
  if (options.lease) {
    options.lease.assertOwned();
    if (!samePhysicalPath(options.lease.directory,runtimeDirectory)) throw new Error("Lease belongs to another installation runtime");
  }
  // Reserve existing runtimes before cooperative I/O can admit a second caller.
  // New runtimes remain deferred until successful preflight.
  if (!options.lease && preparingInstallations.has(runtimeDirectory)) throw Object.assign(new Error("Installation already has an advancing session"), {code:"EEXIST"});
  if(!options.lease)preparingInstallations.add(runtimeDirectory);
  let ownedLease: ExecutionLease | undefined;
  let admission:ExecutionAdmission|undefined;
  try {
  if (!options.lease && fs.existsSync(runtimeDirectory)) ownedLease = acquireExecutionLease(runtimeDirectory);
  const reader = options.catalogWriter || new SettingsWriter();
  const prepared=await catalogTransaction(configurationFile,async()=>{
  let config:any = await reader.loadAsync(configurationFile);
  if (!config || !Array.isArray(config.tasks) || !Array.isArray(config.workflows)) throw new Error("Invalid AutoOC catalog");
  const coordinator=options.lease ? executionCoordinator(options.lease) : undefined;
  if ([...config.tasks,...config.workflows].some((item:any)=>item.status === "running" && !coordinator?.knows(item.runtimeExecution?.runId))) {
    throw new Error("Catalog has unresolved running activity; verify its owner before execution");
  }
  const virtual = options.taskId ? standaloneTaskWorkflow(options.taskId) : undefined;
  if (virtual && config.workflows.some((workflow:any)=>workflow.id === virtual.id)) throw new Error("Reserved task identity conflicts with a workflow");
  const matches = virtual ? config.tasks.filter((task:any)=>task.id === options.taskId) : config.workflows.filter((workflow:any)=>workflow.id === options.workflowId);
  if (matches.length !== 1) throw new Error("Missing or ambiguous workflow identity");
  if (options.stepId) matches[0] = selectCodeStep(matches[0], options.stepId);
  if (matches[0].runtimeExecution && matches[0].runtimeExecution.runId !== options.resumeRunId && !options.newExecution) {
    throw new Error("Workflow has a bound execution; select that identity explicitly");
  }
  if (!options.reconcile) assertWorkflowEnabled(virtual || matches[0], config.tasks, config.workflows);
  const definition = prepareWorkflowDefinition(virtual || matches[0],config.tasks,config);
  if (config.pageTerminalClaims?.length) {
    assertNoPageTerminal(config, definition.settings.workingDirectory || vault);
    for (const task of definition.tasks) assertNoPageTerminal(config, task.workingDirectory || definition.settings.workingDirectory || vault);
  }
  if (options.publicationRecovery) {
    if (!options.resumeRunId || matches[0].runtimeExecution?.runId!==options.resumeRunId) throw new Error("Recovery requires the original catalog binding");
    validateProgressBinding(matches[0],readExecutionCheckpoint(runtimeDirectory,options.resumeRunId),options.resumeRunId);
  }
  preflightInstalledWorkflow(definition,vault);
  // Terminal placement is a host preference, not part of historical fingerprints.
  const terminal:InteractiveTaskTerminalOptions = {destination:config.cliTerminalDestination === 'shared-external' ? 'shared-external' : config.cliTerminalDestination === 'integrated' ? 'integrated' : 'external',launch:options.launchInteractiveTerminal};
  if (!options.reconcile && terminal.destination === 'integrated' && !terminal.launch &&
      definition.tasks.some(task=>task.taskKind === 'cli' || isOpenCodeTask(task.taskKind) && task.interactiveTerminal)) {
    throw new Error('Integrated CLI tasks require a loaded Obsidian plugin. Open Obsidian or select External window in AutoOC Settings. No workflow steps were started.');
  }
  ensureInstalledWorkflowRuntime(location);
  if (!options.lease && !ownedLease) ownedLease = acquireExecutionLease(runtimeDirectory);
  await reader.assertUnchanged(configurationFile);
  const replaceCompletedRunId = options.newExecution ? matches[0].runtimeExecution?.runId : undefined;
  if (replaceCompletedRunId) {
    const previous = readExecutionCheckpoint(runtimeDirectory,replaceCompletedRunId);
    const binding=matches[0].runtimeExecution;
    // A task may last have run inside a workflow. Its saved binding identifies
    // that run; a different standalone task's journal can never authorize it.
    const previousId=virtual && !previous.workflowId.startsWith('@task:') ? binding.workflowId : definition.workflow.id;
    validateProgressBinding({id:previousId,runtimeExecution:binding},previous,replaceCompletedRunId);
    if (!["completed","failed","abandoned"].includes(previous.phase)) {
      throw new Error("Cannot replace an unfinished execution");
    }
  }
  admission=coordinator?.admit(definition,vault,options.resumeRunId);
  // Include referenced task/workflow bindings, not only the root being replaced.
  const selectedWorkflows = new Set([definition.workflow.id,...(definition.workflows || []).map(w=>w.id)]);
  const selectedTasks = new Set(definition.tasks.map(t=>t.id));
  const dependentRunIds = [matches[0],...config.tasks.filter((t:any)=>selectedTasks.has(t.id)),...config.workflows.filter((w:any)=>selectedWorkflows.has(w.id))]
    .map((item:any)=>item.runtimeExecution?.runId).filter((id:unknown):id is string=>typeof id==="string");
  return {definition,replaceCompletedRunId,dependentRunIds,terminal,historyPolicy:captureExecutionHistoryPolicy(config,location)};
  });
   const {definition,replaceCompletedRunId,dependentRunIds,terminal,historyPolicy}=prepared;
  const presentation=executionPresentation(definition.workflow,options.taskId);
  // Only the frozen selected definition is needed while the host is suspended.
  // Do not retain unrelated large workflows through every checkpoint.

  let activeRunId=options.resumeRunId;
  // An explicit resume acknowledges the old request; a new request still stops it.
  const acknowledged = activeRunId ? readStopRequest(runtimeDirectory,activeRunId) : undefined;
  const controller = new AbortController();
  const abort = ()=>controller.abort();
  options.signal?.addEventListener("abort",abort,{once:true});
  if (options.signal?.aborted) abort();
  let stopError:unknown;
  const checkStop=()=>{
    if (!activeRunId) return;
    try {const request=readStopRequest(runtimeDirectory,activeRunId);if(request && request!==acknowledged) abort();}
    catch(error) {stopError=error;abort();}
  };
  const timer=setInterval(checkStop,100);
  timer.unref?.();
  try {
  const result = await runCodeWorkflowHost({
    definition, runtimeDirectory, vaultBase:vault, admission,timing:options.timing,historyPolicy,dependentRunIds,
    publicationRecovery:options.publicationRecovery, resumeRunId:options.resumeRunId, reconcile:options.reconcile,
    maxSteps:options.maxSteps, signal:controller.signal, redact:options.redact,
    lease:options.lease || ownedLease,
    vaultMutations:options.vaultMutations,
    onTaskOutput:options.onTaskOutput,
    tasks:createWorkflowTaskAdapter(definition,vault,options.vaultMutations,terminal),
    evaluate:createWorkflowEvaluator(definition,vault,controller.signal),
    onCheckpoint:async (checkpoint,timing)=>{
      admission?.bind(checkpoint);
      activeRunId=checkpoint.runId;
      checkStop();
      const catalog = await persistWorkflowProgress({configurationFile,runtimeDirectory,checkpoint,timing,expectedRunId:checkpoint.runId,replaceCompletedRunId,taskId:options.taskId,stepId:options.stepId,vaultBase:vault,writer:reader,baseline:options.catalogVersion || (()=>admission?.coordinator.catalogVersion || reader.confirmedVersion(configurationFile)),
        onCommitted:async (catalog,transaction)=>{if(admission)admission.coordinator.catalogVersion=catalog.version;await options.onCheckpoint?.(checkpoint,catalog,{...presentation},transaction);admission?.confirm(checkpoint);}});
    },
  });
   if(stopError) throw stopError;
   const historyMaintenance=await maintainExecutionHistory({vault,installationDirectory:location.installationDirectory,mode:"automatic",lease:(options.lease || ownedLease)!,writer:reader,
     onCommitted:async(catalog,version,transaction)=>{
       if(admission)admission.coordinator.catalogVersion=version;
       await options.onCheckpoint?.(result,{catalog,version,runId:result.runId,workflowId:result.workflowId,revision:result.revision},{...presentation},transaction);
     }},result);
   const final=historyMaintenance ? {...result,historyMaintenance} : result;
   return options.includePresentation ? {...final,...presentation} : final;
  } finally {clearInterval(timer);options.signal?.removeEventListener("abort",abort);}
  } finally {
    admission?.finish();
    try { ownedLease?.release(); } finally { if(!options.lease)preparingInstallations.delete(runtimeDirectory); }
  }
}
