const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const {execFileSync,spawn}=require('node:child_process');
const runtime=require('../autooc-runtime.cjs'),cli=path.resolve(__dirname,'../autooc-cli.cjs');
function fixture(t){
  const vault=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-create-page-'))),installation=path.join(vault,'.obsidian/plugins/auto-oc');
  fs.mkdirSync(installation,{recursive:true});
  const file=path.join(installation,'data.json'),repo=path.join(vault,'project');fs.mkdirSync(repo);
  const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',...args],{cwd:repo,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b','main');fs.writeFileSync(path.join(repo,'README.md'),'fixture');git('add','README.md');git('commit','-m','fixture');
  const config={tasks:[{id:'child-task',name:'Child task',taskKind:'code',codeAllowVault:true,code:'vault.append("effect.txt","task"); output="done";'}],
    workflows:[{id:'child',name:'Child workflow',steps:[{id:'write',stepKind:'code',codeAllowVault:true,code:'vault.append("effect.txt",vault.read(".autooc/requirement.md")); output="done";'}]}],worktreesEnabled:true};
  const write=()=>fs.writeFileSync(file,JSON.stringify(config));write();
  const cleanups=[];t.after(async()=>{for(const cleanup of cleanups)await cleanup();assert.equal(path.dirname(fs.realpathSync.native(vault)),fs.realpathSync.native(os.tmpdir()));assert.match(path.basename(vault),/^autooc-create-page-/);fs.rmSync(vault,{recursive:true,force:true});});
  const request=(extra={})=>({requestId:'req-1',name:'Requirement',objective:'PRIVATE_OBJECTIVE',mode:'create',repository:repo,branch:'feat/requirement',base:'main',allowGitignoreUpdate:true,...extra});
  const inspect=id=>runtime.inspectPageCreation(path.join(installation,'runtime'),id||'req-1');
  return {vault,installation,file,repo,git,config,write,request,inspect,cleanups};
}
function call(args){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[cli,...args],{windowsHide:true}),timer=setTimeout(()=>child.kill(),40000);let stdout='',stderr='';
    child.stdout.on('data',s=>stdout+=s);child.stderr.on('data',s=>stderr+=s);
    child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('close',code=>{clearTimeout(timer);resolve({code,stdout,stderr,value:stdout.trim()?JSON.parse(stdout):undefined});});
  });
}
function foreignCreation(f,options){
  const mod={exports:{}};
  new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../workflow-definition.ts')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,mod,mod.exports);
  return require('./helpers/foreign-creation.cjs')(f,mod.exports.prepareWorkflowDefinition,options);
}
function historyAssessmentModule(){
  const mod={exports:{}};
  new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../execution-idle.ts')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,mod,mod.exports);
  return mod.exports;
}
test('read-only assessment reports both unmapped Main runs and separate failed identity/mapping checks',t=>{
  const f=fixture(t),history=['f002','f001'].map(runId=>foreignCreation(f,{legacyMain:true,runId}));
  const before=history.map(old=>old.hashes()),catalog=fs.readFileSync(f.file);
  const api=historyAssessmentModule(),runtimeDir=path.join(f.installation,'runtime');
  const scope={creating:true,repository:f.repo,directory:path.join(f.repo,'.autooc/worktrees/new'),branch:'feat/new',pageId:'new',vault:f.vault};
  const result=api.inspectPageCreationHistory(runtimeDir,f.config,scope);
  assert.equal(result.schemaVersion,1);assert.equal(result.complete,false,'downstream independence remains unproven');
  assert.deepEqual(result.runs.map(run=>run.runId),['f001','f002']);
  for(const run of result.runs){
    assert.deepEqual(run.checks.filter(check=>check.status==='blocked').map(check=>[check.check,check.reason]),[
      ['page_identity','PAGE_IDENTITY_MISSING'],['page_mapping','PAGE_MAPPING_MISSING']
    ]);
    assert.ok(run.checks.some(check=>check.check==='independence' && check.status==='unavailable'));
    assert.ok(run.checks.every(check=>typeof check.nextAction==='string' && check.nextAction.length));
  }
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|historical|legacy-main|C:\\/);
  assert.deepEqual(history.map(old=>old.hashes()),before);assert.deepEqual(fs.readFileSync(f.file),catalog);
  assert.throws(()=>api.assertPageCreationIdle(runtimeDir,f.config,scope),error=>error.code==='PAGE_HISTORY_IDENTITY_UNPROVEN');
  assert.throws(()=>api.assertIdleJournals(runtimeDir),/identity changed/,'strict maintenance remains strict');
});
for(const [label,change,reason] of [
  ['independent',()=>{},'PROOF_VERIFIED'],
  ['referenced binding',f=>{f.config.tasks[0].runtimeExecution={runId:'f0e1'};},'DEPENDENCY_PRESENT'],
  ['reserved branch',f=>{f.config.workPages[0].branch='feat/new';},'RESOURCE_CONFLICT'],
  ['corrupt snapshot',(_f,old)=>fs.writeFileSync(old.files[1],'PRIVATE_CORRUPT'), 'EVIDENCE_INVALID']
])test(`read-only assessment classifies ${label} and does not apply a foreign decision`,t=>{
  const f=fixture(t),old=foreignCreation(f);change(f,old);f.write();
  const before=old.hashes(),api=historyAssessmentModule();
  const result=api.inspectPageCreationHistory(path.join(f.installation,'runtime'),f.config,{
    creating:true,repository:f.repo,directory:path.join(f.repo,'.autooc/worktrees/new'),branch:'feat/new',pageId:'new',vault:f.vault
  });
  assert.equal(result.runs.length,1);assert.equal(result.runs[0].checks.at(-1).reason,reason);
  assert.deepEqual(old.hashes(),before);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|historical[\\/]/);
});
test('read-only assessment bounds malformed evidence and overflow and marks pending writes incomplete',t=>{
  const f=fixture(t),directory=path.join(f.installation,'runtime');fs.mkdirSync(directory);
  for(let i=64;i>=0;i--)fs.writeFileSync(path.join(directory,'f'+String(i).padStart(3,'0')+'.json'),'PRIVATE_INVALID');
  fs.writeFileSync(path.join(directory,'pending.tmp'),'PRIVATE_PENDING');
  const result=historyAssessmentModule().inspectPageCreationHistory(directory,f.config,{directory:f.repo});
  assert.equal(result.complete,false);assert.equal(result.runs.length,64);
  assert.deepEqual(result.checks.map(check=>check.reason),['PENDING_WRITE','INVENTORY_INCOMPLETE']);
  assert.ok(result.runs.every(run=>run.checks[0].reason==='EVIDENCE_INVALID'));
  assert.equal(result.runs[0].runId,'f000');assert.equal(result.runs.at(-1).runId,'f063');
  assert.ok(Buffer.byteLength(JSON.stringify(result))<60000);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
});
test('assessment validator rejects unknown fields, injected guidance, duplicate runs and false completeness',t=>{
  const f=fixture(t);foreignCreation(f,{legacyMain:true,runId:'f001'});
  const api=historyAssessmentModule(),result=api.inspectPageCreationHistory(path.join(f.installation,'runtime'),f.config,{directory:f.repo});
  const mod={exports:{}};
  new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../page-history-assessment.ts')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,mod,mod.exports);
  assert.equal(mod.exports.validPageHistoryAssessment(result),true);
  for(const mutate of [
    value=>{value.complete=true;},
    value=>{value.secret='PRIVATE';},
    value=>{value.runs[0].checks[0].nextAction='PRIVATE';},
    value=>{value.runs[0].checks[0].status='not_applicable';},
    value=>{value.runs[0].checks[1].check='inventory';},
    value=>{value.checks=value.runs[0].checks.slice(0,1);},
    value=>{value.runs[0].checks.push(value.runs[0].checks[0]);},
    value=>{value.runs.push(value.runs[0]);},
    value=>{value.runs[0].runId='../PRIVATE';}
  ]){
    const changed=JSON.parse(JSON.stringify(result));mutate(changed);assert.equal(mod.exports.validPageHistoryAssessment(changed),false);
  }
});
for(const [label,change,reason] of [
  ['absent',f=>{f.config.pageRuns=[];},'PAGE_MAPPING_MISSING'],
  ['inconsistent',f=>{f.config.pageRuns[0].revision++;},'PAGE_MAPPING_INCONSISTENT']
])test(`read-only assessment distinguishes ${label} mapping without repairing history`,t=>{
  const f=fixture(t),old=foreignCreation(f);change(f);f.write();
  const before=old.hashes(),catalog=fs.readFileSync(f.file);
  const result=historyAssessmentModule().inspectPageCreationHistory(path.join(f.installation,'runtime'),f.config,{
    creating:true,repository:f.repo,directory:path.join(f.repo,'.autooc/worktrees/new'),branch:'feat/new',pageId:'new',vault:f.vault
  });
  assert.equal(result.complete,false);
  assert.equal(result.runs[0].checks.find(check=>check.check==='page_mapping').reason,reason);
  assert.deepEqual(old.hashes(),before);assert.deepEqual(fs.readFileSync(f.file),catalog);
});
function inspectionWithFingerprint(afterFingerprint){
  const build=entry=>require('esbuild').buildSync({entryPoints:[path.join(__dirname,'..',entry)],bundle:true,platform:'node',format:'cjs',write:false,
    external:entry==='page-history-inspection.ts'?['./settings-writer']:[]}).outputFiles[0].text;
  const settings={exports:{}},inspection={exports:{}};
  new Function('require','module','exports',build('settings-writer.ts'))(require,settings,settings.exports);
  const injectedRequire=name=>name==='./settings-writer'?{...settings.exports,settingsFingerprint:async file=>{
    await afterFingerprint(file);return settings.exports.settingsFingerprint(file);
  }}:require(name);
  new Function('require','module','exports',build('page-history-inspection.ts'))(injectedRequire,inspection,inspection.exports);
  return inspection.exports;
}
for(const [timing,marker] of [['before','catalog'],['during','catalog'],['during','runtime']])test(`history inspection reports ${marker} temporary ${timing} observation without mutation`,async t=>{
  const f=fixture(t),old=foreignCreation(f,{legacyMain:true,runId:'f001'});
  await runtime.createStandalonePage(f.vault,f.request());
  const temporary=marker==='catalog'?f.file+'.PRIVATE_TOKEN.tmp':path.join(f.installation,'runtime/PRIVATE_TOKEN.tmp'),bytes=Buffer.from('PRIVATE_UNPROMOTED');
  const before=old.hashes(),catalog=fs.readFileSync(f.file),receipt=f.inspect();
  const create=()=>fs.writeFileSync(temporary,bytes);
  if(timing==='before')create();
  const api=inspectionWithFingerprint(timing==='during'?create:()=>{});
  const result=await api.inspectPageHistory(f.vault,'req-1');
  assert.equal(result.assessment.complete,false);
  assert.deepEqual(result.assessment.checks.map(check=>check.reason),['PENDING_WRITE']);
  assert.equal(result.authorizesCreation,false);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
  assert.deepEqual(fs.readFileSync(temporary),bytes);assert.deepEqual(old.hashes(),before);
  assert.deepEqual(fs.readFileSync(f.file),catalog);assert.deepEqual(f.inspect(),receipt);
});
for(const changed of ['catalog','receipt','journal','snapshot','definition','added journal'])test(`history inspection discards assessment when ${changed} changes during observation`,async t=>{
  const f=fixture(t),old=foreignCreation(f,{legacyMain:true,runId:'f001'});
  await runtime.createStandalonePage(f.vault,f.request());
  const before=old.hashes(),receiptFile=path.join(f.installation,'runtime/page-requests',crypto.createHash('sha256').update('req-1').digest('hex')+'.json');
  const api=inspectionWithFingerprint(()=>{
    if(changed==='catalog'){f.config.tasks[0].name='Changed during observation';f.write();}
    else if(changed==='receipt'){const record=JSON.parse(fs.readFileSync(receiptFile));record.updatedAt=new Date(Date.now()+1000).toISOString();fs.writeFileSync(receiptFile,JSON.stringify(record));}
    else if(changed==='added journal')fs.writeFileSync(path.join(f.installation,'runtime/f002.json'),'PRIVATE_INVALID');
    else fs.appendFileSync(old.files[{journal:0,snapshot:1,definition:2}[changed]],' ');
  });
  const result=await api.inspectPageHistory(f.vault,'req-1');
  assert.equal(result.assessment.complete,false);assert.deepEqual(result.assessment.runs,[]);
  assert.deepEqual(result.assessment.checks.map(check=>check.reason),['INVENTORY_INCOMPLETE']);
  if(changed==='catalog' || changed==='receipt' || changed==='added journal')assert.deepEqual(old.hashes(),before);
  assert.equal(result.authorizesCreation,false);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
});
test('CLI history inspection beside a loaded owner preserves its lease, catalog, history and original receipt',async t=>{
  const f=fixture(t),history=['f001','f002'].map(runId=>foreignCreation(f,{legacyMain:true,runId}));
  const refused=await runtime.createStandalonePage(f.vault,f.request()),bundle={exports:{}};
  const obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:bundle,exports:bundle.exports,require:n=>n==='obsidian'?obsidian:require(n),process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
  const p=new bundle.exports.default();p.manifest={id:'auto-oc'};
  p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[],detachLeavesOfType(){}}};
  p.reservePluginExecution();
  try {
    await p.loadSettings();p.startCliRequests();
    const directory=path.join(f.installation,'runtime'),receiptFile=path.join(directory,'page-requests',crypto.createHash('sha256').update('req-1').digest('hex')+'.json');
    const snapshot=()=>({owner:fs.readFileSync(path.join(directory,'execution.lock/owner.json'),'utf8'),
      catalog:fs.readFileSync(f.file,'utf8'),receipt:fs.readFileSync(receiptFile,'utf8'),
      history:history.map(old=>old.hashes()),entries:fs.readdirSync(directory).sort(),
      refs:f.git('show-ref'),trees:f.git('worktree','list','--porcelain'),
      settings:JSON.stringify(p.settings)});
    const before=snapshot(),result=await call(['inspect-page-history','--vault',f.vault,'--request-id','req-1']);
    assert.equal(result.code,0,result.stderr);assert.equal(result.value.original.pageId,refused.pageId);
    assert.equal(result.value.original.status,'blocked');assert.equal(result.value.assessmentSource,'persisted_read_only');
    assert.deepEqual(result.value.assessment.runs.map(run=>run.runId),['f001','f002']);
     assert.equal(result.value.authorizesCreation,false);assert.doesNotMatch(result.stdout+result.stderr,/PRIVATE_|historical[\\/]/);
     assert.deepEqual(snapshot(),before);
     const source=await p.inspectPageHistorySourceUnderOwner('req-1');
     assert.equal(source.status,'verified_pre_git');assert.equal(source.authorizesCreation,false);
     assert.equal(source.proof.requestId,'req-1');assert.equal(source.proof.pageId,refused.pageId);
     assert.equal(p.pagePreparation,false);assert.equal(p.pageHistoryObservation,undefined);
     assert.deepEqual(snapshot(),before);
    // Administrative observation does not establish independence or lift ordinary admission.
    const scope={creating:true,repository:f.repo,directory:path.join(f.repo,'.autooc/worktrees/observed'),branch:'feat/observed'};
    assert.throws(()=>p.reservePagePreparation(scope),/history|identity/i);
    const observation=p.reservePageHistoryObservation();
    try {observation.assertCurrent();assert.deepEqual(snapshot(),before);}
    finally {observation.release();}
    assert.throws(()=>p.reservePagePreparation(scope),/history|identity/i);
    assert.deepEqual(snapshot(),before);
  } finally {p.cliRequestHost?.close();await p.cliRequestHost?.drain();p.releasePluginExecution(false);}
});
for(const hazard of ['hardlinked definition','oversized definition','inventory overflow'])test(`history inspection refuses ${hazard} without modifying evidence`,async t=>{
  const f=fixture(t),old=foreignCreation(f,{legacyMain:true,runId:'f001'});
  await runtime.createStandalonePage(f.vault,f.request());
  if(hazard==='hardlinked definition')fs.linkSync(old.files[2],path.join(f.vault,'PRIVATE_ALIAS'));
  else if(hazard==='oversized definition')fs.truncateSync(old.files[2],16*1024*1024+1);
  else for(let i=0;i<513;i++)fs.writeFileSync(path.join(f.installation,'runtime/page-definitions',`extra-${i}.json`),'{}');
  const before=old.hashes(),catalog=fs.readFileSync(f.file),receipt=f.inspect();
  const result=await inspectionWithFingerprint(()=>{}).inspectPageHistory(f.vault,'req-1');
  assert.deepEqual(result.assessment.runs,[]);assert.equal(result.assessment.complete,false);
  assert.deepEqual(result.assessment.checks.map(check=>check.reason),['INVENTORY_INCOMPLETE']);
  assert.equal(result.authorizesCreation,false);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
  assert.deepEqual(old.hashes(),before);assert.deepEqual(fs.readFileSync(f.file),catalog);assert.deepEqual(f.inspect(),receipt);
});
test('CLI read-only history inspection separates original refusal from current persisted assessment',async t=>{
  const f=fixture(t),history=['f001','f002'].map(runId=>foreignCreation(f,{legacyMain:true,runId}));
  const refused=await runtime.createStandalonePage(f.vault,f.request());
  const receiptDir=path.join(f.installation,'runtime/page-requests'),receiptFile=path.join(receiptDir,crypto.createHash('sha256').update('req-1').digest('hex')+'.json');
  const before=fs.readFileSync(receiptFile),hashes=history.map(old=>old.hashes()),catalog=fs.readFileSync(f.file),trees=f.git('worktree','list','--porcelain');
  const result=await call(['inspect-page-history','--vault',f.vault,'--request-id','req-1']);
  assert.equal(result.code,0,result.stderr);
  assert.equal(result.value.requestId,'req-1');assert.equal(result.value.original.pageId,refused.pageId);
  assert.equal(result.value.original.status,'blocked');assert.equal(result.value.original.errorCode,refused.errorCode);
  assert.equal(result.value.assessmentSource,'persisted_read_only');
  assert.deepEqual(result.value.assessment.runs.map(run=>run.runId),['f001','f002']);
  assert.equal(result.value.authorizesCreation,false);
  assert.doesNotMatch(result.stdout+result.stderr,/PRIVATE_|historical[\\/]/);
  assert.deepEqual(fs.readFileSync(receiptFile),before);assert.deepEqual(history.map(old=>old.hashes()),hashes);
  assert.deepEqual(fs.readFileSync(f.file),catalog);assert.equal(f.git('worktree','list','--porcelain'),trees);
});
for(const runs of [['f001'],['f002'],['f001','f002']])test(`unmapped legacy Main ${runs.join('/')} preserves pre-Git refusals and all source evidence`,async t=>{
  const f=fixture(t),history=runs.map(runId=>foreignCreation(f,{legacyMain:true,runId}));
  const snapshot=()=>({
    history:history.map(old=>old.hashes()),catalog:fs.readFileSync(f.file,'utf8'),
    refs:f.git('show-ref'),trees:f.git('worktree','list','--porcelain'),
    head:f.git('rev-parse','HEAD'),index:fs.readFileSync(path.join(f.repo,'.git/index')).toString('hex'),
    ignore:fs.existsSync(path.join(f.repo,'.gitignore'))?fs.readFileSync(path.join(f.repo,'.gitignore'),'utf8'):null,
    worktrees:fs.existsSync(path.join(f.repo,'.autooc/worktrees')),
    launched:fs.existsSync(path.join(f.repo,'effect.txt'))
  });
  const before=snapshot(),request=f.request({requirementId:'REQ-20261130-001',requirementText:'PRIVATE_REQUIREMENT'});
  const refused=await runtime.createStandalonePage(f.vault,request);
  assert.equal(refused.status,'blocked');assert.equal(refused.created,false);
  assert.equal(refused.errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');
  const receiptDir=path.join(f.installation,'runtime/page-requests'),name=crypto.createHash('sha256').update(request.requestId).digest('hex')+'.json';
  const receipt=fs.readFileSync(path.join(receiptDir,name));
  const recorded=JSON.parse(receipt);
  for(const key of ['page','preparedEnvironment','registered','launchRunId','launchPhase'])assert.equal(recorded[key],undefined,key);
  assert.deepEqual(await runtime.createStandalonePage(f.vault,request),refused);
  await assert.rejects(runtime.createStandalonePage(f.vault,{...request,name:'Changed'}),/different parameters/);
  const another=await runtime.createStandalonePage(f.vault,{...request,requestId:'req-2'});
  assert.equal(another.created,false);assert.equal(another.errorCode,refused.errorCode);
  assert.notEqual(another.pageId,refused.pageId);
  assert.deepEqual(fs.readFileSync(path.join(receiptDir,name)),receipt,'original refusal is immutable');
  assert.deepEqual(snapshot(),before,'history, definitions, catalog and Git remain byte-identical');
  assert.equal(f.config.pageRuns,undefined);assert.equal(f.config.workPages,undefined);
  assert.doesNotMatch(JSON.stringify([refused,another]),/PRIVATE_|historical[\\/]/);
});
test('registration rechecks historical dependencies after asynchronous branch ownership and before catalog insertion',async t=>{
  const f=fixture(t),old=foreignCreation(f),before=old.hashes(),mod={exports:{}};
  const source=`export {registerWorkPage} from "./work-pages"; export {assertPageCreationIdle} from "./execution-idle";`;
  new Function('require','module','exports',require('esbuild').buildSync({stdin:{contents:source,resolveDir:path.resolve(__dirname,'..'),loader:'ts'},bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,mod,mod.exports);
  const page={id:'new',name:'New',objective:'',kind:'worktree',repository:f.repo,branch:'feat/new',
    directory:path.join(f.repo,'.autooc/worktrees/new'),workflowIds:[],taskIds:[]};
  const scope={...page,creating:true,pageId:'new',vault:f.vault};
  mod.exports.assertPageCreationIdle(path.dirname(old.files[0]),f.config,scope);
  let saved=false;
  const registration=mod.exports.registerWorkPage(f.config,page,async()=>{saved=true;},
    ()=>mod.exports.assertPageCreationIdle(path.dirname(old.files[0]),f.config,scope));
  f.config.tasks[0].runtimeExecution={runId:old.state.runId};
  await assert.rejects(registration,error=>error.code==='PAGE_HISTORY_DEPENDENCY');
  assert.equal(saved,false);assert.equal(f.config.workPages.length,1);assert.deepEqual(old.hashes(),before);
});
test('valid foreign snapshots with declared external step resources stay blocked',async t=>{
  const f=fixture(t),old=foreignCreation(f,{workflow:w=>{w.steps[0].workingDirectory='C:\\private-related-resource';}}),before=old.hashes();
  const result=await runtime.createStandalonePage(f.vault,f.request());
  assert.equal(result.created,false);assert.equal(result.errorCode,'PAGE_HISTORY_DEPENDENCY');
  assert.deepEqual(old.hashes(),before);assert.equal(f.git('branch','--list','feat/requirement'),'');
});
for(const [label,options,change,code] of [
  ['Main run',{workflow:w=>{w.id='main-history';}},()=>{},'PAGE_HISTORY_IDENTITY_UNPROVEN'],
  ['unknown Page',{workflow:w=>{w.id='@page:unknown:workflow:child';}},()=>{},'PAGE_HISTORY_IDENTITY_UNPROVEN'],
  ['valid pending evaluation',{prior:p=>{p.steps[0].evaluations=[{key:'review',status:'in_flight'}];}},()=>{},'PAGE_HISTORY_DEPENDENCY'],
  ['valid retained branch effect',{prior:p=>{p.steps[0].branch={directory:'C:\\historical\\vault\\related',name:'feat/shared'};}},()=>{},'PAGE_HISTORY_DEPENDENCY'],
  ['referenced binding',{},f=>{f.config.tasks[0].runtimeExecution={runId:'f0e1'};f.write();},'PAGE_HISTORY_DEPENDENCY'],
  ['changed branch identity',{},f=>{f.config.workPages[0].branch='feat/forged';f.write();},'PAGE_HISTORY_IDENTITY_UNPROVEN'],
])test(`creation denies ${label} with valid foreign evidence and preserves all historical hashes`,async t=>{
  const f=fixture(t),old=foreignCreation(f,options),before=old.hashes();change(f);
  const result=await runtime.createStandalonePage(f.vault,f.request());
  assert.equal(result.created,false);assert.equal(result.errorCode,code,JSON.stringify(result));
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
  assert.deepEqual(old.hashes(),before);assert.equal(f.git('branch','--list','feat/requirement'),'');
});
test('unverifiable foreign Page paths return history guidance without disclosing historical paths',async t=>{
  const f=fixture(t),old=foreignCreation(f),before=old.hashes();
  f.config.workPages[0].directory='Z:\\PRIVATE_HISTORY_PATH\\old';f.write();
  const result=await runtime.createStandalonePage(f.vault,f.request());
  assert.equal(result.created,false);assert.equal(result.errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_HISTORY_PATH/);
  assert.deepEqual(old.hashes(),before);assert.equal(f.git('branch','--list','feat/requirement'),'');
});
test('standalone and loaded plugin create once beside independent foreign history without changing evidence',async t=>{
  for(const plugin of [false,true]){
    const f=fixture(t),old=foreignCreation(f),before=old.hashes();
    if(!plugin){
      const result=await runtime.createStandalonePage(f.vault,f.request());
      assert.equal(result.status,'created',JSON.stringify(result));assert.equal(result.created,true);
      const repeated=await runtime.createStandalonePage(f.vault,f.request());
      assert.equal(repeated.pageId,result.pageId);
    }else{
      const bundle={exports:{}},obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
      vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:bundle,exports:bundle.exports,require:n=>n==='obsidian'?obsidian:require(n),process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
      const p=new bundle.exports.default();p.manifest={id:'auto-oc'};p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[],detachLeavesOfType(){}}};
      p.reservePluginExecution();let timer;
      try{
        await p.loadSettings();p.startCliRequests();let pollError;
        timer=setInterval(()=>void p.cliRequestHost.poll().catch(e=>{pollError=e;}),10);
        const input=path.join(f.vault,'request.json');fs.writeFileSync(input,JSON.stringify(f.request()));
        await call(['create-page','--vault',f.vault,'--request',input]);
        await p.cliRequestHost.poll();await p.cliRequestHost.drain();if(pollError)throw pollError;
        assert.equal(f.inspect().status,'created',JSON.stringify(f.inspect()));
        assert.equal(p.settings.workPages.length,2);
      }finally{clearInterval(timer);p.cliRequestHost?.close();await p.cliRequestHost?.drain();p.releasePluginExecution(false);}
    }
    assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
    assert.deepEqual(old.hashes(),before);
    assert.equal(JSON.parse(fs.readFileSync(f.file)).pageRuns.length,1,'no historical launch');
  }
});
test('invalid requests are rejected before creating runtime files or changing Git',async t=>{
  const f=fixture(t),input=path.join(f.vault,'invalid.json'),before=fs.readFileSync(f.file);
  for(const changes of [{requestId:123},{repository:'relative/path'},{unknown:true},{launch:{taskId:'child-task',workflowId:'child'}},{launch:{workflowId:'child\n'}}]){
    fs.writeFileSync(input,JSON.stringify(f.request(changes)));assert.throws(()=>runtime.readPageCreationRequest(input),/Invalid page creation request/);
  }
  assert.deepEqual(fs.readFileSync(f.file),before);assert.equal(fs.existsSync(path.join(f.installation,'runtime')),false);assert.equal(fs.existsSync(path.join(f.repo,'.gitignore')),false);
});

test('CLI creation reports bounded history evidence diagnostics without exposing retained bytes',async t=>{
  const f=fixture(t),directory=path.join(f.installation,'runtime');fs.mkdirSync(directory);
  const file=path.join(directory,'f0e1.json'),bytes='{"PRIVATE_HISTORY_SECRET":"PRIVATE_PATH"}';
  fs.writeFileSync(file,bytes);
  const input=path.join(f.vault,'request.json');fs.writeFileSync(input,JSON.stringify(f.request()));
  const result=await call(['create-page','--vault',f.vault,'--request',input]);
  assert.equal(result.value.created,false);assert.equal(result.value.errorCode,'PAGE_HISTORY_EVIDENCE_INVALID');
  assert.match(result.value.errorMessage,/Preserve the journals and snapshots/);
  assert.doesNotMatch(result.stdout+result.stderr,/PRIVATE_/);
  assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(f.git('branch','--list','feat/requirement'),'');
});
test('requirement delivery refuses a linked snapshot directory without writing outside the page',async t=>{
  const f=fixture(t),folder=path.join(f.vault,'folder'),outside=path.join(f.vault,'outside');fs.mkdirSync(folder);fs.mkdirSync(outside);
  try{fs.symlinkSync(outside,path.join(folder,'.autooc'),process.platform==='win32'?'junction':'dir');}
  catch(error){if(['EPERM','EACCES','ENOTSUP'].includes(error.code)){t.skip('The host cannot create the required directory link: '+error.code);return;}throw error;}
  const result=await runtime.createStandalonePage(f.vault,{requestId:'linked-snapshot',name:'Folder',mode:'folder',directory:folder,requirementId:'REQ-1',requirementText:'PRIVATE_REQUIREMENT'});
  assert.equal(result.errorCode,'UNSAFE_REQUIREMENT_PATH');assert.equal(result.created,false);assert.deepEqual(fs.readdirSync(outside),[]);assert.equal(JSON.parse(fs.readFileSync(f.file)).workPages,undefined);
});
test('CLI creates a worktree and requirement snapshot once; retries preserve catalog and Git identity',async t=>{
  const f=fixture(t),before=f.git('rev-parse','HEAD'),request=f.request({requirementId:'REQ-1',requirementText:'PRIVATE_REQUIREMENT\nSecond line'}),input=path.join(f.vault,'request.json');
  fs.writeFileSync(input,JSON.stringify(request));
  const result=await call(['create-page','--vault',f.vault,'--request',input]);assert.equal(result.code,0,result.stderr);
  const page=result.value;assert.equal(page.status,'created');assert.equal(page.baseCommit,before);assert.equal(f.git('branch','--show-current'),'main');
  assert.equal(f.git('diff','--cached','--name-only'),'');assert.equal(fs.readFileSync(path.join(page.directory,'.autooc/requirement.md'),'utf8'),request.requirementText);
  assert.doesNotMatch(result.stdout+result.stderr,/PRIVATE_/);
  const catalog=fs.readFileSync(f.file,'utf8'),trees=f.git('worktree','list','--porcelain');
  const repeated=await runtime.createStandalonePage(f.vault,Object.fromEntries(Object.entries(request).reverse()));
  assert.equal(repeated.pageId,page.pageId);assert.equal(fs.readFileSync(f.file,'utf8'),catalog);assert.equal(f.git('worktree','list','--porcelain'),trees);
  await assert.rejects(runtime.createStandalonePage(f.vault,{...request,name:'Different'}),/different parameters/);
  assert.equal(f.inspect().pageId,page.pageId);
  const queried=await call(['inspect-page-request','--vault',f.vault,'--request-id','req-1']);assert.equal(queried.code,0);assert.equal(queried.value.pageId,page.pageId);
});
test('preflight rejects disabled worktrees, invalid base, branch collision and absent ignore consent before Git effects',async t=>{
  const f=fixture(t);
  f.config.worktreesEnabled=false;f.write();
  let result=await runtime.createStandalonePage(f.vault,f.request());assert.equal(result.errorCode,'WORKTREES_DISABLED');
  assert.equal(fs.existsSync(path.join(f.repo,'.gitignore')),false);
  f.config.worktreesEnabled=true;f.write();
  result=await runtime.createStandalonePage(f.vault,f.request({requestId:'base',base:'missing'}));assert.equal(result.status,'blocked');
  f.git('branch','feat/collision');result=await runtime.createStandalonePage(f.vault,f.request({requestId:'collision',branch:'feat/collision'}));assert.equal(result.errorCode,'ENVIRONMENT_COLLISION');
  result=await runtime.createStandalonePage(f.vault,f.request({requestId:'consent',allowGitignoreUpdate:false}));assert.equal(result.errorCode,'GITIGNORE_APPROVAL_REQUIRED');
  assert.equal(fs.existsSync(path.join(f.repo,'.gitignore')),false);assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,1);
});
test('folder and linked worktree modes preserve existing files and reject duplicate page directories',async t=>{
  const f=fixture(t),folder=path.join(f.vault,'folder');fs.mkdirSync(folder);
  const a=await runtime.createStandalonePage(f.vault,{requestId:'folder',name:'Folder',mode:'folder',directory:folder});assert.equal(a.status,'created');
  const duplicate=await runtime.createStandalonePage(f.vault,{requestId:'duplicate',name:'Again',mode:'folder',directory:folder});assert.equal(duplicate.errorCode,'PAGE_DIRECTORY_IN_USE');
  const linked=path.join(f.vault,'linked');f.git('worktree','add','-b','feat/linked',linked,'main');
  const b=await runtime.createStandalonePage(f.vault,{requestId:'link',name:'Linked',mode:'link',directory:linked});assert.equal(b.status,'created');assert.equal(b.branch,'feat/linked');
  assert.equal(f.git('diff','--cached','--name-only'),'');
});
test('already effective ignore is reused without rewriting the file',async t=>{
  const f=fixture(t);fs.writeFileSync(path.join(f.repo,'.gitignore'),'# custom\n/.autooc/worktrees/\n');const before=fs.readFileSync(path.join(f.repo,'.gitignore'));
  const result=await runtime.createStandalonePage(f.vault,f.request({allowGitignoreUpdate:false}));assert.equal(result.status,'created');assert.deepEqual(fs.readFileSync(path.join(f.repo,'.gitignore')),before);
});
test('requirement snapshot is verified before page execution and remains out of discovery output',async t=>{
  const f=fixture(t),page=await runtime.createStandalonePage(f.vault,f.request({requirementId:'REQ-1',requirementText:'PRIVATE_SPEC',launch:{workflowId:'child'}}));
  assert.equal(page.status,'completed');assert.equal(page.launchPhase,'completed');assert.equal(fs.readFileSync(path.join(page.directory,'effect.txt'),'utf8'),'PRIVATE_SPEC');
  fs.writeFileSync(path.join(page.directory,'.autooc/requirement.md'),'tampered');
  await assert.rejects(runtime.runInstalledWorkflow({vault:f.vault,pageId:page.pageId,workflowId:'child',newExecution:true,redact:s=>s}),/snapshot changed/);
  const result=await call(['pages','--vault',f.vault]);assert.doesNotMatch(result.stdout,/PRIVATE_/);assert.equal(result.value.pages[1].requirementFile,'.autooc/requirement.md');
});
function service(t,f,{failRegister=false,parents=[]}={}){
  const location=runtime.resolveInstalledWorkflowLocation(f.vault);fs.mkdirSync(location.runtimeDirectory,{recursive:true});
  const lease=runtime.acquireExecutionLease(location.runtimeDirectory);let busy=false,fail=failRegister;
  const pages=runtime.createPageCreationService({lease,location,busy:()=>busy,activeRuns:()=>parents,assertOpen:()=>lease.assertOwned(),reserve:()=>()=>{},
    assertPreparationCurrent:()=>lease.assertOwned(),
    catalog:async()=>JSON.parse(fs.readFileSync(f.file,'utf8')),
    register:async page=>{if(fail)throw Error('synthetic save failure');const config=JSON.parse(fs.readFileSync(f.file,'utf8'));if(!(config.workPages||[]).some(p=>p.id===page.id)){config.workPages=[...(config.workPages||[]),page];fs.writeFileSync(f.file,JSON.stringify(config));}},
    launch:()=>{throw Error('unused');}});
  f.cleanups.push(async()=>{pages.close();await pages.drain();lease.release();});
  return {pages,setBusy:value=>busy=value,setFailure:value=>fail=value};
}
test('concurrent identical submissions reserve one ID, defer effects while busy and return a durable receipt',async t=>{
  const f=fixture(t),s=service(t,f);s.setBusy(true);
  const [a,b]=await Promise.all([s.pages.submit(f.request()),s.pages.submit(f.request())]);assert.equal(a.pageId,b.pageId);assert.equal(a.created,false);
  await s.pages.poll();assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,1);assert.equal(f.inspect().status,'queued');
  s.setBusy(false);await s.pages.flush();assert.equal(f.inspect().status,'created');assert.equal(JSON.parse(fs.readFileSync(f.file)).workPages.length,1);
});
test('catalog save failure retains a verified worktree and same-ID retry completes registration without Git replay',async t=>{
  const f=fixture(t),s=service(t,f,{failRegister:true});await s.pages.submit(f.request());await s.pages.flush();
  const failed=f.inspect();assert.equal(failed.status,'environment');assert.equal(failed.created,false);assert.equal(fs.existsSync(failed.directory),true);
  const trees=f.git('worktree','list','--porcelain');s.setFailure(false);await s.pages.submit(f.request());await s.pages.flush();
  assert.equal(f.inspect().pageId,failed.pageId);assert.equal(f.inspect().status,'created');assert.equal(f.git('worktree','list','--porcelain'),trees);
});
test('restart does not replay queued or uncertain operations; resubmission preserves exact identity',async t=>{
  const f=fixture(t),location=runtime.resolveInstalledWorkflowLocation(f.vault);fs.mkdirSync(location.runtimeDirectory,{recursive:true});
  let lease=runtime.acquireExecutionLease(location.runtimeDirectory);
  const host=()=>({lease,location,busy:()=>true,activeRuns:()=>[],assertOpen:()=>lease.assertOwned(),reserve:()=>()=>{},assertPreparationCurrent:()=>lease.assertOwned(),catalog:async()=>f.config,register:async()=>{},launch:async()=>{throw Error('unused');}});
  let pages=runtime.createPageCreationService(host());const queued=await pages.submit(f.request());pages.close();await pages.drain();lease.release();
  lease=runtime.acquireExecutionLease(location.runtimeDirectory);pages=runtime.createPageCreationService(host());await pages.poll();assert.equal(f.inspect().status,'queued');
  const same=await pages.submit(f.request());assert.equal(same.pageId,queued.pageId);pages.close();await pages.drain();lease.release();
  const file=path.join(location.runtimeDirectory,'page-requests',crypto.createHash('sha256').update('req-1').digest('hex')+'.json'),record=JSON.parse(fs.readFileSync(file));record.stage='preparing';fs.writeFileSync(file,JSON.stringify(record));
  const retained=await runtime.createStandalonePage(f.vault,f.request());assert.equal(retained.status,'needs-review');assert.equal(retained.pageId,queued.pageId);assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,1);
});
function parent(f,{task=false,fail=false}={}){
  const input=path.join(f.vault,'request.json');fs.writeFileSync(input,JSON.stringify(f.request({requirementId:'REQ-1',requirementText:'PRIVATE_PARENT_SPEC',launch:{workflowId:'child'}})));
  // Fixture paths cannot contain quote metacharacters. This is a trusted Code test,
  // exercising the actual CLI child process and owner mailbox rather than a mock.
  const quote=p=>{assert.doesNotMatch(p,/["'`$\r\n]/);return process.platform==='win32'?'"'+p+'"':"'"+p+"'";};
  const command=[process.execPath,cli,'create-page','--vault',f.vault,'--request',input].map(quote).join(' ');
  const code='const result=JSON.parse(terminal.run('+JSON.stringify(command)+')); if(result.status!=="queued" || result.created) throw new Error("Not deferred"); output=result.pageId;'+(fail?' throw new Error("parent fails");':'');
  if(task)f.config.tasks.push({id:'parent',name:'Parent task',taskKind:'code',codeAllowTerminal:true,code});
  else f.config.workflows.push({id:'parent',name:'Parent workflow',steps:[{id:'prepare',stepKind:'code',codeAllowTerminal:true,code},{id:'next',stepKind:'code',code:'output="continued";'}]});
  f.write();return task?{taskId:'parent'}:{workflowId:'parent'};
}
for(const task of [false,true])test(`active standalone ${task?'task':'workflow'} submits creation and launches its child after completing`,async t=>{
  const f=fixture(t),selection=parent(f,{task});
  const result=await runtime.runStandaloneWorkflowWithPages({vault:f.vault,...selection,newExecution:true,redact:s=>s});
  assert.equal(result.phase,'completed');const receipt=f.inspect();assert.equal(receipt.status,'completed');assert.equal(receipt.launchPhase,'completed');assert.ok(receipt.waitForRuns.includes(result.runId));
  assert.equal(fs.readFileSync(path.join(receipt.directory,'effect.txt'),'utf8'),'PRIVATE_PARENT_SPEC');
  const again=await runtime.createStandalonePage(f.vault,f.request({requirementId:'REQ-1',requirementText:'PRIVATE_PARENT_SPEC',launch:{workflowId:'child'}}));
  assert.equal(again.launchRunId,receipt.launchRunId);assert.equal(fs.readFileSync(path.join(receipt.directory,'effect.txt'),'utf8'),'PRIVATE_PARENT_SPEC');
});
test('failed parent blocks queued creation and launch without creating Git effects',async t=>{
  const f=fixture(t),selection=parent(f,{fail:true});const result=await runtime.runStandaloneWorkflowWithPages({vault:f.vault,...selection,newExecution:true,redact:s=>s});
  assert.equal(result.phase,'failed');assert.equal(f.inspect().errorCode,'PARENT_NOT_COMPLETED');assert.equal(f.inspect().created,false);assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,1);
});
test('loaded plugin accepts a page request from its running workflow and publishes the page without reload',async t=>{
  const f=fixture(t),selection=parent(f),bundle={exports:{}};
  const obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:bundle,exports:bundle.exports,require:n=>n==='obsidian'?obsidian:require(n),process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
  const p=new bundle.exports.default();p.manifest={id:'auto-oc'};p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[],detachLeavesOfType(){}}};
  p.createVaultMutationBatch=()=>({record(){},async flush(){}});p.reservePluginExecution();let timer;
  try{
    await p.loadSettings();p.startCliRequests();let pollError;
    timer=setInterval(()=>void p.cliRequestHost.poll().catch(e=>{pollError=e;}),10);
    const state=await p.runSharedWorkflow(selection.workflowId,undefined,false,true);assert.equal(state.phase,'completed');
    // Await the owner's real publication barrier instead of racing Git and disk
    // work against a fixed wall-clock deadline under a concurrent test suite.
    await p.cliRequestHost.poll();await p.cliRequestHost.drain();
    if(pollError)throw pollError;const receipt=f.inspect();assert.equal(receipt.status,'completed');assert.equal(p.settings.workPages[0].id,receipt.pageId);assert.equal(p.settings.pageRuns[0].runId,receipt.launchRunId);
    assert.equal(fs.readFileSync(path.join(receipt.directory,'effect.txt'),'utf8'),'PRIVATE_PARENT_SPEC');
  }finally{clearInterval(timer);p.cliRequestHost?.close();await p.cliRequestHost?.drain();p.releasePluginExecution(false);}
});

