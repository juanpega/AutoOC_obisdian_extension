const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');

// Synthetic copied Windows evidence only; no real catalog or execution output.
module.exports=function foreignCreation(f,prepare,options={}) {
  const runtime=path.join(f.installation,'runtime');fs.mkdirSync(runtime,{recursive:true});
  const historical='C:\\historical\\vault\\project\\.autooc\\worktrees\\old';
  const identity=crypto.createHash('sha256').update(JSON.stringify(['old',historical,'worktree','C:\\historical\\vault\\project','feat/old'])).digest('hex');
  const workflow={id:'@page:old:workflow:child',
    workPage:{id:'old',identity,directory:historical,objective:'PRIVATE_OBJECTIVE'},
    steps:[{id:'a',stepKind:'code',code:'output="done";',codeAllowVault:true}]};
  if(options.legacyMain){workflow.id='legacy-main';delete workflow.workPage;}
  options.workflow?.(workflow);
  const definition=prepare(workflow,[],{workingDirectory:historical});
  const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
  const prior={schemaVersion:1,runId:options.runId || 'f0e1',workflowId:definition.workflow.id,definitionHash:definition.hash,
    revision:3,phase:'failed',nextStepId:null,steps:[{stepId:'a',status:'failed',output:'PRIVATE_HISTORY',
      result:{succeeded:false,output:'PRIVATE_RESULT',cancelled:true}}]};
  options.prior?.(prior);
  const original=JSON.stringify(prior),state={...prior,revision:4,disposition:{
    at:'2026-11-28T00:00:00.000Z',reason:'PRIVATE_REASON',outcome:'unknown',acknowledgedUnknownEffects:true,
    previousRevision:3,snapshot:`disposition-${prior.runId}-3.snapshot`,snapshotHash:sha(original),
    vault:'C:\\historical\\vault',installationDirectory:'C:\\historical\\vault\\.obsidian\\plugins\\auto-oc',
    runtimeDirectory:'C:\\historical\\vault\\.obsidian\\plugins\\auto-oc\\runtime',
    vaultIdentity:'old-vault',installationIdentity:'old-installation',runtimeIdentity:'old-runtime',
    workflowId:prior.workflowId,runId:prior.runId,definitionHash:prior.definitionHash,
    causes:['0:cancelled',...(prior.steps[0].evaluations || []).filter(e=>e.status!=='completed').map(e=>'0:evaluation:'+e.key)]}};
  const files=[path.join(runtime,state.runId+'.json'),path.join(runtime,state.disposition.snapshot),
    path.join(runtime,'page-definitions',state.runId+'.json')];
  fs.mkdirSync(path.dirname(files[2]),{recursive:true});
  fs.writeFileSync(files[0],JSON.stringify(state));fs.writeFileSync(files[1],original);
  fs.writeFileSync(files[2],JSON.stringify(options.legacyMain ? {definition} : {pageId:'old',sourceId:'child',task:false,pageIdentity:identity,definition}));
  const page={id:'old',name:'Old',objective:'PRIVATE_OBJECTIVE',kind:'worktree',archived:true,
    directory:path.join(f.repo,'.autooc/worktrees/old'),repository:f.repo,branch:'feat/old',workflowIds:[],taskIds:[]};
  const row={pageId:'old',sourceId:'child',task:false,runId:state.runId,workflowId:state.workflowId,name:'Old',
    phase:state.phase,revision:state.revision,createdAt:'2026-11-28T00:00:00.000Z',uncertain:true};
  if(!options.legacyMain){f.config.workPages=[page];f.config.pageRuns=[row];}
  f.write();
  return {state,page,row,files,hashes:()=>files.map(file=>sha(fs.readFileSync(file)))};
};
