import * as fs from "fs";
import {assertNoPageHistoryRotation} from "./page-history-barrier";
import * as path from "path";
import { setTimeout as delay } from "timers/promises";
import { performance } from "perf_hooks";
import {createHash} from "crypto";
import { readExecutionCheckpoint, assertDispositionApplicable, type RunCheckpoint } from "./execution-journal";
import { validateProgressBinding } from "./workflow-progress";
import { hashTextCooperatively, parseCooperatively } from "./cooperative-json";
import { readSettingsTextAsync, settingsFingerprint, parseSettingsWriteLock } from "./settings-writer";
import { prepareWorkflowDefinition } from "./workflow-definition";
import {PageHistoryError, readPageCreationRecords} from "./page-creation";
import {PAGE_HISTORY_RUN_LIMIT, pageHistoryCheck, type PageHistoryAssessment, type PageHistoryCheck, type PageHistoryReason} from "./page-history-assessment";
export {PageHistoryError} from "./page-creation";
import {assertPageDirectoryAvailable, pageResourcePath, pageResourcesOverlap, PageDirectoryError, validateWorkPages, WORKTREE_FOLDER, type PagePreparationScope, type WorkPageSettings} from "./work-pages";

// Read-only proof used before automatic recovery, release and installation.
// A terminal label alone does not prove an external effect/evaluation ended.
export function assertIdleJournals(runtime: string): Map<string, RunCheckpoint> {
  return assertJournals(runtime);
}
/** Read-only, bounded creation-history diagnosis. No foreign decision is applied.
 * Missing prerequisites leave downstream proof explicitly unavailable. A complete
 * assessment is not proof of idle writers, eligible archival or safe creation.
 */
