const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
function load(name) {
  const file=path.resolve(__dirname,'..',name),mod=new Module(file,module);
  mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
  mod._compile(require('esbuild').buildSync({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,file);
  return mod.exports;
}
function pluginClass() {
  const file=path.resolve(__dirname,'../main.ts'),mod=new Module(file,module),original=Module._load;
  mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
  try {
    Module._load=function(name,...args) {
      if(name==='obsidian')return {Plugin:class{},Notice:class{},Modal:class{},Setting:class{},ItemView:class{},PluginSettingTab:class{}};
      return original.call(this,name,...args);
    };
    mod._compile(require('esbuild').buildSync({entryPoints:[file],bundle:true,platform:'node',format:'cjs',external:['obsidian','electron'],loader:{'.css':'text'},write:false}).outputFiles[0].text+'\nmodule.exports.historyConfirm=ConfirmModal;',file);
    mod.exports.default.historyConfirm=mod.exports.historyConfirm;
    return mod.exports.default;
  } finally {Module._load=original;}
}
const history=load('execution-history.ts'),{SettingsWriter}=load('settings-writer.ts');
function fixture(t) {
  const directory=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-history-'))),file=path.join(directory,'data.json');
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  return {directory,file};
}
test('built reset inspection preserves foreign unknown evidence without definitions and identifies unfinished runs',t=>{
  const {directory:vault}=fixture(t),pkg=path.join(vault,'.obsidian/plugins/auto-oc'),runtime=path.join(pkg,'runtime');
  const foreign=require('./helpers/copied-history.cjs')(runtime,{tasks:[],workflows:[]});
  const catalog=JSON.stringify({tasks:[],workflows:[]});fs.writeFileSync(path.join(pkg,'data.json'),catalog);
  const inspect=()=>require('node:child_process').spawnSync(process.execPath,[path.resolve(__dirname,'../autooc-cli.cjs'),'inspect-history-reset','--vault',vault],{encoding:'utf8'});
  const observed=inspect();assert.equal(observed.status,0,observed.stderr);
  assert.equal(JSON.parse(observed.stdout).unknown,1);assert.doesNotMatch(observed.stdout,/historical output|Synthetic prior/);
  const live={schemaVersion:1,runId:'active',workflowId:'w',definitionHash:'a'.repeat(64),phase:'ready',revision:0,nextStepId:'s',steps:[]};
  fs.writeFileSync(path.join(runtime,'active.json'),JSON.stringify(live));const blocked=inspect();
  assert.equal(blocked.status,2,blocked.stderr);assert.deepEqual(JSON.parse(blocked.stdout).blockers,[{reason:'unfinished-run',runId:'active'}]);
  foreign.assertUnchanged(assert);assert.equal(fs.readFileSync(path.join(pkg,'data.json'),'utf8'),catalog);
});
test('a positively missing new catalog defaults off; an existing catalog omission preserves retention',async t=>{
  const {file}=fixture(t),writer=new SettingsWriter();
  assert.equal(history.resolveLoadedHistoryRetention(await writer.loadAsync(file),file,writer.confirmedVersion(file)),false);
  fs.writeFileSync(file,JSON.stringify({tasks:[],workflows:[]}));
  assert.equal(history.resolveLoadedHistoryRetention(await writer.loadAsync(file),file,writer.confirmedVersion(file)),true);
});
const installed=load('installed-workflow-host.ts');
const cleanup=load('execution-history-cleanup.ts'),{acquireExecutionLease}=load('execution-lease.ts');
const Plugin=pluginClass();
function installation(t,retainResolvedExecutions) {
  const {directory:vault}=fixture(t),directory=path.join(vault,'.obsidian/plugins/auto-oc');
  fs.mkdirSync(directory,{recursive:true});
  const file=path.join(directory,'data.json'),runtime=path.join(directory,'runtime');
  const config={tasks:[],workflows:[{id:'w',name:'Synthetic',steps:[{id:'s',stepKind:'code',code:'output="kept output";'}]}],
    ...(retainResolvedExecutions===undefined?{}:{retainResolvedExecutions})};
  fs.writeFileSync(file,JSON.stringify(config));
  return {vault,directory,file,runtime};
}
for(const preference of [undefined,true,false])test('installed admission captures project policy without suppressing journal/output: '+preference,async t=>{
  const f=installation(t,preference);
  const run=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:text=>text});
  assert.equal(run.historyPolicy.retainResolvedExecutions,preference!==false);
  assert.equal(run.historyPolicy.installationDirectory,fs.realpathSync(f.directory));
  assert.equal(run.phase,'completed');assert.match(run.steps[0].output,/kept output/);
  const original=fs.readFileSync(path.join(f.runtime,run.runId+'.json'));
  const config=JSON.parse(fs.readFileSync(f.file));config.retainResolvedExecutions=preference===false;fs.writeFileSync(f.file,JSON.stringify(config));
  const resumed=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',resumeRunId:run.runId,redact:text=>text});
  assert.deepEqual(resumed.historyPolicy,run.historyPolicy);
  assert.deepEqual(fs.readFileSync(path.join(f.runtime,run.runId+'.json')),original);
});
test('project preference toggles and reloads without changing history or leaking across installations/Pages',async t=>{
  const first=installation(t,true),second=installation(t,false),p=new Plugin();
  function select(f) {
    p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'}};
    p.manifest={id:'auto-oc'};p.settings=undefined;
  }
  const old=await installed.runInstalledWorkflow({vault:first.vault,workflowId:'w',redact:text=>text});
  const journal=path.join(first.runtime,old.runId+'.json'),bytes=fs.readFileSync(journal);
  select(first);await p.loadSettings();assert.equal(p.settings.retainResolvedExecutions,true);
  await p.setResolvedExecutionRetention(false);
  p.selectedWorkPageId='unrelated-page';await p.loadSettings();
  assert.equal(p.settings.retainResolvedExecutions,false);assert.deepEqual(fs.readFileSync(journal),bytes);
  select(second);await p.loadSettings();assert.equal(p.settings.retainResolvedExecutions,false);
  await p.setResolvedExecutionRetention(true);
  select(first);await p.loadSettings();assert.equal(p.settings.retainResolvedExecutions,false);
  assert.equal(JSON.parse(fs.readFileSync(second.file)).retainResolvedExecutions,true);
  assert.deepEqual(fs.readFileSync(journal),bytes);
});
test('failed preference save restores local preference and preserves external catalog',async t=>{
  const f=installation(t,true),p=new Plugin();
  p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'}};p.manifest={id:'auto-oc'};
  await p.loadSettings();
  const external={...JSON.parse(fs.readFileSync(f.file)),custom:'external edit'};
  fs.writeFileSync(f.file,JSON.stringify(external));
  await assert.rejects(p.setResolvedExecutionRetention(false),/changed externally/);
  assert.equal(p.settings.retainResolvedExecutions,true);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.file)),external);
});
for(const value of [true,false])test('explicit project retention survives save/reload: '+value,async t=>{
  const {file}=fixture(t),writer=new SettingsWriter();
  await writer.loadAsync(file);
  await writer.save(file,()=>({tasks:[],workflows:[],retainResolvedExecutions:value}));
  const fresh=new SettingsWriter(),config=await fresh.loadAsync(file);
  assert.equal(history.resolveLoadedHistoryRetention(config,file,fresh.confirmedVersion(file)),value);
});
for(const bad of [null,[],false,'invalid',{retainResolvedExecutions:'false'},{retainResolvedExecutions:null}])test('invalid configuration cannot acquire fresh defaults: '+JSON.stringify(bad),async t=>{
  const {file}=fixture(t);fs.writeFileSync(file,JSON.stringify(bad));
  const writer=new SettingsWriter(),config=await writer.loadAsync(file),before=fs.readFileSync(file);
  assert.throws(()=>history.resolveLoadedHistoryRetention(config,file,writer.confirmedVersion(file)),/Invalid/);
  assert.deepEqual(fs.readFileSync(file),before);
});
for(const artifact of ['data.json.write-intent','data.json.write-lock','data.json.backup','runtime/old-run.json','runtime/page-definitions/old.json'])test('missing primary with existing evidence is not a new installation: '+artifact,async t=>{
  const {directory,file}=fixture(t),target=path.join(directory,artifact);
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,'protected');
  const writer=new SettingsWriter(),config=await writer.loadAsync(file);
  assert.throws(()=>history.resolveLoadedHistoryRetention(config,file,writer.confirmedVersion(file)),/missing.*evidence/i);
  assert.equal(fs.readFileSync(target,'utf8'),'protected');
});
test('corrupt and unreadable settings never resolve to fresh defaults',async t=>{
  const {file}=fixture(t);fs.writeFileSync(file,'{broken');
  await assert.rejects(new SettingsWriter().loadAsync(file));
  const open=fs.promises.open;
  t.mock.method(fs.promises,'open',async function(target,...args){
    if(target===file)throw Object.assign(new Error('fixture permission denied'),{code:'EACCES'});
    return open.call(this,target,...args);
  });
  await assert.rejects(new SettingsWriter().loadAsync(file),/permission denied/);
  assert.equal(fs.readFileSync(file,'utf8'),'{broken');
});
async function twoRuns(t,preference=true) {
  const f=installation(t,preference);
  f.old=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:text=>text});
  f.current=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  return f;
}
test('manual inventory deletes eligible previous evidence, not current output or catalog definitions',async t=>{
  const f=await twoRuns(t),lease=acquireExecutionLease(f.runtime);
  t.after(()=>{if(fs.existsSync(f.runtime))lease.release();});
  const currentFile=path.join(f.runtime,f.current.runId+'.json'),protectedBytes=fs.readFileSync(currentFile),catalog=fs.readFileSync(f.file);
  const inventory=await cleanup.inspectExecutionHistory({vault:f.vault,mode:'manual'});
  assert.deepEqual(inventory.eligible.map(row=>row.runId),[f.old.runId],JSON.stringify(inventory));
  const result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease});
  assert.deepEqual(result.deleted,[f.old.runId]);assert.deepEqual(result.failed,[]);
  assert.equal(fs.existsSync(path.join(f.runtime,f.old.runId+'.json')),false);
  assert.deepEqual(fs.readFileSync(currentFile),protectedBytes);assert.deepEqual(fs.readFileSync(f.file),catalog);
  assert.equal((await cleanup.inspectExecutionHistory({vault:f.vault,mode:'manual'})).eligible.length,0);
});
test('Windows cleanup accepts the real short spelling of its owner but rejects another installation', {skip:process.platform!=='win32'},async t=>{
  const local=installation(t,false),other=installation(t,false);
  fs.mkdirSync(local.runtime);fs.mkdirSync(other.runtime);
  const short=require('node:child_process').execFileSync('cmd.exe',['/d','/c','for %I in (.) do @echo %~fsI'],
    {cwd:local.runtime,encoding:'utf8',windowsHide:true}).trim();
  assert.notEqual(short,local.runtime);assert.equal(fs.realpathSync.native(short),local.runtime);
  const lease=acquireExecutionLease(short);
  try {
    const result=await cleanup.deleteExecutionHistory({vault:local.vault,mode:'manual',lease});
    assert.deepEqual(result,{deleted:[],skipped:[],failed:[]});
    await assert.rejects(cleanup.deleteExecutionHistory({vault:other.vault,mode:'manual',lease}),/owner or installation changed/);
    lease.assertOwned();
  } finally {lease.release();}
});
for(const mode of ['manual','automatic'])test('foreign successor cannot supersede current local output: '+mode,async t=>{
  const f=installation(t,false);
  fs.mkdirSync(f.runtime);
  const policy=history.captureExecutionHistoryPolicy({retainResolvedExecutions:false},{
    vault:fs.realpathSync(f.vault),installationDirectory:fs.realpathSync(f.directory),runtimeDirectory:fs.realpathSync(f.runtime)});
  const old={schemaVersion:1,runId:'old',workflowId:'w',definitionHash:'a'.repeat(64),revision:2,
    createdAt:'2026-01-01T00:00:00Z',phase:'completed',nextStepId:null,steps:[],historyPolicy:policy};
  const foreign={...old,runId:'foreign',createdAt:'2026-01-02T00:00:00Z',historyPolicy:{...policy,runtimeIdentity:'copied-runtime'}};
  const oldFile=path.join(f.runtime,'old.json'),file=path.join(f.runtime,'foreign.json');
  const oldBytes=Buffer.from(JSON.stringify(old)),foreignBytes=Buffer.from(JSON.stringify(foreign));
  fs.writeFileSync(oldFile,oldBytes);fs.writeFileSync(file,foreignBytes);
  const lease=acquireExecutionLease(f.runtime);
  try{assert.deepEqual((await cleanup.deleteExecutionHistory({vault:f.vault,mode,lease})).deleted,[]);}
  finally{lease.release();}
  assert.deepEqual(fs.readFileSync(oldFile),oldBytes);assert.deepEqual(fs.readFileSync(file),foreignBytes);
});
for(const protection of ['uncertain','pending','foreign','reference','receipt','legacy'])test('cleanup preserves protected evidence: '+protection,async t=>{
  const f=await twoRuns(t),file=path.join(f.runtime,f.old.runId+'.json'),state=JSON.parse(fs.readFileSync(file));
  if(protection==='uncertain'){state.steps[0].result={succeeded:false,output:'cancelled',cancelled:true};}
  if(protection==='pending'){state.phase='ready';state.nextStepId='s';}
  if(protection==='foreign')state.historyPolicy.installationDirectory=path.join(f.vault,'foreign');
  if(protection==='legacy')delete state.historyPolicy;
  fs.writeFileSync(file,JSON.stringify(state));
  if(protection==='reference'){const c=JSON.parse(fs.readFileSync(f.file));c.recovery={runId:f.old.runId};fs.writeFileSync(f.file,JSON.stringify(c));}
  if(protection==='receipt'){const d=path.join(f.runtime,'cli-fixture');fs.mkdirSync(d);fs.writeFileSync(path.join(d,'old.receipt'),JSON.stringify({status:'completed',state:{runId:f.old.runId}}));}
  const before=fs.readFileSync(file),lease=acquireExecutionLease(f.runtime);t.after(()=>{if(fs.existsSync(f.runtime))lease.release();});
  const result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease});
  assert.deepEqual(result.deleted,[]);assert.ok(result.skipped.some(row=>row.runId===f.old.runId));
  assert.deepEqual(fs.readFileSync(file),before);
});
test('one manual action removes all eligible prior runs, with the newest journal preserved',async t=>{
  const f=await twoRuns(t),third=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  const lease=acquireExecutionLease(f.runtime);
  try {
    const result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease});
    assert.deepEqual(result.deleted.sort(),[f.old.runId,f.current.runId].sort());
    assert.equal(fs.existsSync(path.join(f.runtime,third.runId+'.json')),true);
  }finally{lease.release();}
});
for(const mutation of ['lease','journal','reference','unlink','unreadable','hardlink'])test('owner-bound cleanup refuses unsafe effects: '+mutation,async t=>{
  const f=await twoRuns(t),file=path.join(f.runtime,f.old.runId+'.json'),before=fs.readFileSync(file),lease=acquireExecutionLease(f.runtime);
  const original=fs.unlinkSync,open=fs.promises.open;
  try {
    let calls=0;
    const checkedLease={...lease,assertOwned(){
      lease.assertOwned();calls++;
      if(mutation==='lease' && calls>=3)throw new Error('fixture ownership lost');
      if(calls===3 && mutation==='reference'){const c=JSON.parse(fs.readFileSync(f.file));c.external={runId:f.old.runId};fs.writeFileSync(f.file,JSON.stringify(c));}
      if(calls===3 && mutation==='journal'){const c=JSON.parse(fs.readFileSync(file));c.revision++;fs.writeFileSync(file,JSON.stringify(c));}
    }};
    if(mutation==='unlink')t.mock.method(fs,'unlinkSync',function(target){if(target===file)throw new Error('fixture unlink failure');return original.call(this,target);});
    if(mutation==='unreadable')t.mock.method(fs.promises,'open',async function(target,...args){if(target===f.file)throw new Error('fixture cannot read catalog');return open.call(this,target,...args);});
    if(mutation==='hardlink')fs.linkSync(file,path.join(f.directory,'shared-journal'));
    let result,error;
    try{result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease:checkedLease});}catch(e){error=e;}
    assert.ok(error || result.failed.length,'unsafe cleanup must report refusal');
    assert.equal(fs.existsSync(file),true);
    if(mutation!=='journal')assert.deepEqual(fs.readFileSync(file),before);
  }finally{t.mock.restoreAll();lease.release();}
});
test('successive disabled-policy runs actually remove old journals and retain current output across reload',async t=>{
  const f=await twoRuns(t,false);
  assert.equal(fs.existsSync(path.join(f.runtime,f.old.runId+'.json')),false);
  assert.match(JSON.parse(fs.readFileSync(path.join(f.runtime,f.current.runId+'.json'))).steps[0].output,/kept output/);
  const c=JSON.parse(fs.readFileSync(f.file));c.retainResolvedExecutions=true;fs.writeFileSync(f.file,JSON.stringify(c));
  const next=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  assert.equal(fs.existsSync(path.join(f.runtime,f.current.runId+'.json')),false,'a newly enabled policy must not pin earlier disabled-policy history');
  const final=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  assert.equal(fs.existsSync(path.join(f.runtime,next.runId+'.json')),true);
  assert.equal(fs.existsSync(path.join(f.runtime,final.runId+'.json')),true);
});
function pageFixture(t,preference) {
  const f=installation(t,preference),pageDirectory=path.join(f.vault,'synthetic-page');fs.mkdirSync(pageDirectory);
  const config=JSON.parse(fs.readFileSync(f.file));
  config.workPages=[{id:'page-one',name:'Fixture',objective:'Synthetic',directory:pageDirectory,kind:'folder',workflowIds:['w'],taskIds:[]}];
  fs.writeFileSync(f.file,JSON.stringify(config));return f;
}
for(const preference of [true,false])test('Page history uses installation policy and safely removes only old rows/definitions: '+preference,async t=>{
  const f=pageFixture(t,preference),options={vault:f.vault,pageId:'page-one',workflowId:'w',redact:text=>text};
  const old=await installed.runInstalledWorkflow(options),current=await installed.runInstalledWorkflow(options);
  const file=path.join(f.runtime,current.runId+'.json'),bytes=fs.readFileSync(file);
  assert.equal(current.historyPolicy.retainResolvedExecutions,preference);
  if(preference) {
    const lease=acquireExecutionLease(f.runtime);
    try{const result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease});assert.deepEqual(result.deleted,[old.runId],JSON.stringify(result));}
    finally{lease.release();}
  }
  assert.equal(fs.existsSync(path.join(f.runtime,old.runId+'.json')),false);
  assert.equal(fs.existsSync(path.join(f.runtime,'page-definitions',old.runId+'.json')),false);
  assert.deepEqual(fs.readFileSync(file),bytes);
  assert.equal(fs.existsSync(path.join(f.runtime,'page-definitions',current.runId+'.json')),true);
  const reloaded=JSON.parse(fs.readFileSync(f.file));
  assert.deepEqual(reloaded.pageRuns.map(row=>row.runId),[current.runId]);
  assert.equal(reloaded.workPages[0].id,'page-one');assert.equal(reloaded.workflows[0].steps[0].code,'output="kept output";');
});
for(const preference of [true,false])test('plugin manual deletion is independent, explicitly confirmed and preserves current output: '+preference,async t=>{
  // Keep both journals until the explicit action, then toggle off without purge.
  const f=await twoRuns(t,true),p=new Plugin(),lease=acquireExecutionLease(f.runtime);
  p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'}};p.manifest={id:'auto-oc'};
  p.app.workspace={getLeavesOfType:()=>[]};
  p.pluginExecutionLease=lease;p.pluginExecutionLocation={vault:fs.realpathSync(f.vault),installationDirectory:fs.realpathSync(f.directory),configurationFile:f.file,runtimeDirectory:fs.realpathSync(f.runtime)};
  const modal=Plugin.historyConfirm.prototype.openAndWait;
  try {
    await p.loadSettings();await p.setResolvedExecutionRetention(preference);
    Plugin.historyConfirm.prototype.openAndWait=async()=>false;
    await p.deletePreviousExecutionHistory();assert.equal(fs.existsSync(path.join(f.runtime,f.old.runId+'.json')),true);
    Plugin.historyConfirm.prototype.openAndWait=async function(){assert.match(this.bodyText,/current|recovery/i);return true;};
    const result=await p.deletePreviousExecutionHistory();assert.deepEqual(result.deleted,[f.old.runId]);
    assert.match(JSON.parse(fs.readFileSync(path.join(f.runtime,f.current.runId+'.json'))).steps[0].output,/kept output/);
    assert.equal(p.settings.retainResolvedExecutions,preference);
  }finally{Plugin.historyConfirm.prototype.openAndWait=modal;lease.release();}
});
test('cleanup failure reports maintenance separately without rerunning or failing completed effects',async t=>{
  const f=installation(t,false),first=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:text=>text});
  const file=path.join(f.runtime,first.runId+'.json'),unlink=fs.unlinkSync;
  t.mock.method(fs,'unlinkSync',function(target){if(target===file)throw new Error('fixture old journal cannot be removed');return unlink.call(this,target);});
  const result=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  assert.equal(result.phase,'completed');assert.equal(result.steps.length,1);
  assert.equal(result.historyMaintenance.failed.length,1);assert.equal(fs.existsSync(file),true);
  const summary=load('cli-plugin-requests.ts').executionSummary(result);
  assert.deepEqual(summary.historyMaintenance,result.historyMaintenance);
});
test('changed confirmation inventory refuses deletion rather than silently expanding scope',async t=>{
  const f=await twoRuns(t),review=await cleanup.inspectExecutionHistory({vault:f.vault,mode:'manual'});
  const c=JSON.parse(fs.readFileSync(f.file));c.custom='changed while confirmation open';fs.writeFileSync(f.file,JSON.stringify(c));
  const lease=acquireExecutionLease(f.runtime);
  try{await assert.rejects(cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease,expectedReviewHash:review.reviewHash}),/review changed/);}
  finally{lease.release();}
  assert.equal(fs.existsSync(path.join(f.runtime,f.old.runId+'.json')),true);
});
for(const selection of [{taskId:'task-one'},{workflowId:'w',stepId:'s'}])test('standalone task and selected Code step share retention cleanup: '+JSON.stringify(selection),async t=>{
  const f=installation(t,false),catalog=JSON.parse(fs.readFileSync(f.file));
  catalog.tasks=[{id:'task-one',name:'Synthetic task',taskKind:'code',code:'output="task output";'}];fs.writeFileSync(f.file,JSON.stringify(catalog));
  const options={vault:f.vault,...selection,redact:text=>text};
  const first=await installed.runInstalledWorkflow(options),current=await installed.runInstalledWorkflow({...options,newExecution:true});
  assert.equal(first.historyPolicy.retainResolvedExecutions,false);
  assert.equal(fs.existsSync(path.join(f.runtime,first.runId+'.json')),false);
  assert.equal(fs.existsSync(path.join(f.runtime,current.runId+'.json')),true);
  const p=new Plugin();p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'}};p.manifest={id:'auto-oc'};
  await p.loadSettings();assert.equal(p.settings.retainResolvedExecutions,false);
});
test('actual GUI shared host and Page output/finish consumers keep working after automatic cleanup',async t=>{
  const f=pageFixture(t,false),p=new Plugin();
  fs.mkdirSync(f.runtime,{recursive:true});const lease=acquireExecutionLease(f.runtime);
  p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[]}};p.manifest={id:'auto-oc'};
  p.pluginExecutionLease=lease;p.pluginExecutionLocation={vault:fs.realpathSync(f.vault),installationDirectory:fs.realpathSync(f.directory),configurationFile:f.file,runtimeDirectory:fs.realpathSync(f.runtime)};
  p.ready=true;p.panelAvailable=true;
  try {
    await p.loadSettings();
    const first=await p.runWorkPage('page-one','w',false),current=await p.runWorkPage('page-one','w',false);
    assert.equal(fs.existsSync(path.join(f.runtime,first.runId+'.json')),false);
    const row=p.settings.pageRuns[0];assert.equal(row.runId,current.runId);
    assert.match(p.pageRunOutput(row),/kept output/);assert.equal(p.pageRunProgress(row).steps[0].status,'completed');
    assert.deepEqual(p.pageFinishBlockers('page-one'),[]);
  }finally{lease.release();}
});
for(const decision of ['abandonment','disposition'])test('mixed cleanup preserves '+decision+' and its exact recovery snapshot after reload',async t=>{
  const f=await twoRuns(t),third=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  const api=load('execution-journal.ts'),file=path.join(f.runtime,f.old.runId+'.json'),state=JSON.parse(fs.readFileSync(file));
  if(decision==='abandonment'){state.phase='ready';state.nextStepId='s';}
  else state.steps[0].result={succeeded:false,cancelled:true,output:'uncertain'};
  fs.writeFileSync(file,JSON.stringify(state));const lease=acquireExecutionLease(f.runtime);
  try {
    const journal=api.ExecutionJournal.open(lease,state.runId,state.definitionHash);
    if(decision==='abandonment')await journal.abandon(state.revision,'Synthetic explicit decision',true);
    else await journal.disposeTerminal(state.revision,'Synthetic explicit decision',true,{vault:f.vault,installationDirectory:f.directory,runtimeDirectory:f.runtime});
    const saved=journal.snapshot(),snapshot=path.join(f.runtime,saved[decision].snapshot),before=fs.readFileSync(file),prior=fs.readFileSync(snapshot);
    const result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease});
    assert.deepEqual(result.deleted,[f.current.runId]);assert.deepEqual(fs.readFileSync(file),before);assert.deepEqual(fs.readFileSync(snapshot),prior);
    const reloaded=api.readExecutionCheckpoint(f.runtime,f.old.runId);
    assert.equal(reloaded[decision].outcome,'unknown');assert.equal(fs.existsSync(path.join(f.runtime,third.runId+'.json')),true);
  }finally{lease.release();}
});
for(const interruption of ['save-failure','publication-failure'])test('Page cleanup '+interruption+' preserves journals and avoids blind orphan retry',async t=>{
  const f=pageFixture(t,true),options={vault:f.vault,pageId:'page-one',workflowId:'w',redact:text=>text};
  const old=await installed.runInstalledWorkflow(options);await installed.runInstalledWorkflow(options);
  const file=path.join(f.runtime,old.runId+'.json'),before=fs.readFileSync(file),catalog=JSON.parse(fs.readFileSync(f.file)),writer=new SettingsWriter(),lease=acquireExecutionLease(f.runtime);
  if(interruption==='save-failure')writer.save=async()=>{throw new Error('fixture catalog write failed');};
  try {
    const result=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease,writer,
      onCommitted:async()=>{throw new Error('fixture interrupted publication');}});
    assert.equal(result.failed.length,1);assert.deepEqual(result.deleted,[]);assert.deepEqual(fs.readFileSync(file),before);
    assert.deepEqual(JSON.parse(fs.readFileSync(f.file)).workflows,catalog.workflows);
    if(interruption==='publication-failure') {
      const next=await cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease});
      assert.deepEqual(next.deleted,[]);assert.ok(next.skipped.some(row=>row.runId===old.runId));
    }else assert.deepEqual(JSON.parse(fs.readFileSync(f.file)),catalog);
  }finally{lease.release();}
});
const idle=load('execution-idle.ts');
for(const preference of [true,false])for(const phase of ['completed','ready','uncertain'])test('startup/reopen never purges history and execution guards remain strict: '+preference+'/'+phase,async t=>{
  const f=installation(t,preference),run=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:text=>text}),file=path.join(f.runtime,run.runId+'.json');
  if(phase!=='completed') {
    const state=JSON.parse(fs.readFileSync(file)),catalog=JSON.parse(fs.readFileSync(f.file));
    if(phase==='ready'){state.phase='ready';state.nextStepId='s';}
    else {state.steps[0].result={succeeded:false,cancelled:true,output:'unknown'};}
    catalog.workflows[0].runtimeExecution.phase=state.phase;
    catalog.workflows[0].runtimeExecution.terminalUncertainty=phase==='uncertain';
    fs.writeFileSync(file,JSON.stringify(state));fs.writeFileSync(f.file,JSON.stringify(catalog));
  }
  const bytes=fs.readFileSync(file),catalogBytes=fs.readFileSync(f.file),lease=acquireExecutionLease(f.runtime);
  try {
    for(let attempt=0;attempt<2;attempt++) {
      const check=await idle.waitForInstalledCatalog(f.directory,()=>lease.assertOwned(),true,true);await check();
      assert.deepEqual(fs.readFileSync(file),bytes);assert.deepEqual(fs.readFileSync(f.file),catalogBytes);
    }
    if(phase!=='completed')assert.throws(()=>idle.assertInstalledExecutionIdle(f.directory),/reconciliation/);
  }finally{lease.release();}
});
test('GUI history publication failure is maintenance, never a failed workflow or a lost old journal',async t=>{
  const f=pageFixture(t,false),p=new Plugin();fs.mkdirSync(f.runtime,{recursive:true});const lease=acquireExecutionLease(f.runtime);
  p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[]}};p.manifest={id:'auto-oc'};
  p.pluginExecutionLease=lease;p.pluginExecutionLocation={vault:fs.realpathSync(f.vault),installationDirectory:fs.realpathSync(f.directory),configurationFile:f.file,runtimeDirectory:fs.realpathSync(f.runtime)};
  p.ready=true;p.panelAvailable=true;
  try {
    await p.loadSettings();const first=await p.runWorkPage('page-one','w',false),adopt=p.loadSettingsSnapshot.bind(p);
    let injected=false;
    p.loadSettingsSnapshot=async function(confirmed,...args){
      if(confirmed && this.settings.pageRuns?.length===2 && confirmed.catalog.pageRuns?.length===1){injected=true;throw new Error('fixture maintenance adoption failed');}
      return adopt(confirmed,...args);
    };
    const current=await p.runWorkPage('page-one','w',false);
    assert.equal(injected,true);assert.equal(current.phase,'completed');assert.equal(current.historyMaintenance.failed.length,1);
    assert.equal(fs.existsSync(path.join(f.runtime,first.runId+'.json')),true);
  }finally{lease.release();}
});
test('a preference changed during an active run applies only to later admissions',async t=>{
  const f=installation(t,false),writer=new SettingsWriter();let toggled=false;
  const current=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:text=>text,catalogWriter:writer,
    onCheckpoint:async(checkpoint)=>{
      if(!toggled && checkpoint.phase==='ready'){
        toggled=true;const catalog=await writer.loadAsync(f.file);
        await writer.save(f.file,()=>({...catalog,retainResolvedExecutions:true}));
      }
    }});
  assert.equal(toggled,true);assert.equal(current.historyPolicy.retainResolvedExecutions,false);
  const next=await installed.runInstalledWorkflow({vault:f.vault,workflowId:'w',newExecution:true,redact:text=>text});
  assert.equal(next.historyPolicy.retainResolvedExecutions,true);
  assert.equal(fs.existsSync(path.join(f.runtime,current.runId+'.json')),false);
});
test('directory links in runtime evidence are refused without reading or deleting foreign files',async t=>{
  const f=await twoRuns(t),foreign=path.join(f.vault,'foreign');fs.mkdirSync(foreign);
  fs.writeFileSync(path.join(foreign,'witness'),'untouched');
  const link=path.join(f.runtime,'foreign-link');fs.symlinkSync(foreign,link,process.platform==='win32'?'junction':'dir');
  const lease=acquireExecutionLease(f.runtime);
  try {await assert.rejects(cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease}),/linked evidence/);}
  finally{lease.release();fs.unlinkSync(link);}
  assert.equal(fs.readFileSync(path.join(foreign,'witness'),'utf8'),'untouched');
  assert.equal(fs.existsSync(path.join(f.runtime,f.old.runId+'.json')),true);
});
for(const entry of ['runtime','cli'])test('built '+entry+' entry retains current output and really removes old opted-out journals',async t=>{
  const f=installation(t,false);
  let first,second;
  if(entry==='runtime') {
    const runtime=require('../autooc-runtime.cjs'),options={vault:f.vault,workflowId:'w',redact:text=>text};
    first=await runtime.runInstalledWorkflow(options);second=await runtime.runInstalledWorkflow({...options,newExecution:true});
  }else{
    const {execFileSync}=require('node:child_process'),cli=path.resolve(__dirname,'../autooc-cli.cjs');
    const invoke=()=>JSON.parse(execFileSync(process.execPath,[cli,'run','--vault',f.vault,'--workflow','w'],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}));
    first=invoke();second=invoke();
  }
  assert.equal(second.phase,'completed');assert.equal(fs.existsSync(path.join(f.runtime,first.runId+'.json')),false);
  const state=JSON.parse(fs.readFileSync(path.join(f.runtime,second.runId+'.json')));
  assert.equal(state.historyPolicy.retainResolvedExecutions,false);assert.match(state.steps[0].output,/kept output/);
});
