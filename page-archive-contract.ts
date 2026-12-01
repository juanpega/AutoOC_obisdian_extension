import {validPageHistoryReviewRequest,type PageHistoryReviewRequest} from "./page-history-review";
import {createHash} from "crypto";
export type ArchiveAction="plan-page-archive"|"apply-page-archive"|"recover-page-archive";
export type ArchiveDecision=PageHistoryReviewRequest & {reviewHash:string;planHash?:string};
export interface ArchiveCommand {command:"page-history-archive";action:ArchiveAction;request:ArchiveDecision;
  workflowId?:never;taskId?:never;stepId?:never;pageId?:never;runId?:never}
export function validArchiveDecision(action:string,q:any):q is ArchiveDecision {
  return ["plan-page-archive","apply-page-archive","recover-page-archive"].includes(action)&&q&&typeof q==="object"&&
    Object.keys(q).every(k=>["requestId","selectedRunIds","reviewHash",...(action==="plan-page-archive"?[]:["planHash"])].includes(k))&&
    validPageHistoryReviewRequest({requestId:q.requestId,selectedRunIds:q.selectedRunIds})&&typeof q.reviewHash==="string"&&/^[a-f0-9]{64}$/.test(q.reviewHash)&&
    (action==="plan-page-archive"||typeof q.planHash==="string"&&/^[a-f0-9]{64}$/.test(q.planHash));
}
export function validArchiveResult(cmd:ArchiveCommand,r:any){
  if(cmd.action==="plan-page-archive")return r?.status==="planned"&&r.requestId===cmd.request.requestId&&r.reviewHash===cmd.request.reviewHash&&/^[a-f0-9]{64}$/.test(r.planHash)&&r.unknownEffectsPreserved===true;
  return r?.requestId==="continue-"+createHash("sha256").update(cmd.request.requestId).digest("hex")&&
    r.pageId===cmd.request.reviewHash.slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5")&&typeof r.created==="boolean";
}