export function inspectPageCreationHistory(runtime:string,settings:WorkPageSettings,scope:PagePreparationScope):PageHistoryAssessment {
  const result:PageHistoryAssessment={schemaVersion:1,complete:true,runs:[],checks:[]};
  const incomplete=(reason:PageHistoryReason)=>{
    result.complete=false;
    if(!result.checks.some(check=>check.reason===reason))result.checks.push(pageHistoryCheck("inventory","unavailable",reason));
  };
  let names:string[];
  try {
    validateWorkPages(settings);
    const stat=fs.lstatSync(runtime);
    if(!stat.isDirectory() || stat.isSymbolicLink() || pageResourcePath(runtime)!==path.resolve(runtime))throw new Error();
    names=fs.readdirSync(runtime).sort();
  } catch {incomplete("INVENTORY_INCOMPLETE");return result;}
  if(names.some(name=>name.endsWith(".tmp") || name.endsWith(".write-lock") || name==="update-pending.json"))incomplete("PENDING_WRITE");
  const journals=names.filter(name=>/^[a-zA-Z0-9-]+\.json$/.test(name) && name!=="update-pending.json");
  if(journals.length>PAGE_HISTORY_RUN_LIMIT)incomplete("INVENTORY_INCOMPLETE");
  for(const name of journals.slice(0,PAGE_HISTORY_RUN_LIMIT)){
    const runId=name.slice(0,-5),checks:PageHistoryCheck[]=[];
    if(runId.length>80){incomplete("INVENTORY_INCOMPLETE");continue;}
    result.runs.push({runId,checks});
    let state:RunCheckpoint;
    try {
      if(fs.lstatSync(path.join(runtime,name)).size>16*1024*1024)throw new Error();
      state=readExecutionCheckpoint(runtime,runId);
    } catch {
      checks.push(pageHistoryCheck("evidence","blocked","EVIDENCE_INVALID"));
      result.complete=false;continue;
    }
    try {
      assertDispositionApplicable(runtime,state);
      checks.push(pageHistoryCheck("independence","not_applicable","LOCAL_HISTORY"));
      continue;
    } catch { /* Valid foreign evidence is readable, not operational authority. */ }
    checks.push(pageHistoryCheck("evidence","verified","PROOF_VERIFIED"));
    const match=/^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
    const identity=!!match && match[1]!=="main" && match[1]!==scope.pageId;
    if(!identity)checks.push(pageHistoryCheck("page_identity","blocked","PAGE_IDENTITY_MISSING"));
    const rows=settings.pageRuns?.filter(row=>row.runId===runId) || [];
    const pages=match ? settings.workPages?.filter(page=>page.id===match[1]) || [] : [];
    const mapping=identity && pages.length===1 && rows.length===1 &&
      rows[0].pageId===pages[0].id && rows[0].workflowId===state.workflowId &&
      rows[0].sourceId===match![3] && rows[0].task===(match![2]==="task") &&
      rows[0].revision===state.revision && rows[0].phase===state.phase;
    if(!mapping)checks.push(pageHistoryCheck("page_mapping","blocked",
      rows.length>0 ? "PAGE_MAPPING_INCONSISTENT" : "PAGE_MAPPING_MISSING"));
    if(!identity || !mapping){
      checks.push(pageHistoryCheck("independence","unavailable","PROOF_UNAVAILABLE"));result.complete=false;continue;
    }
    try {
      assertForeignPageIndependent(runtime,state,settings,scope);
      checks.push(pageHistoryCheck("independence","verified","PROOF_VERIFIED"));
    } catch(error) {
      const reason:PageHistoryReason=error instanceof PageHistoryError ? ({
        PAGE_HISTORY_IDENTITY_UNPROVEN:"INDEPENDENCE_UNPROVEN",
        PAGE_HISTORY_DEPENDENCY:"DEPENDENCY_PRESENT",
        PAGE_HISTORY_RESOURCE_CONFLICT:"RESOURCE_CONFLICT",
        PAGE_HISTORY_EVIDENCE_INVALID:"EVIDENCE_INVALID"
      } as const)[error.code] : "EVIDENCE_INVALID";
      checks.push(pageHistoryCheck("independence","blocked",reason));
      if(reason==="EVIDENCE_INVALID")result.complete=false;
    }
  }
  return result;
}
function assertJournals(runtime:string, independent?:(state:RunCheckpoint)=>boolean, foreign?:(state:RunCheckpoint)=>void,permit?:import("./page-archive-permit").ArchivePagePermit):Map<string,RunCheckpoint> {
  assertNoPageHistoryRotation(runtime,permit);
  if (fs.existsSync(path.join(runtime, "update-pending.json"))) throw new Error("Incomplete plugin update requires recovery before execution");
  const checkpoints = new Map<string, RunCheckpoint>();
  for (const name of fs.readdirSync(runtime)) {
    if (name.endsWith(".tmp") || name.endsWith(".write-lock")) throw new Error("Unfinished execution write requires reconciliation");
    if (!/^[a-zA-Z0-9-]+\.json$/.test(name)) continue;
    let state:RunCheckpoint;
    try {state=readExecutionCheckpoint(runtime, name.slice(0, -5));}
    catch(error) {if(foreign)throw new PageHistoryError("PAGE_HISTORY_EVIDENCE_INVALID");throw error;}
    try {assertDispositionApplicable(runtime,state);}
    catch(error) {
      if(!foreign)throw error;
      // Reading validated evidence grants no operational authority. Only the
      // creation-specific proof may retain this claim without applying a decision.
      foreign(state);
      checkpoints.set(state.runId,state);continue;
    }
    // A validated human abandonment accepts uncertainty explicitly. It is not
    // evidence of success or process termination, but releases orchestration.
    if (state.phase === "abandoned" || state.disposition) { checkpoints.set(state.runId, state); continue; }
    if (!["completed", "failed"].includes(state.phase) || state.steps.some(step =>
      step.status === "in_flight" || step.approval || step.result?.cancelled || step.evaluations?.some(item => item.status !== "completed"))) {
      if(!independent?.(state))throw new Error("Unfinished execution or uncertain effect requires reconciliation");
    }
    checkpoints.set(state.runId, state);
  }
  return checkpoints;
}

/** Fail closed when foreign history cannot be tied to one current local claim.
 * No historical path is resolved, translated, rewritten or used as a target.
 * Branch effects/approvals/pending evaluations have no complete dependency proof.
 */
