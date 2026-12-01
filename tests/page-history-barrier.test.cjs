const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const cache=new Map();
function load(name){
  if(cache.has(name))return cache.get(name);
  const file=path.resolve(__dirname,'..',name),m=new Module(file,module);
  m.filename=file;m.paths=module.paths;
  const original=m.require.bind(m);
  m.require=name=>name==='obsidian'?{Plugin:class{},Notice:class{},Modal:class{},Setting:class{},ItemView:class{},PluginSettingTab:class{}}:original(name);
  m._compile(require('esbuild').buildSync({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false,
    external:['obsidian','electron'],loader:{'.css':'text'}}).outputFiles[0].text,file);
  cache.set(name,m.exports);return m.exports;
}
function fixture(t,owned=true){
  const vault=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-rotation-barrier-')));
  const directory=path.join(vault,'.obsidian/plugins/auto-oc'),runtime=path.join(directory,'runtime');
  fs.mkdirSync(runtime,{recursive:true});
  const file=path.join(directory,'data.json');
  fs.writeFileSync(file,JSON.stringify({tasks:[],workflows:[{id:'w',steps:[{id:'s',stepKind:'code',code:'output="effect";'}]}]}));
  const lease=owned?load('execution-lease.ts').acquireExecutionLease(runtime):undefined;
  let released=false;
  const release=()=>{if(!released){lease?.release();released=true;}};
  t.after(()=>{release();assert.match(path.basename(vault),/^autooc-rotation-barrier-/);fs.rmSync(vault,{recursive:true,force:true});});
  const marker=path.join(runtime,'page-history-rotation');
  const block=()=>fs.mkdirSync(marker);
  const snapshot=()=>{
    const rows=[];
    const visit=dir=>{for(const name of fs.readdirSync(dir).sort()){
      const full=path.join(dir,name),stat=fs.lstatSync(full);
      rows.push([path.relative(vault,full),stat.isDirectory()?'directory':stat.isSymbolicLink()?fs.readlinkSync(full):fs.readFileSync(full).toString('hex')]);
      if(stat.isDirectory())visit(full);
    }};
    visit(vault);return rows;
  };
  return {vault,directory,runtime,file,lease,release,marker,block,snapshot};
}
const barrier=/Page history rotation requires inspection and recovery/;
function gitFixture(f){
  const {execFileSync}=require('node:child_process');
  const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',...args],
    {cwd:f.vault,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b','main');fs.writeFileSync(path.join(f.vault,'README.md'),'synthetic');
  git('add','README.md');git('commit','-m','synthetic');
  return git;
}
async function duringGitProbe(matches,inject,action){
  const cp=require('node:child_process'),original=cp.execFile;let injected=false;
  cp.execFile=function(file,args,options,callback){
    return original.call(this,file,args,options,(...result)=>{
      if(!injected&&file==='git'&&matches(args)){injected=true;inject();}
      callback(...result);
    });
  };
  try{await action();assert.equal(injected,true,'the actual asynchronous Git probe must be reached');}
  finally{cp.execFile=original;}
}
for(const existing of [false,true])test(`late rotation barrier prevents ignore preparation with ${existing?'existing':'absent'} ignore file`,async t=>{
  const f=fixture(t),git=gitFixture(f),pages=load('work-pages.ts'),ignore=path.join(f.vault,'.gitignore');
  if(existing)fs.writeFileSync(ignore,'# preserve original\n');
  const original=existing?fs.readFileSync(ignore):undefined,refs=git('show-ref'),index=git('ls-files','--stage');
  const prepared=await pages.inspectWorktreePreparation(f.vault);
  await duringGitProbe(args=>args.includes('check-ignore'),f.block,async()=>{
    await assert.rejects(pages.prepareWorktreeIgnore(prepared,()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime)),barrier);
  });
  assert.equal(fs.existsSync(ignore),existing);
  if(existing)assert.deepEqual(fs.readFileSync(ignore),original);
  assert.equal(fs.readdirSync(f.vault).some(n=>n.startsWith('.gitignore.autooc-')),false);
  assert.equal(git('show-ref'),refs);assert.equal(git('ls-files','--stage'),index);
});
test('late rotation barrier prevents worktree mkdir and Git add after the final base probe',async t=>{
  const f=fixture(t),git=gitFixture(f),pages=load('work-pages.ts');
  fs.writeFileSync(path.join(f.vault,'.gitignore'),'/.autooc/worktrees/\n');
  const prepared=await pages.inspectWorktreePreparation(f.vault),refs=git('show-ref'),trees=git('worktree','list','--porcelain');
  await duringGitProbe(args=>args.includes('--verify'),f.block,async()=>{
    await assert.rejects(pages.createPageWorktree(prepared,'page-late','feat/late','main',
      ()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime)),barrier);
  });
  assert.equal(fs.existsSync(prepared.directory),false);
  assert.equal(git('show-ref'),refs);assert.equal(git('worktree','list','--porcelain'),trees);
});
for(const boundary of ['ignore','worktree'])test(`foreground Page producer revalidates late rotation at the ${boundary} effect boundary`,async t=>{
  const f=fixture(t,false),git=gitFixture(f),pages=load('standalone-pages.ts');
  const settings=JSON.parse(fs.readFileSync(f.file));settings.worktreesEnabled=true;fs.writeFileSync(f.file,JSON.stringify(settings));
  if(boundary==='worktree')fs.writeFileSync(path.join(f.vault,'.gitignore'),'/.autooc/worktrees/\n');
  const catalog=fs.readFileSync(f.file),refs=git('show-ref'),trees=git('worktree','list','--porcelain');
  const beforeIgnore=fs.existsSync(path.join(f.vault,'.gitignore'))?fs.readFileSync(path.join(f.vault,'.gitignore')):undefined;
  const preparing=()=>{
    const root=path.join(f.runtime,'page-requests');
    return fs.existsSync(root)&&fs.readdirSync(root).some(n=>n.endsWith('.json')&&JSON.parse(fs.readFileSync(path.join(root,n))).stage==='preparing');
  };
  await duringGitProbe(args=>preparing()&&(boundary==='ignore'?args.includes('check-ignore'):args.includes('--verify')),f.block,async()=>{
    await assert.rejects(pages.createStandalonePage(f.vault,{requestId:'late-producer',name:'Synthetic',mode:'create',
      repository:f.vault,branch:'feat/late',base:'main',allowGitignoreUpdate:true}),barrier);
  });
  assert.equal(git('show-ref'),refs);assert.equal(git('worktree','list','--porcelain'),trees);
  assert.deepEqual(fs.readFileSync(f.file),catalog);
  assert.equal(fs.existsSync(path.join(f.vault,'.autooc/worktrees')),false);
  if(beforeIgnore)assert.deepEqual(fs.readFileSync(path.join(f.vault,'.gitignore')),beforeIgnore);
  else assert.equal(fs.existsSync(path.join(f.vault,'.gitignore')),false);
  const receipt=load('page-creation.ts').inspectPageCreation(f.runtime,'late-producer');
  assert.equal(receipt.status,'preparing');assert.equal(receipt.created,false);
  assert.ok(fs.existsSync(f.marker));
});
for(const claim of ['marker','archive'])for(const existingFolder of [false,true])test(`foreground Page requirement publication refuses a late ${claim} with ${existingFolder?'existing':'absent'} requirement folder`,async t=>{
  const f=fixture(t,false),git=gitFixture(f),pages=load('standalone-pages.ts');
  const settings=JSON.parse(fs.readFileSync(f.file));settings.worktreesEnabled=true;fs.writeFileSync(f.file,JSON.stringify(settings));
  fs.writeFileSync(path.join(f.vault,'.gitignore'),'/.autooc/worktrees/\n');
  const catalog=fs.readFileSync(f.file);
  let retained,folder,claimFile;
  const receipt=()=>{
    const root=path.join(f.runtime,'page-requests');
    if(!fs.existsSync(root))return;
    return fs.readdirSync(root).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(path.join(root,n))))
      .find(r=>r.requestId==='late-requirement');
  };
  await duringGitProbe(args=>receipt()?.stage==='environment'&&args.includes('--show-current'),()=>{
    retained=receipt();folder=path.join(retained.page.directory,'.autooc');
    if(existingFolder)fs.mkdirSync(folder);
    claimFile=claim==='marker'?f.marker:path.join(f.directory,'page-history-archive-retained');
    fs.mkdirSync(claimFile);
  },async()=>{
    await assert.rejects(pages.createStandalonePage(f.vault,{requestId:'late-requirement',name:'Synthetic',mode:'create',
      repository:f.vault,branch:'feat/requirement',base:'main',requirementId:'REQ-SYNTH-LATE',
      requirementText:'Synthetic requirement: no publication after the barrier.'}),barrier);
  });
  assert.ok(retained?.page,'Git completion must already be durably observed, not replayed');
  assert.equal(fs.existsSync(path.join(folder,'requirement.md')),false);
  assert.equal(fs.existsSync(folder),existingFolder,'no requirement directory may be created after the claim');
  if(existingFolder)assert.deepEqual(fs.readdirSync(folder),[]);
  assert.deepEqual(fs.readFileSync(f.file),catalog);
  assert.deepEqual(receipt(),retained,'the environment receipt must be retained for inspection');
  assert.ok(fs.existsSync(claimFile));
  assert.equal(git('branch','--list','--format=%(refname:short)','feat/requirement'),'feat/requirement');
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
});
function reservationService(t,f,options={}){
  const {createPageCreationService}=load('page-creation.ts');
  let busy=true,effects=0;
  const service=createPageCreationService({lease:f.lease,location:{runtimeDirectory:f.runtime},
    busy:()=>busy,assertOpen(){},activeRuns:()=>[],
    reserve(){effects++;throw new Error('receipt acceptance must not prepare Git');},
    catalog:async()=>{effects++;throw new Error('receipt acceptance must not load a writable catalog');},
    register:async()=>{effects++;},launch:async()=>{effects++;},...options});
  t.after(()=>service.close());
  return {service,idle(){busy=false;},effects:()=>effects,
    accept(current=()=>{}){return service.acceptArchiveReservation('original',f.queued.request,f.queued.pageId,f.sha(fs.readFileSync(f.marker)),current);}};
}
function scopedArchiveHost(){
  const file=path.resolve(__dirname,'../scoped-archive-test.cjs'),m=new Module(file,module);
  m.filename=file;m.paths=module.paths;
  m._compile(require('esbuild').buildSync({stdin:{contents:`
    export {withStandaloneArchiveOwner} from "./standalone-pages";
    export {acquireArchivePagePermit} from "./page-archive-permit";
    export {assertNoPageHistoryRotation} from "./page-history-barrier";
    export {queuedPageReceipt,inspectPageCreation,createPageCreationService} from "./page-creation";
    export {assertPageCreationIdle} from "./execution-idle";
    export {SettingsWriter} from "./settings-writer";
    export {prepareArchivePageContinuation} from "./page-history-archive";
    export {runArchivePageHistoryTransaction,archivePageHistoryCommand} from "./page-history-archive";
    export {sealArchiveReturn,finishArchiveReturn,inspectCompletedReturn} from "./page-archive-finalize";
    export {reviewPageHistory} from "./page-history-review";
    export {prepareWorkflowDefinition} from "./workflow-definition";
    export {catalogTransaction} from "./catalog-transaction";
  `,resolveDir:path.resolve(__dirname,'..'),loader:'ts'},bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text,file);
  return m.exports;
}
async function acceptedPermitFixture(t,beforeGrant){
  const f=archiveFixture(t),host=scopedArchiveHost();f.mark();f.retire();
  let permit;
  const pages=host.createPageCreationService({lease:f.lease,location:{runtimeDirectory:f.runtime},
    busy:()=>true,assertOpen(){},activeRuns:()=>[],continuationPermit:()=>permit,
    reserve(){throw new Error('not dispatched');},catalog:async()=>{},register:async()=>{},launch:async()=>{}});
  t.after(()=>pages.close());
  await pages.acceptArchiveReservation('original',f.queued.request,f.queued.pageId,f.sha(fs.readFileSync(f.marker)),()=>f.lease.assertOwned());
  beforeGrant?.(f);
  const grant=await host.acquireArchivePagePermit(f.vault,f.lease,'original',f.planHash(),f.plan.reviewHash,()=>f.lease.assertOwned());
  permit=grant.permit;t.after(grant.release);
  return {...f,host,pages,grant,target:path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json')};
}
test('scoped archive capability refuses catalog drift from the reviewed plan before acquisition',async t=>{
  await assert.rejects(acceptedPermitFixture(t,f=>{
    const config=JSON.parse(fs.readFileSync(f.file));
    config.workflows[0].steps[0].code='output="changed after review";';
    fs.writeFileSync(f.file,JSON.stringify(config));
  }),/Scoped continuation/);
});
test('scoped archive capability refuses catalog drift after acquisition without adoption or effects',async t=>{
  const f=await acceptedPermitFixture(t),config=JSON.parse(fs.readFileSync(f.file));
  config.workflows[0].steps[0].code='output="changed after acceptance";';
  fs.writeFileSync(f.file,JSON.stringify(config));
  const before=f.snapshot();
  assert.throws(()=>f.host.assertNoPageHistoryRotation(f.runtime,f.grant.permit),/Scoped continuation/);
  await assert.rejects(f.pages.adoptAccepted(f.queued.request,f.queued.pageId,()=>{}));
  assert.deepEqual(f.snapshot(),before);
});
test('scoped archive acquisition rejects catalog replacement during asynchronous archive verification',async t=>{
  const original=fs.promises.open;let injected=false,selected;
  try{
    await assert.rejects(acceptedPermitFixture(t,f=>{
      selected=f;
      fs.promises.open=async function(file,...args){
        if(!injected&&file===path.join(f.archive,'plan')){
          injected=true;fs.appendFileSync(f.file,' ');
        }
        return original.call(this,file,...args);
      };
    }),/Scoped continuation/);
    assert.equal(injected,true);
    assert.ok(fs.existsSync(selected.marker));assert.ok(fs.existsSync(selected.archive));
    assert.equal(JSON.parse(fs.readFileSync(path.join(selected.runtime,'page-requests',selected.sha(selected.queued.requestId)+'.json'))).stage,'queued');
  }finally{fs.promises.open=original;}
});
test('scoped archive capability rejects forged, revoked and other-Page or other-resource authority',async t=>{
  const f=await acceptedPermitFixture(t),scope={pageId:f.queued.pageId,repository:f.vault,branch:'feat/synthetic',
    directory:path.join(f.vault,'.autooc/worktrees',f.queued.pageId),creating:true};
  const config=JSON.parse(fs.readFileSync(f.file)),before=f.snapshot();
  assert.throws(()=>f.host.assertNoPageHistoryRotation(f.runtime,{...f.grant.permit}),/Scoped continuation/);
  for(const changed of [{pageId:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'},{directory:f.vault},{repository:path.dirname(f.vault)},{branch:'feat/other'}]){
    assert.throws(()=>f.host.assertPageCreationIdle(f.runtime,config,{...scope,...changed},f.grant.permit));
  }
  assert.deepEqual(f.snapshot(),before);
  f.grant.release();
  assert.throws(()=>f.host.assertNoPageHistoryRotation(f.runtime,f.grant.permit),/Scoped continuation/);
});
test('scoped archive capability rejects changed immutable evidence and a second independent pending archive',async t=>{
  for(const kind of ['archive','source','marker','second-archive','receipt','environment']){
    const f=await acceptedPermitFixture(t);
    if(kind==='archive')fs.appendFileSync(path.join(f.archive,'bytes',f.plan.rows[0][1]),' ');
    if(kind==='source')fs.appendFileSync(path.join(f.runtime,f.sourceFile),' ');
    if(kind==='marker')fs.appendFileSync(f.marker,' ');
    if(kind==='second-archive')fs.mkdirSync(path.join(f.directory,'page-history-archive-independent'));
    if(kind==='receipt'){
      const r=JSON.parse(fs.readFileSync(f.target));r.request.branch='feat/other';fs.writeFileSync(f.target,JSON.stringify(r));
    }
    if(kind==='environment'){
      const r=JSON.parse(fs.readFileSync(f.target));r.stage='environment';
      r.preparedEnvironment={kind:'worktree',directory:f.vault,repository:f.vault,branch:r.request.branch,baseCommit:'a'.repeat(40)};
      fs.writeFileSync(f.target,JSON.stringify(r));
    }
    const before=f.snapshot();
    assert.throws(()=>f.host.assertNoPageHistoryRotation(f.runtime,f.grant.permit));
    await assert.rejects(f.pages.adoptAccepted(f.queued.request,f.queued.pageId,()=>{}));
    assert.deepEqual(f.snapshot(),before);
  }
});
test('scoped archive adoption requires exact queued current-owner evidence and never creates a missing receipt',async t=>{
  for(const kind of ['missing','preparing','environment','created','wrong-owner','parameters','already-pending']){
    const f=await acceptedPermitFixture(t),r=JSON.parse(fs.readFileSync(f.target));
    if(kind==='missing')fs.unlinkSync(f.target);
    else if(kind==='wrong-owner'){r.owner='22222222-2222-4222-8222-222222222222';fs.writeFileSync(f.target,JSON.stringify(r));}
    else if(['preparing','environment','created'].includes(kind)){r.stage=kind;fs.writeFileSync(f.target,JSON.stringify(r));}
    else if(kind==='already-pending')await f.pages.adoptAccepted(f.queued.request,f.queued.pageId,()=>{});
    const before=f.snapshot();
    await assert.rejects(f.pages.adoptAccepted(kind==='parameters'?{...f.queued.request,name:'changed'}:f.queued.request,f.queued.pageId,()=>{}));
    assert.deepEqual(f.snapshot(),before);
  }
});
test('scoped archive settings publication cannot edit definitions or append an unrecorded Page',async t=>{
  const f=await acceptedPermitFixture(t),writer=new f.host.SettingsWriter(),config=await writer.loadAsync(f.file);
  const r=JSON.parse(fs.readFileSync(f.target));
  r.stage='environment';r.page={id:r.pageId,name:r.request.name,objective:'',kind:'worktree',
    directory:path.join(f.vault,'.autooc/worktrees',r.pageId),repository:f.vault,branch:r.request.branch,
    baseCommit:'a'.repeat(40),workflowIds:[],taskIds:[],requirementId:r.request.requirementId};
  r.preparedEnvironment={kind:r.page.kind,directory:r.page.directory,repository:r.page.repository,branch:r.page.branch,baseCommit:r.page.baseCommit};
  fs.writeFileSync(f.target,JSON.stringify(r));
  const catalog=fs.readFileSync(f.file);
  for(const next of [
    {...config,workPages:[{...r.page,branch:'feat/changed'}]},
    {...config,workflows:[],workPages:[r.page]},
    {...config,workPages:[r.page,r.page]},
  ]){
    await assert.rejects(writer.save(f.file,()=>next,undefined,undefined,f.grant.permit),/Scoped continuation/);
    assert.deepEqual(fs.readFileSync(f.file),catalog);
    assert.equal(fs.existsSync(f.file+'.write-lock'),false);
    assert.equal(fs.existsSync(f.file+'.write-intent'),false);
  }
});
test('scoped archive settings snapshot cannot change during asynchronous intent publication',async t=>{
  const f=await acceptedPermitFixture(t),writer=new f.host.SettingsWriter(),config=await writer.loadAsync(f.file);
  const r=JSON.parse(fs.readFileSync(f.target));
  r.stage='environment';r.page={id:r.pageId,name:r.request.name,objective:'',kind:'worktree',
    directory:path.join(f.vault,'.autooc/worktrees',r.pageId),repository:f.vault,branch:r.request.branch,
    baseCommit:'a'.repeat(40),workflowIds:[],taskIds:[],requirementId:r.request.requirementId};
  r.preparedEnvironment={kind:r.page.kind,directory:r.page.directory,repository:r.page.repository,branch:r.page.branch,baseCommit:r.page.baseCommit};
  fs.writeFileSync(f.target,JSON.stringify(r));
  const next={...config,workPages:[r.page]},original=fs.promises.open;
  let injected=false;
  fs.promises.open=async function(file,...args){
    if(file===f.file+'.write-intent'){injected=true;next.workflows=[];}
    return original.call(this,file,...args);
  };
  try{
    await writer.save(f.file,()=>next,undefined,undefined,f.grant.permit);
    assert.equal(injected,true);
    const saved=JSON.parse(fs.readFileSync(f.file));
    assert.deepEqual(saved.workflows,config.workflows,'only the immutable reviewed snapshot may be published');
    assert.deepEqual(saved.workPages,[r.page]);
  }finally{fs.promises.open=original;}
});
test('scoped archive settings publication rechecks the exact native Page after intent I/O',async t=>{
  const f=await acceptedPermitFixture(t),writer=new f.host.SettingsWriter(),config=await writer.loadAsync(f.file);
  const r=JSON.parse(fs.readFileSync(f.target));
  r.stage='environment';r.page={id:r.pageId,name:r.request.name,objective:'',kind:'worktree',
    directory:path.join(f.vault,'.autooc/worktrees',r.pageId),repository:f.vault,branch:r.request.branch,
    baseCommit:'a'.repeat(40),workflowIds:[],taskIds:[],requirementId:r.request.requirementId};
  r.preparedEnvironment={kind:r.page.kind,directory:r.page.directory,repository:r.page.repository,branch:r.page.branch,baseCommit:r.page.baseCommit};
  fs.writeFileSync(f.target,JSON.stringify(r));
  const catalog=fs.readFileSync(f.file),next={...config,workPages:[r.page]},original=fs.promises.open;
  let injected=false;
  fs.promises.open=async function(file,...args){
    if(file===f.file+'.write-intent'){
      injected=true;
      const changed=JSON.parse(fs.readFileSync(f.target));
      changed.page.requirementFile={path:'.autooc/requirement.md',sha256:f.sha(changed.request.requirementText)};
      fs.writeFileSync(f.target,JSON.stringify(changed));
    }
    return original.call(this,file,...args);
  };
  try{
    await assert.rejects(writer.save(f.file,()=>next,undefined,undefined,f.grant.permit),/Scoped continuation/);
    assert.equal(injected,true);
    assert.deepEqual(fs.readFileSync(f.file),catalog);
  }finally{fs.promises.open=original;}
});
function scopedGitFixture(t){
  const f=archiveFixture(t),git=gitFixture(f),host=scopedArchiveHost();
  const settings=JSON.parse(fs.readFileSync(f.file));settings.worktreesEnabled=true;
  fs.writeFileSync(f.file,JSON.stringify(settings));f.plan.catalog=f.sha(fs.readFileSync(f.file));
  f.queued.request.allowGitignoreUpdate=true;
  // Fixture-only construction of an exact, reviewed source/continuation pair.
  const source=JSON.parse(fs.readFileSync(path.join(f.runtime,f.sourceFile)));
  const oldSourceHash=f.plan.rows.find(([name])=>name===f.sourceFile)[1];
  source.request.allowGitignoreUpdate=true;
  source.requestHash=host.queuedPageReceipt(source.request,source.owner,[]).requestHash;
  fs.writeFileSync(path.join(f.runtime,f.sourceFile),JSON.stringify(source));
  f.plan.rows.find(([name])=>name===f.sourceFile)[1]=f.sha(fs.readFileSync(path.join(f.runtime,f.sourceFile)));
  fs.copyFileSync(path.join(f.runtime,f.sourceFile),path.join(f.archive,'bytes',f.plan.rows.find(([n])=>n===f.sourceFile)[1]));
  fs.unlinkSync(path.join(f.archive,'bytes',oldSourceHash));
  f.savePlan();f.retire();f.release();
  return {f,git,host,settings};
}
async function completedWriterFixture(t){
  const f=fixture(t,false),git=gitFixture(f),host=scopedArchiveHost();
  const settings=JSON.parse(fs.readFileSync(f.file));settings.worktreesEnabled=true;
  const write=()=>fs.writeFileSync(f.file,JSON.stringify(settings));
  write();
  const selected=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
  const originals=[];
  for(const [i,runId] of selected.entries()){
    const old=require('./helpers/foreign-creation.cjs')({installation:f.directory,repo:f.vault,config:settings,write},
      host.prepareWorkflowDefinition,{legacyMain:true,runId,workflow:w=>{w.id='absent-main-'+i;}});
    fs.unlinkSync(old.files[2]);
    originals.push(...old.files.slice(0,2).map(file=>[file,fs.readFileSync(file)]));
  }
  fs.rmdirSync(path.join(f.runtime,'page-definitions'));
  const request={requestId:'original',name:'Synthetic recovery',requirementId:'REQ-SYNTH-WRITER',
    requirementText:'Synthetic original requirement',mode:'create',repository:f.vault,base:'main',
    branch:'feat/writer',allowGitignoreUpdate:true};
  // Persist the real ordinary refusal first; internal transaction testing is not
  // public availability or a substitute for the preserved primary-volume case.
  await host.withStandaloneArchiveOwner(f.vault,async(_lease,pages)=>{
    await pages.submit(request);await pages.flush();
    assert.equal(host.inspectPageCreation(f.runtime,request.requestId).errorCode,'PAGE_HISTORY_IDENTITY_UNPROVEN');
  });
  const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
  const sourceFile=path.join(f.runtime,'page-requests',sha(request.requestId)+'.json'),source=fs.readFileSync(sourceFile);
  let final,ownerBefore,ownerAfter,planHash;
  await host.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve,install)=>{
    const owner={lease,pages,reserve,install,installationDirectory:f.directory};
    const observation=reserve();
    let reviewed;
    try{reviewed=await host.reviewPageHistory({vault:f.vault,settings,ownerToken:lease.token,
      assertCurrent:observation.assertCurrent},{requestId:request.requestId,selectedRunIds:selected});}
    finally{observation.release();}
    assert.equal(reviewed.status,'reviewed',JSON.stringify(reviewed));
    const decision={requestId:request.requestId,selectedRunIds:selected,reviewHash:reviewed.reviewHash};
    const plan=await host.runArchivePageHistoryTransaction('plan-page-archive',f.vault,decision,owner);
    planHash=plan.planHash;
    ownerBefore=fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json'));
    final=await host.runArchivePageHistoryTransaction('apply-page-archive',f.vault,{...decision,planHash:plan.planHash},owner);
    ownerAfter=fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json'));
    lease.assertOwned();
    assert.equal(final.status,'created',JSON.stringify(final));assert.equal(final.created,true);
    const before=f.snapshot();
    await assert.rejects(host.runArchivePageHistoryTransaction('apply-page-archive',f.vault,{...decision,planHash:plan.planHash},owner),
      /Git or catalog changed/);
    assert.deepEqual(f.snapshot(),before,'repeat may not requeue or mutate uncertain/final evidence');
  });
  assert.deepEqual(ownerAfter,ownerBefore);
  assert.deepEqual(fs.readFileSync(sourceFile),source);
  const archive=path.join(f.directory,'page-history-archive-'+sha(request.requestId));
  for(const [file,bytes] of originals){
    assert.equal(fs.existsSync(file),false);
    assert.deepEqual(fs.readFileSync(path.join(archive,'bytes',sha(bytes))),bytes);
  }
  const after=JSON.parse(fs.readFileSync(f.file));
  assert.equal(after.workPages.length,1);assert.equal(after.workPages[0].id,final.pageId);
  assert.deepEqual({...after,workPages:undefined},{...settings,workPages:undefined});
  assert.equal(git('branch','--list','--format=%(refname:short)','feat/writer'),'feat/writer');
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
  assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(archive));
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
  return {f,git,host,settings,final,archive,planHash,originals,sha,sourceFile,source};
}
test('archive writer reaches one native Page under its original foreground owner and leaves unresolved finalization guarded',
  {skip:process.platform!=='linux'},async t=>{
  await completedWriterFixture(t);
});
test('public recovery finalizes a registered continuation under the current owner without replaying Git',
  {skip:process.platform!=='linux'},async t=>{
  const {f,host,final,archive,planHash,git}=await completedWriterFixture(t);
  const plan=JSON.parse(fs.readFileSync(path.join(archive,'plan')));
  const q={...plan.sel,reviewHash:plan.reviewHash,planHash};
  const before=git('worktree','list','--porcelain');
  await host.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve,install)=>{
    const owner={lease,pages,reserve,install,installationDirectory:f.directory};
    const run=decision=>host.archivePageHistoryCommand('recover-page-archive',f.vault,decision,owner);
    await assert.rejects(run({...q,selectedRunIds:q.selectedRunIds.slice(1)}));
    assert.ok(fs.existsSync(f.marker));
    const recovered=await run(q);
    assert.equal(recovered.pageId,final.pageId);assert.equal(recovered.created,true);
    assert.deepEqual(await run(q),recovered);
    lease.assertOwned();host.assertNoPageHistoryRotation(f.runtime);
    assert.equal(git('worktree','list','--porcelain'),before);
  });
});
test('built recovery CLI finalizes and repeats the registered Page in the same Git',
  {skip:process.platform!=='linux'},async t=>{
  const {f,archive,planHash,final,git}=await completedWriterFixture(t);
  const plan=JSON.parse(fs.readFileSync(path.join(archive,'plan')));
  const file=path.join(f.vault,'decision.json'),before=git('worktree','list','--porcelain');
  fs.writeFileSync(file,JSON.stringify({...plan.sel,reviewHash:plan.reviewHash,planHash}));
  const recover=()=>JSON.parse(require('node:child_process').execFileSync(process.execPath,[
    path.resolve(__dirname,'../autooc-cli.cjs'),'recover-page-archive','--vault',f.vault,'--request',file],{encoding:'utf8'}));
  const first=recover();assert.equal(first.pageId,final.pageId);assert.equal(first.status,'finalized');
  assert.deepEqual(recover(),first);assert.equal(git('worktree','list','--porcelain'),before);
});
test('archive return finalizes the actual writer on a new owner and observes without borrowing a later live lease',
  {skip:process.platform!=='linux'},async t=>{
  const {f,git,host,final,archive,planHash,originals,sha,sourceFile,source}=await completedWriterFixture(t);
  const target=path.join(f.runtime,'page-requests',sha(final.requestId)+'.json');
  const native=fs.readFileSync(target),beforeGit=git('worktree','list','--porcelain');
  const seen=await load('page-history-archive-inspection.ts').inspectPageHistoryArchive(f.vault,'original');
  assert.equal(seen.stage,'registration-observed');assert.equal(seen.effectsVerified,false);
  const sealed=await host.sealArchiveReturn(f.vault,'original',planHash);
  assert.deepEqual(await host.sealArchiveReturn(f.vault,'original',planHash),sealed);
  assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(archive));
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
  const completed=await host.finishArchiveReturn(f.vault,'original',sealed.sealHash);
  assert.equal(completed.status,'finalized');assert.equal(completed.replay,false);
  const done=path.join(f.directory,'completed-page-history-'+sha('original'));
  assert.deepEqual(fs.readFileSync(path.join(done,'retained-rotation')),fs.readFileSync(path.join(done,'queued')));
  const lease=load('execution-lease.ts').acquireExecutionLease(f.runtime);
  try{
    const owner=fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json'));
    const replay=await host.finishArchiveReturn(f.vault,'original',sealed.sealHash);
    assert.equal(replay.replay,true);lease.assertOwned();
    assert.deepEqual(fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json')),owner);
    assert.doesNotThrow(()=>host.assertNoPageHistoryRotation(f.runtime));
    const inspection=await load('page-history-archive-inspection.ts').inspectPageHistoryArchive(f.vault,'original');
    assert.equal(inspection.stage,'finalized');assert.equal(inspection.effectsVerified,false);
    fs.mkdirSync(path.join(f.directory,'page-history-archive-independent'));
    assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
  }finally{lease.release();}
  assert.deepEqual(fs.readFileSync(target),native);
  assert.deepEqual(fs.readFileSync(sourceFile),source);
  assert.equal(git('worktree','list','--porcelain'),beforeGit);
  for(const [,bytes] of originals)assert.deepEqual(fs.readFileSync(path.join(done,'bytes',sha(bytes))),bytes);
});
test('archive return refuses damaged completed evidence before an ordinary producer can use separation',
  {skip:process.platform!=='linux'},async t=>{
  const {f,host,planHash,originals,sha}=await completedWriterFixture(t);
  const sealed=await host.sealArchiveReturn(f.vault,'original',planHash);
  await host.finishArchiveReturn(f.vault,'original',sealed.sealHash);
  const done=path.join(f.directory,'completed-page-history-'+sha('original'));
  const evidence=path.join(done,'bytes',sha(originals[0][1]));
  fs.writeFileSync(evidence,'damaged');
  const before=f.snapshot();
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
  const inspection=await load('page-history-archive-inspection.ts').inspectPageHistoryArchive(f.vault,'original');
  assert.equal(inspection.status,'inspection-required');assert.deepEqual(f.snapshot(),before);
});
for(const name of ['completed-page-history-untrusted','completed-page-history-'+'a'.repeat(64)])
test(`unverified completed archive name ${name} never grants ordinary admission`,t=>{
  const f=fixture(t),before=f.snapshot();
  fs.mkdirSync(path.join(f.directory,name));
  assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
  assert.deepEqual(f.snapshot().filter(([n])=>!n.endsWith(name)),before);
});
for(const fault of ['catalog','requirement','native','git-lock','second-claim','operational','wrong-plan'])
test(`archive return refuses ${fault} without moving either claim`,
  {skip:process.platform!=='linux'},async t=>{
  const {f,git,host,planHash,final,sha,archive}=await completedWriterFixture(t);
  if(fault==='catalog'){
    const config=JSON.parse(fs.readFileSync(f.file));config.tasks.push({id:'late'});fs.writeFileSync(f.file,JSON.stringify(config));
  }
  if(fault==='requirement')fs.writeFileSync(path.join(final.directory,'.autooc/requirement.md'),'changed');
  if(fault==='native'){
    const target=path.join(f.runtime,'page-requests',sha(final.requestId)+'.json');
    const r=JSON.parse(fs.readFileSync(target));r.registered=false;fs.writeFileSync(target,JSON.stringify(r));
  }
  if(fault==='git-lock')git('worktree','lock',final.directory);
  if(fault==='second-claim')fs.mkdirSync(path.join(f.directory,'page-history-archive-independent'));
  if(fault==='operational')fs.writeFileSync(path.join(f.runtime,'unexpected.json'),'{}');
  const before=f.snapshot();
  await assert.rejects(host.sealArchiveReturn(f.vault,'original',fault==='wrong-plan'?'0'.repeat(64):planHash));
  assert.deepEqual(f.snapshot(),before);assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(archive));
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
});
for(const cut of ['marker','sibling'])
test(`archive return resumes after synthetic process death following the ${cut} rename without replay`,
  {skip:process.platform!=='linux'},async t=>{
  const {f,host,planHash,final,sha,git}=await completedWriterFixture(t);
  const sealed=await host.sealArchiveReturn(f.vault,'original',planHash);
  const cli=path.resolve(__dirname,'../autooc-cli.cjs');
  const target=path.join(f.runtime,'page-requests',sha(final.requestId)+'.json');
  const native=fs.readFileSync(target),beforeGit=git('worktree','list','--porcelain');
  const child=require('node:child_process').spawnSync(process.execPath,['-e',`
    const fs=require('node:fs'),rename=fs.renameSync;
    fs.renameSync=function(from,to){
      const result=rename.apply(this,arguments);
      if(${JSON.stringify(cut)}==='marker'?String(from).endsWith('/page-history-rotation'):String(to).includes('/completed-page-history-'))
        process.kill(process.pid,'SIGKILL');
      return result;
    };
    process.argv=['node',process.argv[1],'finalize-page-archive','--vault',process.argv[2],'--request-id','original','--seal-sha256',process.argv[3]];
    require(process.argv[1]);
  `,cli,f.vault,sealed.sealHash],{encoding:'utf8',timeout:15000});
  assert.ifError(child.error);assert.equal(child.signal,'SIGKILL',JSON.stringify(child));
  const deadOwner=JSON.parse(fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json')));
  const deadLease=fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json'));
  if(cut==='marker')assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
  else assert.doesNotThrow(()=>host.assertNoPageHistoryRotation(f.runtime));
  assert.deepEqual(fs.readFileSync(target),native);
  // Official recovery retains the dead owner evidence; no lock is deleted by the test.
  const recovered=load('execution-lease.ts').recoverExecutionLease(f.runtime,deadOwner.token);
  assert.equal(recovered.executionsResumed,false);
  assert.deepEqual(fs.readFileSync(path.join(f.runtime,'abandoned-lease-'+deadOwner.token,'owner.json')),deadLease);
  const result=await host.finishArchiveReturn(f.vault,'original',sealed.sealHash);
  assert.equal(result.status,'finalized');
  assert.equal((await host.finishArchiveReturn(f.vault,'original',sealed.sealHash)).replay,true);
  assert.deepEqual(fs.readFileSync(target),native);assert.equal(git('worktree','list','--porcelain'),beforeGit);
});
test('archive native handoff adopts under observation then flushes once after releasing the catalog transaction without releasing ownership',async t=>{
  const {f,git,host,settings}=scopedGitFixture(t);
  const source=fs.readFileSync(path.join(f.runtime,f.sourceFile));
  let final,retained;
  await host.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve,install)=>{
    const observation=reserve();let dispatch;
    try{
      const queued=host.queuedPageReceipt(f.queued.request,lease.token,[],f.queued.pageId);
      fs.writeFileSync(path.join(f.archive,'queued'),JSON.stringify(queued));
      fs.copyFileSync(path.join(f.runtime,'execution.lock/owner.json'),path.join(f.archive,'owner'));
      fs.writeFileSync(f.marker,JSON.stringify(queued));
      const owner={lease,pages,install,installationDirectory:f.directory,reserve};
      await host.catalogTransaction(f.file,async()=>{
        await pages.acceptArchiveReservation('original',queued.request,queued.pageId,f.sha(fs.readFileSync(f.marker)),observation.assertCurrent);
        dispatch=await host.prepareArchivePageContinuation(f.vault,owner,'original',f.planHash(),f.plan.reviewHash,observation.assertCurrent);
        retained=dispatch.permit;
        assert.equal(fs.existsSync(path.join(f.vault,'.autooc/worktrees',queued.pageId)),false);
        observation.assertCurrent();lease.assertOwned();
        await assert.rejects(pages.submit(queued.request),barrier);
      });
      observation.release();
      const ownerBytes=fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json'));
      final=await dispatch.flush();
      assert.equal(final.status,'created');assert.equal(final.created,true);
      assert.deepEqual(fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json')),ownerBytes);
      const before=f.snapshot();
      assert.deepEqual(await dispatch.flush(),final,'same handle must observe its result, never dispatch twice');
      assert.deepEqual(f.snapshot(),before);
      lease.assertOwned();
    }finally{observation.release();dispatch?.release();}
    assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime,retained),/Scoped continuation/);
  });
  assert.equal(final.pageId,f.queued.pageId);
  const after=JSON.parse(fs.readFileSync(f.file));
  assert.equal(after.workPages.length,1);
  assert.deepEqual({...after,workPages:undefined},{...settings,workPages:undefined});
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
  assert.equal(git('branch','--list','--format=%(refname:short)','feat/synthetic'),'feat/synthetic');
  assert.deepEqual(fs.readFileSync(path.join(f.runtime,f.sourceFile)),source);
  assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(f.archive));
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
});
for(const failure of ['installer','adoption','revoked-before-flush','second-barrier','observation-still-held'])
test(`archive native handoff preserves claims and refuses effects on ${failure}`,async t=>{
  const {f,git,host}=scopedGitFixture(t);
  let retained,dispatch;
  await host.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve,install)=>{
    const observation=reserve();
    try{
      const queued=host.queuedPageReceipt(f.queued.request,lease.token,[],f.queued.pageId);
      fs.writeFileSync(path.join(f.archive,'queued'),JSON.stringify(queued));
      fs.copyFileSync(path.join(f.runtime,'execution.lock/owner.json'),path.join(f.archive,'owner'));
      fs.writeFileSync(f.marker,JSON.stringify(queued));
      await pages.acceptArchiveReservation('original',queued.request,queued.pageId,f.sha(fs.readFileSync(f.marker)),observation.assertCurrent);
      const owner={lease,pages,reserve,install:permit=>{
        retained=permit;
        if(failure==='installer')throw new Error('injected installer failure');
        install(permit);
      }};
      if(failure==='adoption')pages.adoptAccepted=async()=>{throw new Error('injected adoption failure');};
      const prepare=()=>host.prepareArchivePageContinuation(f.vault,owner,'original',f.planHash(),f.plan.reviewHash,observation.assertCurrent);
      if(['installer','adoption'].includes(failure)){
        const before=f.snapshot();
        await assert.rejects(prepare(),/injected/);
        assert.deepEqual(f.snapshot(),before);
        assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime,retained),/Scoped continuation/);
      }else{
        dispatch=await prepare();
        if(failure==='observation-still-held'){
          const before=f.snapshot();
          await assert.rejects(dispatch.flush(),/Release archive observation/);
          assert.deepEqual(f.snapshot(),before);
        }else{
          observation.release();
          if(failure==='revoked-before-flush')dispatch.release();
          if(failure==='second-barrier')fs.mkdirSync(path.join(f.directory,'page-history-archive-independent'));
          await assert.rejects(dispatch.flush(),failure==='second-barrier'?barrier:/Scoped continuation/);
        }
      }
      lease.assertOwned();
    }finally{observation.release();dispatch?.release();}
  });
  assert.equal(git('branch','--list','--format=%(refname:short)','feat/synthetic'),'');
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,1);
  assert.equal(fs.existsSync(path.join(f.vault,'.gitignore')),false);
  assert.equal(JSON.parse(fs.readFileSync(f.file)).workPages?.length||0,0);
  assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(f.archive));
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
});
test('scoped archive continuation prepares and registers once on the same foreground owner with both persistent claims retained',async t=>{
  const {f,git,host,settings}=scopedGitFixture(t);
  const sourceBytes=fs.readFileSync(path.join(f.runtime,f.sourceFile));
  let final,retained;
  await host.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve,install)=>{
    const observation=reserve();
    let grant;
    try{
      const queued=host.queuedPageReceipt(f.queued.request,lease.token,[],f.queued.pageId);
      fs.writeFileSync(path.join(f.archive,'queued'),JSON.stringify(queued));
      fs.copyFileSync(path.join(f.runtime,'execution.lock/owner.json'),path.join(f.archive,'owner'));
      fs.writeFileSync(f.marker,JSON.stringify(queued));
      await pages.acceptArchiveReservation('original',queued.request,queued.pageId,f.sha(fs.readFileSync(f.marker)),observation.assertCurrent);
      assert.equal((await f.inspect()).stage,'reservation-observed');
      grant=await host.acquireArchivePagePermit(f.vault,lease,'original',f.planHash(),f.plan.reviewHash,observation.assertCurrent);
      install(grant.permit);retained=grant.permit;
      assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
      await assert.rejects(pages.submit(queued.request),barrier);
      await pages.adoptAccepted(queued.request,queued.pageId,observation.assertCurrent);
      observation.release();
      await pages.flush();
      final=host.inspectPageCreation(f.runtime,queued.request.requestId);
      assert.equal(final.status,'created');assert.equal(final.created,true);
      assert.doesNotThrow(()=>host.assertNoPageHistoryRotation(f.runtime,grant.permit),
        'the exact authorized catalog append remains valid through final native receipt publication');
      const before=f.snapshot();
      await assert.rejects(pages.adoptAccepted(queued.request,queued.pageId,()=>{}));
      assert.deepEqual(f.snapshot(),before,'repeat adoption never requeues final work');
      lease.assertOwned();
    }finally{observation.release();grant?.release();}
    assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime,retained),/Scoped continuation/);
  });
  assert.equal(final.pageId,f.queued.pageId);
  const after=JSON.parse(fs.readFileSync(f.file)),page=after.workPages[0];
  assert.equal(after.workPages.length,1);assert.equal(page.id,f.queued.pageId);
  assert.deepEqual({...after,workPages:undefined},{...settings,workPages:undefined});
  assert.equal(git('branch','--list','--format=%(refname:short)','feat/synthetic'),'feat/synthetic');
  assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,2);
  assert.deepEqual(fs.readFileSync(path.join(f.runtime,f.sourceFile)),sourceBytes);
  assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(f.archive));
  assert.throws(()=>host.assertNoPageHistoryRotation(f.runtime),barrier);
});
for(const hazard of ['a second pending archive','reviewed catalog drift'])
for(const boundary of ['git','requirement'])test(`scoped archive continuation refuses ${hazard} at the real ${boundary} effect boundary`,async t=>{
  const {f,git,host}=scopedGitFixture(t);let catalog=fs.readFileSync(f.file);
  let retainedLease;
  const operation=()=>host.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve,install)=>{
    retainedLease=lease;
    const observation=reserve();let grant;
    try{
      const queued=host.queuedPageReceipt(f.queued.request,lease.token,[],f.queued.pageId);
      fs.writeFileSync(path.join(f.archive,'queued'),JSON.stringify(queued));
      fs.copyFileSync(path.join(f.runtime,'execution.lock/owner.json'),path.join(f.archive,'owner'));
      fs.writeFileSync(f.marker,JSON.stringify(queued));
      await pages.acceptArchiveReservation('original',queued.request,queued.pageId,f.sha(fs.readFileSync(f.marker)),observation.assertCurrent);
      grant=await host.acquireArchivePagePermit(f.vault,lease,'original',f.planHash(),f.plan.reviewHash,observation.assertCurrent);
      install(grant.permit);await pages.adoptAccepted(queued.request,queued.pageId,observation.assertCurrent);
      observation.release();
      await pages.flush();
    }finally{observation.release();grant?.release();}
  });
  const native=()=>host.inspectPageCreation(f.runtime,f.queued.requestId);
  try{
    await duringGitProbe(args=>boundary==='git'?
      args.includes('--verify')&&native().status==='preparing':
      args.includes('--show-toplevel')&&native().status==='environment',
    ()=>{
      if(hazard==='a second pending archive')fs.mkdirSync(path.join(f.directory,'page-history-archive-independent'));
      else{
        const changed=JSON.parse(catalog);changed.workflows[0].steps[0].code='output="new unreviewed code";';
        catalog=Buffer.from(JSON.stringify(changed));fs.writeFileSync(f.file,catalog);
      }
    },
    ()=>assert.rejects(operation(),hazard==='a second pending archive'?barrier:/Scoped continuation/));
    retainedLease.assertOwned();
    assert.deepEqual(fs.readFileSync(f.file),catalog);
    assert.equal(native().created,false);
    const created=git('branch','--list','--format=%(refname:short)','feat/synthetic');
    assert.equal(created,boundary==='git'?'':'feat/synthetic');
    assert.equal(git('worktree','list','--porcelain').match(/^worktree /gm).length,boundary==='git'?1:2);
    assert.equal(fs.existsSync(path.join(f.vault,'.autooc/worktrees',f.queued.pageId,'.autooc/requirement.md')),false);
    assert.ok(fs.existsSync(f.marker));assert.ok(fs.existsSync(f.archive));
  }finally{if(retainedLease&&fs.existsSync(path.join(f.runtime,'execution.lock')))retainedLease.release();}
});
test('foreground archive owner retains one lease and observation through native acceptance without a mailbox or dispatch',async t=>{
  const f=archiveFixture(t),standalone=load('standalone-pages.ts');
  f.mark();f.retire();f.release();
  const source=fs.readFileSync(path.join(f.runtime,f.sourceFile)),catalog=fs.readFileSync(f.file);
  let retainedPages,expired;
  const result=await standalone.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve)=>{
    retainedPages=pages;
    const observation=reserve();expired=observation.assertCurrent;
    try{
      const owner=fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json'));
      // This fixture was created before the foreground owner existed.
      // Construct its marker once under that actual owner, never as recovery.
      const queued=load('page-creation.ts').queuedPageReceipt(f.queued.request,lease.token,[],f.queued.pageId);
      fs.writeFileSync(f.marker,JSON.stringify(queued));
      const ack=await pages.acceptArchiveReservation('original',queued.request,queued.pageId,f.sha(fs.readFileSync(f.marker)),observation.assertCurrent);
      lease.assertOwned();observation.assertCurrent();
      assert.deepEqual(fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json')),owner);
      assert.equal(ack.status,'queued');assert.equal(ack.created,false);
      await assert.rejects(pages.submit({...queued.request,requestId:'competitor'}),barrier);
      assert.throws(reserve,/observation/);
      assert.equal(fs.readdirSync(f.runtime).some(n=>n.startsWith('cli-')),false);
      return ack;
    }finally{observation.release();}
  });
  assert.equal(result.created,false);
  assert.equal(fs.existsSync(path.join(f.runtime,'execution.lock')),false);
  assert.throws(expired);
  await assert.rejects(retainedPages.submit(f.queued.request));
  assert.deepEqual(fs.readFileSync(path.join(f.runtime,f.sourceFile)),source);
  assert.deepEqual(fs.readFileSync(f.file),catalog);
  assert.ok(fs.existsSync(f.marker));
});
test('foreground archive owner releases its observation and lease on failure without draining queued work',async t=>{
  const f=fixture(t,false),standalone=load('standalone-pages.ts');
  const before=fs.readFileSync(f.file);
  let expired;
  await assert.rejects(standalone.withStandaloneArchiveOwner(f.vault,async(lease,pages,reserve)=>{
    const observation=reserve();expired=observation.assertCurrent;
    try{
      lease.assertOwned();
      assert.throws(reserve,/observation/);
      const queued=await pages.submit({requestId:'retained-queued',name:'Retained',mode:'folder',directory:f.vault});
      assert.equal(queued.status,'queued');assert.equal(queued.created,false);
      throw new Error('synthetic archive failure');
    }finally{observation.release();}
  }),/synthetic archive failure/);
  assert.throws(expired);
  assert.equal(fs.existsSync(path.join(f.runtime,'execution.lock')),false);
  assert.deepEqual(fs.readFileSync(f.file),before);
  assert.equal(fs.readdirSync(f.runtime).some(n=>n.startsWith('cli-')),false);
  const receipt=load('page-creation.ts').inspectPageCreation(f.runtime,'retained-queued');
  assert.equal(receipt.status,'queued');assert.equal(receipt.created,false);
});
test('foreground archive owner retains its lease when native receipt drain is unconfirmed',async t=>{
  const f=fixture(t,false),standalone=load('standalone-pages.ts');
  let retainedLease;
  await assert.rejects(standalone.withStandaloneArchiveOwner(f.vault,async(lease,pages)=>{
    retainedLease=lease;
    pages.drain=async()=>{throw new Error('unconfirmed native receipt publication');};
  }),/unconfirmed native receipt publication/);
  try{
    assert.ok(retainedLease);
    retainedLease.assertOwned();
    assert.ok(fs.existsSync(path.join(f.runtime,'execution.lock/owner.json')));
  }finally{if(fs.existsSync(path.join(f.runtime,'execution.lock')))retainedLease?.release();}
});
test('native archive reservation publishes only the exact queued receipt while both barriers stay closed',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();
  const h=reservationService(t,f),before=f.snapshot();
  const result=await h.accept();
  assert.equal(result.status,'queued');assert.equal(result.created,false);
  assert.equal(result.requestId,f.queued.requestId);assert.equal(result.pageId,f.queued.pageId);
  const target=path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(target)),JSON.parse(JSON.stringify(f.queued)));
  assert.deepEqual(f.snapshot().filter(([name])=>name!==path.relative(f.vault,target)),before);
  const accepted=f.snapshot();
  await h.accept();assert.deepEqual(f.snapshot(),accepted);
  await assert.rejects(h.service.submit({...f.queued.request,requestId:'unrelated'}),barrier);
  await assert.rejects(h.service.submit(f.queued.request),barrier);
  h.idle();await h.service.flush();
  assert.equal(h.effects(),0);assert.deepEqual(f.snapshot(),accepted);
});
test('native archive reservation rejects stale ownership, live runs and nonexclusive hosts without effects',async t=>{
  for(const mode of ['idle','live','changed-owner','closed']){
    const f=archiveFixture(t);f.mark();f.retire();
    const h=reservationService(t,f,mode==='live'?{activeRuns:()=>['active']}:{});let current=()=>{};
    if(mode==='idle')h.idle();
    if(mode==='changed-owner')current=()=>{throw new Error('owner observation expired');};
    if(mode==='closed')h.service.close();
    const before=f.snapshot();
    await assert.rejects(h.accept(current));
    assert.deepEqual(f.snapshot(),before);assert.equal(h.effects(),0);
  }
});
test('native archive reservation rejects modified parameters and effect-bearing markers without effects',async t=>{
  for(const change of [
    r=>{r.stage='preparing';},r=>{r.registered=false;},r=>{r.waitForRuns=['11111111-1111-4111-8111-111111111111'];},
    r=>{r.createdAt='invalid';},r=>{r.owner='22222222-2222-4222-8222-222222222222';},
    r=>{r.request.name='changed';r.requestHash=load('page-creation.ts').queuedPageReceipt(r.request,r.owner,[]).requestHash;},
  ]){
    const f=archiveFixture(t);f.mark();f.retire();const r=JSON.parse(fs.readFileSync(f.marker));change(r);
    fs.writeFileSync(f.marker,JSON.stringify(r));const before=f.snapshot(),h=reservationService(t,f);
    await assert.rejects(h.accept());assert.deepEqual(f.snapshot(),before);
  }
});
test('archive inspection recognizes an exact native reservation under the retained marker without granting dispatch',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();
  const target=path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json');
  fs.writeFileSync(target,JSON.stringify(f.queued));const before=f.snapshot(),result=await f.inspect();
  assert.equal(result.status,'observed');assert.equal(result.stage,'reservation-observed');
  assert.equal(result.continuation.status,'queued');assert.equal(result.continuation.recordedCreated,false);
  assert.equal(result.effectsVerified,false);assert.equal(result.authorizesCreation,false);assert.equal(result.recoveryAvailable,false);
  assert.deepEqual(f.snapshot(),before);
});
test('native archive reservation refuses any existing nonidentical receipt and retains partial-effect evidence',async t=>{
  for(const stage of ['queued','preparing','environment','created','needs-review']){
    const f=archiveFixture(t);f.mark();f.retire();
    const target=path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json');
    const existing={...f.queued,stage};
    if(stage==='queued')existing.owner='22222222-2222-4222-8222-222222222222';
    fs.writeFileSync(target,JSON.stringify(existing));
    const h=reservationService(t,f),before=f.snapshot();
    await assert.rejects(h.accept(),/conflicts/);assert.deepEqual(f.snapshot(),before);
    const result=await f.inspect();assert.equal(result.status,'inspection-required');
  }
});
test('native archive reservation revalidates source and marker after async file flush before publication',async t=>{
  for(const selected of ['marker','source']){
    const f=archiveFixture(t);f.mark();f.retire();const h=reservationService(t,f);
    const target=path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json'),open=fs.promises.open;
    let injected=false;
    fs.promises.open=async function(file,...args){
      const handle=await open.call(this,file,...args);
      if(String(file).startsWith(target+'.')&&String(file).endsWith('.tmp')){
        const sync=handle.sync.bind(handle);
        handle.sync=async()=>{await sync();injected=true;fs.appendFileSync(selected==='marker'?f.marker:path.join(f.runtime,f.sourceFile),' ');};
      }
      return handle;
    };
    try{await assert.rejects(h.accept(),/changed/);}finally{fs.promises.open=open;}
    assert.equal(injected,true);assert.equal(fs.existsSync(target),false);
    assert.equal(fs.readdirSync(path.dirname(target)).some(n=>n.endsWith('.tmp')),false);
    assert.equal(h.effects(),0);assert.ok(fs.existsSync(f.marker));
    assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
  }
});
test('native archive reservation retains an accepted receipt when postpublication owner proof is lost',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();const h=reservationService(t,f);
  const target=path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json');
  await assert.rejects(h.accept(()=>{if(fs.existsSync(target))throw new Error('owner observation expired');}),/expired/);
  const before=f.snapshot(),result=await f.inspect();
  assert.equal(result.stage,'reservation-observed');assert.equal(result.continuation.recordedCreated,false);
  h.idle();await h.service.flush();assert.equal(h.effects(),0);assert.deepEqual(f.snapshot(),before);
  await assert.rejects(h.service.submit(f.queued.request),barrier);
});
test('native archive reservation rejects hardlinked marker and conflicting concurrent parameters',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();const h=reservationService(t,f);
  const link=path.join(f.vault,'marker-alias');fs.linkSync(f.marker,link);const before=f.snapshot();
  await assert.rejects(h.accept(),/Unsafe/);assert.deepEqual(f.snapshot(),before);fs.unlinkSync(link);
  const args=['original',f.queued.request,f.queued.pageId,f.sha(fs.readFileSync(f.marker)),()=>{}];
  const results=await Promise.allSettled([
    h.service.acceptArchiveReservation(...args),
    h.service.acceptArchiveReservation(args[0],{...args[1],name:'conflict'},...args.slice(2)),
    h.service.acceptArchiveReservation(...args),
  ]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','fulfilled']);
  assert.deepEqual(results[0].value,results[2].value);assert.equal(h.effects(),0);
});
test('native archive reservation refuses other retained queued work and unsafe source evidence',async t=>{
  for(const mode of ['queued','source-link','source-intent','source-missing','inventory-limit']){
    const f=archiveFixture(t);f.mark();f.retire();const h=reservationService(t,f);
    if(mode==='queued'){
      const other=load('page-creation.ts').queuedPageReceipt({...f.queued.request,requestId:'other'},f.lease.token,[]);
      fs.writeFileSync(path.join(f.runtime,'page-requests',f.sha('other')+'.json'),JSON.stringify(other));
    }
    if(mode==='source-link')fs.linkSync(path.join(f.runtime,f.sourceFile),path.join(f.vault,'source-alias'));
    if(mode==='source-intent'){
      const source=JSON.parse(fs.readFileSync(path.join(f.runtime,f.sourceFile)));
      source.preparedEnvironment={kind:'worktree',directory:f.vault,repository:f.vault,branch:'feat/synthetic',baseCommit:'a'.repeat(40)};
      fs.writeFileSync(path.join(f.runtime,f.sourceFile),JSON.stringify(source));
    }
    if(mode==='source-missing')fs.unlinkSync(path.join(f.runtime,f.sourceFile));
    if(mode==='inventory-limit')for(let i=0;i<512;i++)fs.writeFileSync(path.join(f.runtime,'page-requests','unknown-'+i),'');
    const before=f.snapshot();await assert.rejects(h.accept());assert.deepEqual(f.snapshot(),before);assert.equal(h.effects(),0);
  }
});
test('native archive reservation retains the actual lease and coordinator observation without transferring authority',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();
  const coordinator=load('execution-coordinator.ts').executionCoordinator(f.lease);
  const observation=coordinator.reserveHistoryObservation(),h=reservationService(t,f);
  try{
    await h.accept(observation.assertCurrent);f.lease.assertOwned();observation.assertCurrent();
    assert.throws(()=>coordinator.reserveHistoryObservation(),/observation/);
    observation.release();const before=f.snapshot();
    await assert.rejects(h.accept(observation.assertCurrent));assert.deepEqual(f.snapshot(),before);
    assert.equal(h.effects(),0);
    assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
  }finally{observation.release();}
});
test('native archive reservation survives synthetic owner process death without opening admission or replaying work',async t=>{
  const f=archiveFixture(t),runtime=process.env.AUTOOC_TEST_RUNTIME||path.resolve(__dirname,'../autooc-runtime.cjs');
  f.retire();
  const sourceBefore=fs.readFileSync(path.join(f.runtime,f.sourceFile)),catalogBefore=fs.readFileSync(f.file);
  const copiesBefore=fs.readdirSync(path.join(f.archive,'bytes')).sort().map(n=>[n,f.sha(fs.readFileSync(path.join(f.archive,'bytes',n)))]);
  const script=path.join(f.vault,'native-acceptance-child.cjs');
  fs.writeFileSync(script,`
    const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),api=require(process.argv[2]);
    const [root,archive]=process.argv.slice(3),sha=b=>createHash('sha256').update(b).digest('hex');
    (async()=>{
      const lease=api.acquireExecutionLease(root),queued=JSON.parse(fs.readFileSync(path.join(archive,'queued')));
      // Construct this separate synthetic owner's fixture before acceptance.
      // This is not application/recovery of another owner's transaction.
      queued.owner=lease.token;
      fs.writeFileSync(path.join(archive,'queued'),JSON.stringify(queued));
      fs.copyFileSync(path.join(root,'execution.lock/owner.json'),path.join(archive,'owner'));
      const marker=path.join(root,'page-history-rotation');fs.writeFileSync(marker,JSON.stringify(queued));
      const observation=api.executionCoordinator(lease).reserveHistoryObservation();
      const pages=api.createPageCreationService({lease,location:{runtimeDirectory:root},busy:()=>true,
        assertOpen:()=>lease.assertOwned(),activeRuns:()=>[],
        reserve(){throw Error('must not dispatch');},catalog:async()=>{throw Error('must not publish catalog');},
        register:async()=>{throw Error('must not register');},launch:async()=>{throw Error('must not launch');}});
      const ack=await pages.acceptArchiveReservation('original',queued.request,queued.pageId,sha(fs.readFileSync(marker)),observation.assertCurrent);
      if(ack.status!=='queued'||ack.created)throw Error('unexpected acceptance');
      process.kill(process.pid,'SIGKILL');
    })().catch(error=>{console.error(error);process.exitCode=1;});
  `);
  f.release();
  const child=require('node:child_process').spawnSync(process.execPath,[script,runtime,f.runtime,f.archive],{timeout:10000,encoding:'utf8',windowsHide:true});
  assert.ifError(child.error);assert.ok(child.signal==='SIGKILL'||child.status!==0,JSON.stringify(child));
  assert.equal(child.stderr,'');
  const owner=JSON.parse(fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json')));
  assert.equal(owner.pid,child.pid);
  const before=f.snapshot(),result=await f.inspect();
  assert.equal(result.stage,'reservation-observed');assert.equal(result.continuation.recordedCreated,false);
  assert.deepEqual(fs.readFileSync(path.join(f.runtime,f.sourceFile)),sourceBefore);assert.deepEqual(fs.readFileSync(f.file),catalogBefore);
  assert.deepEqual(fs.readdirSync(path.join(f.archive,'bytes')).sort().map(n=>[n,f.sha(fs.readFileSync(path.join(f.archive,'bytes',n)))]),copiesBefore);
  await assert.rejects(load('installed-workflow-host.ts').runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:s=>s}),barrier);
  assert.deepEqual(f.snapshot(),before);
});
test('archive inspection refuses native acceptance before all retirement and after changed reservation data',async t=>{
  for(const mode of ['unretired','changed','effect']){
    const f=archiveFixture(t);f.mark();if(mode!=='unretired')f.retire();
    const native={...f.queued};if(mode==='changed')native.createdAt=new Date(0).toISOString();
    if(mode==='effect')native.preparedEnvironment={kind:'worktree',directory:f.vault,repository:f.vault,branch:'feat/synthetic',baseCommit:'a'.repeat(40)};
    fs.writeFileSync(path.join(f.runtime,'page-requests',f.sha(f.queued.requestId)+'.json'),JSON.stringify(native));
    const before=f.snapshot(),result=await f.inspect();
    assert.equal(result.status,'inspection-required');assert.deepEqual(f.snapshot(),before);
  }
});
function archiveFixture(t){
  const f=fixture(t),{createHash}=require('node:crypto'),sha=b=>createHash('sha256').update(b).digest('hex');
  const requestId='original',sourceFile='page-requests/'+sha(requestId)+'.json';
  const request={requestId,name:'PRIVATE_NAME',requirementId:'REQ-SYNTH',requirementText:'PRIVATE_REQUIREMENT',
    mode:'create',repository:f.vault,branch:'feat/synthetic',base:'main'};
  const make=load('page-creation.ts').queuedPageReceipt,source=make(request,f.lease.token,[]);
  source.stage='blocked';source.errorCode='PAGE_HISTORY_IDENTITY_UNPROVEN';
  fs.mkdirSync(path.join(f.runtime,'page-requests'));
  fs.writeFileSync(path.join(f.runtime,sourceFile),JSON.stringify(source));
  const run='11111111-1111-4111-8111-111111111111',name=run+'.json';
  const bytes=Buffer.from(JSON.stringify({schemaVersion:1,runId:run,workflowId:'PRIVATE_WORKFLOW',
    definitionHash:'a'.repeat(64),revision:0,createdAt:new Date().toISOString(),phase:'completed',nextStepId:null,steps:[]}));
  fs.writeFileSync(path.join(f.runtime,name),bytes);
  const reviewHash='a'.repeat(64),successor='continue-'+sha(requestId),stablePage='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const queued=make({...request,requestId:successor},f.lease.token,[],stablePage);
  const identity=p=>{const s=fs.statSync(p,{bigint:true});return [p,String(s.dev),String(s.ino)];};
  const rows=[[name,sha(bytes)],[sourceFile,sha(fs.readFileSync(path.join(f.runtime,sourceFile)))]];
  const plan={v:1,sel:{requestId,selectedRunIds:[run]},reviewHash,
    locIdentity:[f.vault,f.directory,f.runtime].map(identity),catalog:sha(fs.readFileSync(f.file)),git:'b'.repeat(64),
    rows,dirs:['page-requests'],retire:[name],sourceFile,successor,stablePage};
  const archive=path.join(f.directory,'page-history-archive-'+sha(requestId));
  fs.mkdirSync(archive);fs.mkdirSync(path.join(archive,'bytes'));
  for(const [n,h] of rows)fs.copyFileSync(path.join(f.runtime,n),path.join(archive,'bytes',h));
  const savePlan=()=>fs.writeFileSync(path.join(archive,'plan'),JSON.stringify(plan));
  savePlan();fs.writeFileSync(path.join(archive,'queued'),JSON.stringify(queued));
  fs.copyFileSync(path.join(f.runtime,'execution.lock/owner.json'),path.join(archive,'owner'));
  const planHash=()=>sha(JSON.stringify(plan));
  const mark=()=>fs.writeFileSync(f.marker,JSON.stringify(queued));
  const retire=()=>{fs.writeFileSync(path.join(archive,'step-0'),sha(JSON.stringify([planHash(),0,name,rows[0][1]])));
    fs.unlinkSync(path.join(f.runtime,name));};
  const inspect=()=>load('page-history-archive-inspection.ts').inspectPageHistoryArchive(f.vault,requestId);
  return {...f,archive,plan,queued,sourceFile,name,sha,planHash,savePlan,mark,retire,inspect};
}
test('archive inspection is available under persistent admission without acquiring or changing ownership',async t=>{
  const f=archiveFixture(t),before=f.snapshot(),result=await f.inspect();
  assert.equal(result.status,'observed');assert.equal(result.stage,'prepared');
  assert.equal(result.archiveIntegrity,'verified');assert.equal(result.planHash,f.planHash());
  assert.equal(result.authorizesCreation,false);assert.equal(result.recoveryAvailable,false);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|execution.lock|[A-Z]:[\\/]/);
  assert.deepEqual(f.snapshot(),before);
  assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
});
test('archive inspection distinguishes durable removal intent from completed retirement without replay',async t=>{
  const f=archiveFixture(t);f.mark();
  assert.equal((await f.inspect()).stage,'retiring');
  f.retire();const before=f.snapshot(),result=await f.inspect();
  assert.equal(result.stage,'retired');assert.equal(result.retiredFiles,1);
  assert.equal(result.continuation,undefined);assert.deepEqual(f.snapshot(),before);
});
for(const fault of ['copy','source','unmarked-removal','unsafe-path','duplicate-row','wrong-location','barrier','owner','unknown-file','unexpected-copy']){
  test(`archive inspection fails closed and redacts ${fault}`,async t=>{
    const f=archiveFixture(t);f.mark();
    if(fault==='copy')fs.writeFileSync(path.join(f.archive,'bytes',f.plan.rows[0][1]),'PRIVATE_COPY');
    if(fault==='source')fs.writeFileSync(path.join(f.runtime,f.sourceFile),'PRIVATE_SOURCE');
    if(fault==='unmarked-removal')fs.unlinkSync(path.join(f.runtime,f.name));
    if(fault==='unsafe-path'){f.plan.rows[0][0]='../PRIVATE_ESCAPE';f.savePlan();}
    if(fault==='duplicate-row'){f.plan.rows.push(f.plan.rows[0]);f.savePlan();}
    if(fault==='wrong-location'){f.plan.locIdentity[0][2]='0';f.savePlan();}
    if(fault==='barrier')fs.writeFileSync(f.marker,'PRIVATE_BARRIER');
    if(fault==='owner')fs.writeFileSync(path.join(f.archive,'owner'),'PRIVATE_OWNER');
    if(fault==='unknown-file')fs.writeFileSync(path.join(f.archive,'PRIVATE_EXTRA'),'secret');
    if(fault==='unexpected-copy')fs.writeFileSync(path.join(f.archive,'bytes','c'.repeat(64)),'secret');
    const before=f.snapshot(),result=await f.inspect();
    assert.equal(result.status,'inspection-required');assert.equal(result.archiveIntegrity,'unverified');
    assert.equal(result.authorizesCreation,false);assert.equal(result.recoveryAvailable,false);
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_|SyntaxError|ENOENT|[A-Z]:[\\/]/);
    assert.deepEqual(f.snapshot(),before);
  });
}
test('archive inspection never treats a native continuation receipt as verified Git or registration success',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();
  const target=path.join(f.runtime,'page-requests',f.sha(f.plan.successor)+'.json');
  fs.renameSync(f.marker,target);const before=f.snapshot(),result=await f.inspect();
  assert.equal(result.stage,'continuation-observed');
  assert.deepEqual(result.continuation,{requestId:f.plan.successor,pageId:f.plan.stablePage,status:'queued',recordedCreated:false});
  assert.equal(result.effectsVerified,false);assert.deepEqual(f.snapshot(),before);
});
test('archive inspection rejects a corrupt native continuation instead of replaying it',async t=>{
  const f=archiveFixture(t);f.mark();f.retire();
  const target=path.join(f.runtime,'page-requests',f.sha(f.plan.successor)+'.json');
  fs.renameSync(f.marker,target);
  const native=JSON.parse(fs.readFileSync(target));native.pageId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  fs.writeFileSync(target,JSON.stringify(native));const before=f.snapshot();
  assert.equal((await f.inspect()).status,'inspection-required');assert.deepEqual(f.snapshot(),before);
});
test('archive inspection leaves partial preparation and a missing-marker retirement closed',async t=>{
  const f=archiveFixture(t);fs.unlinkSync(path.join(f.archive,'queued'));
  const partial=f.snapshot();
  assert.equal((await f.inspect()).status,'inspection-required');assert.deepEqual(f.snapshot(),partial);
  fs.writeFileSync(path.join(f.archive,'queued'),JSON.stringify(f.queued));f.mark();f.retire();fs.unlinkSync(f.marker);
  const retired=f.snapshot();
  assert.equal((await f.inspect()).status,'inspection-required');assert.deepEqual(f.snapshot(),retired);
  assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
});
test('archive inspection rejects hardlinked bytes and linked transaction directories without following them',async t=>{
  const f=archiveFixture(t),bytes=path.join(f.archive,'bytes',f.plan.rows[0][1]),link=path.join(f.vault,'alias');
  fs.linkSync(bytes,link);assert.equal((await f.inspect()).status,'inspection-required');
  fs.unlinkSync(link);
  const renamed=f.archive+'-held';fs.renameSync(f.archive,renamed);fs.symlinkSync(renamed,f.archive,'junction');
  const before=f.snapshot();assert.equal((await f.inspect()).status,'inspection-required');assert.deepEqual(f.snapshot(),before);
});
test('archive inspection rejects a same-size archived-byte edit during asynchronous observation',async t=>{
  const f=archiveFixture(t),open=fs.promises.open;let injected=false;
  fs.promises.open=async function(file,...args){
    const handle=await open.call(this,file,...args);
    if(String(file)===path.join(f.archive,'owner')&&!injected){
      injected=true;const archived=path.join(f.archive,'bytes',f.plan.rows[0][1]),bytes=fs.readFileSync(archived);
      bytes[0]^=1;fs.writeFileSync(archived,bytes);
    }
    return handle;
  };
  try{assert.equal((await f.inspect()).status,'inspection-required');}
  finally{fs.promises.open=open;}
  assert.equal(injected,true);
});
test('archive inspection preserves a real dead owner and never recovers its lease',async t=>{
  const f=archiveFixture(t);f.release();
  const script=`
    const fs=require('node:fs'),path=require('node:path');
    const {acquireExecutionLease}=require(process.argv[1]);
    const runtime=process.argv[2],archive=process.argv[3],lease=acquireExecutionLease(runtime);
    const queued=JSON.parse(fs.readFileSync(path.join(archive,'queued')));
    queued.owner=lease.token;
    fs.writeFileSync(path.join(archive,'queued'),JSON.stringify(queued));
    fs.copyFileSync(path.join(runtime,'execution.lock/owner.json'),path.join(archive,'owner'));
    fs.writeFileSync(path.join(runtime,'page-history-rotation'),JSON.stringify(queued));
    process.kill(process.pid,'SIGKILL');
  `;
  const child=require('node:child_process').spawnSync(process.execPath,['-e',script,path.resolve(__dirname,'../autooc-runtime.cjs'),
    f.runtime,f.archive],{encoding:'utf8',timeout:15000,windowsHide:true});
  assert.ifError(child.error);assert.notEqual(child.status,0);assert.equal(child.stderr,'');
  const before=f.snapshot(),owner=load('execution-lease.ts').readExecutionLeaseOwner(f.runtime);
  assert.throws(()=>process.kill(owner.pid,0));
  assert.equal((await f.inspect()).stage,'retiring');assert.deepEqual(f.snapshot(),before);
  assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
});
test('built public archive inspection and runtime agree without mailbox or ownership effects',async t=>{
  const f=archiveFixture(t),before=f.snapshot(),cli=path.resolve(__dirname,'../autooc-cli.cjs');
  const advertised=JSON.parse(require('node:child_process').execFileSync(process.execPath,[cli,'version'],{encoding:'utf8'}));
  assert.ok(advertised.capabilities.includes('inspect-page-archive'));
  const run=()=>require('node:child_process').spawnSync(process.execPath,[cli,'inspect-page-archive',
    '--vault',f.vault,'--request-id','original'],{encoding:'utf8',timeout:15000,windowsHide:true});
  const first=run();assert.ifError(first.error);assert.equal(first.status,0,first.stderr);
  assert.deepEqual(JSON.parse(first.stdout),JSON.parse(JSON.stringify({version:require('../manifest.json').version,...await f.inspect()})));
  assert.deepEqual(await require('../autooc-runtime.cjs').inspectPageHistoryArchive(f.vault,'original'),await f.inspect());
  assert.deepEqual(f.snapshot(),before);
  f.mark();f.retire();
  const runtime=require('../autooc-runtime.cjs'),observation=runtime.executionCoordinator(f.lease).reserveHistoryObservation();
  const pages=runtime.createPageCreationService({lease:f.lease,location:{runtimeDirectory:f.runtime},busy:()=>true,
    assertOpen:()=>f.lease.assertOwned(),activeRuns:()=>[],
    reserve(){throw Error('must not dispatch');},catalog:async()=>{throw Error('must not publish catalog');},
    register:async()=>{throw Error('must not register');},launch:async()=>{throw Error('must not launch');}});
  try{await pages.acceptArchiveReservation('original',f.queued.request,f.queued.pageId,f.sha(fs.readFileSync(f.marker)),observation.assertCurrent);}
  finally{pages.close();observation.release();}
  const accepted=f.snapshot(),native=run();assert.equal(native.status,0,native.stderr);
  assert.equal(JSON.parse(native.stdout).stage,'reservation-observed');
  assert.deepEqual(JSON.parse(native.stdout),JSON.parse(JSON.stringify({version:require('../manifest.json').version,...await f.inspect()})));
  assert.match(require('node:child_process').execFileSync(process.execPath,[cli,'help'],{encoding:'utf8'}),/reservation-observed/);
  assert.deepEqual(f.snapshot(),accepted);
  fs.writeFileSync(path.join(f.archive,'plan'),'PRIVATE_MALFORMED');
  const corrupt=f.snapshot(),second=run();assert.equal(second.status,2,second.stderr);
  assert.equal(JSON.parse(second.stdout).status,'inspection-required');assert.doesNotMatch(second.stdout,/PRIVATE_|SyntaxError/);
  assert.equal(second.stderr,'');assert.deepEqual(f.snapshot(),corrupt);
});
test('archive inspection absence and invalid selection never create runtime or lease evidence',async t=>{
  const f=fixture(t,false),inspect=load('page-history-archive-inspection.ts').inspectPageHistoryArchive,before=f.snapshot();
  assert.equal((await inspect(f.vault,'missing')).status,'no-archive');
  await assert.rejects(inspect(f.vault,'../PRIVATE_ESCAPE'),/Invalid archive inspection request ID/);
  assert.deepEqual(f.snapshot(),before);
  f.block();const blocked=f.snapshot();
  assert.equal((await inspect(f.vault,'missing')).status,'inspection-required');assert.deepEqual(f.snapshot(),blocked);
});
test('archive inspection bounds archive entries, plan rows and evidence bytes before trusting content',async t=>{
  const f=archiveFixture(t),validPlan=JSON.stringify(f.plan);
  f.plan.rows=Array.from({length:513},()=>f.plan.rows[0]);f.savePlan();
  assert.equal((await f.inspect()).status,'inspection-required');
  fs.writeFileSync(path.join(f.archive,'plan'),validPlan);
  const archived=path.join(f.archive,'bytes',f.plan.rows[0][1]),original=fs.readFileSync(archived);
  fs.writeFileSync(archived,Buffer.alloc(16*1024*1024+1));
  assert.equal((await f.inspect()).status,'inspection-required');fs.writeFileSync(archived,original);
  for(let i=0;i<521;i++)fs.writeFileSync(path.join(f.archive,'unknown-'+i),'');
  const before=f.snapshot();
  assert.equal((await f.inspect()).status,'inspection-required');assert.deepEqual(f.snapshot(),before);
});
test('archive decision parse errors do not disclose request contents',t=>{
  const f=fixture(t),file=path.join(f.vault,'decision.json');
  fs.writeFileSync(file,'{"PRIVATE_ARCHIVE_SECRET": broken}');
  assert.throws(()=>load('page-history-archive.ts').readArchiveDecision(file),error=>{
    assert.equal(error.message,'Invalid archive decision JSON');
    assert.doesNotMatch(error.message,/PRIVATE_ARCHIVE_SECRET/);return true;
  });
});
for(const action of ['apply-page-archive','recover-page-archive']){
  test(`incomplete ${action} refuses before lease, archive or source effects`,async t=>{
    const f=fixture(t,false),before=f.snapshot();
    const decision={requestId:'original',selectedRunIds:['old-run'],reviewHash:'a'.repeat(64),planHash:'b'.repeat(64)};
    await assert.rejects(load('page-history-archive.ts').archivePageHistoryCommand(action,f.vault,decision),
      error=>error.code==='PAGE_HISTORY_ARCHIVE_UNAVAILABLE' &&
        /scoped continuation and restart recovery/.test(error.message));
    assert.deepEqual(f.snapshot(),before);
  });
  test(`built public ${action} returns a fixed unavailable diagnostic without effects`,t=>{
    const f=fixture(t,false),decision=path.join(f.vault,'decision.json');
    fs.writeFileSync(decision,JSON.stringify({requestId:'original',selectedRunIds:['old-run'],
      reviewHash:'a'.repeat(64),planHash:'b'.repeat(64)}));
    const before=f.snapshot(),result=require('node:child_process').spawnSync(process.execPath,[
      path.resolve(__dirname,'../autooc-cli.cjs'),action,'--vault',f.vault,'--request',decision
    ],{encoding:'utf8',timeout:15000,windowsHide:true});
    assert.ifError(result.error);assert.equal(result.status,1);
    const diagnostic=JSON.parse(result.stderr);
    assert.equal(diagnostic.errorCode,'PAGE_HISTORY_ARCHIVE_UNAVAILABLE');
    assert.match(diagnostic.error,/scoped continuation and restart recovery/);
    assert.deepEqual(f.snapshot(),before);
  });
}
for(const shape of ['empty-preparation','committed-looking','corrupt','dangling-alias']){
  test(`retained archive ${shape} keeps ordinary admission closed without a runtime marker`,async t=>{
    const f=fixture(t),archive=path.join(f.directory,'page-history-archive-'+'a'.repeat(64));
    if(shape==='dangling-alias'){
      const target=path.join(f.vault,'archive-target');fs.mkdirSync(target);
      fs.symlinkSync(target,archive,'junction');fs.rmdirSync(target);
    }else{
      fs.mkdirSync(archive);
      if(shape!=='empty-preparation')fs.writeFileSync(path.join(archive,'plan'),
        shape==='corrupt'?'PRIVATE_CORRUPT':JSON.stringify({stage:'committed',unknownEffectsPreserved:true}));
    }
    assert.equal(fs.existsSync(f.marker),false);
    const before=f.snapshot();
    assert.throws(()=>load('page-history-barrier.ts').assertNoPageHistoryRotation(f.runtime),barrier);
    await assert.rejects(load('installed-workflow-host.ts').runInstalledWorkflow({
      vault:f.vault,workflowId:'w',lease:f.lease,redact:s=>s}),barrier);
    assert.throws(()=>load('package-maintenance.ts').assertPackageMaintenanceSafe(f.directory),barrier);
    const catalog=await new (load('settings-writer.ts').SettingsWriter)().loadAsync(f.file);
    assert.equal(catalog.workflows[0].id,'w');
    assert.deepEqual(f.snapshot(),before);
  });
}
test('rotation barrier rejects every existing transaction shape without interpreting authority',t=>{
  const f=fixture(t),{assertNoPageHistoryRotation:check}=load('page-history-barrier.ts');
  check(f.runtime);check(path.join(f.vault,'new-runtime'));
  for(const contents of [undefined,'{',JSON.stringify({stage:'committed',owner:f.lease.token}),JSON.stringify({stage:'committed',owner:'wrong-owner',archivedRunIds:[]})]){
    if(contents===undefined)f.block();else fs.writeFileSync(f.marker,contents);
    const before=f.snapshot();
    assert.throws(()=>check(f.runtime),barrier);
    assert.deepEqual(f.snapshot(),before);
    if(contents===undefined)fs.rmdirSync(f.marker);else fs.unlinkSync(f.marker);
  }
  const target=path.join(f.vault,'target');fs.mkdirSync(target);
  fs.symlinkSync(target,f.marker,'junction');
  assert.throws(()=>check(f.runtime),barrier);
  fs.rmdirSync(target);
  assert.throws(()=>check(f.runtime),barrier); // Dangling links are not absence.
});
test('rotation barrier excludes new, resumed and reconciled installed producers before any write',async t=>{
  const f=fixture(t),{runInstalledWorkflow}=load('installed-workflow-host.ts');
  f.block();const before=f.snapshot();
  for(const extra of [{},{resumeRunId:'old-run'},{resumeRunId:'old-run',reconcile:'stop'},{pageId:'page-1'}]){
    await assert.rejects(runInstalledWorkflow({vault:f.vault,workflowId:'w',lease:f.lease,redact:s=>s,...extra}),barrier);
    assert.deepEqual(f.snapshot(),before);
  }
});
test('standalone public producers refuse before lease or mailbox creation',async t=>{
  const f=fixture(t,false),{createStandalonePage,runStandaloneWorkflowWithPages}=load('standalone-pages.ts');
  f.block();const before=f.snapshot();
  await assert.rejects(createStandalonePage(f.vault,{requestId:'new',name:'Synthetic',mode:'folder',directory:f.vault}),barrier);
  assert.deepEqual(f.snapshot(),before);
  await assert.rejects(runStandaloneWorkflowWithPages({vault:f.vault,workflowId:'w',redact:s=>s}),barrier);
  assert.deepEqual(f.snapshot(),before);
});
test('rotation barrier stops a previously admitted execution without releasing its reservation',t=>{
  const f=fixture(t),{executionCoordinator,executionAdmissionDiagnostic}=load('execution-coordinator.ts'),{prepareWorkflowDefinition}=load('workflow-definition.ts');
  const definition=prepareWorkflowDefinition({id:'w',steps:[{id:'s',stepKind:'code',code:'output="effect";'}]},[],{});
  const coordinator=executionCoordinator(f.lease),admission=coordinator.admit(definition,f.vault);
  f.block();const before=f.snapshot();
  assert.throws(()=>admission.assertOwned(f.lease,definition),barrier);
  assert.throws(()=>coordinator.admit(definition,f.vault),error=>{
    assert.match(error.message,barrier);
    assert.equal(executionAdmissionDiagnostic(error),error.message);
    assert.equal(error.code,'PAGE_HISTORY_ROTATION_PENDING');return true;
  });
  assert.deepEqual(f.snapshot(),before);
  // Read-only owner observations still see, rather than prune, the reservation.
  assert.throws(()=>coordinator.reserveHistoryObservation(),/reservation/);
});
test('rotation barrier blocks journal creation, reopening and mutation but permits read-only checkpoints',async t=>{
  const f=fixture(t),{ExecutionJournal,readExecutionCheckpoint}=load('execution-journal.ts');
  const hash='a'.repeat(64),journal=await ExecutionJournal.create(f.lease,'w',hash,'s');
  const state=journal.snapshot();f.block();const before=f.snapshot();
  await assert.rejects(ExecutionJournal.create(f.lease,'new',hash,'s'),barrier);
  assert.throws(()=>ExecutionJournal.open(f.lease,state.runId,hash),barrier);
  await assert.rejects(journal.begin('s'),barrier);
  await assert.rejects(journal.abandon(0,'Synthetic decision',true),barrier);
  assert.deepEqual(readExecutionCheckpoint(f.runtime,state.runId),state);
  assert.deepEqual(f.snapshot(),before);
});
test('rotation barrier blocks catalog saves at entry and after asynchronous preparation',async t=>{
  const f=fixture(t),{SettingsWriter}=load('settings-writer.ts');
  const writer=new SettingsWriter(),catalog=await writer.loadAsync(f.file);
  f.block();const before=f.snapshot();
  await assert.rejects(writer.save(f.file,()=>({...catalog,changed:true})),barrier);
  assert.deepEqual(f.snapshot(),before);
  fs.rmdirSync(f.marker);
  const fresh=new SettingsWriter();await fresh.loadAsync(f.file);
  const original=fs.readFileSync(f.file);
  await assert.rejects(fresh.save(f.file,()=>{f.block();return {...catalog,changed:true};}),barrier);
  assert.deepEqual(fs.readFileSync(f.file),original);
  assert.ok(fs.existsSync(f.marker));
});
test('rotation barrier blocks strict idle, Page admission and cleanup without hiding history',async t=>{
  const f=fixture(t),idle=load('execution-idle.ts'),cleanup=load('execution-history-cleanup.ts');
  f.block();const before=f.snapshot();
  assert.throws(()=>idle.assertIdleJournals(f.runtime),barrier);
  assert.throws(()=>idle.assertPageCreationIdle(f.runtime,{},{}),barrier);
  await assert.rejects(cleanup.deleteExecutionHistory({vault:f.vault,mode:'manual',lease:f.lease}),barrier);
  assert.deepEqual(f.snapshot(),before);
  // Strictly read-only catalog loading is not subject to the mutation barrier.
  const catalog=await new (load('settings-writer.ts').SettingsWriter)().loadAsync(f.file);
  assert.equal(catalog.workflows[0].id,'w');
});
test('rotation barrier blocks native Page queue writes while preserving receipt inspection',async t=>{
  const f=fixture(t),{createPageCreationService,inspectPageCreation}=load('page-creation.ts');
  const service=createPageCreationService({lease:f.lease,location:{runtimeDirectory:f.runtime},
    assertOpen(){},activeRuns:()=>[]});
  const request={requestId:'source',name:'Synthetic',mode:'folder',directory:f.vault};
  const original=await service.submit(request);
  f.block();const before=f.snapshot();
  await assert.rejects(service.submit({...request,requestId:'new'}),barrier);
  assert.deepEqual(inspectPageCreation(f.runtime,'source'),original);
  assert.deepEqual(f.snapshot(),before);
  service.close();
});
test('rotation barrier blocks package maintenance before update or backup writes',t=>{
  const f=fixture(t),{assertPackageMaintenanceSafe}=load('package-maintenance.ts');
  f.block();const before=f.snapshot();
  assert.throws(()=>assertPackageMaintenanceSafe(f.directory),barrier);
  assert.deepEqual(f.snapshot(),before);
});
test('rotation barrier blocks actual release installation without publishing a backup or update intent',t=>{
  const f=fixture(t),{installRelease,RELEASE_FILES,RELEASE_DESCRIPTOR}=load('release-update.ts');
  const root=path.resolve(__dirname,'..'),version=require('../manifest.json').version;
  const files=Object.fromEntries([...RELEASE_FILES,RELEASE_DESCRIPTOR].map(name=>[name,fs.readFileSync(path.join(root,name))]));
  f.block();const before=f.snapshot();
  assert.throws(()=>installRelease({directory:f.directory,version,files,lease:f.lease}),barrier);
  assert.deepEqual(f.snapshot(),before);
});
test('rotation barrier published during journal flush prevents final checkpoint publication',async t=>{
  const f=fixture(t),{ExecutionJournal}=load('execution-journal.ts'),open=fs.promises.open;
  const before=fs.readdirSync(f.runtime).sort();let injected=false;
  fs.promises.open=async function(file,...args){
    const handle=await open.call(this,file,...args);
    if(path.dirname(String(file))===f.runtime && String(file).endsWith('.tmp')){
      const sync=handle.sync.bind(handle);
      handle.sync=async()=>{await sync();if(!injected){injected=true;f.block();}};
    }
    return handle;
  };
  try{await assert.rejects(ExecutionJournal.create(f.lease,'w','a'.repeat(64),'s'),barrier);}
  finally{fs.promises.open=open;}
  assert.equal(injected,true);
  assert.deepEqual(fs.readdirSync(f.runtime).filter(name=>name!=='page-history-rotation').sort(),before);
});
test('rotation barrier published during Page definition flush prevents frozen-definition publication',async t=>{
  const f=fixture(t),{runPageWorkflow}=load('page-workflow.ts'),open=fs.promises.open;
  const config=JSON.parse(fs.readFileSync(f.file));
  config.workPages=[{id:'page-1',name:'Synthetic',objective:'',kind:'folder',directory:f.vault,workflowIds:['w'],taskIds:[]}];
  fs.writeFileSync(f.file,JSON.stringify(config));
  const before=fs.readFileSync(f.file),definitions=path.join(f.runtime,'page-definitions');let injected=false;
  fs.promises.open=async function(file,...args){
    const handle=await open.call(this,file,...args);
    if(path.dirname(String(file))===definitions && String(file).endsWith('.tmp')){
      const sync=handle.sync.bind(handle);
      handle.sync=async()=>{await sync();if(!injected){injected=true;f.block();}};
    }
    return handle;
  };
  try{await assert.rejects(runPageWorkflow({vault:f.vault,pageId:'page-1',workflowId:'w',lease:f.lease,redact:s=>s}),barrier);}
  finally{fs.promises.open=open;}
  assert.equal(injected,true);
  assert.deepEqual(fs.readdirSync(definitions),[]);
  assert.deepEqual(fs.readFileSync(f.file),before);
});
test('loaded startup rechecks a rotation published during asynchronous package validation',async t=>{
  const f=fixture(t),Plugin=load('main.ts').default,p=new Plugin();
  const before=f.snapshot();let loads=0,proofs=0;
  p.selectedExecutionLocation=()=>({vault:f.vault,installationDirectory:f.directory,runtimeDirectory:f.runtime,configurationFile:f.file});
  p.registerWindowCloseGuard=()=>{};p.reservePluginExecution=()=>{};
  p.completeInstalledRelease=async()=>{f.block();return async()=>{};};
  p.loadSettings=async()=>{loads++;throw new Error('must stop before loading writable owner settings');};
  p.recordObservationProof=async()=>{proofs++;};
  p.waitForExecutionOwner=()=>false;p.registerRecoveryInterface=()=>{};
  await p.onload();
  assert.equal(loads,0);assert.equal(proofs,0);assert.match(p.startupError,barrier);
  fs.rmdirSync(f.marker);assert.deepEqual(f.snapshot(),before);
});
test('rotation barrier blocks retained stop publication without changing the original checkpoint',async t=>{
  const f=fixture(t),{ExecutionJournal}=load('execution-journal.ts'),{requestWorkflowStop}=load('workflow-stop.ts');
  const journal=await ExecutionJournal.create(f.lease,'w','a'.repeat(64),'s'),runId=journal.snapshot().runId;
  f.block();const before=f.snapshot();
  await assert.rejects(requestWorkflowStop(f.runtime,runId),barrier);
  assert.deepEqual(f.snapshot(),before);
});
test('synthetic process death retains the barrier and owner; a new producer cannot infer clearance',async t=>{
  const f=fixture(t,false),file=path.join(f.vault,'synthetic-child.cjs');
  const source=`
    import fs from "node:fs";
    import path from "node:path";
    import {acquireExecutionLease} from "./execution-lease";
    const runtime=process.argv[2],lease=acquireExecutionLease(runtime);
    fs.mkdirSync(path.join(runtime,"page-history-rotation"));
    process.kill(process.pid,"SIGKILL");
    fs.writeFileSync(path.join(runtime,"must-not-reach"),"unsafe");
  `;
  fs.writeFileSync(file,require('esbuild').buildSync({stdin:{contents:source,resolveDir:path.resolve(__dirname,'..'),loader:'ts'},
    bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text);
  const child=require('node:child_process').spawnSync(process.execPath,[file,f.runtime],{timeout:10000,encoding:'utf8',windowsHide:true});
  assert.ifError(child.error);
  assert.ok(child.signal==='SIGKILL' || child.status!==0,JSON.stringify(child));
  assert.ok(fs.statSync(f.marker).isDirectory());
  const owner=JSON.parse(fs.readFileSync(path.join(f.runtime,'execution.lock/owner.json')));
  assert.equal(owner.pid,child.pid);
  const before=f.snapshot();
  await assert.rejects(load('installed-workflow-host.ts').runInstalledWorkflow({vault:f.vault,workflowId:'w',redact:s=>s}),barrier);
  assert.deepEqual(f.snapshot(),before);
  assert.equal(fs.existsSync(path.join(f.runtime,'must-not-reach')),false);
});
test('loaded startup refuses rotation before recovery, lease or scheduler effects; legacy producers also refuse',async t=>{
  const f=fixture(t),Plugin=load('main.ts').default,p=new Plugin();
  f.block();const before=f.snapshot();let reservations=0;
  p.selectedExecutionLocation=()=>({vault:f.vault,installationDirectory:f.directory,runtimeDirectory:f.runtime,configurationFile:f.file});
  p.registerWindowCloseGuard=()=>{};
  p.reservePluginExecution=()=>{reservations++;throw new Error('must not reach lease acquisition');};
  p.waitForExecutionOwner=()=>false;p.registerRecoveryInterface=()=>{};
  await p.onload();
  assert.equal(reservations,0);assert.match(p.startupError,barrier);assert.equal(p.lifecycleStopped,true);
  p.lifecycleStopped=false;p.pagePreparation=false;
  assert.throws(()=>p.beginExecutionEffects(),barrier);
  assert.deepEqual(f.snapshot(),before);
});
test('legacy unit location fixture retains the real barrier and restores production resolution for real installations',t=>{
  const f=fixture(t),Plugin=load('main.ts').default,p=new Plugin();
  const unit=require('./helpers/unit-execution-location.cjs')(p);
  fs.mkdirSync(path.join(unit.runtimeDirectory,'page-history-rotation'),{recursive:true});
  t.after(()=>{assert.match(path.basename(unit.installationDirectory),/^autooc-unit-installation-/);fs.rmSync(unit.installationDirectory,{recursive:true});});
  assert.throws(()=>p.beginExecutionEffects(),barrier);
  p.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'}};p.manifest={id:'auto-oc'};
  assert.equal(p.selectedExecutionLocation().runtimeDirectory,f.runtime);
  f.block();assert.throws(()=>p.beginExecutionEffects(),barrier);
});
