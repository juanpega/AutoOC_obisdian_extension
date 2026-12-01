/** Public diagnostics contain only bounded identities and fixed vocabulary.
 * This is an assessment, never an admission token or archival authorization.
 */
export const PAGE_HISTORY_RUN_LIMIT = 64;
export const pageHistoryActions = {
  EVIDENCE_INVALID: "Preserve the evidence and inspect its integrity before any retry.",
  PAGE_IDENTITY_MISSING: "Preserve this unattributed run; missing Page identity is not independence.",
  PAGE_MAPPING_MISSING: "Preserve the original mapping evidence; do not fabricate a Page/run mapping.",
  PAGE_MAPPING_INCONSISTENT: "Inspect the inconsistent retained Page/run mapping; do not rewrite historical attribution.",
  INDEPENDENCE_UNPROVEN: "Inspect retained identity and resource evidence; do not bypass admission.",
  DEPENDENCY_PRESENT: "Inspect the retained dependency in its owning installation; do not release it.",
  RESOURCE_CONFLICT: "Choose independent resources; preserve the historical reservation.",
  PROOF_UNAVAILABLE: "Resolve the preceding evidence or identity checks before assessing independence.",
  PROOF_VERIFIED: "Retain the evidence; creation still requires all current owner and admission checks.",
  LOCAL_HISTORY: "Use normal execution inspection; this assessment grants no local recovery authority.",
  INVENTORY_INCOMPLETE: "Inspect the incomplete inventory before any history operation.",
  PENDING_WRITE: "Use the supported interrupted-write or update inspection procedure before retrying."
} as const;
export type PageHistoryReason = keyof typeof pageHistoryActions;
export interface PageHistoryCheck {
  check: "evidence" | "page_identity" | "page_mapping" | "independence" | "inventory";
  status: "blocked" | "unavailable" | "verified" | "not_applicable";
  reason: PageHistoryReason;
  nextAction: string;
}
export interface PageHistoryAssessment {
  schemaVersion: 1;
  complete: boolean;
  runs: {runId: string; checks: PageHistoryCheck[]}[];
  checks: PageHistoryCheck[];
}
export function pageHistoryCheck(check:PageHistoryCheck["check"],status:PageHistoryCheck["status"],reason:PageHistoryReason):PageHistoryCheck {
  return {check,status,reason,nextAction:pageHistoryActions[reason]};
}
const keys=(value:any,allowed:string[])=>value && typeof value==="object" && !Array.isArray(value) &&
  Object.keys(value).every(key=>allowed.includes(key));
export function validPageHistoryAssessment(value:any):value is PageHistoryAssessment {
  const semantics:Record<PageHistoryReason,[PageHistoryCheck["check"][],PageHistoryCheck["status"]]>={
    EVIDENCE_INVALID:[["evidence","independence"],"blocked"],
    PAGE_IDENTITY_MISSING:[["page_identity"],"blocked"],
    PAGE_MAPPING_MISSING:[["page_mapping"],"blocked"],
    PAGE_MAPPING_INCONSISTENT:[["page_mapping"],"blocked"],
    INDEPENDENCE_UNPROVEN:[["independence"],"blocked"],
    DEPENDENCY_PRESENT:[["independence"],"blocked"],
    RESOURCE_CONFLICT:[["independence"],"blocked"],
    PROOF_UNAVAILABLE:[["independence"],"unavailable"],
    PROOF_VERIFIED:[["evidence","independence"],"verified"],
    LOCAL_HISTORY:[["independence"],"not_applicable"],
    INVENTORY_INCOMPLETE:[["inventory"],"unavailable"],
    PENDING_WRITE:[["inventory"],"unavailable"]
  };
  const check=(item:any)=>keys(item,["check","status","reason","nextAction"]) &&
    Object.prototype.hasOwnProperty.call(pageHistoryActions,item.reason) &&
    semantics[item.reason as PageHistoryReason][0].includes(item.check) &&
    semantics[item.reason as PageHistoryReason][1]===item.status &&
    item.nextAction===pageHistoryActions[item.reason as PageHistoryReason];
  return keys(value,["schemaVersion","complete","runs","checks"]) && value.schemaVersion===1 &&
    typeof value.complete==="boolean" && Array.isArray(value.checks) && value.checks.length<=4 && value.checks.every(check) &&
    value.checks.every((item:any)=>item.check==="inventory") &&
    new Set(value.checks.map((item:any)=>item.reason)).size===value.checks.length &&
    Array.isArray(value.runs) && value.runs.length<=PAGE_HISTORY_RUN_LIMIT &&
    value.runs.every((run:any,index:number)=>keys(run,["runId","checks"]) &&
      typeof run.runId==="string" && /^[a-zA-Z0-9-]{1,80}$/.test(run.runId) &&
      (index===0 || value.runs[index-1].runId<run.runId) &&
      Array.isArray(run.checks) && run.checks.length>=1 && run.checks.length<=4 && run.checks.every(check) &&
      run.checks.every((item:any)=>item.check!=="inventory") &&
      new Set(run.checks.map((item:any)=>item.check)).size===run.checks.length) &&
    (!value.complete || ![...value.checks,...value.runs.flatMap((run:any)=>run.checks)]
      .some((item:any)=>item.status==="unavailable" || item.reason==="EVIDENCE_INVALID"));
}