function retainedCreation(f,changes={}) {
  const directory=path.join(f.installation,'runtime','page-requests');
  const file=path.join(directory,crypto.createHash('sha256').update('req-1').digest('hex')+'.json');
  const record=JSON.parse(fs.readFileSync(file));
  Object.assign(record,changes);fs.writeFileSync(file,JSON.stringify(record));return {file,record};
}
function sourceReviewModule(afterFingerprint){
  const mod={exports:{}};
  const external=afterFingerprint?['./settings-writer']:[];
  let injectedRequire=require;
  if(afterFingerprint){
    const original={exports:{}};
    new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../settings-writer.ts')],
      bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,original,original.exports);
    injectedRequire=name=>name==='./settings-writer'?{...original.exports,settingsFingerprint:async file=>{
      await afterFingerprint(file);return original.exports.settingsFingerprint(file);
    }}:require(name);
  }
  new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../page-history-source.ts')],
    bundle:true,platform:'node',format:'cjs',write:false,external}).outputFiles[0].text)(injectedRequire,mod,mod.exports);
  return mod.exports;
}
async function sourceReviewFixture(t){
  const f=fixture(t),old=foreignCreation(f,{legacyMain:true,runId:'f001'});
  const result=await runtime.createStandalonePage(f.vault,f.request({requirementId:'REQ-SOURCE',requirementText:'Original requirement'}));
  assert.equal(result.errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');
  const retained=retainedCreation(f);
  const observe=()=>({history:old.hashes(),catalog:fs.readFileSync(f.file),receipt:fs.readFileSync(retained.file),
    refs:f.git('show-ref'),worktrees:f.git('worktree','list','--porcelain'),index:f.git('ls-files','--stage'),
    head:f.git('rev-parse','HEAD'),ignore:fs.existsSync(path.join(f.repo,'.gitignore'))});
  return {...f,old,retained,result,observe,review:()=>sourceReviewModule().inspectPageHistorySource(f.vault,'req-1')};
}
test('source evidence inventory binds frozen definitions and detects their changes during review',async t=>{
  const f=await sourceReviewFixture(t),directory=path.join(f.installation,'runtime/page-definitions');
  fs.mkdirSync(directory,{recursive:true});const file=f.old.files[2],original=fs.readFileSync(file,'utf8');
  const before=f.observe(),first=await f.review();
  assert.equal(first.status,'verified_pre_git');assert.match(first.proof.evidenceHash,/^[a-f0-9]{64}$/);
  fs.writeFileSync(file,original+'\n');
  const second=await f.review();assert.equal(second.status,'verified_pre_git');
  assert.notEqual(first.proof.evidenceHash,second.proof.evidenceHash);
  const raced=await sourceReviewModule(()=>fs.writeFileSync(file,original+'\n\n')).inspectPageHistorySource(f.vault,'req-1');
  assert.equal(raced.reason,'SOURCE_OBSERVATION_CHANGED');
  fs.writeFileSync(file,original);assert.deepEqual(f.observe(),before);
  assert.doesNotMatch(JSON.stringify([first,second,raced]),/private-definition|late-change|original"/);
});
test('source evidence inventory rejects unsafe frozen definitions without changing source evidence',async t=>{
  const f=await sourceReviewFixture(t),directory=path.join(f.installation,'runtime/page-definitions');
  fs.mkdirSync(directory,{recursive:true});fs.mkdirSync(path.join(directory,'unexpected-directory'));
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EVIDENCE_INVALID');
  assert.deepEqual(f.observe(),before);
});
function evidenceInventoryModule(onRead){
  const mod={exports:{}};
  const injectedRequire=name=>name==='fs' && onRead?{...fs,promises:{...fs.promises,open:async(...args)=>{
    const handle=await fs.promises.open(...args),read=handle.read.bind(handle);
    handle.read=async(...args)=>{const result=await read(...args);onRead();return result;};
    return handle;
  }}}:require(name);
  new Function('require','module','exports',require('esbuild').buildSync({
    entryPoints:[path.join(__dirname,'../page-history-evidence.ts')],bundle:true,platform:'node',format:'cjs',write:false
  }).outputFiles[0].text)(injectedRequire,mod,mod.exports);
  return mod.exports;
}
function semanticInventoryModule(){
  const mod={exports:{}};
  new Function('require','module','exports',require('esbuild').buildSync({
    entryPoints:[path.join(__dirname,'../page-history-semantics.ts')],bundle:true,platform:'node',format:'cjs',write:false
  }).outputFiles[0].text)(require,mod,mod.exports);
  return mod.exports;
}
function mainDelayEvidence(t,configure=()=>{}){
  const f=fixture(t),workflow={id:'legacy-main',steps:[{id:'a',stepKind:'delay',delayValue:4,delayUnit:'seconds'}]};
  configure(workflow);
  f.config.workflows.push(workflow);f.write();
  const old=require('./helpers/foreign-creation.cjs')(f,
    (w,tasks)=>runtime.prepareWorkflowDefinition(w,tasks,f.config),
    {legacyMain:true,runId:'main-delay',workflow:w=>Object.assign(w,workflow)});
  // Main never writes a Page definition in the published host.
  fs.unlinkSync(old.files[2]);
  const directory=path.join(f.installation,'runtime');
  return {...f,old,workflow,directory,observe:()=>({
    catalog:fs.readFileSync(f.file),journal:fs.readFileSync(old.files[0]),snapshot:fs.readFileSync(old.files[1]),
    names:fs.readdirSync(directory),refs:f.git('show-ref'),worktrees:f.git('worktree','list','--porcelain')
  })};
}
function absentMainEvidence(t){
  const f=fixture(t),directory=path.join(f.installation,'runtime'),originals=[];
  for(const [id,count] of [['absent-first',1],['absent-second',2]]){
    const old=foreignCreation(f,{legacyMain:true,runId:id,workflow:w=>{w.id=id;}});
    fs.unlinkSync(old.files[2]);originals.push(old);
    for(let n=1;n<=count;n++){
      const successor={schemaVersion:1,runId:id+'-successor-'+n,workflowId:old.state.workflowId,
        definitionHash:old.state.definitionHash,revision:2,phase:'completed',nextStepId:null,
        steps:[{stepId:'a',status:'completed',output:'PRIVATE_SUCCESSOR'}]};
      fs.writeFileSync(path.join(directory,successor.runId+'.json'),JSON.stringify(successor));
    }
  }
  const observe=()=>({catalog:fs.readFileSync(f.file),
    files:fs.readdirSync(directory).filter(n=>n.endsWith('.json') || n.endsWith('.snapshot')).sort()
      .map(n=>[n,fs.readFileSync(path.join(directory,n))]),
    refs:f.git('show-ref'),worktrees:f.git('worktree','list','--porcelain')});
  return {...f,directory,originals,observe};
}
function rotationReviewModule(afterHash){
  const mod={exports:{}};
  let injectedRequire=require,external=[];
  if(afterHash){
    const original={exports:{}};
    new Function('require','module','exports',require('esbuild').buildSync({
      entryPoints:[path.join(__dirname,'../cooperative-json.ts')],bundle:true,platform:'node',format:'cjs',write:false
    }).outputFiles[0].text)(require,original,original.exports);
    external=['./cooperative-json'];
    injectedRequire=name=>name==='./cooperative-json'?{...original.exports,hashJsonCooperatively:async value=>{
      const hash=await original.exports.hashJsonCooperatively(value);afterHash(value);return hash;
    }}:require(name);
  }
  new Function('require','module','exports',require('esbuild').buildSync({
    entryPoints:[path.join(__dirname,'../page-history-review.ts')],bundle:true,platform:'node',format:'cjs',write:false,external
  }).outputFiles[0].text)(injectedRequire,mod,mod.exports);
  return mod.exports;
}
async function rotationReviewFixture(t){
  const f=absentMainEvidence(t);
  const request=f.request({requirementId:'REQ-ROTATE',requirementText:'PRIVATE_REQUIREMENT'});
  const refusal=await runtime.createStandalonePage(f.vault,request);
  assert.equal(refusal.errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');
  const settings=JSON.parse(fs.readFileSync(f.file)),owned=runtime.acquireExecutionLease(f.directory);
  let released=false;
  const lease={...owned,release:()=>{if(!released){owned.release();released=true;}}};
  f.cleanups.push(()=>lease.release());
  const api=rotationReviewModule(),selection={requestId:'req-1',selectedRunIds:['absent-first','absent-second']};
  const review=(overrides={})=>api.reviewPageHistory({vault:f.vault,settings,ownerToken:lease.token,
    assertCurrent:()=>lease.assertOwned(),...overrides},selection);
  return {...f,request,refusal,settings,lease,api,selection,review};
}
test('owner rotation review binds absent closure, source and effective settings without writing or granting apply',async t=>{
  const f=await rotationReviewFixture(t),before=f.observe(),result=await f.review();
  assert.equal(result.status,'reviewed',JSON.stringify(result));assert.equal(result.authorizesCreation,false);
  assert.equal(result.applyAvailable,false);
  assert.equal(result.sourceRequestId,'req-1');assert.equal(result.pageId,f.refusal.pageId);
  assert.equal(result.closureRunIds.length,5);assert.match(result.reviewHash,/^[a-f0-9]{64}$/);
  assert.deepEqual(await f.review(),result);assert.deepEqual(f.observe(),before);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|historical|[A-Z]:\\\\/);
  f.settings.tasks[0].model='different-effective-model';
  const changed=await f.review();assert.equal(changed.status,'reviewed');
  assert.notEqual(changed.reviewHash,result.reviewHash);assert.deepEqual(f.observe(),before);
});
test('public standalone rotation review is advertised, owner-managed and read-only',async t=>{
  const f=await rotationReviewFixture(t);f.lease.release();
  const requestFile=path.join(f.vault,'review.json');fs.writeFileSync(requestFile,JSON.stringify(f.selection));
  const before=f.observe(),result=await call(['review-page-history','--vault',f.vault,'--request',requestFile]);
  assert.equal(result.code,0,result.stderr);assert.equal(result.value.status,'reviewed');
  assert.equal(result.value.applyAvailable,false);assert.equal(result.value.authorizesCreation,false);
  const again=await call(['review-page-history','--vault',f.vault,'--request',requestFile]);
  assert.equal(again.value.reviewHash,result.value.reviewHash,again.stderr);assert.deepEqual(f.observe(),before);
  assert.equal(fs.existsSync(path.join(f.directory,'execution.lock')),false);
  const help=await call(['help']);assert.match(JSON.stringify(help.value),/review-page-history/);
});
test('public standalone history review does not drain an unrelated queued creation',async t=>{
  const f=await rotationReviewFixture(t);f.lease.release();
  const s=service(t,f);s.setBusy(true);
  await s.pages.submit({...f.request,requestId:'unrelated-queued',branch:'feat/unrelated',requirementId:undefined,requirementText:undefined});
  s.pages.close();await s.pages.drain();await f.cleanups.pop()();
  const file=path.join(f.directory,'page-requests',crypto.createHash('sha256').update('unrelated-queued').digest('hex')+'.json');
  const before=fs.readFileSync(file),requestFile=path.join(f.vault,'review.json');
  fs.writeFileSync(requestFile,JSON.stringify(f.selection));
  const result=await call(['review-page-history','--vault',f.vault,'--request',requestFile]);
  assert.equal(result.code,0,result.stderr);assert.equal(result.value.status,'reviewed');
  assert.deepEqual(fs.readFileSync(file),before,'read-only review must not process unrelated persisted work');
});
test('public rotation review rejects invalid JSON privately before acquiring ownership',async t=>{
  const f=absentMainEvidence(t),file=path.join(f.vault,'invalid-review.json');
  fs.writeFileSync(file,'{"PRIVATE_REQUEST_SECRET": broken}');
  const result=await call(['review-page-history','--vault',f.vault,'--request',file]);
  assert.equal(result.code,1);assert.match(result.stderr,/Invalid history review JSON/);
  assert.doesNotMatch(result.stderr,/PRIVATE_REQUEST_SECRET/);
  assert.equal(fs.existsSync(path.join(f.directory,'execution.lock')),false);
});
test('rotation review request and result validators refuse exclusions, duplicates and forged authority',async t=>{
  const f=await rotationReviewFixture(t),{validPageHistoryReviewRequest:validRequest,validPageHistoryReviewResult:validResult}=f.api;
  for(const request of [
    {...f.selection,ignoreHistory:true},{...f.selection,excludedRuns:[]},
    {...f.selection,selectedRunIds:['absent-first','absent-first']},
    {...f.selection,selectedRunIds:[]},{...f.selection,selectedRunIds:['../private']},
    {...f.selection,requestId:'../private'}
  ])assert.equal(validRequest(request),false);
  const result=await f.review();assert.equal(validResult(result,f.selection),true);
  for(const change of [
    {authorizesCreation:true},{applyAvailable:true},{sourceRequestId:'another-source'},
    {closureRunIds:['absent-first']},{reviewHash:'not-a-hash'},{privateEvidence:'PRIVATE_DATA'}
  ])assert.equal(validResult({...result,...change},f.selection),false);
});
test('owner rotation review rejects persisted settings changes during the final review hash',async t=>{
  const f=await rotationReviewFixture(t);let changed=false;
  const api=rotationReviewModule(value=>{
    if(value?.sourceHash && value?.settingsHash && !changed){changed=true;fs.appendFileSync(f.file,'\n');}
  });
  const before=f.observe().files;
  const result=await api.reviewPageHistory({vault:f.vault,settings:f.settings,ownerToken:f.lease.token,
    assertCurrent:()=>f.lease.assertOwned()},f.selection);
  assert.equal(changed,true);assert.equal(result.status,'blocked');assert.equal(result.reviewHash,undefined);
  assert.deepEqual(f.observe().files,before);
});
test('public loaded-owner rotation review delegates once without another lease or catalog write',async t=>{
  const f=await rotationReviewFixture(t);f.lease.release();
  const bundle={exports:{}},obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:bundle,exports:bundle.exports,require:n=>n==='obsidian'?obsidian:require(n),process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
  const p=new bundle.exports.default();p.manifest={id:'auto-oc'};p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[],detachLeavesOfType(){}}};p.reservePluginExecution();
  let timer,pollError;
  try{
    await p.loadSettings();p.startCliRequests();timer=setInterval(()=>void p.cliRequestHost.poll().catch(error=>pollError=error),10);
    const requestFile=path.join(f.vault,'review.json');fs.writeFileSync(requestFile,JSON.stringify(f.selection));
    const before=f.observe(),settings=JSON.stringify(p.settings),owner=fs.readFileSync(path.join(f.directory,'execution.lock/owner.json'));
    const result=await call(['review-page-history','--vault',f.vault,'--request',requestFile]);
    assert.equal(result.code,0,result.stderr);assert.equal(result.value.status,'reviewed');
    await p.cliRequestHost.drain();if(pollError)throw pollError;
    assert.deepEqual(fs.readFileSync(path.join(f.directory,'execution.lock/owner.json')),owner);
    assert.equal(JSON.stringify(p.settings),settings);assert.deepEqual(f.observe(),before);
    assert.equal(result.value.closureRunIds.length,5);assert.equal(result.value.applyAvailable,false);
  }finally{clearInterval(timer);p.cliRequestHost?.close();await p.cliRequestHost?.drain();p.releasePluginExecution(false);}
});
for(const hazard of ['binding','step-binding','code-binding','embedded-reference','parent','branch-claim',
  'terminal','unclassified-subtree','pending-timing','unsafe-proof','owner-loss','settings-race'])
