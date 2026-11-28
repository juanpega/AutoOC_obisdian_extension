// Baseline: node --test qa/independent-pages.test.cjs
// Candidate: set AUTOOC_QA_EXPECT=independent before running the same command.
const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), p=require('node:path'), os=require('node:os'), vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const runtime=require('../autooc-runtime.cjs'),cli=require.resolve('../autooc-cli.cjs');
const candidate=process.env.AUTOOC_QA_EXPECT==='independent';
function fixture(t){
  const vault=fs.realpathSync.native(fs.mkdtempSync(p.join(os.tmpdir(),'qa-independent-')));t.after(()=>fs.rmSync(vault,{recursive:true,force:true}));
  const repo=p.join(vault,'project'),install=p.join(vault,'.obsidian/plugins/auto-oc'),journals=p.join(install,'runtime'),file=p.join(install,'data.json');
  fs.mkdirSync(repo);fs.mkdirSync(journals,{recursive:true});
  const git=(...args)=>{const r=spawnSync('git',args,{cwd:repo,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:15000});if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
  git('init','-b','main');fs.writeFileSync(p.join(repo,'.gitignore'),'/.autooc/worktrees/\n');git('add','.gitignore');git('-c','user.name=QA','-c','user.email=qa@example.invalid','commit','-m','synthetic');
  const config={tasks:[],workflows:[{id:'qa',name:'QA',steps:[{id:'noop',stepKind:'code',code:'output="ok";'}]}],worktreesEnabled:true,workPages:[]};
  const write=()=>fs.writeFileSync(file,JSON.stringify(config));write();
  const old={id:'old',kind:'folder',name:'Old',objective:'',directory:p.join(vault,'old'),taskIds:[],workflowIds:['qa']};
  const request=(extra={})=>{
    const input=p.join(vault,'input.json');fs.writeFileSync(input,JSON.stringify({requestId:'new',name:'Independent',mode:'create',repository:repo,branch:'feat/independent',base:'main',...extra}));
    const r=spawnSync(process.execPath,[cli,'create-page','--vault',vault,'--request',input],{cwd:vault,windowsHide:true,stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:30000});if(r.error)throw r.error;
    const receipt=runtime.inspectPageCreation(journals,'new');assert(receipt);t.diagnostic(JSON.stringify({cliExit:r.status,status:receipt.status,errorCode:receipt.errorCode,diagnosticPage:receipt.diagnostic?.pageId}));
    return receipt;
  };
  return {vault,repo,install,journals,file,git,old,config,write,request};
}
async function archived(f,{journal,missing}){
  fs.mkdirSync(f.old.directory);f.config.workPages=[f.old];f.write();
  // Use the Page's own journal writer to checkpoint an unobserved result.
  // Do not launch an engine, child task, or SDLC workflow to generate test data.
  const ts=require('typescript'),Module=require('node:module'),cache=new Map();
  function load(name){if(cache.has(name))return cache.get(name).exports;
    const file=p.resolve(__dirname,'../'+name+'.ts'),mod=new Module(file,module);cache.set(name,mod);mod.filename=file;mod.paths=Module._nodeModulePaths(p.dirname(file));
    const req=mod.require.bind(mod);mod.require=n=>n.startsWith('./')?load(n.slice(2)):req(n);
    mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,file);return mod.exports;}
  const lease=load('execution-lease').acquireExecutionLease(f.journals);let recorded;
  try{const j=await load('execution-journal').ExecutionJournal.create(lease,'@page:old:workflow:qa','a'.repeat(64),'noop');await j.begin('noop');recorded=j.snapshot();}finally{lease.release();}
  const jp=p.join(f.journals,recorded.runId+'.json'),snapshot=fs.readFileSync(jp);assert(recorded.steps.some(s=>s.status==='in_flight'));
  const settings=JSON.parse(fs.readFileSync(f.file)),row={pageId:'old',sourceId:'qa',task:false,runId:recorded.runId,workflowId:recorded.workflowId,name:'QA',phase:recorded.phase,revision:recorded.revision,createdAt:recorded.createdAt,uncertain:true};
  settings.pageRuns=[row];settings.workPages[0].archived=true;fs.writeFileSync(f.file,JSON.stringify(settings));
  if(!journal)fs.unlinkSync(jp);
  if(missing)fs.rmdirSync(f.old.directory);
  return {row,old:settings.workPages[0],jp,snapshot,settings};
}
function plugin(f){
  const module={exports:{}},obs=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
  vm.runInNewContext(fs.readFileSync(require.resolve('../main.js'),'utf8'),{module,exports:module.exports,require:n=>n==='obsidian'?obs:require(n),console,Buffer,process,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
  const host=new module.exports.default();host.manifest={id:'auto-oc'};host.app={vault:{adapter:{basePath:f.vault},configDir:'.obsidian'},workspace:{getLeavesOfType:()=>[]}};return host;
}
for(const [label,journal,missing] of [['missing-folder',false,true],['journal-only',true,false],['both',true,true]])test('CLI independent: '+label,async t=>{
  const f=fixture(t),a=await archived(f,{journal,missing}),before=f.git('worktree','list','--porcelain'),r=f.request();
  if(candidate){assert.equal(r.status,'created');assert.equal(f.git('worktree','list','--porcelain').match(/^worktree /gm).length,2);assert.equal(r.branch,'feat/independent');}
  else {assert.equal(r.status,'blocked');assert.equal(r.created,false);assert.equal(r.errorCode,journal?'PAGE_OPERATION_FAILED':'PAGE_DIRECTORY_UNAVAILABLE');if(!journal)assert.deepEqual(r.diagnostic,{pageId:'old',directory:f.old.directory});assert.equal(f.git('worktree','list','--porcelain'),before);assert.equal(f.git('branch','--list','feat/independent'),'');}
  const config=JSON.parse(fs.readFileSync(f.file));assert.deepEqual(config.workPages.find(x=>x.id==='old'),a.old);assert.deepEqual(config.pageRuns,[a.row]);if(journal)assert.deepEqual(fs.readFileSync(a.jp),a.snapshot);assert.equal(fs.existsSync(f.old.directory),!missing);
});
test('UI host: reserve independent worktree while unrelated archived journal is uncertain',async t=>{
  const f=fixture(t),a=await archived(f,{journal:true,missing:true}),host=plugin(f);host.reservePluginExecution();
  try{await host.loadSettings();const scope={creating:true,repository:f.repo,directory:p.join(f.repo,'.autooc/worktrees/new')};if(candidate)host.reservePagePreparation(scope)();else assert.throws(()=>host.reservePagePreparation(scope),/Unfinished execution or uncertain effect requires reconciliation/);assert.deepEqual(fs.readFileSync(a.jp),a.snapshot);}
  finally{host.releasePluginExecution(false);}
});
test('negative: same physical folder stays reserved by its Page',t=>{
  const f=fixture(t);fs.mkdirSync(f.old.directory);f.config.workPages=[f.old];f.write();const bytes=fs.readFileSync(f.file),r=f.request({mode:'folder',directory:f.old.directory,repository:undefined,base:undefined,branch:undefined});assert.equal(r.created,false);assert.equal(r.errorCode,'PAGE_DIRECTORY_IN_USE');assert.deepEqual(r.diagnostic,{pageId:'old',directory:f.old.directory});assert.deepEqual(fs.readFileSync(f.file),bytes);
});
