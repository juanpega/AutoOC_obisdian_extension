const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const runtime=require('../autooc-runtime.cjs');
const source=require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../finish-work.ts')],bundle:true,platform:'node',format:'cjs',write:false});
const mod={exports:{}};new Function('require','module','exports',source.outputFiles[0].text)(require,mod,mod.exports);
const helper=mod.exports;
test('Linux finish review refuses foreign fallback Git while preserving native folder previews',async()=>{
  await require('./helpers/foreign-page-finish.cjs')(path.join(__dirname,'../main.js'));
});
test('native POSIX finish review preserves foreign lookalikes and history without access',{skip:process.platform==='win32'},()=>{
  execFileSync(process.execPath,[path.join(__dirname,'helpers/foreign-page-finish.cjs'),path.join(__dirname,'../main.js')],{stdio:'pipe'});
});
test('Linux session review retains foreign Page and proof reservations before any filesystem or Git probes',()=>{
  require('./helpers/foreign-page-sessions.cjs')(path.join(__dirname,'../main.js'));
});
test('native POSIX session review preserves foreign lookalikes and history without probes',{skip:process.platform==='win32'},()=>{
  execFileSync(process.execPath,[path.join(__dirname,'helpers/foreign-page-sessions.cjs'),path.join(__dirname,'../main.js')],{stdio:'pipe'});
});
const git=(cwd,...args)=>execFileSync('git',['-c','safe.directory='+cwd.replace(/\\/g,'/'),...args],{cwd,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
function plugin(vault,platform=process.platform){
  const mod={exports:{}},obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  // Fail closed even when a regression routes to an installed native provider.
  const launches=[], policy={allow:false,fail:false},intervals=new Set();
  const childProcess={...require('node:child_process'),spawn(...args){
    if(/^git(?:\.exe)?$/i.test(path.basename(args[0])) ||
      (args[1]?.[0]==='-e' && args[1]?.[1]?.includes("const {Worker} = require('worker_threads')") && args[2]?.stdio?.includes('ipc')))
      return require('node:child_process').spawn(...args);
    if(!policy.allow)throw Error('Native process launch forbidden in synthetic plugin fixture');
    launches.push(args);
    if(policy.fail)throw Error('synthetic launch failure');
    const {EventEmitter}=require('node:events'),child=new EventEmitter();
    child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.unref=()=>{};
    const observer=Buffer.from(args[1].at(-1),'base64').toString('utf16le');
    const state=observer.match(/Set-Content -LiteralPath '((?:[^']|'')*state\.json)'/);
    if(state){
      const attempt=observer.match(/attempt = '([a-f0-9]+)'/)[1];
      fs.writeFileSync(state[1].replace(/''/g,"'"),JSON.stringify({attempt,status:'started',confirmed:true}));
    }
    queueMicrotask(()=>{child.emit('spawn');if(!state){child.stdout.emit('data','AUTOOC_TERMINAL_PID=123\r\n');child.emit('close',0);}});
    return child;
  }};
  const trackedInterval=(...args)=>{const timer=setInterval(...args);intervals.add(timer);return timer;};
  const fixtureProcess=Object.create(process);
  Object.defineProperty(fixtureProcess,'platform',{value:platform});
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../main.js'),'utf8'),{module:mod,exports:mod.exports,require:n=>n==='obsidian'?obsidian:['child_process','node:child_process'].includes(n)?childProcess:require(n),process:fixtureProcess,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval:trackedInterval,clearInterval,window:{setInterval:trackedInterval,clearInterval,clearTimeout}});
  const p=new mod.exports.default();p.manifest={id:'auto-oc'};
  p.app={vault:{adapter:{basePath:vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[],detachLeavesOfType(){}}};
  p.refreshOpenViews=()=>{};p.testLaunches=launches;p.testLaunchPolicy=policy;p.testIntervals=intervals;return p;
}
async function fixture(t,platform=process.platform){
  const vault=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-finish-'))),repo=path.join(vault,'repo');fs.mkdirSync(repo);
  git(repo,'init','-b','fixture-main');git(repo,'config','user.name','AutoOC test');git(repo,'config','user.email','test@example.invalid');
  fs.writeFileSync(path.join(repo,'tracked.txt'),'base');fs.writeFileSync(path.join(repo,'.gitignore'),'.autooc/worktrees/\n.env\nnode_modules/\n');git(repo,'add','.');git(repo,'commit','-m','base');
  const base=git(repo,'rev-parse','HEAD'),worktree=path.join(repo,'.autooc/worktrees/page');fs.mkdirSync(path.dirname(worktree),{recursive:true});
  git(repo,'worktree','add','-b','feat/finish',worktree,'HEAD');
  const dir=path.join(vault,'.obsidian/plugins/auto-oc'),file=path.join(dir,'data.json');fs.mkdirSync(dir,{recursive:true});
  const page={id:'page',name:'Finish me',objective:'Keep history',directory:fs.realpathSync.native(worktree),repository:fs.realpathSync.native(repo),kind:'worktree',branch:'feat/finish',baseCommit:base,workflowIds:['w'],taskIds:[]};
  fs.writeFileSync(file,JSON.stringify({workingDirectory:repo,tasks:[],workflows:[{id:'w',name:'Write',steps:[{id:'write',stepKind:'code',codeAllowVault:true,code:'vault.append("effect.txt","once");'}]}],workPages:[page]}));
  const instances=[];
  const open=async()=>{const p=plugin(vault,platform);instances.push(p);p.reservePluginExecution();await p.loadSettings();
    const availability=p.cliDestinationUnavailableReason.bind(p);
    // Mock integrated hosts below do not load/install real terminal support.
    p.cliDestinationUnavailableReason=d=>d==='integrated'&&p.cliTerminals?undefined:availability(d);
    return p;};
  t.after(async()=>{for(const p of instances){for(const timer of p.testIntervals)clearInterval(timer);await p.settingsWriter.drain().catch(()=>{});p.releasePluginExecution(false);}assert.equal(path.dirname(fs.realpathSync.native(vault)),fs.realpathSync.native(os.tmpdir()));assert.match(path.basename(vault),/^autooc-finish-/);fs.rmSync(vault,{recursive:true,force:true});});
  const p=await open();
  return {vault,repo,worktree,dir,file,page,p,open,read:()=>JSON.parse(fs.readFileSync(file,'utf8')),review:()=>p.reviewPageFinish('page')};
}

async function archive(f){const review=await f.review();await f.p.finishWorkPage('page',review.hash,false,false);return f;}
async function archivedFixture(t){return archive(await fixture(t));}

async function uncertainRetiredFixture(t){
  const f=await archivedFixture(t),removal=await f.review();
  await f.p.finishWorkPage('page',removal.hash,true,true);
  const built=require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../execution-journal.ts')],bundle:true,platform:'node',format:'cjs',write:false});
  const m={exports:{}};new Function('require','module','exports',built.outputFiles[0].text)(require,m,m.exports);
  const journal=await m.exports.ExecutionJournal.create(f.p.pluginExecutionLease,'@page:page:workflow:w','a'.repeat(64),'write');
  await journal.begin('write');await journal.abandon(journal.snapshot().revision,'Synthetic abandoned result; not success',true);
  const s=journal.snapshot();
  f.p.settings.pageRuns=[{pageId:'page',sourceId:'w',task:false,runId:s.runId,workflowId:s.workflowId,
    name:'Synthetic uncertain history',phase:s.phase,revision:s.revision,createdAt:s.createdAt,uncertain:true}];
  await f.p.saveSettings();
  return {...f,state:s};
}

test('reviewed exceptional deletion retains original uncertain journals, audit and logs across reload',async t=>{
  const f=await uncertainRetiredFixture(t),before=f.read(),row=before.pageRuns[0];
  const files=[row.runId+'.json',f.state.abandonment.snapshot].map(n=>path.join(f.dir,'runtime',n));
  const bytes=files.map(n=>fs.readFileSync(n)),output=f.p.pageRunOutput(row),branch=git(f.repo,'rev-parse','refs/heads/feat/finish');
  const review=await f.p.managePage({command:'review-page',request:{pageId:'page',kind:'delete'}});
  assert.equal(review.review.mode,'exceptional-only');assert.equal(review.review.affectedCount,1);
  const action={pageId:'page',action:'delete',reviewHash:review.reviewHash,confirmDelete:true};
  await assert.rejects(f.p.managePage({command:'page-action',request:action}),/uncertain/);
  await assert.rejects(f.p.managePage({command:'page-action',request:{...action,force:true,reason:' '}}),/Invalid/);
  assert.equal((await f.p.managePage({command:'page-action',request:{...action,force:true,reason:'Retire synthetic catalog entry'}})).applied,true);
  const after=f.read();assert.equal(after.workPages.length,0);assert.equal(after.deletedWorkPages.length,1);
  assert.deepEqual(after.pageRuns,before.pageRuns);assert.deepEqual(after.deletedWorkPages[0].page,before.workPages[0]);
  const audit=after.deletedWorkPages[0].exceptionalDeletion;
  assert.equal(audit.reason,'Retire synthetic catalog entry');assert.deepEqual(audit.affectedRunIds,[row.runId]);
  assert.equal(audit.operator.ownerToken,f.p.pluginExecutionLease.token);assert.equal(audit.operator.pid,process.pid);
  assert.ok(Number.isFinite(Date.parse(after.deletedWorkPages[0].deletedAt)));
  await f.p.loadSettings();assert.equal(f.p.settings.pageRuns[0].uncertain,true);assert.equal(f.p.settings.pageRuns[0].phase,'abandoned');
  assert.equal(f.p.pageRunOutput(row),output);assert.deepEqual(files.map(n=>fs.readFileSync(n)),bytes);
  assert.equal(git(f.repo,'rev-parse','refs/heads/feat/finish'),branch);
});

test('forced deletion fails closed on changed evidence, sessions, reservations, ownership and failed persistence',async t=>{
  const f=await uncertainRetiredFixture(t),before=f.read(),removal=f.p.settings.workPages[0].worktreeRemoval;
  const review=()=>f.p.managePage({command:'review-page',request:{pageId:'page',kind:'delete'}});
  const action=async r=>f.p.managePage({command:'page-action',request:{pageId:'page',action:'delete',reviewHash:r.reviewHash,confirmDelete:true,force:true,reason:'Synthetic retirement'}});
  const original=await review();
  for(const [change,restore] of [
    [()=>{f.p.settings.pageRuns[0].revision++;},()=>{f.p.settings.pageRuns[0].revision--;}],
    [()=>{f.p.settings.pageTerminalClaims=[{id:'pending',pageId:'page',directory:f.worktree,createdAt:new Date().toISOString()}];},()=>{f.p.settings.pageTerminalClaims=[];}],
    [()=>{f.p.pagePreparation=true;},()=>{f.p.pagePreparation=false;}],
    [()=>{f.p.workflowDelayControllers.set('pending',{});},()=>{f.p.workflowDelayControllers.clear();}],
    [()=>{f.p.settings.workPages[0].archived=false;delete f.p.settings.workPages[0].worktreeRemoval;},
      ()=>{f.p.settings.workPages[0].archived=true;f.p.settings.workPages[0].worktreeRemoval=removal;}],
    [()=>{f.p.settings.workPages[0].worktreeRemoval.status='pending';},()=>{f.p.settings.workPages[0].worktreeRemoval.status='removed';}]
  ]) {
    change();assert.equal((await review()).review.mode,'prohibited');await assert.rejects(action(original));restore();
    assert.equal(f.p.settings.workPages.length,1);assert.equal(f.p.settings.deletedWorkPages,undefined);
  }
  const journal=path.join(f.dir,'runtime',f.state.runId+'.json'),bytes=fs.readFileSync(journal);
  const changed=JSON.parse(bytes);changed.steps[0].startedAt='2026-01-01T00:00:00.000Z';
  fs.writeFileSync(journal,JSON.stringify(changed));
  assert.equal((await review()).review.mode,'prohibited');await assert.rejects(action(original));fs.writeFileSync(journal,bytes);
  const owned=f.p.pluginExecutionLease.assertOwned;f.p.pluginExecutionLease.assertOwned=()=>{throw Error('ownership lost');};
  try {assert.equal((await review()).review.mode,'prohibited');await assert.rejects(action(original));}finally{f.p.pluginExecutionLease.assertOwned=owned;}
  const fresh=await review(),save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async()=>{throw Error('injected save failed');};
  await assert.rejects(action(fresh),/injected save failed/);assert.deepEqual(f.read(),before);
  assert.equal(f.p.settings.workPages.length,1);assert.equal(f.p.settings.deletedWorkPages,undefined);
  f.p.saveSettings=save;await action(await review());assert.equal(f.read().deletedWorkPages.length,1);
});

test('synthetic CLI example reviews, exceptionally deletes and inspects retained uncertain history and receipt',async t=>{
  const f=await uncertainRetiredFixture(t),cli=path.resolve(__dirname,'../autooc-cli.cjs'),row=f.read().pageRuns[0];
  const original=f.p.pageRunOutput(row);f.p.startCliRequests();const pump=f.p.cliRequestHost;
  const timer=setInterval(()=>{void pump.poll();},50);
  const call=(...args)=>new Promise((resolve,reject)=>{
    require('node:child_process').execFile(process.execPath,[cli,...args,'--vault',f.vault],{encoding:'utf8',windowsHide:true,timeout:90000},(error,stdout,stderr)=>{
      try {resolve({code:error?.code || 0,data:stdout?JSON.parse(stdout):undefined,stderr});}catch(e){reject(e);}
    });
  });
  const act=async request=>{const file=path.join(f.vault,'synthetic-delete.json');fs.writeFileSync(file,JSON.stringify(request));return call('page-action','--request',file);};
  try {
    const r=await call('review-page','--page','page','--kind','delete');assert.equal(r.code,0);
    const review=r.data;assert.equal(review.review.mode,'exceptional-only');assert.equal(review.review.affectedCount,1);
    assert.equal(review.review.affectedAttempts[0].runId,row.runId);
    const request={pageId:'page',action:'delete',reviewHash:review.reviewHash,confirmDelete:true};
    assert.notEqual((await act(request)).code,0);assert.equal(f.read().workPages.length,1);
    const result=await act({...request,force:true,reason:'Synthetic retained-history example'});
    assert.equal(result.code,0);assert.equal(result.data.applied,true);const requestId=result.data.requestId;
    const receipt=await call('inspect-request','--request-id',requestId,'--include-output','true');
    assert.equal(receipt.code,0);assert.equal(receipt.data.pageManagement.applied,true);
    const listed=await call('pages');assert.equal(listed.code,0);assert.equal(listed.data.pages.some(p=>p.id==='page'),false);
    const retained=await call('inspect-request','--run',row.runId,'--include-output','true');
    assert.equal(retained.code,2);assert.equal(retained.data.state,'unknown');assert.equal(retained.data.checkpoint.phase,'abandoned');
    assert.equal(retained.data.resultAvailable,false,'uncertain effects are not reported as a successful output');
    await f.p.loadSettings();assert.equal(f.p.settings.deletedWorkPages[0].page.id,'page');
    assert.equal(f.p.pageRunOutput(f.p.settings.pageRuns[0]),original);
    assert.equal(f.p.settings.pageRuns[0].uncertain,true);assert.equal(f.read().deletedWorkPages.length,1);
    t.diagnostic('Synthetic Page page: delete review exceptional-only/1; ordinary action rejected; force/reason applied once; receipt finished; pages absent; inspect-request --run unknown/abandoned; Deleted page history provider readable after reload. Obsidian host is a VM double.');
    t.diagnostic(JSON.stringify({syntheticPageId:'page',reviewHash:review.reviewHash,runId:row.runId,requestId}));
  }finally{clearInterval(timer);pump.close();await pump.drain();}
});

test('installed CLI reviews and closes a Page through the actual plugin owner while keeping an independent Main claim',async t=>{
  const f=await fixture(t),cli=path.resolve(__dirname,'../autooc-cli.cjs');
  f.p.settings.workflows[0].steps[0].code='output="retained CLI output";';await f.p.saveSettings();
  await f.p.runWorkPage('page','w',false);
  const history=f.read(),output=f.p.pageRunOutput(history.pageRuns[0]);
  const claim={id:'main-helper',pageId:'main',directory:f.repo,createdAt:new Date().toISOString()};
  f.p.settings.pageTerminalClaims=[claim];f.p.startCliRequests();
  const pump=f.p.cliRequestHost;let pumpError;
  const timer=setInterval(()=>{void pump.poll().catch(error=>{pumpError=error;});},50);
  const call=(...args)=>new Promise((resolve,reject)=>{
    require('node:child_process').execFile(process.execPath,[cli,...args,'--vault',f.vault],{encoding:'utf8',windowsHide:true,timeout:90000},(error,stdout,stderr)=>{
      if(error)return reject(Error(stderr||error.message));
      try{resolve(JSON.parse(stdout));}catch(e){reject(e);}
    });
  });
  const act=async request=>{const file=path.join(f.vault,'action-'+require('node:crypto').randomUUID()+'.json');fs.writeFileSync(file,JSON.stringify(request));return call('page-action','--request',file);};
  try {
    const merge=await call('review-page','--page','page','--kind','merge','--target',f.repo);
    assert.equal(merge.review.integration,'verified');assert.equal(merge.sessions[0].claimId,'main-helper');assert.ok(merge.requestId);
    const finish=await call('review-page','--page','page','--kind','finish');assert.deepEqual(finish.review.archiveBlockers,[]);assert.deepEqual(finish.sessions,[]);
    const archived=await act({pageId:'page',action:'archive',reviewHash:finish.reviewHash});assert.equal(archived.applied,true);assert.equal(f.read().workPages[0].archived,true);
    const removal=await call('review-page','--page','page','--kind','finish');assert.deepEqual(removal.review.removalBlockers,[]);
    const removed=await act({pageId:'page',action:'remove-worktree',reviewHash:removal.reviewHash,sessionsClosed:true});assert.equal(removed.applied,true);
    assert.equal(fs.existsSync(f.worktree),false);assert.equal(f.read().workPages[0].worktreeRemoval.status,'removed');assert.equal(f.read().pageTerminalClaims[0].id,claim.id);
    const retained=f.read().workPages[0],deletion=await call('review-page','--page','page','--kind','delete');
    assert.deepEqual(deletion.review.blockers,[]);
    const deleted=await act({pageId:'page',action:'delete',reviewHash:deletion.reviewHash,confirmDelete:true});
    assert.equal(deleted.applied,true);assert.ok(deleted.requestId);assert.equal(f.read().workPages.length,0);
    assert.deepEqual(f.read().deletedWorkPages[0].page,retained);assert.equal(f.read().pageTerminalClaims[0].id,claim.id);
    assert.deepEqual(f.read().pageRuns,history.pageRuns);assert.deepEqual(f.read().tasks,history.tasks);assert.deepEqual(f.read().workflows,history.workflows);
    assert.ok(!git(f.repo,'worktree','list','--porcelain').includes(f.worktree.replace(/\\/g,'/')));
    await f.p.loadSettings();assert.deepEqual(JSON.parse(JSON.stringify(f.p.settings.deletedWorkPages[0].page)),retained);
    assert.equal(f.p.pageRunOutput(f.p.settings.pageRuns[0]),output);
    assert.equal(git(f.repo,'rev-parse','refs/heads/feat/finish'),f.page.baseCommit);assert.equal(pumpError,undefined);
  }finally{clearInterval(timer);pump.close();await pump.drain();}
});

test('merge review checks the installed owner and terminal activity without saving page settings',async t=>{
  const f=await fixture(t),before=fs.readFileSync(f.file,'utf8');
  let review=await f.p.reviewPageMerge('page');assert.equal(review.state,'integrated');assert.equal(review.source.branch,'feat/finish');
  f.p.settings.pageTerminalClaims=[{id:'terminal',pageId:'page',directory:f.worktree,createdAt:new Date().toISOString()}];
  review=await f.p.reviewPageMerge('page');assert.equal(review.state,'integrated');assert.equal(review.integration,'verified');assert.match(review.blockers.join(),/terminals/);
  f.p.settings.pageTerminalClaims=[];f.p.releasePluginExecution(false);
  review=await f.p.reviewPageMerge('page');assert.equal(review.state,'integrated');assert.match(review.blockers.join(),/own execution/);
  assert.equal(fs.readFileSync(f.file,'utf8'),before);assert.ok(fs.existsSync(f.worktree));
});

test('plugin executes merge under its reservation, blocks concurrent starts, then completes and can archive',async t=>{
  const f=await fixture(t),before=fs.readFileSync(f.file,'utf8');
  fs.writeFileSync(path.join(f.worktree,'feature.txt'),'feature');git(f.worktree,'add','feature.txt');git(f.worktree,'commit','-m','feature');
  let review=await f.p.reviewPageMerge('page');assert.equal(review.state,'ready');
  const operation=f.p.executePageMerge('page',review.target.directory,review.hash,'start');
  assert.equal(f.p.pagePreparation,true);assert.ok(f.p.sharedCompletions.size);
  assert.throws(()=>f.p.reservePagePreparation(),/preparation/);
  assert.throws(()=>f.p.beginExecutionEffects(),/preparation/);
  await assert.rejects(f.p.executePageMerge('page',review.target.directory,review.hash,'start'),/preparation/);
  assert.equal(f.p.pagePreparation,true);
  await operation;assert.equal(f.p.pagePreparation,false);assert.equal(f.p.sharedCompletions.size,0);
  review=await f.p.reviewPageMerge('page');assert.equal(review.state,'resolved');
  f.p.settings.pageTerminalClaims=[{id:'terminal',pageId:'page',directory:f.worktree,createdAt:new Date().toISOString()}];
  await assert.rejects(f.p.executePageMerge('page',review.target.directory,review.hash,'complete'),/terminals/);
  f.p.settings.pageTerminalClaims=[];
  const completed=await f.p.executePageMerge('page',review.target.directory,review.hash,'complete');
  assert.equal(completed.review.state,'integrated');assert.equal(fs.readFileSync(f.file,'utf8'),before);
  assert.equal(fs.readFileSync(path.join(f.repo,'feature.txt'),'utf8'),'feature');
  const finish=await f.review();await f.p.finishWorkPage('page',finish.hash,false,false);
  assert.equal(f.read().workPages[0].archived,true);assert.ok(fs.existsSync(f.worktree));
});

test('explicit discard removes dirty, untracked and ignored worktree files and its local branch, preserving Main and history',async t=>{
  const f=await fixture(t);await f.p.runWorkPage('page','w',false);
  const claim={id:'main-discard-helper',pageId:'main',directory:f.repo,createdAt:new Date().toISOString(),exclusive:true};
  const session={id:72,label:'Coordinator',cwd:f.repo,exited:false,page:{pageId:'main',claimId:claim.id}};
  f.p.settings.pageTerminalClaims=[claim];f.p.cliTerminals={sessions:[session]};
  fs.writeFileSync(path.join(f.worktree,'tracked.txt'),'committed feature');git(f.worktree,'add','tracked.txt');git(f.worktree,'commit','-m','feature commit');
  fs.appendFileSync(path.join(f.worktree,'tracked.txt'),'dirty');fs.writeFileSync(path.join(f.worktree,'.env'),'private local');
  const mainHead=git(f.repo,'rev-parse','HEAD'),index=fs.readFileSync(path.join(f.repo,'.git/index')),before=f.read();
  const review=await f.p.reviewPageDiscard('page');assert.deepEqual(Array.from(review.blockers),[]);assert.equal(review.commitCount,1);assert.match(review.changes,/\.env/);
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'wrong',true),/exact branch/);
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',false),/confirm/);
  assert.ok(fs.existsSync(f.worktree));
  await f.p.discardWorkPage('page',review.hash,'feat/finish',true);
  const after=f.read();assert.equal(after.workPages[0].worktreeRemoval.mode,'discard');assert.equal(after.workPages[0].worktreeRemoval.status,'removed');
  assert.equal(fs.existsSync(f.worktree),false);assert.equal(git(f.repo,'branch','--list','feat/finish'),'');
  assert.equal(git(f.repo,'rev-parse','HEAD'),mainHead);assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git/index')),index);
  assert.equal(fs.readFileSync(path.join(f.repo,'tracked.txt'),'utf8'),'base');assert.deepEqual(after.workflows,before.workflows);assert.deepEqual(after.pageRuns,before.pageRuns);
  assert.deepEqual(after.pageTerminalClaims,[claim]);assert.equal(session.exited,false);f.p.cliTerminals=undefined;
  await assert.rejects(runtime.runInstalledWorkflow({vault:f.vault,workflowId:'w',pageId:'page',lease:f.p.pluginExecutionLease,redact:s=>s}),/removed/);
});