test(`owner rotation review refuses ${hazard} without effects or private errors`,async t=>{
  const f=await rotationReviewFixture(t);
  if(hazard==='binding')f.settings.tasks[0].runtimeExecution={runId:'absent-first-successor-1'};
  if(hazard==='step-binding')f.settings.workflows[0].steps[0].runtimeExecution={runId:'absent-second-successor-2'};
  if(hazard==='code-binding')f.settings.workflows[0].steps[0].codeExecution={runtimeExecution:{runId:'absent-first'}};
  if(hazard==='embedded-reference')f.settings.tasks[0].prompt='Inspect absent-second-successor-1 before work';
  if(hazard==='parent')retainedCreation(f,{waitForRuns:['absent-first-successor-1']});
  if(hazard==='branch-claim')f.settings.workPages=[{id:'other',name:'Other',objective:'',kind:'worktree',directory:path.join(f.repo,'.autooc/worktrees/other'),repository:f.repo,branch:'feat/requirement',workflowIds:[],taskIds:[]}];
  if(hazard==='terminal')f.settings.pageTerminalClaims=[{id:'claim',pageId:'main',directory:f.repo,createdAt:new Date().toISOString(),exclusive:true}];
  if(hazard==='unclassified-subtree'){fs.mkdirSync(path.join(f.directory,'future-effects'));fs.writeFileSync(path.join(f.directory,'future-effects','pending'),'PRIVATE_EFFECT');}
  if(hazard==='pending-timing'){
    fs.mkdirSync(path.join(f.directory,'timings'));fs.writeFileSync(path.join(f.directory,'timings','timing-'+crypto.randomUUID()+'.json'),JSON.stringify({finished:false}));
  }
  if(hazard==='unsafe-proof')fs.symlinkSync(f.repo,path.join(f.directory,'plugin-observation-'+crypto.randomUUID()+'.proof'),'junction');
  let armed=false;
  const before=f.observe(),result=await f.review({assertCurrent:()=>{
    f.lease.assertOwned();
    if(hazard==='owner-loss')throw Error('PRIVATE_OWNER');
    if(hazard==='settings-race' && !armed){armed=true;setImmediate(()=>{f.settings.tasks[0].model='PRIVATE_CHANGED';});}
  }});
  assert.equal(result.status,'blocked',JSON.stringify(result));assert.equal(result.authorizesCreation,false);
  assert.equal(result.reviewHash,undefined);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|historical/);
  assert.deepEqual(f.observe(),before);
});
test('rotation evidence classifies both absent Main definitions and closes over all three successors without authority',async t=>{
  const f=absentMainEvidence(t),before=f.observe(),api=semanticInventoryModule();
  const result=await api.observePageHistoryRotationEvidence(f.directory,['absent-second','absent-first'],()=>{},f.config);
  assert.equal(result.authorizesCreation,false);
  assert.deepEqual(result.closureRunIds,['absent-first','absent-first-successor-1','absent-second',
    'absent-second-successor-1','absent-second-successor-2']);
  assert.equal(result.runs.length,5);
  for(const run of result.runs){
    assert.equal(run.definitionAvailability,'absent');assert.equal(run.definitionProof,'unverified');
    assert.equal(run.frozenDefinitionVerified,false);
  }
  for(const old of f.originals)assert.equal(result.states.get(old.state.runId).disposition.outcome,'unknown');
  assert.deepEqual(f.observe(),before);
  assert.doesNotMatch(JSON.stringify(result.runs),/PRIVATE_|historical|[A-Z]:\\\\/);
  const repeat=await api.observePageHistoryRotationEvidence(f.directory,['absent-first','absent-second'],()=>{},f.config);
  assert.equal(repeat.hash,result.hash);
  await assert.rejects(api.observePageHistorySemantics(f.directory,['absent-first','absent-second'],()=>{},f.config),
    /Cannot validate retained Page history/,'ordinary selected-definition verification remains strict');
});
for(const hazard of ['changed-present','duplicate-identity','duplicate-task','matching-hash','invalid-catalog','corrupt-present',
  'missing-snapshot','page-identity','local-disposition','unknown-shape','unresolved-successor','changed-stream',
  'unknown-successor-field','catalog-overflow','empty-selection','catalog-race','owner-loss'])