function assertForeignPageIndependent(runtime:string,state:RunCheckpoint,settings:WorkPageSettings,scope:PagePreparationScope):void {
  const deny=()=>{throw new PageHistoryError("PAGE_HISTORY_IDENTITY_UNPROVEN");};
  const match=/^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
  if(!scope.creating || !scope.repository || !scope.branch || !scope.pageId || !scope.vault || !match || match[1]==="main" || match[1]===scope.pageId)deny();
  if(settings.workPages?.some(page=>page.id===scope.pageId) ||
    settings.deletedWorkPages?.some(entry=>entry.page.id===scope.pageId))deny();
  const pages=settings.workPages?.filter(page=>page.id===match![1]) || [];
  const rows=settings.pageRuns?.filter(row=>row.runId===state.runId) || [];
  const page=pages[0],row=rows[0];
  if(pages.length!==1 || rows.length!==1 || row.pageId!==page.id || row.workflowId!==state.workflowId ||
    row.sourceId!==match![3] || row.task!==(match![2]==="task") || row.revision!==state.revision || row.phase!==state.phase ||
    page.kind!=="worktree" || !path.isAbsolute(page.directory) || !page.repository || !path.isAbsolute(page.repository) || !page.branch)deny();
  const catalog=settings as WorkPageSettings & {tasks?:any[];workflows?:any[]};
  const refers=(value:any):boolean=>!!value && typeof value==="object" &&
    (value.runtimeExecution?.runId===state.runId || Array.isArray(value.steps) && value.steps.some(refers));
  if([...(catalog.tasks || []),...(catalog.workflows || [])].some(refers) ||
    page.worktreeRemoval?.status==="pending" || state.steps.some(step=>step.branch || step.approval ||
      step.evaluations?.some(item=>item.status!=="completed")))throw new PageHistoryError("PAGE_HISTORY_DEPENDENCY");
  let requests:ReturnType<typeof readPageCreationRecords>;
  try {requests=readPageCreationRecords(runtime);}
  catch {throw new PageHistoryError("PAGE_HISTORY_EVIDENCE_INVALID");}
  // Retained requests are dependency claims too. Do not release/replay them.
  // Until another pending request's effects are fully classified, fail closed.
  const resolved=(record:typeof requests[number])=>record.stage==="completed" ||
    record.stage==="blocked" && !record.page && !record.preparedEnvironment && !record.registered && !record.launchRunId ||
    record.stage==="created" && record.registered===true && !record.request.launch;
  if(requests.some(record=>!resolved(record) &&
    (record.waitForRuns.includes(state.runId) || record.pageId!==scope.pageId)))
    throw new PageHistoryError("PAGE_HISTORY_DEPENDENCY");
  let resource:string,repository:string,target:string,currentRepository:string;
  try {
    resource=pageResourcePath(page.directory);repository=pageResourcePath(page.repository!);
    target=pageResourcePath(scope.directory);currentRepository=pageResourcePath(scope.repository!);
  }
  catch {return deny();}
  if(repository!==currentRepository || resource!==pageResourcePath(path.join(repository,WORKTREE_FOLDER,page.id)) ||
    target!==pageResourcePath(path.join(currentRepository,WORKTREE_FOLDER,scope.pageId!)))deny();
  // Reserving a branch never depends on the directory still being present.
  // Conservatively reject matching names even across unverifiable repositories.
  if(pageResourcesOverlap(resource,target) || page.branch===scope.branch)
    throw new PageHistoryError("PAGE_HISTORY_RESOURCE_CONFLICT");
  // The retained Page definition, not today's edited source IDs, describes the
  // dependencies of the historical effects. Verify its hash as the run host does.
  let snapshot:any,definition:ReturnType<typeof prepareWorkflowDefinition>;
  try {
    const directory=path.join(runtime,"page-definitions"),file=path.join(directory,state.runId+".json");
    const parent=fs.lstatSync(directory),stat=fs.lstatSync(file);
    if(!parent.isDirectory() || parent.isSymbolicLink() || !stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1 || stat.size>16*1024*1024)throw new Error();
    snapshot=JSON.parse(fs.readFileSync(file,"utf8"));
    const saved=snapshot.definition;
    definition=prepareWorkflowDefinition(saved.workflow,saved.tasks,{...saved.settings,workflows:saved.workflows});
    if(saved.hash!==state.definitionHash || definition.hash!==state.definitionHash ||
      snapshot.pageId!==page.id || snapshot.sourceId!==row.sourceId || snapshot.task!==row.task ||
      definition.workflow.id!==state.workflowId || definition.workflow.workPage?.id!==page.id ||
      snapshot.pageIdentity!==definition.workflow.workPage?.identity)throw new Error();
  } catch {throw new PageHistoryError("PAGE_HISTORY_EVIDENCE_INVALID");}
  const d=state.disposition!,syntax=/^[a-zA-Z]:[\\/]|^\\\\/.test(d.vault) ? path.win32 : path.posix;
  const historical=definition.workflow.workPage.directory;
  const relative=typeof historical==="string" ? syntax.relative(d.vault,historical) : "..";
  // Compare anchored relative identities only; never probe old installation paths
  // and never publish translated bindings or use this to recover old execution.
  if(!relative || syntax.isAbsolute(relative) || relative.split(syntax.sep).includes("..") ||
    pageResourcePath(path.join(scope.vault!,...relative.split(syntax.sep)))!==resource)deny();
  const repositoryRelative=path.relative(scope.vault!,currentRepository);
  if(path.isAbsolute(repositoryRelative) || repositoryRelative.split(path.sep).includes(".."))deny();
  const historicalRepository=syntax.join(d.vault,...repositoryRelative.split(path.sep));
  if(syntax.normalize(historical)!==syntax.join(historicalRepository,WORKTREE_FOLDER,page.id))deny();
  const identity:any[]=[page.id,historical,page.kind,historicalRepository,page.branch];
  if(page.requirementId!==undefined || page.requirementFile!==undefined)
    identity.push({requirementId:page.requirementId,requirementFile:page.requirementFile});
  if(createHash("sha256").update(JSON.stringify(identity)).digest("hex")!==snapshot.pageIdentity)deny();
  const inside=(directory:any)=>{
    if(typeof directory!=="string" || !syntax.isAbsolute(directory))return false;
    const rel=syntax.relative(historical,directory);
    return !syntax.isAbsolute(rel) && !rel.split(syntax.sep).includes("..");
  };
  const workflows=[definition.workflow,...(definition.workflows || [])];
  const prefix=`@page:${page.id}:workflow:`;
  if(!inside(definition.settings.workingDirectory) ||
    [...workflows,...workflows.flatMap(item=>item.steps),...definition.tasks].some(item=>item.branch || item.createBranch || item.handoffBranch ||
      item.concurrency==="exclusive" || item.workingDirectory!==undefined && !inside(item.workingDirectory)) ||
    workflows.some(item=>item!==definition.workflow && !item.id.startsWith(prefix)) ||
    definition.tasks.some(item=>!item.id.startsWith(prefix) || item.interactiveTerminal || item.taskKind==="cli") ||
    workflows.some(item=>item.steps.some((step:any)=>step.branch || step.createBranch)))
    throw new PageHistoryError("PAGE_HISTORY_DEPENDENCY");
}