test('discard rejects changed ignored contents after review, and late files after pending publication',async t=>{
  const f=await fixture(t);fs.writeFileSync(path.join(f.worktree,'.env'),'first');
  let review=await f.p.reviewPageDiscard('page');fs.writeFileSync(path.join(f.worktree,'.env'),'other');
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/changed/);assert.equal(f.read().workPages[0].worktreeRemoval,undefined);
  review=await f.p.reviewPageDiscard('page');const save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async(...args)=>{await save(...args);if(f.p.settings.workPages[0].worktreeRemoval?.status==='pending')fs.writeFileSync(path.join(f.worktree,'late.txt'),'keep');};
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/files or index changed/);
  assert.ok(fs.existsSync(f.worktree));assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');
  f.p.saveSettings=save;await f.p.finishWorkPage('page','check-removal',false,false);
  assert.equal(f.read().workPages[0].worktreeRemoval,undefined);assert.equal(fs.readFileSync(path.join(f.worktree,'late.txt'),'utf8'),'keep');
});

test('discard blocks ordinary/protected folders, protected branches, shared branches and nested repositories',async t=>{
  const f=await fixture(t),page=f.p.settings.workPages[0];
  page.kind='folder';assert.ok((await f.p.reviewPageDiscard('page')).blockers.some(s=>/independent Git worktree/.test(s)));page.kind='worktree';
  f.p.settings.workingDirectory=f.worktree;assert.ok((await f.p.reviewPageDiscard('page')).blockers.some(s=>/Main workspace/.test(s)));f.p.settings.workingDirectory=f.repo;
  fs.mkdirSync(path.join(f.worktree,'nested'));fs.mkdirSync(path.join(f.worktree,'nested/.git'));
  assert.ok((await f.p.reviewPageDiscard('page')).blockers.some(s=>/nested Git/.test(s)));
  fs.rmdirSync(path.join(f.worktree,'nested/.git'));fs.rmdirSync(path.join(f.worktree,'nested'));
  git(f.worktree,'checkout','-b','main');page.branch='main';assert.ok((await f.p.reviewPageDiscard('page')).blockers.some(s=>/Protected branches|main workspace branch/.test(s)));
  git(f.worktree,'checkout','feat/finish');page.branch='feat/finish';
  const second=path.join(f.repo,'.autooc/worktrees/second');git(f.repo,'worktree','add','--force',second,'feat/finish');
  assert.ok((await f.p.reviewPageDiscard('page')).blockers.some(s=>/Another worktree uses/.test(s)));
  assert.ok(fs.existsSync(f.worktree));assert.ok(fs.existsSync(second));
});