test(`rotation evidence refuses ${hazard} without writes or fallback`,async t=>{
  const f=absentMainEvidence(t),api=semanticInventoryModule(),old=f.originals[0];
  let selected=['absent-first','absent-second'],changed=false,catalog=f.config;
  if(hazard==='changed-present')catalog.workflows.push({id:'absent-first',steps:[{id:'a',stepKind:'delay',delayValue:1,delayUnit:'seconds'}]});
  if(hazard==='duplicate-identity')catalog.workflows.push({id:'duplicate',steps:[]},{id:'duplicate',steps:[]});
  if(hazard==='duplicate-task')catalog.tasks.push({...catalog.tasks[0]});
  if(hazard==='matching-hash'){
    const workflow={id:old.state.workflowId,steps:[{id:'a',stepKind:'code',code:'output="done";',codeAllowVault:true}]};
    assert.equal(runtime.prepareWorkflowDefinition(workflow,[],{workingDirectory:'C:\\historical\\vault\\project\\.autooc\\worktrees\\old'}).hash,old.state.definitionHash);
    catalog.workflows.push(workflow);catalog.workingDirectory='C:\\historical\\vault\\project\\.autooc\\worktrees\\old';
  }
  if(hazard==='invalid-catalog')catalog.workflows.push({id:'broken',steps:'PRIVATE_BROKEN'});
  if(hazard==='corrupt-present')fs.writeFileSync(old.files[2],'{');
  if(hazard==='missing-snapshot')fs.unlinkSync(old.files[1]);
  const rewrite=(change)=>{
    const prior=JSON.parse(fs.readFileSync(old.files[1]));
    change(old.state,prior);
    const bytes=JSON.stringify(prior);
    old.state.disposition.snapshotHash=crypto.createHash('sha256').update(bytes).digest('hex');
    fs.writeFileSync(old.files[1],bytes);fs.writeFileSync(old.files[0],JSON.stringify(old.state));
  };
  if(hazard==='page-identity')rewrite((state,prior)=>{
    state.workflowId=prior.workflowId=state.disposition.workflowId='@page:old:workflow:child';
  });
  if(hazard==='local-disposition')rewrite(state=>{Object.assign(state.disposition,
    {vault:f.vault,installationDirectory:f.installation,runtimeDirectory:f.directory});});
  if(hazard==='unknown-shape')rewrite((state,prior)=>{state.futureClaim=prior.futureClaim='PRIVATE_CLAIM';});
  if(['unresolved-successor','changed-stream','unknown-successor-field'].includes(hazard)){
    const file=path.join(f.directory,'absent-first-successor-1.json'),state=JSON.parse(fs.readFileSync(file));
    if(hazard==='unresolved-successor'){state.phase='ready';state.nextStepId='next';}
    if(hazard==='changed-stream')state.definitionHash='f'.repeat(64);
    if(hazard==='unknown-successor-field')state.futureClaim='PRIVATE_CLAIM';
    fs.writeFileSync(file,JSON.stringify(state));
  }
  if(hazard==='catalog-overflow')for(let n=0;n<129;n++)catalog.workflows.push({id:'extra-'+n,steps:[]});
  if(hazard==='empty-selection')selected=[];
  const before=f.observe();
  await assert.rejects(api.observePageHistoryRotationEvidence(f.directory,selected,()=>{
    if(hazard==='owner-loss')throw new Error('PRIVATE_OWNER');
    if(hazard==='catalog-race' && !changed){changed=true;setImmediate(()=>{catalog.workflows[0].disabled=true;});}
  },catalog),error=>{
    if(hazard==='owner-loss')return error.message==='PRIVATE_OWNER';
    assert.match(error.message,/Cannot validate retained Page history/);
    assert.doesNotMatch(error.message,/PRIVATE_|historical/);
    const reasons={'changed-present':'ROTATION_DEFINITION_CHANGED','duplicate-identity':'ROTATION_DEFINITION_AMBIGUOUS',
      'duplicate-task':'ROTATION_DEFINITION_AMBIGUOUS',
      'matching-hash':'ROTATION_DEFINITION_PRESENT','catalog-overflow':'ROTATION_INVENTORY_INCOMPLETE',
      'unresolved-successor':'ROTATION_SUCCESSOR_UNRESOLVED','changed-stream':'ROTATION_STREAM_CHANGED',
      'unknown-shape':'ROTATION_EVIDENCE_INVALID','unknown-successor-field':'ROTATION_EVIDENCE_INVALID'};
    if(reasons[hazard])assert.equal(error.reason,reasons[hazard]);
    return true;
  });
  assert.deepEqual(f.observe(),before);
});
test('semantic Main reconstruction verifies exact catalog hash without fabricating a frozen definition',async t=>{
  const f=mainDelayEvidence(t),before=f.observe();
  const result=await semanticInventoryModule().observePageHistorySemantics(f.directory,['main-delay'],()=>{},f.config);
  assert.equal(result.authorizesCreation,false);
  assert.equal(result.runs[0].frozenDefinitionVerified,false);
  assert.equal(result.runs[0].definitionProof,'catalog_hash');
  assert.equal(result.runs[0].classification,'foreign_unknown');
  assert.match(result.catalogHash,/^[a-f0-9]{64}$/);
  assert.equal(result.states.get('main-delay').disposition.outcome,'unknown');
  assert.deepEqual(f.observe(),before);assert.equal(fs.existsSync(f.old.files[2]),false);
  f.config.workflows[1].disabled=true;
  const second=await semanticInventoryModule().observePageHistorySemantics(f.directory,['main-delay'],()=>{},f.config);
  assert.notEqual(second.hash,result.hash,'full catalog/availability changes invalidate review even if execution hash is unchanged');
  assert.throws(()=>result.assertUnchanged(),/Cannot validate retained Page history/);
});
for(const [hazard,configure] of [
  ['matching-code',w=>Object.assign(w.steps[0],{stepKind:'code',code:'output="unsafe";'})],
  ['matching-workflow-branch',w=>{w.handoffBranch='feat/private';}],
  ['matching-step-branch',w=>{w.steps[0].branch='feat/private';}],
  ['matching-step-directory',w=>{w.steps[0].workingDirectory='C:\\private';}],
  ['matching-page-definition',w=>{w.workPage={id:'old'};}],
  ['matching-multiple-delays',w=>{w.steps.push({...w.steps[0],id:'b'});}],
  ['matching-schedule',w=>{w.scheduleType='interval';}],
  ['matching-bad-delay',w=>{w.steps[0].delayValue=-1;}],
  ['matching-unknown-field',w=>{w.steps[0].futureEffect=true;}],
])
test(`semantic Main reconstruction refuses ${hazard} even with a matching historical hash`,async t=>{
  const f=mainDelayEvidence(t,configure),before=f.observe();
  assert.equal(runtime.prepareWorkflowDefinition(f.workflow,f.config.tasks,f.config).hash,f.old.state.definitionHash);
  await assert.rejects(semanticInventoryModule().observePageHistorySemantics(f.directory,['main-delay'],()=>{},f.config),
    /Cannot validate retained Page history/);
  assert.deepEqual(f.observe(),before);
});
for(const hazard of ['missing-catalog','ambiguous','changed-delay','code','page-identity','handoff','present-corrupt','catalog-race'])
test(`semantic Main reconstruction refuses ${hazard}`,async t=>{
  const f=mainDelayEvidence(t);let catalog=f.config,changed=false;
  if(hazard==='missing-catalog')catalog=undefined;
  if(hazard==='ambiguous')catalog.workflows.push({...f.workflow});
  if(hazard==='changed-delay')f.workflow.steps[0].delayValue=5;
  if(hazard==='code')Object.assign(f.workflow.steps[0],{stepKind:'code',code:'output="unsafe";'});
  if(hazard==='page-identity')f.workflow.workPage={id:'main'};
  if(hazard==='handoff')f.workflow.handoffBranch='feat/private';
  if(hazard==='present-corrupt')fs.writeFileSync(f.old.files[2],'{');
  const before=f.observe();
  await assert.rejects(semanticInventoryModule().observePageHistorySemantics(f.directory,['main-delay'],()=>{
    if(hazard==='catalog-race' && !changed){changed=true;setImmediate(()=>{f.workflow.disabled=true;});}
  },catalog),/Cannot validate retained Page history/);
  assert.deepEqual(f.observe(),before);
});
test('semantic history inventory validates and binds retained official stop requests without treating them as journals',async t=>{
  const f=mainDelayEvidence(t),file=path.join(f.directory,'main-delay.stop.json');
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,runId:'main-delay',requestId:crypto.randomUUID()}));
  const before=f.observe(),api=semanticInventoryModule();
  const first=await api.observePageHistorySemantics(f.directory,['main-delay'],()=>{},f.config);
  assert.equal(first.states.size,1);assert.equal(first.authorizesCreation,false);
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,runId:'main-delay',requestId:crypto.randomUUID()}));
  const second=await api.observePageHistorySemantics(f.directory,['main-delay'],()=>{},f.config);
  assert.notEqual(second.hash,first.hash);assert.deepEqual(f.observe(),before);
});
for(const hazard of ['wrong-run','bad-request','numeric-request','orphan'])
test(`semantic history inventory refuses ${hazard} stop evidence`,async t=>{
  const f=mainDelayEvidence(t),id=hazard==='orphan'?'missing':'main-delay';
  const value={schemaVersion:1,runId:hazard==='wrong-run'?'other':id,
    requestId:hazard==='bad-request'?'PRIVATE_INVALID':hazard==='numeric-request'?123:crypto.randomUUID()};
  const file=path.join(f.directory,id+'.stop.json');fs.writeFileSync(file,JSON.stringify(value));
  const before=f.observe(),bytes=fs.readFileSync(file);
  await assert.rejects(semanticInventoryModule().observePageHistorySemantics(f.directory,['main-delay'],()=>{},f.config),
    /Cannot validate retained Page history/);
  assert.deepEqual(fs.readFileSync(file),bytes);assert.deepEqual(f.observe(),before);
});
test('semantic history inventory validates selected and unselected legacy evidence without declaring independence',async t=>{
  const f=await sourceReviewFixture(t),second=foreignCreation(f,{legacyMain:true,runId:'f002'});
  const before=f.observe(),hashes=second.hashes(),mod=semanticInventoryModule();
  const result=await mod.observePageHistorySemantics(path.join(f.installation,'runtime'),['f001'],()=>{});
  assert.equal(result.authorizesCreation,false);assert.match(result.hash,/^[a-f0-9]{64}$/);
  assert.deepEqual(result.runs.map(run=>[run.runId,run.selected,run.classification]),[
    ['f001',true,'foreign_unknown'],['f002',false,'foreign_unknown']]);
  for(const run of result.runs){assert.match(run.definitionHash,/^[a-f0-9]{64}$/);assert.equal(run.frozenDefinitionVerified,true);}
  assert.equal((await mod.observePageHistorySemantics(path.join(f.installation,'runtime'),['f002'],()=>{})).hash!==result.hash,true);
  assert.deepEqual(f.observe(),before);assert.deepEqual(second.hashes(),hashes);
  assert.doesNotMatch(JSON.stringify(result.runs),/PRIVATE_|historical|legacy-main|[A-Z]:\\\\/);
});
for(const hazard of ['selected-definition-missing','unselected-definition-corrupt','definition-hash','definition-identity',
  'snapshot-hash','snapshot-content','orphan-snapshot','orphan-definition','unknown-selection','duplicate-selection'])