/** Creation-only proof. Historical uncertainty keeps its resource claim, not a project-wide lock.
 * Hosts must still exclude live writers, preserve their lease and serialize catalog writes.
 * Unknown/Main executions and incomplete writes retain the strict idle requirement.
 */
export function assertPageCreationIdle(runtime:string,settings:WorkPageSettings,scope:PagePreparationScope,permit?:import("./page-archive-permit").ArchivePagePermit):void {
  if(permit&&(scope.pageId!==permit.pageId||scope.directory!==permit.directory||
      scope.repository!==permit.repository||scope.branch!==permit.branch||scope.creating!==true))
    throw new Error("Continuation Page resource identity changed");
  assertNoPageHistoryRotation(runtime,permit);
  validateWorkPages(settings);
  const target=pageResourcePath(scope.directory);
  const checkpoints=assertJournals(runtime,state=>{
    const match=/^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
    if(!match)return false;
    const page=settings.workPages?.find(page=>page.id===match[1]);
    const history=settings.pageRuns?.filter(row=>row.runId===state.runId) || [];
    if(!page || history.some(row=>row.pageId!==page.id || row.workflowId!==state.workflowId) || state.steps.some(step=>step.branch))return false;
    let resource:string;
    try {resource=pageResourcePath(page.directory);}
    catch {throw new PageDirectoryError("PAGE_DIRECTORY_UNAVAILABLE",page.id,page.directory,`Page "${page.name}" (${page.id}) has an unverifiable resource: ${page.directory}. Inspect its folder identity before preparing a Page.`);}
    if(pageResourcesOverlap(resource,target))throw new PageDirectoryError("PAGE_EXECUTION_CONFLICT",page.id,page.directory,`Page "${page.name}" (${page.id}) has unfinished work in ${page.directory}. Wait for its execution or inspect its retained outcome; choose an independent folder for another Page.`);
    return true;
  },state=>assertForeignPageIndependent(runtime,state,settings,scope),permit);
  // Classify foreign history before a local directory diagnostic can disclose
  // its historical path. This does not bypass directory/resource admission.
  assertPageDirectoryAvailable(settings,scope.directory,scope.pageId);
  // Page runs do not publish onto shared task/workflow definitions. Main bindings
  // and legacy execution state must still pass their original, stricter proof.
  assertIdleCatalog(settings,checkpoints);
}

