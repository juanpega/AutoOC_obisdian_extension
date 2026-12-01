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
test('Ubuntu reset reads a registered Windows create receipt without making it executable', {skip:process.platform!=='linux'},async t=>{
  const f=fixture(t),created=await runtime.createStandalonePage(f.vault,f.request());
  assert.equal(created.created,true);
  const dir=path.join(f.installation,'runtime','page-requests'),name=fs.readdirSync(dir)[0],file=path.join(dir,name);
  const record=JSON.parse(fs.readFileSync(file)),repo='D:\\synthetic\\project';
  record.request.repository=repo;
  record.requestHash=crypto.createHash('sha256').update(JSON.stringify(record.request)).digest('hex');
  for(const entry of [record.page,record.preparedEnvironment]){
    entry.repository=repo;entry.directory=path.win32.join(repo,'.autooc','worktrees',record.pageId);
  }
  const original=JSON.stringify(record);fs.writeFileSync(file,original);
  const inspect=await call(['inspect-page-request','--vault',f.vault,'--request-id',record.requestId]);
  assert.equal(inspect.code,0,inspect.stderr);assert.equal(inspect.value.status,'created');
  const reset=(...args)=>call(['reset-history','--vault',f.vault,...args]);
  const plan=await reset('--review');assert.equal(plan.code,0,plan.stderr);
  assert.equal((await reset('--apply',plan.value.reviewHash)).code,0);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  const req=path.join(f.vault,'foreign.json');fs.writeFileSync(req,JSON.stringify(record.request));
  assert.notEqual((await call(['create-page','--vault',f.vault,'--request',req])).code,0);
  for(const change of [{stage:'preparing'},{registered:false},{requestHash:'a'.repeat(64)}]){
    fs.writeFileSync(file,JSON.stringify({...record,...change}));
    const bad=await reset('--review');assert.notEqual(bad.code,0);assert.match(bad.stderr,new RegExp(name));
  }
});
test('public history reset preserves missing-definition Main history and unblocks ordinary Page creation without duplicate Git effects',async t=>{
  const f=fixture(t),old=foreignCreation(f,{workflow:w=>{w.id='historical-main';}});
  fs.unlinkSync(old.files[2]);delete f.config.pageRuns;delete f.config.workPages;f.write();
  const history=old.files.slice(0,2).map(p=>fs.readFileSync(p)),catalog=fs.readFileSync(f.file);
  const original=await runtime.createStandalonePage(f.vault,f.request());
  assert.equal(original.errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');
  const invoke=(...args)=>call(['reset-history','--vault',f.vault,...args]);
  const plan=await invoke('--review');assert.equal(plan.code,0,plan.stderr);assert.equal(plan.value.newlySelected,1);
  const lease=runtime.acquireExecutionLease(path.join(f.installation,'runtime'));
  try{assert.notEqual((await invoke('--apply',plan.value.reviewHash)).code,0)}finally{lease.release()}
  const active=path.join(f.installation,'runtime','active.json');
  fs.writeFileSync(active,JSON.stringify({schemaVersion:1,runId:'active',workflowId:'w',definitionHash:'a'.repeat(64),phase:'ready',revision:0,nextStepId:'s',steps:[]}));
  assert.notEqual((await invoke('--apply',plan.value.reviewHash)).code,0);
  assert.equal(fs.existsSync(path.join(f.installation,'history-reset-receipt.json')),false);
  fs.unlinkSync(active);
  const applied=await invoke('--apply',plan.value.reviewHash);assert.equal(applied.code,0,applied.stderr);
  assert.deepEqual(fs.readFileSync(f.file),catalog);
  assert.equal((await invoke('--apply',plan.value.reviewHash)).value.status,'already-applied');
  const q=f.request({requestId:'req-after-reset'}),file=path.join(f.vault,'create.json');
  fs.writeFileSync(file,JSON.stringify(q));const create=()=>call(['create-page','--vault',f.vault,'--request',file]);
  const one=await create(),two=await create();
  assert.equal(one.code,0,one.stderr+one.stdout);assert.equal(one.value.created,true);
  assert.equal(two.value.pageId,one.value.pageId);assert.equal(JSON.parse(fs.readFileSync(f.file)).workPages.length,1);
  assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
  assert.equal(f.inspect().status,'blocked');
  old.files.slice(0,2).forEach((p,i)=>assert.deepEqual(fs.readFileSync(p),history[i]));
  if(process.platform==='linux'){
    const run=await call(['run','--vault',f.vault,'--task','child-task']);
    assert.equal(run.code,0,run.stderr+run.stdout);assert.equal(run.value.phase,'completed');
  }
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
  const host=()=>({lease,location,busy:()=>true,activeRuns:()=>[],assertOpen:()=>lease.assertOwned(),reserve:()=>()=>{},catalog:async()=>f.config,register:async()=>{},launch:async()=>{throw Error('unused');}});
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