test(`semantic history inventory refuses ${hazard} without writes`,async t=>{
  const f=await sourceReviewFixture(t),second=foreignCreation(f,{legacyMain:true,runId:'f002'});
  let selection=['f001'];
  if(hazard==='selected-definition-missing'){
    const retained=path.join(f.vault,'retained-definition.json');fs.renameSync(f.old.files[2],retained);f.old.files[2]=retained;
  }
  if(hazard==='unselected-definition-corrupt')fs.writeFileSync(second.files[2],'{');
  if(hazard==='definition-hash' || hazard==='definition-identity'){
    const saved=JSON.parse(fs.readFileSync(f.old.files[2]));
    if(hazard==='definition-hash')saved.definition.workflow.steps[0].code='output="changed";';
    else saved.definition.workflow.id='changed';
    fs.writeFileSync(f.old.files[2],JSON.stringify(saved));
  }
  if(hazard==='snapshot-hash')fs.appendFileSync(second.files[1],' ');
  if(hazard==='snapshot-content'){
    const prior=JSON.parse(fs.readFileSync(second.files[1]));prior.steps[0].output='PRIVATE_CHANGED';
    const bytes=JSON.stringify(prior);fs.writeFileSync(second.files[1],bytes);
    second.state.disposition.snapshotHash=crypto.createHash('sha256').update(bytes).digest('hex');
    fs.writeFileSync(second.files[0],JSON.stringify(second.state));
  }
  if(hazard==='orphan-snapshot')fs.writeFileSync(path.join(f.installation,'runtime/disposition-f003-3.snapshot'),fs.readFileSync(f.old.files[1]));
  if(hazard==='orphan-definition')fs.writeFileSync(path.join(f.installation,'runtime/page-definitions/f003.json'),fs.readFileSync(f.old.files[2]));
  if(hazard==='unknown-selection')selection=['f003'];
  if(hazard==='duplicate-selection')selection=['f001','f001'];
  const before=f.observe(),secondBefore=second.hashes();
  await assert.rejects(semanticInventoryModule().observePageHistorySemantics(path.join(f.installation,'runtime'),selection,()=>{}),
    /Cannot validate retained Page history/);
  assert.deepEqual(f.observe(),before);assert.deepEqual(second.hashes(),secondBefore);
});
test('semantic history inventory checks owner cancellation during parsing and never probes historical paths',async t=>{
  const f=await sourceReviewFixture(t),before=f.observe();let checks=0;
  await assert.rejects(semanticInventoryModule().observePageHistorySemantics(path.join(f.installation,'runtime'),['f001'],()=>{
    if(++checks===20)throw Error('PRIVATE_OWNER_CANCELLED');
  }),/PRIVATE_OWNER_CANCELLED/);
  assert.equal(checks,20);assert.deepEqual(f.observe(),before);
});
for(const change of ['restored-bytes','empty-directory-entry','late-hardlink'])
test(`semantic history inventory rejects ${change} after asynchronous validation`,async t=>{
  const f=await sourceReviewFixture(t),directory=path.join(f.installation,'runtime');
  // An empty known evidence directory still needs an identity/listing assertion.
  const empty=path.join(f.installation,'empty-runtime');fs.mkdirSync(empty);fs.mkdirSync(path.join(empty,'page-definitions'));
  const mod=semanticInventoryModule(),inventory=await mod.observePageHistorySemantics(change==='empty-directory-entry'?empty:directory,[],()=>{});
  if(change==='restored-bytes'){
    const original=fs.readFileSync(f.old.files[0]);fs.appendFileSync(f.old.files[0],' ');fs.writeFileSync(f.old.files[0],original);
  }
  if(change==='empty-directory-entry')fs.writeFileSync(path.join(empty,'page-definitions/f003.json'),'{}');
  if(change==='late-hardlink')fs.linkSync(f.old.files[0],path.join(f.vault,'late-link'));
  assert.throws(()=>inventory.assertUnchanged(),/Cannot inventory retained Page evidence/);
  assert.equal(inventory.authorizesCreation,false);
});
test('semantic history inventory refuses malformed UTF-8 rather than validating replacement characters',async t=>{
  const f=await sourceReviewFixture(t),file=f.old.files[2],original=fs.readFileSync(file);
  const index=original.indexOf('legacy-main');assert.ok(index>0);original[index]=255;
  fs.writeFileSync(file,original);
  await assert.rejects(semanticInventoryModule().observePageHistorySemantics(path.join(f.installation,'runtime'),[],()=>{}),
    /Cannot validate retained Page history/);
  assert.deepEqual(fs.readFileSync(file),original);
});
for(const hazard of ['corrupt-definition','orphan-snapshot','mismatched-definition'])
test(`source semantic review refuses ${hazard} under its existing owner assertion`,async t=>{
  const f=await sourceReviewFixture(t);
  if(hazard==='corrupt-definition')fs.writeFileSync(f.old.files[2],'{');
  if(hazard==='orphan-snapshot')fs.writeFileSync(path.join(f.installation,'runtime/orphan.snapshot'),fs.readFileSync(f.old.files[1]));
  if(hazard==='mismatched-definition'){
    const saved=JSON.parse(fs.readFileSync(f.old.files[2]));saved.definition.workflow.steps[0].code='output="changed";';
    fs.writeFileSync(f.old.files[2],JSON.stringify(saved));
  }
  const before=f.observe();let checks=0;
  const result=await sourceReviewModule().inspectPageHistorySource(f.vault,'req-1',{assertCurrent:()=>{checks++;}});
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EVIDENCE_INVALID');
  assert.equal(result.authorizesCreation,false);assert.ok(checks>0);assert.deepEqual(f.observe(),before);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|historical|changed/);
});
test('source semantic review rejects evidence changed during its last asynchronous catalog observation',async t=>{
  const f=await sourceReviewFixture(t);let observations=0;
  const result=await sourceReviewModule(()=>{
    if(++observations===2)fs.appendFileSync(f.old.files[2],'\n');
  }).inspectPageHistorySource(f.vault,'req-1');
  assert.equal(observations,2);assert.equal(result.reason,'SOURCE_OBSERVATION_CHANGED');
  assert.equal(result.authorizesCreation,false);assert.equal(f.inspect().pageId,f.result.pageId);
});
test('cooperative history evidence inventory hashes bytes deterministically with bounded reads and owner checkpoints',async t=>{
  const f=fixture(t),directory=path.join(f.installation,'runtime');fs.mkdirSync(directory,{recursive:true});
  fs.mkdirSync(path.join(directory,'page-definitions'));
  const content=Buffer.alloc(8*1024*1024,65),file=path.join(directory,'page-definitions/private.json');
  fs.writeFileSync(file,content);fs.writeFileSync(path.join(directory,'old.snapshot'),'private snapshot');
  const inventory=evidenceInventoryModule();let ticks=0,checks=0;
  const timer=setInterval(()=>ticks++,0);
  try{
    const first=await inventory.observePageHistoryEvidence(directory,()=>{checks++;});
    assert.equal(first.files,2);assert.equal(first.bytes,content.length+16);
    assert.ok(ticks>2,'large evidence must yield to the host event loop');assert.ok(checks>32);
    const second=await inventory.observePageHistoryEvidence(directory,()=>{});
    assert.deepEqual(second,first);assert.match(first.hash,/^[a-f0-9]{64}$/);
    fs.writeFileSync(file,Buffer.alloc(content.length,66));
    assert.notEqual((await inventory.observePageHistoryEvidence(directory,()=>{})).hash,first.hash);
    assert.doesNotMatch(JSON.stringify(first),/private|snapshot|AAAA/);
    let checkpoints=0;
    await assert.rejects(inventory.observePageHistoryEvidence(directory,()=>{
      if(++checkpoints===10)throw Error('PRIVATE_OWNER_DETAILS');
    }),/PRIVATE_OWNER_DETAILS/);
    assert.deepEqual(fs.readFileSync(file),Buffer.alloc(content.length,66));
  }finally{clearInterval(timer);}
});
for(const hazard of ['hardlink','oversized','too-many-entries','nested-directory'])test(`cooperative history evidence inventory refuses ${hazard}`,async t=>{
  const f=fixture(t),directory=path.join(f.installation,'runtime');fs.mkdirSync(directory,{recursive:true});
  const file=path.join(directory,'evidence.snapshot');fs.writeFileSync(file,'original');
  if(hazard==='hardlink')fs.linkSync(file,path.join(directory,'linked.snapshot'));
  if(hazard==='oversized')fs.truncateSync(file,16*1024*1024+1);
  if(hazard==='too-many-entries')for(let i=0;i<513;i++)fs.writeFileSync(path.join(directory,`entry-${i}`),'');
  if(hazard==='nested-directory'){fs.mkdirSync(path.join(directory,'page-definitions'));fs.mkdirSync(path.join(directory,'page-definitions/nested'));}
  await assert.rejects(evidenceInventoryModule().observePageHistoryEvidence(directory,()=>{}),/Cannot inventory retained Page evidence/);
  assert.ok(fs.existsSync(file));
});
for(const change of ['same-size-bytes','replacement','directory-entry','new-hardlink'])test(`cooperative history evidence inventory rejects mid-read ${change}`,async t=>{
  const f=fixture(t),directory=path.join(f.installation,'runtime');fs.mkdirSync(directory,{recursive:true});
  const file=path.join(directory,'retained.snapshot');fs.writeFileSync(file,Buffer.alloc(256*1024,65));
  let changed=false;
  const mod=evidenceInventoryModule(()=>{
    if(changed)return;changed=true;
    if(change==='same-size-bytes')fs.writeFileSync(file,Buffer.alloc(256*1024,66));
    if(change==='replacement'){fs.renameSync(file,file+'.original');fs.writeFileSync(file,Buffer.alloc(256*1024,65));}
    if(change==='directory-entry')fs.writeFileSync(path.join(directory,'added.snapshot'),'retained');
    if(change==='new-hardlink')fs.linkSync(file,path.join(directory,'linked.snapshot'));
  });
  await assert.rejects(mod.observePageHistoryEvidence(directory,()=>{}),/Cannot inventory retained Page evidence/);
  assert.equal(changed,true);assert.ok(fs.existsSync(file));
});
test('cooperative history evidence inventory rejects an aggregate byte-budget overflow and directory aliases',async t=>{
  const f=fixture(t),directory=path.join(f.installation,'runtime');fs.mkdirSync(directory,{recursive:true});
  const mod=evidenceInventoryModule();
  for(let i=0;i<5;i++){
    const file=path.join(directory,`evidence-${i}.snapshot`);fs.writeFileSync(file,'');
    fs.truncateSync(file,16*1024*1024);
  }
  await assert.rejects(mod.observePageHistoryEvidence(directory,()=>{}),/Cannot inventory retained Page evidence/);
  const target=path.join(f.vault,'private-evidence');fs.mkdirSync(target);fs.writeFileSync(path.join(target,'secret.json'),'private');
  const aliasDirectory=path.join(f.installation,'alias-runtime');fs.mkdirSync(aliasDirectory);
  fs.symlinkSync(target,path.join(aliasDirectory,'page-definitions'),'junction');
  await assert.rejects(mod.observePageHistoryEvidence(aliasDirectory,()=>{}),/Cannot inventory retained Page evidence/);
  assert.equal(fs.readFileSync(path.join(target,'secret.json'),'utf8'),'private');
});
test('standalone source review uses the actual foreground owner and leaves the two-run refusal and Git unchanged',async t=>{
  const f=await sourceReviewFixture(t),second=foreignCreation(f,{legacyMain:true,runId:'f002'});
  const bundle={exports:{}};
  new Function('require','module','exports',fs.readFileSync(path.join(__dirname,'../autooc-runtime.cjs'),'utf8')+
    '\nmodule.exports.withPageHost=withPageHost;')(require,bundle,bundle.exports);
  const before=f.observe(),secondBefore=second.hashes();
  await bundle.exports.withPageHost(f.vault,async(_run,_pages,review)=>{
    const owner=fs.readFileSync(path.join(f.installation,'runtime/execution.lock/owner.json'));
    const result=await review('req-1');
    assert.equal(result.status,'verified_pre_git');assert.equal(result.authorizesCreation,false);
    assert.equal(result.proof.requestId,'req-1');assert.equal(result.proof.pageId,f.result.pageId);
    assert.deepEqual(fs.readFileSync(path.join(f.installation,'runtime/execution.lock/owner.json')),owner);
    assert.deepEqual(f.observe(),before);assert.deepEqual(second.hashes(),secondBefore);
  });
  assert.equal(fs.existsSync(path.join(f.installation,'runtime/execution.lock')),false);
  const refused=await runtime.createStandalonePage(f.vault,f.request({requestId:'after-owner-review'}));
  assert.equal(refused.errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');assert.equal(refused.created,false);
  assert.deepEqual(f.observe(),before);assert.deepEqual(second.hashes(),secondBefore);
});
test('source pre-Git review binds the original requirement and physical Git identity without granting eligibility',async t=>{
  const f=await sourceReviewFixture(t),before=f.observe(),result=await f.review();
  assert.equal(result.status,'verified_pre_git');assert.equal(result.authorizesCreation,false);
  assert.equal(result.proof.requestId,'req-1');assert.equal(result.proof.requestHash,f.retained.record.requestHash);
  assert.equal(result.proof.pageId,f.result.pageId);assert.equal(result.proof.requirementId,'REQ-SOURCE');
  assert.equal(result.proof.requirementTextHash,crypto.createHash('sha256').update('Original requirement').digest('hex'));
  for(const key of ['installationHash','repositoryHash','catalogHash','receiptsHash','gitHash','receiptHash','journalsHash'])assert.match(result.proof[key],/^[a-f0-9]{64}$/);
  assert.equal(result.proof.baseCommit,f.git('rev-parse','main'));
  assert.deepEqual(await f.review(),result);assert.deepEqual(f.observe(),before);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_OBJECTIVE|Original requirement|historical|[A-Z]:\\\\/);
});
test('source pre-Git review binds exact receipt bytes rather than parsed JSON',async t=>{
  const f=await sourceReviewFixture(t);
  fs.writeFileSync(f.retained.file,JSON.stringify(f.retained.record,null,2)+'\n');
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'verified_pre_git');
  assert.equal(result.proof.receiptHash,crypto.createHash('sha256').update(before.receipt).digest('hex'));
  assert.deepEqual(f.observe(),before);
});
test('source pre-Git review selects the explicit owner installation instead of a default sibling',async t=>{
  const f=await sourceReviewFixture(t),mod=sourceReviewModule();
  const selected=path.join(f.vault,'.custom/plugins/auto-oc');
  fs.renameSync(path.join(f.vault,'.obsidian'),path.join(f.vault,'.custom'));
  const file=path.join(selected,'data.json'),catalog=fs.readFileSync(file),hashes=f.old.files.map(old=>
    crypto.createHash('sha256').update(fs.readFileSync(old.replace(f.installation,selected))).digest('hex'));
  const unavailable=await mod.inspectPageHistorySource(f.vault,'req-1');
  assert.equal(unavailable.status,'blocked');assert.equal(unavailable.proof,undefined);
  const result=await mod.inspectPageHistorySource(f.vault,'req-1',{installationDirectory:selected});
  assert.equal(result.status,'verified_pre_git');assert.equal(result.authorizesCreation,false);
  assert.equal(result.proof.requestHash,f.retained.record.requestHash);
  assert.deepEqual(fs.readFileSync(file),catalog);
  assert.deepEqual(f.old.files.map(old=>crypto.createHash('sha256').update(fs.readFileSync(old.replace(f.installation,selected))).digest('hex')),hashes);
  assert.equal(fs.existsSync(path.join(f.vault,'.obsidian')),false);
});
test('source pre-Git review revalidates owner state after every asynchronous probe without disclosing owner errors',async t=>{
  const f=await sourceReviewFixture(t),before=f.observe();
  let checks=0;
  const valid=await sourceReviewModule().inspectPageHistorySource(f.vault,'req-1',{assertCurrent:()=>{checks++;}});
  assert.equal(valid.status,'verified_pre_git');assert.ok(checks>=12,'settings and Git probes must revalidate the current owner');
  for(let stop=1;stop<=checks;stop++){
    let observed=0;
    const result=await sourceReviewModule().inspectPageHistorySource(f.vault,'req-1',{
      assertCurrent:()=>{if(++observed===stop)throw Error('PRIVATE_OWNER_PATH_AND_SECRET');}});
    assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_OWNER_CHANGED');
    assert.equal(result.proof,undefined);assert.doesNotMatch(JSON.stringify(result),/PRIVATE_OWNER/);
  }
  assert.deepEqual(f.observe(),before);
});
for(const change of ['branch','receipt','catalog','marker'])test(`source pre-Git review rejects ${change} changes during final observation`,async t=>{
  const f=await sourceReviewFixture(t),before=f.old.hashes();
  const mod=sourceReviewModule(async()=>{
    if(change==='branch')f.git('branch','feat/requirement');
    if(change==='receipt')retainedCreation(f,{stage:'needs-review'});
    if(change==='catalog'){f.config.tasks[0].name='Edited during observation';f.write();}
    if(change==='marker')fs.writeFileSync(f.file+'.late.tmp','retained');
  });
  const result=await mod.inspectPageHistorySource(f.vault,'req-1');
  assert.equal(result.status,'blocked');assert.equal(result.proof,undefined);
  assert.deepEqual(f.old.hashes(),before);
  if(change==='marker')assert.equal(fs.readFileSync(f.file+'.late.tmp','utf8'),'retained');
});
function sourceParent(f,phase='completed',workflowId='parent'){
  const state={schemaVersion:1,runId:'f999',workflowId,definitionHash:'a'.repeat(64),revision:0,phase,
    nextStepId:phase==='completed'?null:'work',steps:[]};
  const file=path.join(f.installation,'runtime','f999.json');fs.writeFileSync(file,JSON.stringify(state));
  return {state,file};
}
test('source pre-Git review refuses an actual orphan launch journal absent from receipt and catalog',async t=>{
  const f=await sourceReviewFixture(t);sourceParent(f,'completed','@page:'+f.result.pageId+':workflow:child');
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EFFECT_PRESENT');assert.deepEqual(f.observe(),before);
});
test('source pre-Git review requires successful explicit parents and binds their retained bytes',async t=>{
  const f=await sourceReviewFixture(t),parent=sourceParent(f);
  retainedCreation(f,{waitForRuns:['f999']});
  const valid=await f.review();assert.equal(valid.status,'verified_pre_git');
  const before=f.observe();
  parent.state.phase='failed';fs.writeFileSync(parent.file,JSON.stringify(parent.state));
  const failed=await f.review();assert.equal(failed.status,'blocked');assert.equal(failed.reason,'SOURCE_DEPENDENCY');
  assert.deepEqual(f.observe(),before);
});
test('source pre-Git review rejects a parent changing during observation',async t=>{
  const f=await sourceReviewFixture(t),parent=sourceParent(f);retainedCreation(f,{waitForRuns:['f999']});
  const mod=sourceReviewModule(async()=>{parent.state.phase='failed';fs.writeFileSync(parent.file,JSON.stringify(parent.state));});
  const result=await mod.inspectPageHistorySource(f.vault,'req-1');
  assert.equal(result.status,'blocked');assert.equal(result.proof,undefined);
});
test('source pre-Git review refuses a retained Git worktree even after its branch ref disappears',async t=>{
  const f=await sourceReviewFixture(t),directory=path.join(f.vault,'retained-worktree');
  f.git('worktree','add','-b','feat/requirement',directory,'main');f.git('update-ref','-d','refs/heads/feat/requirement');
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EFFECT_PRESENT');assert.deepEqual(f.observe(),before);
});
test('source pre-Git review detects a conflicting request through the same Git common directory',async t=>{
  const f=await sourceReviewFixture(t),directory=path.join(f.vault,'linked-repository');
  f.git('worktree','add','-b','linked-base',directory,'main');
  await runtime.createStandalonePage(f.vault,f.request({requestId:'req-alias',repository:directory,branch:'feat/requirement'}));
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_RECEIPT_CONFLICT');assert.deepEqual(f.observe(),before);
});
test('source pre-Git review refuses a missing explicit parent without rewriting the source',async t=>{
  const f=await sourceReviewFixture(t);retainedCreation(f,{waitForRuns:['f999']});
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EVIDENCE_INVALID');assert.deepEqual(f.observe(),before);
});
test('source pre-Git review rejects unsafe worktree ancestry instead of following its alias',async t=>{
  const f=await sourceReviewFixture(t),target=path.join(f.vault,'aliased-worktrees');
  fs.mkdirSync(target);fs.mkdirSync(path.join(f.repo,'.autooc'));
  fs.symlinkSync(target,path.join(f.repo,'.autooc/worktrees'),process.platform==='win32'?'junction':'dir');
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EVIDENCE_INVALID');assert.deepEqual(f.observe(),before);
  assert.deepEqual(fs.readdirSync(target),[]);
});
for(const kind of ['hardlink','oversize','overflow'])test(`source pre-Git review refuses ${kind} evidence without writes`,async t=>{
  const f=await sourceReviewFixture(t),runtimeDirectory=path.join(f.installation,'runtime');
  if(kind==='hardlink')fs.linkSync(f.retained.file,path.join(f.vault,'receipt-alias'));
  if(kind==='oversize'){const fd=fs.openSync(path.join(runtimeDirectory,'oversize.snapshot'),'w');fs.ftruncateSync(fd,16*1024*1024+1);fs.closeSync(fd);}
  if(kind==='overflow')for(let i=0;i<513;i++)fs.writeFileSync(path.join(runtimeDirectory,'bound-'+i),'');
  const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_EVIDENCE_INVALID');assert.deepEqual(f.observe(),before);
});
for(let changes of [
  {preparedEnvironment:'intent'},{registered:true},{launchRunId:'f999'},{launchPhase:'in_flight'},
  {registrationOnly:true},{recoveryHistory:[{at:'2026-11-30T00:00:00Z',stage:'preparing'}]},
  {stage:'needs-review'},{errorCode:'PARENT_NOT_COMPLETED'}
])test(`source pre-Git review refuses retained ${Object.keys(changes)[0]} evidence`,async t=>{
  const f=await sourceReviewFixture(t);
  if(changes.preparedEnvironment)changes={...changes,preparedEnvironment:{kind:'worktree',directory:path.join(f.repo,'.autooc/worktrees',f.result.pageId),
    repository:f.repo,branch:'feat/requirement',baseCommit:f.git('rev-parse','HEAD')}};
  retainedCreation(f,changes);const before=f.observe(),result=await f.review();
  assert.equal(result.status,'blocked');assert.equal(result.reason,'SOURCE_NOT_PRE_GIT');
  assert.equal(result.proof,undefined);assert.deepEqual(f.observe(),before);
});
for(const effect of ['branch','directory','deleted-page','conflicting-receipt','pending-write','invalid-receipt'])
  test(`source pre-Git review refuses actual ${effect} without changing retained evidence`,async t=>{
    const f=await sourceReviewFixture(t);
    const directory=path.join(f.repo,'.autooc/worktrees',f.result.pageId);
    if(effect==='branch')f.git('branch','feat/requirement');
    if(effect==='directory')fs.mkdirSync(directory,{recursive:true});
    if(effect==='deleted-page'){
      f.config.deletedWorkPages=[{page:{id:f.result.pageId,name:'Retained',objective:'Evidence',kind:'worktree',directory,
        repository:f.repo,branch:'feat/requirement',archived:true,workflowIds:[],taskIds:[]},deletedAt:new Date().toISOString()}];f.write();
    }
    if(effect==='conflicting-receipt')await runtime.createStandalonePage(f.vault,f.request({requestId:'req-2'}));
    if(effect==='pending-write')fs.writeFileSync(f.file+'.review.tmp','retained');
    if(effect==='invalid-receipt')fs.writeFileSync(f.retained.file,'{');
    const before=f.observe(),result=await f.review();
    assert.equal(result.status,'blocked');assert.equal(result.proof,undefined);
    assert.equal(result.reason,effect==='pending-write'?'SOURCE_PENDING_WRITE':effect==='invalid-receipt'?'SOURCE_EVIDENCE_INVALID':
      effect==='conflicting-receipt'?'SOURCE_RECEIPT_CONFLICT':'SOURCE_EFFECT_PRESENT');
    assert.deepEqual(f.observe(),before);
  });