test('discard never skips differently cased Git metadata names during its full-file review',async t=>{
  const f=await fixture(t);
  // Probe this filesystem: macOS volumes can be case-sensitive or case-insensitive.
  if(fs.existsSync(path.join(f.worktree,'.GIT')))fs.renameSync(path.join(f.worktree,'.git'),path.join(f.worktree,'.GIT'));
  else {fs.mkdirSync(path.join(f.worktree,'.GIT'));fs.writeFileSync(path.join(f.worktree,'.GIT','local.txt'),'preserve');}
  const review=await f.p.reviewPageDiscard('page');
  assert.ok(review.blockers.some(s=>/nested Git repository|unexpected metadata name/.test(s)));
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/nested Git repository|unexpected metadata name/);
  assert.ok(fs.existsSync(f.worktree));assert.ok(git(f.repo,'branch','--list','feat/finish'));
});

test('discard never starts if pending publication fails and never retries a completed deletion after final save failure',async t=>{
  const f=await fixture(t),review=await f.p.reviewPageDiscard('page'),save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async()=>{throw Error('pending save failed');};
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/pending save failed/);assert.ok(fs.existsSync(f.worktree));
  f.p.saveSettings=async(...args)=>{if(f.p.settings.workPages[0].worktreeRemoval?.status==='removed')throw Error('final save failed');return save(...args);};
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/final save failed/);
  assert.equal(fs.existsSync(f.worktree),false);assert.equal(git(f.repo,'branch','--list','feat/finish'),'');assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');
  f.p.releasePluginExecution(false);const next=await f.open();await next.finishWorkPage('page','check-removal',false,false);
  assert.equal(f.read().workPages[0].worktreeRemoval.status,'removed');assert.equal(f.read().workPages[0].worktreeRemoval.mode,'discard');
});

