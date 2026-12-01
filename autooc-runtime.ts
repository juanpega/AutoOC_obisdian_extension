/** Experimental Node entry point for the shared execution services.
 * Callers authorize trusted definitions and paths before execution. This is
 * not a sandbox, nor a replacement for the unfinished plugin coordination.
 */
export { prepareWorkflowDefinition } from "./workflow-definition";
export { runCodeWorkflowHost } from "./code-workflow-host";
export { persistWorkflowProgress } from "./workflow-catalog-progress";
export { runInstalledWorkflow } from "./installed-workflow-host";
export { resolveInstalledWorkflowLocation } from "./installed-workflow-location";
export type { InstalledWorkflowLocation } from "./installed-workflow-location";
export { requestWorkflowStop } from "./workflow-stop";
export { abandonInstalledExecution } from "./execution-abandonment";
export { inspectTerminalExecution, disposeTerminalExecution } from "./execution-abandonment";
export { maintainRelease } from "./release-maintenance";
export { answerWorkflowApproval } from "./workflow-approval";
export { createWorkflowEvaluator } from "./workflow-evaluation";
export { installRelease, verifyRelease, RELEASE_FILES, RELEASE_DESCRIPTOR } from "./release-update";
export { acquireExecutionLease } from "./execution-lease";
export { recoverExecutionLease, readExecutionLeaseOwner } from "./execution-lease";
export { createCodexWorkflowAdapter } from "./codex-workflow-adapter";
export { createCodeWorkflowAdapter } from "./code-workflow-adapter";
export { createWorkflowTaskAdapter, combineWorkflowTaskAdapters } from "./workflow-task-adapters";
export type { PreparedWorkflow } from "./workflow-definition";
export type { RunCheckpoint } from "./execution-journal";

export { executionCoordinator, validateConcurrency } from "./execution-coordinator";
export { createPageCreationService, inspectPageCreation, readPageCreationRequest } from "./page-creation";
export {inspectPageHistory} from "./page-history-inspection";
export {inspectPageHistoryArchive} from "./page-history-archive-inspection";
export { createStandalonePage, runStandaloneWorkflowWithPages,reviewStandalonePageHistory } from "./standalone-pages";
export type { ConcurrencyPolicy } from "./execution-coordinator";

// Private terminal host entry point; importing the runtime never starts a host.
import { startTerminalSessionHost } from "./terminal-session-host";
if (require.main === module && process.argv[2] === "--autooc-terminal-host") startTerminalSessionHost();
export {inspectPluginRequest,followPluginRequest,startPluginRequestPump} from "./cli-plugin-requests";
export {readExecutionTimings} from "./execution-timing";