function removedArchive(f) {
  const directory=path.join(f.repo,'.autooc/worktrees/old'),now=new Date().toISOString();
  return {id:'old',name:'Archived',objective:'Retain history',kind:'worktree',directory,repository:f.repo,branch:'feat/old',archived:true,workflowIds:[],taskIds:[],
    worktreeRemoval:{status:'removed',token:crypto.randomUUID(),ownerToken:crypto.randomUUID(),requestedAt:now,completedAt:now,
      proof:{directory,repository:f.repo,commonDirectory:path.join(f.repo,'.git'),gitDirectory:path.join(f.repo,'.git/worktrees/old'),branch:'feat/old',head:'a'.repeat(40),directoryIdentity:'old',gitIdentity:'old'}}};
}
test('create and link after confirmed archived removal preserve archive and Main session',async t=>{
  const f=fixture(t),archive=removedArchive(f),claim={id:'main-session',pageId:'main',directory:f.repo,createdAt:new Date().toISOString(),exclusive:true};
  f.config.workPages=[archive];f.config.pageTerminalClaims=[claim];f.write();
  const result=await runtime.createStandalonePage(f.vault,f.request());assert.equal(result.status,'created');
  const linked=path.join(f.vault,'linked');f.git('worktree','add','-b','feat/linked',linked,'main');
  const second=await runtime.createStandalonePage(f.vault,{requestId:'linked',name:'Linked',mode:'link',directory:linked});assert.equal(second.status,'created');
  const config=JSON.parse(fs.readFileSync(f.file));assert.deepEqual(config.workPages[0],archive);assert.deepEqual(config.pageTerminalClaims,[claim]);
});
test('missing unrelated folders do not block independent creation or release their directory claim',async t=>{
  const f=fixture(t),missing={id:'missing',name:'Missing active',objective:'',kind:'folder',directory:path.join(f.vault,'missing'),workflowIds:[],taskIds:[]};
  for(const archived of [false,true]){
    f.config.workPages=[{...missing,archived}];f.write();
    const result=await runtime.createStandalonePage(f.vault,f.request({requestId:archived?'archived':'active',branch:archived?'feat/archive-new':'feat/active-new'}));
    assert.equal(result.status,'created');assert.equal(result.created,true);
    assert.ok(fs.statSync(result.directory).isDirectory());
    assert.equal(execFileSync('git',['-C',result.directory,'branch','--show-current'],{encoding:'utf8'}).trim(),archived?'feat/archive-new':'feat/active-new');
    assert.deepEqual(JSON.parse(fs.readFileSync(f.file)).workPages[0],{...missing,archived});
    assert.equal(f.git('branch','--show-current'),'main');assert.equal(f.git('diff','--cached','--name-only'),'');
  }
});
test('explicit CLI recovery registers the original legacy request without repeating Git or launching work',async t=>{
  const f=fixture(t),request=f.request({launch:{taskId:'child-task'}}),s=service(t,f,{failRegister:true});
  await s.pages.submit(request);await s.pages.flush();const failed=f.inspect(),trees=f.git('worktree','list','--porcelain');
  // Reproduce the old failure: Git succeeded, but duplicate checking failed before page metadata was saved.
  const retained=retainedCreation(f,{stage:'needs-review',page:undefined,preparedEnvironment:undefined,errorCode:'PAGE_OPERATION_FAILED'});
  s.pages.close();await s.pages.drain();await f.cleanups.shift()();
  const result=await call(['recover-page-request','--vault',f.vault,'--request-id','req-1']);assert.equal(result.code,0,result.stderr);
  assert.equal(result.value.status,'created');assert.equal(result.value.pageId,failed.pageId);
  const after=JSON.parse(fs.readFileSync(retained.file));assert.deepEqual(after.request,retained.record.request);assert.equal(after.createdAt,retained.record.createdAt);
  assert.equal(after.recoveryHistory[0].errorCode,'PAGE_OPERATION_FAILED');assert.equal(after.launchRunId,undefined);
  assert.equal(fs.existsSync(path.join(failed.directory,'effect.txt')),false);assert.equal(f.git('worktree','list','--porcelain'),trees);
  await runtime.createStandalonePage(f.vault,request,true);await runtime.createStandalonePage(f.vault,request);
  assert.equal(JSON.parse(fs.readFileSync(f.file)).workPages.length,1);assert.equal(f.git('worktree','list','--porcelain'),trees);
  assert.equal(fs.existsSync(path.join(failed.directory,'effect.txt')),false);
});
test('recovery refuses changed branch and another Page owning the retained folder',async t=>{
  const f=fixture(t),s=service(t,f,{failRegister:true});await s.pages.submit(f.request());await s.pages.flush();const failed=f.inspect();
  retainedCreation(f,{stage:'needs-review',page:undefined});
  execFileSync('git',['-C',failed.directory,'checkout','-b','feat/changed'],{windowsHide:true,stdio:'pipe'});
  await s.pages.submit(f.request(),true);await s.pages.flush();assert.equal(f.inspect().errorCode,'RECOVERY_ENVIRONMENT_MISMATCH');
  execFileSync('git',['-C',failed.directory,'checkout','feat/requirement'],{windowsHide:true,stdio:'pipe'});
  f.config.workPages=[{id:'other',name:'Other',objective:'',directory:failed.directory,kind:'folder',workflowIds:[],taskIds:[]}];f.write();
  await s.pages.submit(f.request(),true);await s.pages.flush();assert.equal(f.inspect().errorCode,'PAGE_DIRECTORY_IN_USE');
  assert.equal(JSON.parse(fs.readFileSync(f.file)).workPages.length,1);assert.equal(f.inspect().pageId,failed.pageId);
});
test('recovery with no existing worktree never creates one',async t=>{
  const f=fixture(t),s=service(t,f);s.setBusy(true);const queued=await s.pages.submit(f.request());retainedCreation(f,{stage:'needs-review'});
  s.setBusy(false);await s.pages.submit(f.request(),true);await s.pages.flush();
  assert.equal(f.inspect().status,'needs-review');assert.equal(f.inspect().pageId,queued.pageId);assert.equal(f.git('branch','--list','feat/requirement'),'');
});