test('interrupted branch deletion requires a new review and confirmation; Check discard never deletes it',async t=>{
  const f=await fixture(t),review=await f.p.reviewPageDiscard('page');
  const lock=path.join(f.repo,'.git/refs/heads/feat/finish.lock');fs.writeFileSync(lock,'synthetic lock');
  await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/lock|exists/i);
  assert.equal(fs.existsSync(f.worktree),false);assert.ok(git(f.repo,'branch','--list','feat/finish'));
  await assert.rejects(f.p.finishWorkPage('page','check-removal',false,false),/branch remains/);
  fs.unlinkSync(lock); // Only our isolated fixture lock, after its failed operation ended.
  const remaining=await f.p.reviewPageDiscard('page');assert.equal(remaining.stage,'branch-only');assert.deepEqual(Array.from(remaining.blockers),[]);
  await f.p.discardWorkPage('page',remaining.hash,'feat/finish',true);
  assert.equal(git(f.repo,'branch','--list','feat/finish'),'');assert.equal(f.read().workPages[0].worktreeRemoval.status,'removed');
});

test('discard does not delete a branch moved after the review',async t=>{
  const f=await fixture(t),review=await f.p.reviewPageDiscard('page');
  fs.writeFileSync(path.join(f.worktree,'tracked.txt'),'new commit');git(f.worktree,'add','.');git(f.worktree,'commit','-m','after review');
  const changed=git(f.worktree,'rev-parse','HEAD');await assert.rejects(f.p.discardWorkPage('page',review.hash,'feat/finish',true),/changed/);
  assert.ok(fs.existsSync(f.worktree));assert.equal(git(f.repo,'rev-parse','feat/finish'),changed);
});

test('unloading during discard publication prevents deletion and keeps pending evidence',async t=>{
  const f=await fixture(t),review=await f.p.reviewPageDiscard('page'),save=f.p.saveSettings.bind(f.p);
  let entered,release;const reached=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  f.p.saveSettings=async(...args)=>{await save(...args);entered();await gate;};
  const operation=f.p.discardWorkPage('page',review.hash,'feat/finish',true),failed=assert.rejects(operation,/closed|stopped/i);
  await reached;const unloading=f.p.onunload();release();await failed;await unloading;
  assert.ok(fs.existsSync(f.worktree));assert.equal(f.read().workPages[0].worktreeRemoval.mode,'discard');assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');
});

test('manual worktree CLI refuses a changed branch before publishing a reservation or launching',async t=>{
  const f=await fixture(t),opened=[];
  f.p.settings.cliTerminalDestination='integrated';
  f.p.cliTerminals={sessions:[],pageSession:()=>undefined,async open(...args){opened.push(args);}};
  git(f.worktree,'checkout','-b','feat/switched-outside-autooc');
  await assert.rejects(f.p.launchManualCli('codex',f.worktree,'page'),/repository or branch changed/);
  assert.equal(opened.length,0);assert.equal(f.read().pageTerminalClaims?.length || 0,0);
  git(f.worktree,'checkout','feat/finish');
  await f.p.launchManualCli('codex',f.worktree,'page');
  assert.equal(opened.length,1);assert.equal(f.read().pageTerminalClaims.length,1);
});

test('manual destination override keeps Page context and preference, and cannot bypass an existing claim',async t=>{
  const f=await fixture(t),opened=[];
  f.p.settings.cliLauncherEnabled={codex:false}; // Never let a broken route reach an installed provider.
  f.p.settings.cliTerminalDestination='external';
  f.p.cliTerminals={sessions:[],pageSession:()=>undefined,async open(...args){opened.push(args);}};
  await f.p.launchManualCli('codex',f.worktree,'page','integrated');
  assert.equal(opened.length,1);assert.equal(opened[0][0],'codex');assert.equal(opened[0][1],f.worktree);
  assert.equal(opened[0][3].pageId,'page');assert.equal(opened[0][3].claimId,f.read().pageTerminalClaims[0].id);
  assert.equal(f.p.settings.cliTerminalDestination,'external');assert.equal(f.read().cliTerminalDestination,'external');
  await assert.rejects(f.p.launchManualCli('codex',f.worktree,'page','external'),/terminal|reservation/i);
  assert.equal(opened.length,1);assert.equal(f.read().pageTerminalClaims.length,1);
});

test('external override failure retains reservation without changing integrated preference or retrying',async t=>{
  const f=await fixture(t),opened=[];
  f.p.settings.cliTerminalDestination='integrated';f.p.settings.cliLauncherEnabled={codex:false};
  f.p.cliTerminals={sessions:[],pageSession:()=>undefined,async open(...args){opened.push(args);}};
  await assert.rejects(f.p.launchManualCli('codex',f.worktree,'page','external'),/disabled/i);
  assert.equal(opened.length,0);assert.equal(f.read().pageTerminalClaims.length,1);
  assert.equal(f.p.settings.cliTerminalDestination,'integrated');
  await assert.rejects(f.p.launchManualCli('codex',f.worktree,'page','integrated'),/terminal|reservation/i);
});