export function assertIdleCatalog(settings: any, checkpoints: Map<string, RunCheckpoint>): void {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Invalid execution configuration");
  for (const kind of ["tasks", "workflows"]) {
    const entries = settings[kind] ?? [];
    if (!Array.isArray(entries)) throw new Error("Invalid execution catalog");
    for (const entry of entries) {
      if (!entry || typeof entry.id !== "string") throw new Error("Invalid execution entry");
      if (entry.status === "running" || entry.pendingCodexApproval) throw new Error("Active execution requires reconciliation");
      const legacy = entry.legacyExecution;
      if (legacy && (legacy.stopState || (kind === "tasks"
        ? !Number.isFinite(Date.parse(legacy.finishedAt)) || !["pending", "completed", "failed"].includes(entry.status)
        : entry.status !== "completed" || !Array.isArray(entry.steps) || entry.steps.some((step: any) => step.status === "running")))) {
        throw new Error("Legacy execution outcome is unconfirmed");
      }
      const binding = entry.runtimeExecution;
      if (!binding) continue;
      const checkpoint = checkpoints.get(binding.runId);
      if (!checkpoint) throw new Error("Execution binding requires reconciliation");
      validateProgressBinding({id: kind === "workflows" ? entry.id : binding.workflowId, runtimeExecution: binding}, checkpoint, binding.runId);
      if(checkpoint.abandonment) {
        // readExecutionCheckpoint has proven the complete original snapshot.
        // Only its exact prior binding (or the exact projected terminal binding)
        // can refer to this decision. Never relax general progress recovery.
        const d=checkpoint.abandonment;
        if(kind==='tasks' && checkpoint.workflowId.startsWith('@task:') && checkpoint.workflowId!==`@task:${entry.id}`)throw new Error("Abandonment standalone task identity mismatch");
        const prior=binding.revision===d.previousRevision && binding.phase===d.previousPhase;
        const projected=binding.revision===checkpoint.revision && binding.phase==='abandoned' && !binding.requiresReconciliation;
        if(binding.definitionHash!==checkpoint.definitionHash || !prior && !projected)throw new Error("Abandonment binding phase, hash or revision mismatch");
        if(kind==='tasks' || binding.stepId!==undefined || binding.stepIndex!==undefined) {
          const index=binding.stepIndex;
          // Standalone projection is published even before its first begin():
          // its historical index is -1, and only the original next step exists.
          const unstartedTask=kind==='tasks' && checkpoint.workflowId===`@task:${entry.id}` && checkpoint.steps.length===0 &&
            d.previousPhase==='ready' && binding.stepId==='task' && d.previousNextStepId==='task' && (index===undefined || index===-1);
          if(!unstartedTask && (typeof binding.stepId!=='string' || !checkpoint.steps.some(step=>step.stepId===binding.stepId) ||
            index!==undefined && (!Number.isSafeInteger(index) || index<0 || checkpoint.steps[index]?.stepId!==binding.stepId))) {
            throw new Error("Abandonment binding step or index mismatch");
          }
        }
      } else if(binding.requiresReconciliation && !checkpoint.disposition) throw new Error("Execution binding requires reconciliation");
      if (kind === "tasks" && checkpoint.workflowId !== `@task:${entry.id}` && !checkpoint.steps.some(step => step.stepId === binding.stepId)) {
        throw new Error("Bound task step is absent from its journal");
      }
    }
  }
}