test('loaded owner recovers through the CLI mailbox while the Main terminal stays open',async t=>{
  const f=fixture(t),s=service(t,f,{failRegister:true});await s.pages.submit(f.request());await s.pages.flush();const failed=f.inspect();
  retainedCreation(f,{stage:'needs-review',page:undefined,preparedEnvironment:undefined});await f.cleanups.shift()();
  const bundle={exports:{}},obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:bundle,exports:bundle.exports,require:n=>n==='obsidian'?obsidian:require(n),process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
  const p=new bundle.exports.default();p.manifest={id:'auto-oc'};p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[],detachLeavesOfType(){}}};p.refreshOpenViews=()=>{};p.reservePluginExecution();let timer,pollError;
  try {
    await p.loadSettings();const claim={id:'helper',pageId:'main',directory:f.repo,createdAt:new Date().toISOString(),exclusive:true};p.settings.pageTerminalClaims=[claim];
    p.startCliRequests();timer=setInterval(()=>void p.cliRequestHost.poll().catch(error=>pollError=error),10);
    const result=await call(['recover-page-request','--vault',f.vault,'--request-id','req-1']);assert.equal(result.value.pageId,failed.pageId,result.stderr);
    await p.cliRequestHost.poll();await p.cliRequestHost.drain();if(pollError)throw pollError;
    assert.equal(f.inspect().status,'created');assert.equal(p.settings.workPages.length,1);assert.equal(p.settings.workPages[0].id,failed.pageId);assert.deepEqual(p.settings.pageTerminalClaims,[claim]);
  }finally{clearInterval(timer);p.cliRequestHost?.close();await p.cliRequestHost?.drain();p.releasePluginExecution(false);}
});