test('all overrides reveal the exact live Page session and do not create a reservation',async t=>{
  const f=await fixture(t),focused=[];
  f.p.cliTerminals={sessions:[],pageSession:()=>({cwd:f.worktree,exited:false}),async focusPage(id){focused.push(id);},
    async open(){throw Error('must not open');}};
  for(const destination of ['integrated','external','shared-external'])await f.p.launchManualCli('codex',f.worktree,'page',destination);
  assert.deepEqual(focused,['page','page','page']);
  assert.equal(f.read().pageTerminalClaims?.length || 0,0);
});

test('unavailable shared route is rejected before reservation rather than silently opening externally',async t=>{
  const f=await fixture(t);
  f.p.cliDestinationUnavailableReason=destination=>destination==='shared-external'?'synthetic shared unavailable':undefined;
  f.p.settings.cliLauncherEnabled={codex:false};
  await assert.rejects(f.p.launchManualCli('codex',f.worktree,'page','shared-external'),/unavailable/i);
  assert.equal(f.read().pageTerminalClaims?.length || 0,0);
});

for(const destination of ['integrated','external','shared-external']) {
  test(`legacy ${destination} cannot bypass a reservation published during support verification`,async t=>{
    const f=await fixture(t);
    f.p.settings.workPages=[];f.p.settings.cliLauncherEnabled={codex:false};
    let finish;
    f.p.cliDestinationUnavailableReason=()=>new Promise(resolve=>{finish=resolve;});
    const pending=f.p.launchManualCli('codex',f.repo,undefined,destination);
    f.p.settings.pageTerminalClaims=[{id:'concurrent',pageId:'main',directory:f.repo,createdAt:new Date().toISOString()}];
    // The resumed Page-aware path can use the already-resolved injected check.
    f.p.cliDestinationUnavailableReason=()=>undefined;finish(undefined);
    await assert.rejects(pending,/terminal reserves/i);
    assert.equal(f.p.settings.pageTerminalClaims.length,1);assert.equal(f.p.testLaunches.length,0);
  });

  test(`Main ${destination} rechecks admission while asynchronous support verification is pending`,async t=>{
    const f=await fixture(t);
    f.p.settings.cliLauncherEnabled={codex:false};
    let finish;
    f.p.cliDestinationUnavailableReason=()=>new Promise(resolve=>{finish=resolve;});
    const pending=f.p.launchManualCli('codex',f.repo,undefined,destination);
    f.p.updateInProgress=true;finish(undefined);
    await assert.rejects(pending,/Wait for work/);
    assert.equal(f.read().pageTerminalClaims?.length||0,0);assert.equal(f.p.testLaunches.length,0);
  });

  for(const context of ['page','main','legacy']) test(`combined Windows ${destination} ${context} launch preserves preference and context with deny-by-default native boundary`,async t=>{
    // All three routes below assert Windows scripts, even on POSIX CI hosts.
    // Scope the platform to this VM; never change the runner's real platform.
    const f=await fixture(t,'win32'),opened=[];
    if(context==='legacy')f.p.settings.workPages=[];
    const cwd=context==='page'?f.worktree:f.repo,pageId=context==='page'?'page':undefined;
    const executable=path.join(f.repo,'synthetic.cmd');fs.writeFileSync(executable,'synthetic data, never executable',{mode:0o700});
    fs.writeFileSync(path.join(f.repo,'wt.exe'),'synthetic router, never executable');
    f.p.settings.codexPath=executable;f.p.settings.cliTerminalDestination=destination==='external'?'shared-external':'external';
    f.p.cliDestinationUnavailableReason=()=>undefined;
    f.p.cliTerminals={sessions:[],pageSession:()=>undefined,async open(...args){opened.push(args);}};
    f.p.testLaunchPolicy.allow=true;
    // Resolver sees only the inert fixture router; no actual executable can run.
    const oldPath=process.env.PATH;process.env.PATH=f.repo+path.delimiter+oldPath;
    try { await f.p.launchManualCli('codex',cwd,pageId,destination); }
    finally {process.env.PATH=oldPath;}
    assert.equal(opened.length,destination==='integrated'?1:0);
    assert.equal(f.p.testLaunches.length,destination==='integrated'?0:1);
    assert.equal(f.p.settings.cliTerminalDestination,destination==='external'?'shared-external':'external');
    if(context!=='legacy'){
      assert.equal(f.read().cliTerminalDestination,destination==='external'?'shared-external':'external');
      assert.equal(f.read().pageTerminalClaims[0].pageId,pageId||'main');
    }else assert.equal(f.read().pageTerminalClaims?.length||0,0);
    if(destination==='shared-external'){
      const script=Buffer.from(f.p.testLaunches[0][1].at(-1),'base64').toString('utf16le');
      assert.match(script,/'-w', 'AutoOC', 'new-tab'/);if(context==='page')assert.match(script,/Finish me/);
    }
    if(context!=='legacy')await assert.rejects(f.p.launchManualCli('codex',cwd,pageId,destination),/terminal|reservation/i);
    assert.equal(f.p.testLaunches.length,destination==='integrated'?0:1);
  });

  test(`override ${destination} cannot bypass changed directory, stale revision or lost ownership`,async t=>{
    const f=await fixture(t),opened=[];
    f.p.cliDestinationUnavailableReason=()=>undefined;
    f.p.cliTerminals={sessions:[],pageSession:()=>undefined,async open(...args){opened.push(args);}};
    await assert.rejects(f.p.launchManualCli('codex',f.repo,'page',destination),/context changed/);
    const page=f.p.settings.workPages[0],pending=f.p.launchManualCli('codex',f.worktree,'page',destination);
    await Promise.resolve();page.objective+=' changed during environment verification';
    await assert.rejects(pending,/context changed/);
    f.p.releasePluginExecution(false);
    await assert.rejects(f.p.launchManualCli('codex',f.worktree,'page',destination),/own execution|lease|owner/i);
    assert.equal(f.read().pageTerminalClaims?.length||0,0);assert.equal(opened.length,0);assert.equal(f.p.testLaunches.length,0);
  });
}

test('legacy integrated override is launch-local even when it fails',async t=>{
  const f=await fixture(t),opened=[];
  f.p.settings.cliLauncherEnabled={codex:false};
  f.p.settings.workPages=[];f.p.settings.cliTerminalDestination='external';
  f.p.cliTerminals={sessions:[]};
  f.p.openIntegratedCli=async(...args)=>{opened.push(args);throw Error('synthetic support failure');};
  await assert.rejects(f.p.launchManualCli('codex',f.repo,undefined,'integrated'),/synthetic support failure/);
  assert.deepEqual(opened,[['codex',f.repo]]);assert.equal(f.p.settings.cliTerminalDestination,'external');
});

test('deleting an empty archived folder page removes its configuration and preserves Main, other pages and history',async t=>{
  const f=await fixture(t);
  f.p.settings.workPages.push({...f.page,id:'other'});await f.p.saveSettings();await f.p.runWorkPage('other','w',false);
  const page=f.p.settings.workPages[0];page.kind='folder';page.directory=f.repo;page.archived=true;await f.p.saveSettings();
  const before=f.read(),head=git(f.repo,'rev-parse','HEAD'),index=fs.readFileSync(path.join(f.repo,'.git/index'));
  const files=['tracked.txt','untracked.bin','.env'];
  fs.writeFileSync(path.join(f.repo,'untracked.bin'),Buffer.from([0,255,13,10,65]));fs.writeFileSync(path.join(f.repo,'.env'),'local\r\nprivate');
  const bytes=files.map(file=>fs.readFileSync(path.join(f.repo,file)));
  await f.p.deleteWorkPage(JSON.parse(JSON.stringify(page)));
  const after=f.read();assert.equal(after.workPages.length,1);assert.equal(after.workPages[0].id,'other');
  assert.deepEqual(after.tasks,before.tasks);assert.deepEqual(after.workflows,before.workflows);assert.deepEqual(after.pageRuns,before.pageRuns);
  assert.ok(fs.existsSync(f.worktree));assert.equal(fs.readFileSync(path.join(f.repo,'tracked.txt'),'utf8'),'base');
  assert.equal(git(f.repo,'rev-parse','HEAD'),head);assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git/index')),index);
  assert.ok(git(f.repo,'branch','--list','feat/finish'));assert.equal(typeof f.p.pageRunOutput(after.pageRuns[0]),'string');
  assert.deepEqual(files.map(file=>fs.readFileSync(path.join(f.repo,file))),bytes);
});

