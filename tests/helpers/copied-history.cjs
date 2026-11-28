// Complete synthetic Windows-origin evidence, shared by built CLI/lifecycle tests.
// No original vault data or source-installation filesystem is consulted.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
module.exports=function copiedHistory(runtime,config,{runId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',workflowId='portable',pageId,source='C:\\source\\vault'}={}) {
  const task={id:'portable-task',name:'Historical task',taskKind:'code',scheduleType:'manual',status:'failed',
    code:'throw Error("Historical task must never execute");'};
  const workflow={id:'portable',name:'Historical workflow',status:'failed',steps:[{id:'a',stepKind:'task',taskId:task.id}]};
  config.tasks.push(task);config.workflows.push(workflow);
  const definitionHash=require('../../autooc-runtime.cjs').prepareWorkflowDefinition(workflow,config.tasks,config).hash;
  const prior={schemaVersion:1,runId,workflowId,definitionHash,revision:3,phase:'failed',nextStepId:null,
    steps:[{stepId:'a',status:'failed',output:'historical output',
      branch:{directory:path.win32.join(source,'branch'),name:'historical'},
      result:{succeeded:false,output:'unknown effect',cancelled:true}}]};
  const bytes=JSON.stringify(prior),state={...prior,revision:4,disposition:{
    at:'2026-11-28T00:00:00.000Z',reason:'Synthetic prior human decision',outcome:'unknown',acknowledgedUnknownEffects:true,
    previousRevision:3,snapshot:`disposition-${runId}-3.snapshot`,
    snapshotHash:createHash('sha256').update(bytes).digest('hex'),
    vault:source,installationDirectory:path.win32.join(source,'.obsidian','plugins','auto-oc'),
    runtimeDirectory:path.win32.join(source,'.obsidian','plugins','auto-oc','runtime'),
    vaultIdentity:'old-vault',installationIdentity:'old-installation',runtimeIdentity:'old-runtime',
    workflowId,runId,definitionHash,causes:['0:cancelled']}};
  if(!pageId) {
    const binding={runId,workflowId,definitionHash,revision:3,phase:'failed',requiresReconciliation:true};
    workflow.runtimeExecution={...binding};task.runtimeExecution={...binding,stepId:'a',stepIndex:0};
  } else {
    config.pageRuns=[...(config.pageRuns||[]),{pageId,sourceId:'portable',task:false,workflowId,runId,definitionHash,
      name:'Historical workflow',phase:'failed',revision:4,createdAt:'2026-11-28T00:00:00.000Z',uncertain:true}];
  }
  fs.mkdirSync(runtime,{recursive:true});
  const journal=path.join(runtime,runId+'.json'),snapshot=path.join(runtime,state.disposition.snapshot);
  fs.writeFileSync(journal,JSON.stringify(state));fs.writeFileSync(snapshot,bytes);
  const originals=[journal,snapshot].map(file=>fs.readFileSync(file));
  return {state,journal,snapshot,assertUnchanged(assert) {
    [journal,snapshot].forEach((file,i)=>assert.deepEqual(fs.readFileSync(file),originals[i]));
  }};
};