async function uncertainArchive(f) {
  const directory=path.join(f.installation,'runtime');fs.mkdirSync(directory,{recursive:true});
  const mod={exports:{}};
  new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../execution-journal.ts')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,mod,mod.exports);
  const lease=runtime.acquireExecutionLease(directory);let journal;
  try {journal=await mod.exports.ExecutionJournal.create(lease,'@page:old:workflow:child','a'.repeat(64),'work');await journal.begin('work');} finally {lease.release();}
  const state=journal.snapshot(),file=path.join(directory,state.runId+'.json');
  const page={id:'old',name:'Old',objective:'Retain',kind:'worktree',directory:path.join(f.repo,'.autooc/worktrees/old'),repository:f.repo,branch:'feat/old',archived:true,workflowIds:[],taskIds:[]};
  const row={pageId:'old',sourceId:'child',task:false,runId:state.runId,workflowId:state.workflowId,name:'Retained',phase:state.phase,revision:state.revision,createdAt:state.createdAt,uncertain:true};
  f.config.workPages=[page];f.config.pageRuns=[row];f.write();
  return {page,row,file,bytes:fs.readFileSync(file)};
}
test('loaded owner CLI creates once beside missing uncertain archive and reports the retained branch owner',async t=>{
  const f=fixture(t),old=await uncertainArchive(f),bundle={exports:{}};
  const obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:bundle,exports:bundle.exports,require:n=>n==='obsidian'?obsidian:require(n),process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
  const p=new bundle.exports.default();p.manifest={id:'auto-oc'};p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[]}};
  p.reservePluginExecution();let timer,pollError;
  try {
    await p.loadSettings();p.startCliRequests();timer=setInterval(()=>void p.cliRequestHost.poll().catch(error=>pollError=error),10);
    const input=path.join(f.vault,'input.json');fs.writeFileSync(input,JSON.stringify(f.request()));
    const submitted=await call(['create-page','--vault',f.vault,'--request',input]);
    assert.equal(submitted.code,0,submitted.stderr);
    await p.cliRequestHost.poll();await p.cliRequestHost.drain();if(pollError)throw pollError;
    const result=f.inspect();assert.equal(result.status,'created');assert.equal(result.pageId,submitted.value.pageId);
    assert.equal(result.branch,'feat/requirement');assert.ok(fs.statSync(result.directory).isDirectory());
    assert.equal(execFileSync('git',['-C',result.directory,'branch','--show-current'],{encoding:'utf8'}).trim(),result.branch);
    assert.equal(result.baseCommit,f.git('rev-parse','main'));
    const saved=JSON.parse(fs.readFileSync(f.file));assert.deepEqual(saved.workPages[0],old.page);assert.deepEqual(saved.pageRuns,[old.row]);assert.deepEqual(fs.readFileSync(old.file),old.bytes);
    assert.equal(f.git('branch','--show-current'),'main');assert.equal(f.git('diff','--cached','--name-only'),'');
    const trees=f.git('worktree','list','--porcelain');
    fs.writeFileSync(input,JSON.stringify(f.request({requestId:'conflict',branch:'feat/old'})));
    await call(['create-page','--vault',f.vault,'--request',input]);await p.cliRequestHost.poll();await p.cliRequestHost.drain();
    const conflict=f.inspect('conflict');assert.equal(conflict.errorCode,'PAGE_BRANCH_IN_USE');
    assert.deepEqual(conflict.diagnostic,{pageId:old.page.id,directory:old.page.directory});
    assert.match(conflict.errorMessage,/feat\/old.*Choose a new branch/);
    assert.equal(f.git('branch','--list','feat/old'),'');assert.equal(f.git('worktree','list','--porcelain'),trees);
    assert.deepEqual(fs.readFileSync(old.file),old.bytes);assert.deepEqual(JSON.parse(fs.readFileSync(f.file)).pageRuns,[old.row]);
  } finally {clearInterval(timer);p.cliRequestHost?.close();await p.cliRequestHost?.drain();p.releasePluginExecution(false);}
});

test('creation-only journal proof preserves global checks and refuses unknown identities and unfinished writes',async t=>{
  const f=fixture(t),old=await uncertainArchive(f),mod={exports:{}};
  new Function('require','module','exports',require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../execution-idle.ts')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text)(require,mod,mod.exports);
  const idle=mod.exports,runtimeDirectory=path.dirname(old.file),scope={directory:path.join(f.vault,'independent')};
  assert.doesNotThrow(()=>idle.assertPageCreationIdle(runtimeDirectory,f.config,scope));
  assert.throws(()=>idle.assertIdleJournals(runtimeDirectory),/uncertain effect/);
  assert.throws(()=>idle.assertPageCreationIdle(runtimeDirectory,f.config,{directory:old.page.directory}),
    error=>['PAGE_DIRECTORY_IN_USE','PAGE_EXECUTION_CONFLICT'].includes(error.code) &&
      error.pageId===old.page.id && error.directory===old.page.directory);
  const changed=JSON.parse(JSON.stringify(f.config));changed.workPages=[];
  assert.throws(()=>idle.assertPageCreationIdle(runtimeDirectory,changed,scope),/uncertain effect/);
  const tmp=path.join(runtimeDirectory,'interrupted.tmp');fs.writeFileSync(tmp,'fixture');
  assert.throws(()=>idle.assertPageCreationIdle(runtimeDirectory,f.config,scope),/write requires reconciliation/);
  assert.deepEqual(fs.readFileSync(old.file),old.bytes);
});
test('uncertain explicit parent still blocks independent child preparation before any Git effect',async t=>{
  const f=fixture(t),old=await uncertainArchive(f),s=service(t,f,{parents:[old.row.runId]});
  await s.pages.submit(f.request());await s.pages.flush();
  assert.equal(f.inspect().errorCode,'PARENT_NOT_COMPLETED');assert.equal(f.inspect().created,false);
  assert.equal(f.git('branch','--list','feat/requirement'),'');assert.deepEqual(fs.readFileSync(old.file),old.bytes);
});

test('a live reserved writer keeps only its folder unavailable while a disjoint standalone request succeeds',async t=>{
  const f=fixture(t),old=await uncertainArchive(f),busy=path.join(f.vault,'live-writer');fs.mkdirSync(busy);
  const claim={id:'fixture-writer',pageId:'old',directory:busy,createdAt:new Date().toISOString()};
  f.config.pageTerminalClaims=[claim];f.write();
  const child=spawn(process.execPath,['-e',`const fs=require('node:fs');let n=0;function write(){fs.writeFileSync(process.argv[1],String(++n));}write();process.send('ready');setInterval(write,5);`,path.join(busy,'effect.txt')],{windowsHide:true,stdio:['ignore','pipe','pipe','ipc']});
  const exited=new Promise(resolve=>child.once('exit',resolve));
  try {
    await new Promise((resolve,reject)=>{child.once('message',resolve);child.once('error',reject);child.once('exit',()=>reject(Error('writer exited before readiness')));});
    const first=Number(fs.readFileSync(path.join(busy,'effect.txt'),'utf8')),before=fs.readFileSync(f.file),trees=f.git('worktree','list','--porcelain');
    const denied=await runtime.createStandalonePage(f.vault,{requestId:'reserved',name:'Conflict',mode:'folder',directory:busy});
    assert.equal(denied.errorCode,'PAGE_TERMINAL_CONFLICT');assert.deepEqual(denied.diagnostic,{pageId:'old',directory:busy});
    assert.match(denied.errorMessage,/Page old.*confirm its exit/);
    assert.deepEqual(fs.readFileSync(f.file),before);assert.equal(f.git('worktree','list','--porcelain'),trees);
    const independent=await runtime.createStandalonePage(f.vault,f.request());
    assert.equal(independent.status,'created');assert.ok(fs.statSync(independent.directory).isDirectory());
    assert.ok(Number(fs.readFileSync(path.join(busy,'effect.txt'),'utf8'))>first,'writer remained active during both operations');
    const saved=JSON.parse(fs.readFileSync(f.file));assert.deepEqual(saved.pageTerminalClaims,[claim]);assert.deepEqual(saved.workPages[0],old.page);assert.deepEqual(saved.pageRuns,[old.row]);assert.deepEqual(fs.readFileSync(old.file),old.bytes);
  } finally {child.kill();await exited;}
});