test('page deletion rejects active/stale pages and terminals, and rolls back a failed save',async t=>{
  const f=await fixture(t);let page=f.p.settings.workPages[0];
  await assert.rejects(f.p.deleteWorkPage({...page}),/Archive this page/);
  page.archived=true;await f.p.saveSettings();const before=fs.readFileSync(f.file),expected=JSON.parse(JSON.stringify(page));
  await assert.rejects(f.p.deleteWorkPage({...expected,name:'stale name'}),/Page changed/);
  f.p.settings.pageTerminalClaims=[{id:'terminal',pageId:'page',directory:f.worktree,createdAt:new Date().toISOString()}];
  await assert.rejects(f.p.deleteWorkPage(expected),/terminals/);f.p.settings.pageTerminalClaims=[];
  const save=f.p.saveSettings.bind(f.p);f.p.saveSettings=async()=>{throw Error('save failed');};
  await assert.rejects(f.p.deleteWorkPage(expected),/save failed/);
  assert.deepEqual(fs.readFileSync(f.file),before);assert.equal(f.p.settings.workPages[0].id,'page');assert.equal(f.p.settings.deletedWorkPages,undefined);
  f.p.saveSettings=save;await f.p.deleteWorkPage(expected);assert.equal(f.read().workPages.length,0);assert.ok(fs.existsSync(f.worktree));
});

test('unloading during page deletion waits for its published save before releasing ownership',async t=>{
  const f=await fixture(t),page=f.p.settings.workPages[0];page.archived=true;await f.p.saveSettings();
  const save=f.p.saveSettings.bind(f.p);let entered,release;
  const reached=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
  f.p.saveSettings=async(...args)=>{await save(...args);entered();await gate;};
  const deleting=f.p.deleteWorkPage({...page});await reached;
  const stopping=f.p.onunload();assert.ok(fs.existsSync(path.join(f.dir,'runtime/execution.lock')));
  release();await deleting;await stopping;
  assert.equal(f.read().workPages.length,0);assert.equal(fs.existsSync(path.join(f.dir,'runtime/execution.lock')),false);assert.ok(fs.existsSync(f.worktree));
});

test('page deletion retains execution history and worktree removal evidence',async t=>{
  const f=await fixture(t);await f.p.runWorkPage('page','w',false);
  let review=await f.review();await f.p.finishWorkPage('page',review.hash,false,false);
  const before=f.read(),output=f.p.pageRunOutput(before.pageRuns[0]);
  const registration=git(f.repo,'worktree','list','--porcelain');
  await f.p.deleteWorkPage({...f.p.settings.workPages[0]});
  assert.equal(f.read().workPages.length,0);assert.deepEqual(f.read().deletedWorkPages[0].page,before.workPages[0]);
  assert.deepEqual(f.read().pageRuns,before.pageRuns);assert.equal(f.p.pageRunOutput(before.pageRuns[0]),output);
  await f.p.loadSettings();assert.equal(f.p.settings.deletedWorkPages[0].page.id,'page');
  assert.equal(f.p.pageRunOutput(f.p.settings.pageRuns[0]),output);assert.ok(fs.existsSync(f.worktree));
  assert.equal(git(f.repo,'worktree','list','--porcelain'),registration);
  await assert.rejects(f.p.runWorkPage('page','w',false),/missing|ambiguous/);
  const g=await fixture(t);await g.p.runWorkPage('page','w',false);
  fs.writeFileSync(path.join(g.worktree,'tracked.txt'),'retained feature');git(g.worktree,'add','.');git(g.worktree,'commit','-m','retained feature');
  const feature=git(g.worktree,'rev-parse','HEAD');await archive(g);
  review=await g.review();await g.p.finishWorkPage('page',review.hash,true,true);
  const retained=g.read(),head=git(g.repo,'rev-parse','HEAD'),retainedOutput=g.p.pageRunOutput(retained.pageRuns[0]);
  await g.p.deleteWorkPage({...g.p.settings.workPages[0]});
  assert.equal(g.read().workPages.length,0);assert.deepEqual(g.read().deletedWorkPages[0].page,retained.workPages[0]);
  assert.equal(fs.existsSync(g.worktree),false);assert.equal(git(g.repo,'rev-parse','HEAD'),head);assert.ok(git(g.repo,'branch','--list','feat/finish'));
  await g.p.loadSettings();assert.equal(g.p.settings.deletedWorkPages[0].page.worktreeRemoval.status,'removed');
  assert.deepEqual(JSON.parse(JSON.stringify(g.p.settings.deletedWorkPages[0].page)),retained.workPages[0]);
  assert.deepEqual(g.read().pageRuns,retained.pageRuns);assert.equal(g.p.pageRunOutput(g.p.settings.pageRuns[0]),retainedOutput);
  assert.deepEqual(g.read().tasks,retained.tasks);assert.deepEqual(g.read().workflows,retained.workflows);
  assert.equal(git(g.repo,'rev-parse','refs/heads/feat/finish'),feature);assert.equal(git(g.repo,'show',feature+':tracked.txt'),'retained feature');
  assert.ok(!git(g.repo,'worktree','list','--porcelain').includes(g.worktree.replace(/\\/g,'/')));
  await assert.rejects(g.p.deleteWorkPage(retained.workPages[0]),/missing|ambiguous/);assert.equal(g.read().deletedWorkPages.length,1);
});

test('page deletion rejects pending removal without losing recovery evidence',async t=>{
  const f=await archivedFixture(t),review=await f.review();
  await f.p.finishWorkPage('page',review.hash,true,true);
  f.p.settings.workPages[0].worktreeRemoval.status='pending';await f.p.saveSettings();const before=f.read();
  await assert.rejects(f.p.deleteWorkPage({...f.p.settings.workPages[0]}),/removal is pending/);
  assert.deepEqual(f.read(),before);assert.equal(f.p.settings.deletedWorkPages,undefined);
});

test('Main helper stays open through separate archive and clean worktree removal',async t=>{
  const f=await fixture(t),claim={id:'main-helper',pageId:'main',directory:f.repo,createdAt:new Date().toISOString(),exclusive:true};
  const session={id:71,label:'Coordinator',cwd:f.repo,exited:false,page:{pageId:'main',claimId:claim.id}};
  f.p.settings.pageTerminalClaims=[claim];f.p.cliTerminals={sessions:[session]};
  const head=git(f.repo,'rev-parse','HEAD'),index=fs.readFileSync(path.join(f.repo,'.git/index'));
  let review=await f.review();assert.equal(review.archiveBlockers.length,0);assert.equal(f.p.pageBlockingSessions('page').length,0);
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/Archive the page before/);
  assert.ok(fs.existsSync(f.worktree));assert.equal(f.read().workPages[0].archived,undefined);
  await f.p.finishWorkPage('page',review.hash,false,false);
  review=await f.review();await f.p.finishWorkPage('page',review.hash,true,true);
  assert.equal(fs.existsSync(f.worktree),false);assert.equal(f.read().workPages[0].worktreeRemoval.status,'removed');
  assert.deepEqual(f.read().pageTerminalClaims,[claim]);assert.equal(session.exited,false);
  assert.equal(git(f.repo,'rev-parse','HEAD'),head);assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git/index')),index);
  assert.equal(git(f.repo,'branch','--list','feat/finish'),'feat/finish');f.p.cliTerminals=undefined;
});

test('closure still blocks same-page, overlapping and unverifiable sessions; Main merge retains its guard',async t=>{
  const f=await fixture(t),claim={id:'main-helper',pageId:'main',directory:f.repo,createdAt:new Date().toISOString()};
  f.p.settings.pageTerminalClaims=[claim];
  const merge=await f.p.reviewPageMerge('page');assert.equal(merge.integration,'verified');assert.ok(merge.blockers.length);
  await assert.rejects(f.p.executePageMerge('page',merge.target.directory,merge.hash,'start'),/terminals/);
  claim.directory=f.worktree;assert.equal(f.p.pageBlockingSessions('page').length,1);assert.ok((await f.review()).archiveBlockers.length);
  claim.directory=f.repo;fs.writeFileSync(path.join(f.repo,'.gitignore'),'.env\n');
  assert.equal(f.p.pageBlockingSessions('page').length,1);assert.ok((await f.review()).archiveBlockers.length);
  f.p.settings.pageTerminalClaims=[];f.p.cliTerminals={sessions:[{id:9,exited:false}]};assert.equal(f.p.pageBlockingSessions('page').length,1);f.p.cliTerminals=undefined;
});