export function assertInstalledExecutionIdle(directory: string, memorySettings?: unknown): void {
  const checkpoints = assertIdleJournals(path.join(directory, "runtime"));
  const file = path.join(directory, "data.json");
  if (fs.existsSync(file + ".write-lock") || fs.existsSync(file + '.write-intent') || fs.readdirSync(directory).some(name => name.startsWith("data.json.") && name.endsWith(".tmp"))) {
    throw new Error("Unfinished configuration write requires reconciliation");
  }
  let stat: fs.Stats | undefined;
  try { stat = fs.lstatSync(file); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  if (stat) {
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe execution configuration");
    assertIdleCatalog(JSON.parse(fs.readFileSync(file, "utf8")), checkpoints);
  }
  if (memorySettings !== undefined) assertIdleCatalog(memorySettings, checkpoints);
}

// The host does not await the outgoing Dashboard's save. Before taking a
// catalog snapshot, startup may wait for the initial SettingsWriter queue
// (1.6.1 atomic rename) or saveData truncation (1.6.0). This is read-only;
// recovery, release and execution retain their synchronous fail-closed checks.
export function waitForInstalledCatalog(directory: string, assertOwner: () => void, allowPendingRuns?: boolean, cooperative?: false): Promise<() => void>;
export function waitForInstalledCatalog(directory: string, assertOwner: () => void, allowPendingRuns: boolean, cooperative: true): Promise<() => Promise<void>>;
export async function waitForInstalledCatalog(directory: string, assertOwner: () => void, allowPendingRuns = false, cooperative = false): Promise<(() => void) | (() => Promise<void>)> {
  const file = path.join(directory, "data.json");
  // A verified package may open its recovery-capable UI with unfinished runs.
  // Installation/release/recovery proofs keep the stricter default idle checks.
  const checkCatalog = (settings: any, checkpoints: Map<string, RunCheckpoint>) => {
    if (!allowPendingRuns) return assertIdleCatalog(settings, checkpoints);
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Invalid execution configuration");
    for (const kind of ["tasks", "workflows"]) {
      if (!Array.isArray(settings[kind] ?? []) || (settings[kind] ?? []).some((entry: any) => !entry || typeof entry.id !== "string")) throw new Error("Invalid execution catalog");
    }
  };
  const lock = file + ".write-lock";
  const identity = (stat: fs.Stats) => `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
  const directoryIdentity = identity(fs.lstatSync(directory));
  let fileIdentity: string | null | undefined;
  let initial = true, writer: { identity: string; token: string; catalog: string | null } | undefined, writerFinished = false;
  const temporaryIdentities = new Map<string, string>();
  const regularStat = (target: string): fs.Stats | undefined => {
    let stat: fs.Stats;
    try { stat = fs.lstatSync(target); } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe execution configuration or write marker");
    return stat;
  };
  // Tiny legacy catalogs stay in the original indivisible observation path:
  // yielding there can miss several queued atomic commits and their inode proof.
  const asyncCatalog = cooperative && (regularStat(file)?.size || 0) > 256 * 1024;
  const checkContext = () => {
    // Callers already hold the execution lease. Its acquisition excludes a
    // pending recovery; a recoverer cannot pass inspection with a live owner.
    if (identity(fs.lstatSync(directory)) !== directoryIdentity) throw new Error("Installation identity changed during startup");
    assertOwner();
  };
  const pendingWriter = (): boolean => {
    checkContext();
    const stat = regularStat(lock);
    const temporaries = fs.readdirSync(directory).filter(name => name.startsWith("data.json.") && name.endsWith(".tmp"));
    if (stat) {
      if(stat.size>16384)throw new Error('Unsafe configuration write lock size');
      const token = parseSettingsWriteLock(fs.readFileSync(lock,'utf8')).token;
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(token)) throw new Error("Unsafe configuration write lock token");
      const intentStat=regularStat(file+'.write-intent');
      if(intentStat){if(intentStat.size>16384||JSON.parse(fs.readFileSync(file+'.write-intent','utf8')).token!==token)throw new Error('Configuration write intent identity changed');}
      if (!writer) {
        if (!initial) throw new Error("Configuration write started after startup snapshot");
        const catalog = regularStat(file);
        writer = { identity: identity(stat), token, catalog: catalog ? identity(catalog) : null };
      } else if (writerFinished || writer.identity !== identity(stat) || writer.token !== token) {
        // Each queued save gets a NEW lock and UUID. A token change alone is
        // not proof of a queue: require the predecessor's observed temporary
        // inode to have become data.json, and its old path to be absent. This
        // is a read-only, conservative proof of an atomic commit, not recovery
        // of an unknown writer. Missed/unverifiable transitions fail closed.
        const catalog = regularStat(file);
        const catalogIdentity = catalog ? identity(catalog) : null;
        const committed = [...temporaryIdentities].some(([name, id]) =>
          id === catalogIdentity && !regularStat(path.join(directory, name)));
        if (writer.identity === identity(stat) || writer.token === token ||
            catalogIdentity === writer.catalog || !committed) {
          throw new Error("Configuration write lock ownership changed without an observed atomic commit");
        }
        writer = { identity: identity(stat), token, catalog: catalogIdentity };
        writerFinished = false;
        temporaryIdentities.clear();
        // A gap between queued saves is not the final quiescent snapshot.
        // Only this proved transition permits repinning before we return.
        fileIdentity = undefined;
      }
      const after = regularStat(lock);
      if (!after || identity(after) !== writer.identity) throw new Error("Configuration write lock ownership changed");
      // Only the outgoing writer in this renderer can be finishing a save.
      // A foreign/abandoned temporary is not an invitation to recover it.
      for (const name of temporaries) {
        if(intentStat&&name==='data.json.write-intent.'+token+'.tmp'){regularStat(path.join(directory,name));continue;}
        if (!new RegExp(`^data\\.json\\.${process.pid}\\.[0-9]+\\.[0-9a-f]+\\.tmp$`).test(name)) throw new Error("Unsafe configuration temporary writer");
        const temporary = regularStat(path.join(directory, name));
        if (!temporary) continue; // It may have just been atomically renamed.
        const before = temporaryIdentities.get(name);
        if (before && before !== identity(temporary)) throw new Error("Configuration temporary identity changed");
        temporaryIdentities.set(name, identity(temporary));
      }
      regularStat(file);
      initial = false;
      return true;
    }
    if (temporaries.length || regularStat(file+'.write-intent')) throw new Error("Unfinished configuration write requires reconciliation");
    writerFinished = Boolean(writer);
    initial = false;
    return false;
  };
  const read = (): string | null => {
    checkContext();
    if (regularStat(lock) || fs.readdirSync(directory).some(name => name.startsWith("data.json.") && name.endsWith(".tmp"))) {
      throw new Error("Unfinished configuration write requires reconciliation");
    }
    const stat = regularStat(file);
    const currentIdentity = stat ? identity(stat) : null;
    // Pin only after the initial writer has removed its lock and temporaries.
    // Its atomic rename changes the inode legitimately. From this first
    // quiescent snapshot onward even a byte-identical replacement is rejected.
    if (fileIdentity === undefined) fileIdentity = currentIdentity;
    if (fileIdentity !== currentIdentity) throw new Error("Configuration identity changed during startup");
    if (!stat) return null;
    const fd = fs.openSync(file, "r");
    try {
      if (identity(fs.fstatSync(fd)) !== fileIdentity) throw new Error("Configuration identity changed during startup");
      const value = fs.readFileSync(fd, "utf8");
      if (identity(fs.lstatSync(file)) !== fileIdentity) throw new Error("Configuration identity changed during startup");
      return value;
    } finally { fs.closeSync(fd); }
  };
  const retryRead = new Error("Observed historical writer advanced during asynchronous read");
  const checkReadMarkers = () => {
    if (regularStat(lock) || fs.readdirSync(directory).some(name => name.startsWith("data.json.") && name.endsWith(".tmp"))) {
      // Only the already observed historical queue may advance while I/O yields.
      // pendingWriter still requires the predecessor temporary/inode proof.
      if (writer && pendingWriter()) throw retryRead;
      throw new Error("Unfinished configuration write requires reconciliation");
    }
  };
  const readAsync = async (): Promise<string | null> => {
    checkContext();
    checkReadMarkers();
    const stat = regularStat(file), currentIdentity = stat ? identity(stat) : null;
    if (fileIdentity === undefined) fileIdentity = currentIdentity;
    if (fileIdentity !== currentIdentity) throw new Error("Configuration identity changed during startup");
    const value = await readSettingsTextAsync(file);
    checkContext();
    checkReadMarkers();
    const after = regularStat(file);
    if ((after ? identity(after) : null) !== fileIdentity) throw new Error("Configuration identity changed during startup");
    return value;
  };
  const readAsyncFingerprint = async (): Promise<string | null> => {
    checkContext(); checkReadMarkers();
    const before = regularStat(file);
    if ((before ? identity(before) : null) !== fileIdentity) throw new Error("Configuration identity changed during startup");
    const currentHash = await settingsFingerprint(file);
    checkContext(); checkReadMarkers();
    const after = regularStat(file);
    if ((after ? identity(after) : null) !== fileIdentity) throw new Error("Configuration identity changed during startup");
    return currentHash;
  };
  const makeAsyncGuard = (expectedHash: string | null) => async () => {
    if (await readAsyncFingerprint() !== expectedHash) throw new Error("Configuration changed after startup validation; retry safely");
    if (!allowPendingRuns) {
      const current = await readAsync();
      checkCatalog(current === null ? {} : await parseCooperatively(current), assertIdleJournals(path.join(directory, "runtime")));
      if (current !== null && await hashTextCooperatively(current) !== expectedHash) throw new Error("Configuration changed after startup validation; retry safely");
      checkContext();
    }
  };
  const startedAt = performance.now();
  const deadline = startedAt + 2_000;
  // This budget bounds waiting for invalid/unstable legacy bytes, not useful
  // cooperative processing of a valid catalog. The observed writer's separate
  // wall-clock deadline below is never extended.
  let validProcessingMs = 0;
  // A historical Dashboard queues multiple atomic saves. Under native load
  // five legitimate saves exceeded the former 2s TOTAL budget. Allow 10s for
  // that observed queue (5x the old budget), including final stabilization.
  // Never renew this deadline on notifications or commits: a stuck/endless
  // writer still fails closed. Legacy JSON truncation keeps its 2s budget.
  const writerDeadline = startedAt + 10_000;
  let previous: string | null | undefined, stableSince = performance.now();
  let validated: {hash: string | null; settings: unknown} | undefined;
  // Wake on directory changes as well as the bounded polling fallback. A
  // historical queue can commit several files inside a 25ms polling interval.
  // Notifications never authorize a transition: the inode proof above does.
  let wake: (() => void) | undefined, changed = false;
  const watcher = fs.watch(directory, () => { changed = true; wake?.(); });
  let watchError: Error | undefined;
  watcher.on("error", error => { watchError = error; wake?.(); });
  const wait = async () => {
    if (changed) { changed = false; return; }
    const controller = new AbortController();
    try {
      await Promise.race([
        new Promise<void>(resolve => { wake = resolve; }),
        delay(25, undefined, { signal: controller.signal }).catch(error => {
          if (error.name !== "AbortError") throw error;
        })
      ]);
    } finally { wake = undefined; changed = false; controller.abort(); }
  };
  try { while (true) {
    if (watchError) throw watchError;
    checkContext();
    const checkpoints = allowPendingRuns ? new Map<string, RunCheckpoint>() : assertIdleJournals(path.join(directory, "runtime"));
    if (pendingWriter()) {
      // Atomic writers never truncate the installed catalog. Do not let a
      // finishing UI save hide already persisted uncertainty or corruption.
      const current = regularStat(file);
      if (current) {
        const settings = asyncCatalog ? await parseCooperatively((await readSettingsTextAsync(file))!) : JSON.parse(fs.readFileSync(file, "utf8"));
        assertIdleCatalog(settings, assertIdleJournals(path.join(directory, "runtime")));
      }
      if (performance.now() >= writerDeadline) throw new Error("Unfinished configuration write requires reconciliation; startup wait expired");
      stableSince = performance.now();
      await wait();
      continue;
    }
    const processingStarted = performance.now();
    let value: string | null = null, settings: unknown, valid = true, reused = false;
    let comparison: string | null;
    try {
      if (asyncCatalog && validated) {
        comparison = await readAsyncFingerprint();
        if (comparison === validated.hash) { settings = validated.settings; reused = true; }
      }
      if (!reused) value = asyncCatalog ? await readAsync() : read();
    }
    catch (error) {
      if (error !== retryRead) throw error;
      if (performance.now() >= writerDeadline) throw new Error("Unfinished configuration write requires reconciliation; startup wait expired");
      stableSince = performance.now();
      await wait();
      continue;
    }
    if (!reused) {
      try { settings = value === null ? null : asyncCatalog ? await parseCooperatively(value) : JSON.parse(value); }
      catch (error) { if (!(error instanceof SyntaxError)) throw error; valid = false; }
      comparison = asyncCatalog && value !== null ? await hashTextCooperatively(value) : value;
    }
    // Retry syntax only, never invalid catalogs, uncertain journals or owners.
    if (valid && (reused ? comparison! !== null : value !== null)) checkCatalog(settings, checkpoints);
    // Retain just the parsed snapshot. Later observations hash bounded file
    // chunks and repeat identity/marker/journal checks, without another full
    // encoded string and object graph. Never reuse data after a byte change.
    if (asyncCatalog) validated = valid ? {hash: comparison!, settings} : undefined;
    if (asyncCatalog && valid && !writer) validProcessingMs += performance.now() - processingStarted;
    if (!valid || previous !== comparison!) stableSince = performance.now();
    previous = valid ? comparison! : undefined;
    if (writer && performance.now() >= writerDeadline) throw new Error("AutoOC configuration did not become valid and stable during startup; retry after the legacy writer finishes");
    if (valid && performance.now() - stableSince >= 100) {
      if (asyncCatalog) return makeAsyncGuard(comparison!);
      if (cooperative) return async () => {
        const current = read();
        if (current !== value) throw new Error("Configuration changed after startup validation; retry safely");
        if (!allowPendingRuns) assertInstalledExecutionIdle(directory);
      };
      return () => {
        const current = read();
        if (current !== value) throw new Error("Configuration changed after startup validation; retry safely");
        if (!allowPendingRuns) assertInstalledExecutionIdle(directory);
      };
    }
    if (performance.now() - validProcessingMs >= deadline && !writer) throw new Error("AutoOC configuration did not become valid and stable during startup; retry after the legacy writer finishes");
    await wait();
  } } finally { watcher.close(); }
}