test('blocking session navigation selects the exact observed terminal and delegates closure confirmation',async t=>{
  const f=await fixture(t),calls=[];
  const claim={id:'other-claim',pageId:'another',directory:f.worktree,createdAt:new Date().toISOString()};
  f.p.settings.pageTerminalClaims=[claim];f.p.cliTerminals={sessions:[{id:8,label:'Agent',cwd:f.worktree,exited:false,page:{pageId:'another',claimId:claim.id}},
    {id:9,label:'Main helper',cwd:f.repo,exited:false}],select:id=>calls.push(['select',id]),show:async()=>calls.push(['show']),requestClose:async id=>calls.push(['confirm-close',id])};
  const rows=f.p.pageBlockingSessions('page');assert.equal(rows.length,1);assert.equal(rows[0].sessionId,8);
  await f.p.openBlockingPageSession(rows[0].id,true);assert.deepEqual(calls,[['select',8],['show'],['confirm-close',8]]);
  f.p.cliTerminals.sessions=[];await assert.rejects(f.p.openBlockingPageSession(rows[0].id,true),/no longer observed/);
  assert.equal(f.p.settings.pageTerminalClaims.length,1);f.p.cliTerminals=undefined;
});

test('open reviews receive native exit and saved reservation changes and release subscriptions on close',()=>{
  const p=plugin(process.cwd()),listeners=new Set(),session={id:5,cwd:process.cwd(),exited:false};
  p.settings={workPages:[],pageRuns:[],pageTerminalClaims:[{id:'claim',pageId:'main',directory:process.cwd()}]};
  p.cliTerminals={sessions:[session],subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};
  let changes=0;const unsubscribe=p.subscribePageReview(()=>changes++);
  for(const listener of listeners)listener();assert.equal(changes,0);
  session.exited=true;for(const listener of listeners)listener();assert.equal(changes,1);
  p.settings.pageTerminalClaims=[];Object.getPrototypeOf(p).refreshOpenViews.call(p);assert.equal(changes,2);
  Object.getPrototypeOf(p).refreshOpenViews.call(p);assert.equal(changes,2);
  unsubscribe();assert.equal(listeners.size,0);session.exited=false;
  Object.getPrototypeOf(p).refreshOpenViews.call(p);assert.equal(changes,2);
});

test('archive preserves dirty and ignored files, branch and global definitions',async t=>{
  const f=await fixture(t);fs.appendFileSync(path.join(f.worktree,'tracked.txt'),'edit');fs.writeFileSync(path.join(f.worktree,'.env'),'private');
  const before=f.read(),review=await f.review();assert.equal(review.archiveBlockers.length,0);assert.ok(review.removalBlockers.length);
  await f.p.finishWorkPage('page',review.hash,false,false);
  const after=f.read();assert.equal(after.workPages[0].archived,true);assert.equal(after.workPages[0].worktreeRemoval,undefined);
  assert.equal(fs.readFileSync(path.join(f.worktree,'.env'),'utf8'),'private');assert.equal(git(f.worktree,'branch','--show-current'),'feat/finish');
  assert.deepEqual(after.tasks,before.tasks);assert.deepEqual(after.workflows,before.workflows);
});

test('clean worktree removal keeps unmerged commits, history and Main workspace; runtime cannot reuse the removed page',async t=>{
  const f=await fixture(t);await f.p.runWorkPage('page','w',false);
  fs.writeFileSync(path.join(f.worktree,'tracked.txt'),'feature');git(f.worktree,'add','.');git(f.worktree,'commit','-m','unmerged');
  await archive(f);const head=git(f.worktree,'rev-parse','HEAD'),before=f.read(),review=await f.review();assert.equal(review.removalBlockers.length,0);
  const index=fs.readFileSync(path.join(f.repo,'.git/index')),mainHead=git(f.repo,'rev-parse','HEAD');
  await f.p.finishWorkPage('page',review.hash,true,true);
  const after=f.read();assert.equal(after.workPages[0].worktreeRemoval.status,'removed');assert.equal(after.workPages[0].archived,true);
  assert.equal(fs.existsSync(f.worktree),false);assert.equal(git(f.repo,'rev-parse','refs/heads/feat/finish'),head);
  assert.equal(fs.readFileSync(path.join(f.repo,'tracked.txt'),'utf8'),'base');assert.deepEqual(after.workflows,before.workflows);
  assert.deepEqual(after.pageRuns,before.pageRuns);assert.equal(after.pageRuns.length,1);assert.equal(typeof f.p.pageRunOutput(after.pageRuns[0]),'string');
  assert.deepEqual(fs.readFileSync(path.join(f.repo,'.git/index')),index);assert.equal(git(f.repo,'rev-parse','HEAD'),mainHead);
  await assert.rejects(runtime.runInstalledWorkflow({vault:f.vault,workflowId:'w',pageId:'page',lease:f.p.pluginExecutionLease,redact:s=>s}),/removed/);
  assert.equal(fs.existsSync(path.join(f.vault,'effect.txt')),false);
});

test('stale review, ignored files and locked worktrees never trigger removal',async t=>{
  const f=await archivedFixture(t),review=await f.review();
  fs.writeFileSync(path.join(f.worktree,'.env'),'keep');
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/changed/);assert.ok(fs.existsSync(f.worktree));
  assert.equal(f.read().workPages[0].worktreeRemoval,undefined);
  fs.unlinkSync(path.join(f.worktree,'.env'));git(f.repo,'worktree','lock',f.worktree);
  const locked=await f.review();assert.ok(locked.removalBlockers.some(s=>/locked/.test(s)));
  await assert.rejects(f.p.finishWorkPage('page',locked.hash,true,true),/locked/);
  assert.match(git(f.repo,'worktree','list','--porcelain'),/locked/);
  git(f.repo,'worktree','unlock',f.worktree);git(f.worktree,'checkout','-b','feat/changed');
  const changed=await f.review();assert.ok(changed.removalBlockers.some(s=>/branch changed/.test(s)));
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/changed/);assert.ok(fs.existsSync(f.worktree));
});

test('main folder, nested page, protected default folder and hidden index flags block removal',async t=>{
  const f=await fixture(t);
  await assert.rejects(helper.inspectWorktreeRemoval({...f.page,directory:f.repo},[],[]),/main Git/);
  await assert.rejects(helper.inspectWorktreeRemoval(f.page,[f.worktree],[]),/Main workspace/);
  await assert.rejects(helper.inspectWorktreeRemoval(f.page,[],[{...f.page,id:'alias'}]),/Another page/);
  git(f.worktree,'update-index','--assume-unchanged','tracked.txt');fs.appendFileSync(path.join(f.worktree,'tracked.txt'),'hidden');
  assert.ok((await f.review()).removalBlockers.some(s=>/Index flags/.test(s)));assert.ok(fs.existsSync(f.worktree));
});

test('pending write failure preserves the worktree and releases only preparation ownership',async t=>{
  const f=await archivedFixture(t),review=await f.review(),before=fs.readFileSync(f.file),save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async()=>{throw Error('save rejected');};
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/save rejected/);
  assert.deepEqual(fs.readFileSync(f.file),before);assert.ok(fs.existsSync(f.worktree));assert.equal(f.p.pagePreparation,false);
  f.p.saveSettings=save;await f.p.finishWorkPage('page',review.hash,false,false);assert.equal(f.read().workPages[0].archived,true);
});

test('final save failure keeps a durable pending record; a new owner can verify completed removal without replay',async t=>{
  const f=await archivedFixture(t),review=await f.review(),save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async(...args)=>{if(f.p.settings.workPages[0].worktreeRemoval?.status==='removed')throw Error('final save rejected');return save(...args);};
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/final save rejected/);
  assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');assert.equal(fs.existsSync(f.worktree),false);
  f.p.releasePluginExecution(false);const next=await f.open();await next.finishWorkPage('page','check-removal',false,false);
  assert.equal(f.read().workPages[0].worktreeRemoval.status,'removed');assert.equal(git(f.repo,'rev-parse','refs/heads/feat/finish'),review.proof.head);
});

test('a late write is caught after pending publication; checking the same owner keeps the folder without retrying',async t=>{
  const f=await archivedFixture(t),review=await f.review(),save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async(...args)=>{await save(...args);if(f.p.settings.workPages[0].worktreeRemoval?.status==='pending')fs.writeFileSync(path.join(f.worktree,'late.txt'),'keep');};
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/modified, untracked or ignored/);
  assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');f.p.saveSettings=save;
  await f.p.finishWorkPage('page','check-removal',false,false);
  assert.equal(f.read().workPages[0].worktreeRemoval,undefined);assert.equal(f.read().workPages[0].archived,true);
  assert.equal(fs.readFileSync(path.join(f.worktree,'late.txt'),'utf8'),'keep');
});

test('a new owner needs explicit review before keeping an intact worktree and never repeats removal',async t=>{
  const f=await archivedFixture(t),review=await f.review(),save=f.p.saveSettings.bind(f.p);
  f.p.saveSettings=async(...args)=>{await save(...args);if(f.p.settings.workPages[0].worktreeRemoval?.status==='pending')fs.writeFileSync(path.join(f.worktree,'late.txt'),'keep');};
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true));f.p.releasePluginExecution(false);
  const next=await f.open();await assert.rejects(next.finishWorkPage('page','check-removal',false,false),/previous owner/);
  assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');assert.ok(fs.existsSync(f.worktree));
  await next.finishWorkPage('page','check-removal',false,true);
  assert.equal(f.read().workPages[0].worktreeRemoval,undefined);assert.equal(f.read().workPages[0].archived,true);
  assert.equal(fs.readFileSync(path.join(f.worktree,'late.txt'),'utf8'),'keep');
});

test('tracked terminals, uncertain sessions and missing execution evidence block finishing',async t=>{
  const f=await fixture(t);
  f.p.cliTerminals={sessions:[{exited:false}]};assert.ok((await f.review()).archiveBlockers.some(s=>/terminals/.test(s)));
  const review=await f.review();await assert.rejects(f.p.finishWorkPage('page',review.hash,false,false),/terminals/);
  f.p.cliTerminals=undefined;f.p.settings.pageTerminalClaims=[{id:'claim',pageId:'page',directory:f.worktree,createdAt:new Date().toISOString()}];
  await assert.rejects(f.p.finishWorkPage('page',review.hash,true,true),/terminals/);
  f.p.settings.pageTerminalClaims=[];f.p.settings.pageRuns=[{pageId:'page',sourceId:'w',task:false,runId:'aabb',workflowId:'@page:page:workflow:w',name:'Missing evidence',phase:'ready',revision:1,createdAt:new Date().toISOString(),uncertain:true}];
  assert.ok((await f.review()).archiveBlockers.some(s=>/evidence is missing/.test(s)));assert.ok(fs.existsSync(f.worktree));
});

test('plugin unload during pending publication retains ownership until the operation drains and never starts removal',async t=>{
  const f=await archivedFixture(t),review=await f.review(),save=f.p.saveSettings.bind(f.p);
  let entered,release;const reached=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
  f.p.saveSettings=async(...args)=>{await save(...args);entered();await gate;};
  const operation=f.p.finishWorkPage('page',review.hash,true,true),failed=assert.rejects(operation,/closed|stopped/i);
  await reached;assert.throws(()=>f.p.assertExecutionIdle(),/Active execution/);
  const unloading=f.p.onunload();assert.ok(fs.existsSync(path.join(f.dir,'runtime/execution.lock')));
  release();await failed;await unloading;
  assert.ok(fs.existsSync(f.worktree));assert.equal(f.read().workPages[0].worktreeRemoval.status,'pending');
});

test('creation admits Main helper but blocks a session in the target folder; deletion keeps Main open',async t=>{
  const f=await fixture(t),claim={id:'main-helper',pageId:'main',directory:f.repo,createdAt:new Date().toISOString(),exclusive:true};
  f.p.settings.pageTerminalClaims=[claim];f.p.cliTerminals={sessions:[{id:99,label:'Main helper',cwd:f.repo,exited:false,page:{pageId:'main',claimId:claim.id}}]};
  const scope={repository:f.repo,directory:path.join(f.repo,'.autooc/worktrees/new-page'),creating:true};
  const release=f.p.reservePagePreparation(scope);assert.equal(f.p.pagePreparation,true);release();
  f.p.settings.pageTerminalClaims.push({id:'target',pageId:'page',directory:f.worktree,createdAt:new Date().toISOString()});
  assert.throws(()=>f.p.reservePagePreparation({directory:f.worktree}),/selected Page folder/);f.p.settings.pageTerminalClaims.pop();
  await archive(f);await f.p.deleteWorkPage(f.p.settings.workPages[0]);assert.equal(f.read().workPages.length,0);
  assert.deepEqual(f.read().pageTerminalClaims,[claim]);assert.equal(f.p.cliTerminals.sessions[0].exited,false);f.p.cliTerminals=undefined;
});

test('a new Page is created after the plugin archives and removes a real worktree',async t=>{
  const f=await fixture(t);await archive(f);
  const review=await f.review();await f.p.finishWorkPage('page',review.hash,true,true);
  assert.equal(fs.existsSync(f.worktree),false);assert.equal(f.read().workPages[0].worktreeRemoval.status,'removed');
  f.p.settings.worktreesEnabled=true;await f.p.saveSettings();f.p.releasePluginExecution(false);
  const original=f.read().workPages[0],result=await runtime.createStandalonePage(f.vault,{requestId:'after-removal',name:'Next Page',mode:'create',repository:f.repo,branch:'feat/next',base:'fixture-main'});
  assert.equal(result.status,'created');assert.equal(f.read().workPages.length,2);assert.deepEqual(f.read().workPages[0],original);
  assert.equal(git(f.repo,'branch','--show-current'),'fixture-main');assert.ok(fs.existsSync(result.directory));
});

test('installed Page CLI merges with a target-only catalog removal and keeps its ignored bytes',async t=>{
  const f=await fixture(t),cli=path.resolve(__dirname,'../autooc-cli.cjs'),relative='.obsidian/plugins/auto-oc/data.json';
  git(f.repo,'config','core.editor','true');
  fs.mkdirSync(path.dirname(path.join(f.repo,relative)),{recursive:true});fs.writeFileSync(path.join(f.repo,relative),'base catalog');
  git(f.repo,'add','--',relative);git(f.repo,'commit','-m','catalog in common base');git(f.worktree,'merge','--ff-only','fixture-main');
  git(f.repo,'rm','--cached','--',relative);fs.appendFileSync(path.join(f.repo,'.gitignore'),relative+'\n');
  git(f.repo,'add','.gitignore');git(f.repo,'commit','-m','preserve local runtime');
  const preserved=Buffer.from('local catalog\r\n'+String.fromCharCode(0)+'unchanged');fs.writeFileSync(path.join(f.repo,relative),preserved);
  fs.writeFileSync(path.join(f.worktree,'feature.txt'),'incoming feature');git(f.worktree,'add','feature.txt');git(f.worktree,'commit','-m','feature');
  f.p.startCliRequests();const pump=f.p.cliRequestHost;let pumpError;
  const timer=setInterval(()=>{void pump.poll().catch(error=>{pumpError=error;});},50);
  const call=(...args)=>new Promise((resolve,reject)=>{
    require('node:child_process').execFile(process.execPath,[cli,...args,'--vault',f.vault],{encoding:'utf8',windowsHide:true,timeout:90000},(error,stdout,stderr)=>{
      if(error)return reject(Error(stderr||error.message));try{resolve(JSON.parse(stdout));}catch(e){reject(e);}
    });
  });
  const review=()=>call('review-page','--page','page','--kind','merge','--target',f.repo);
  const act=async(action,r)=>{const file=path.join(f.vault,'merge-'+require('node:crypto').randomUUID()+'.json');
    fs.writeFileSync(file,JSON.stringify({pageId:'page',action,reviewHash:r.reviewHash,targetDirectory:f.repo}));return call('page-action','--request',file);};
  try {
    const ready=await review();assert.equal(ready.review.state,'ready');
    f.p.settings.pageTerminalClaims=[{id:'main-busy',pageId:'main',directory:f.repo,createdAt:new Date().toISOString()}];
    await assert.rejects(act('merge-start',ready),/changed|terminals/);assert.equal(git(f.repo,'status','--porcelain'),'');
    f.p.settings.pageTerminalClaims=[];
    const start=await act('merge-start',await review());assert.equal(start.applied,true);assert.ok(start.requestId);
    const inProgress=await review();assert.equal(inProgress.review.inProgress,true);assert.equal(inProgress.review.state,'resolved');
    assert.deepEqual(fs.readFileSync(path.join(f.repo,relative)),preserved);
    const complete=await act('merge-complete',inProgress);assert.equal(complete.applied,true);assert.notEqual(start.requestId,complete.requestId);
    const integrated=await review();assert.equal(integrated.review.integration,'verified');assert.equal(integrated.review.inProgress,false);
    assert.deepEqual(fs.readFileSync(path.join(f.repo,relative)),preserved);assert.equal(git(f.repo,'ls-files','--',relative),'');
    assert.equal(fs.readFileSync(path.join(f.repo,'feature.txt'),'utf8'),'incoming feature');assert.equal(pumpError,undefined);
  }finally{clearInterval(timer);pump.close();await pump.drain();}
});
