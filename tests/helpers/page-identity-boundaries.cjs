const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const child=require('node:child_process');
const root=path.resolve(__dirname,'../..'),foreign='C:\\synthetic\\project\\.autooc\\worktrees\\archived-windows';
// A native Ubuntu runner can supply source-compiled modules without installing tooling there.
const compiled=process.env.AUTOOC_IDENTITY_COMPILED;
function sourceModule(file,stubs,extra=''){
  const text=compiled?fs.readFileSync(path.join(compiled,file+'.cjs'),'utf8'):
    require('esbuild').transformSync(fs.readFileSync(path.join(root,file),'utf8')+extra,{loader:'ts',format:'cjs'}).code,m={exports:{}};
  new Function('require','module','exports',text)(n=>stubs[n]||(n.startsWith('./')?{}:require(n)),m,m.exports);
  return m.exports;
}
module.exports=async function identityBoundaries({native=false,only}={}){
  const temporary=native?fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-identity-'))):undefined;
  const previous=process.cwd(),traces=[],notices=[],results=[];
  let duringGit=()=>{};
  const page={id:'identity',name:'Synthetic',objective:'',directory:native?path.join(temporary,'worktree'):'/synthetic/worktree',
    kind:'worktree',repository:native?path.join(temporary,'repository'):'/synthetic/repository',branch:'feat/native',
    workflowIds:['w'],taskIds:[],archived:true};
  const git=(cwd,...args)=>child.execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true}).trim();
  const history={pageId:page.id,sourceId:'w',task:false,runId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    workflowId:'@page:identity:workflow:w',name:'Prior',phase:'failed',revision:1,uncertain:false,createdAt:'2026-11-29T00:00:00Z'};
  const isForeign=p=>typeof p==='string'&&/^[a-z]:/i.test(p);
  try{
    if(native){
      assert.notEqual(process.platform,'win32','native mode is POSIX only');
      fs.mkdirSync(page.repository);
      git(page.repository,'init');git(page.repository,'config','user.email','synthetic@example.invalid');
      git(page.repository,'config','user.name','Synthetic');
      fs.writeFileSync(path.join(page.repository,'seed.txt'),'synthetic');
      git(page.repository,'add','seed.txt');git(page.repository,'commit','-m','synthetic');
      git(page.repository,'worktree','add','-b',page.branch,page.directory);
      fs.mkdirSync(path.join(page.directory,'page-definitions'));
      process.chdir(temporary);
      fs.mkdirSync(foreign);fs.writeFileSync(path.join(foreign,'sentinel.txt'),'preserved');
    }
    const realpath=p=>{
      traces.push(['realpath',p]);
      if(isForeign(p))throw Error('Foreign realpath intercepted');
      return native?fs.realpathSync(p):p;
    };
    realpath.native=realpath;
    const filesystem={...fs,realpathSync:realpath};
    for(const method of ['statSync','lstatSync','existsSync']){
      filesystem[method]=(p,...args)=>{
        if(isForeign(p)){traces.push([method,p]);throw Error('Foreign filesystem intercepted');}
        if(native)return fs[method](p,...args);
        if(method==='existsSync')return true;
        return {isDirectory:()=>true,isFile:()=>true,isSymbolicLink:()=>false};
      };
    }
    const processes={...child,execFile(command,args,options,callback){
      traces.push(['git',options.cwd,args]);duringGit();
      if(isForeign(options.cwd)){callback(Error('Foreign Git intercepted'));return;}
      if(native)return child.execFile(command,args,options,callback);
      const output=args.includes('--show-toplevel')?page.directory:args.includes('--git-common-dir')?page.repository+'/.git':
        args.includes('--show-current')?page.branch:args.includes('list')?'worktree '+page.repository+'\0':'';
      callback(null,output,'');
    }};
    const built=compiled?fs.readFileSync(path.join(compiled,'work-pages.ts.cjs'),'utf8'):
      require('esbuild').buildSync({entryPoints:[path.join(root,'work-pages.ts')],bundle:true,platform:'node',format:'cjs',write:false}).outputFiles[0].text;
    const m={exports:{}};
    new Function('require','module','exports',built)(n=>n==='fs'?filesystem:n==='path'?path.posix:n==='child_process'?processes:require(n),m,m.exports);
    const pages=m.exports;
    async function checkpoint(kind){
      traces.length=0;let reads=0,saves=0,reached=false,bindings=0;
      const initial={...page,kind:'folder',repository:undefined,branch:undefined,archived:false};
      const original={tasks:[],workflows:[{id:'w',name:'Synthetic',steps:[]}],workPages:[initial],pageRuns:[history]};
      const replacement={...initial};
      if(kind==='foreign-directory')Object.assign(replacement,{directory:foreign,archived:true});
      if(kind==='foreign-repository')replacement.repository=foreign;
      if(kind==='changed-branch')replacement.branch='feat/changed';
      if(kind==='archived')replacement.archived=true;
      const changed={...original,workPages:[replacement]},before=JSON.stringify(changed);
      const def={workflow:{id:'w',name:'Synthetic'},tasks:[],hash:'a'.repeat(64)};
      const admission={resources:{exclusive:false},bind(){bindings++},confirm(){},finish(){}};
      // Keep the definition present so this isolates the catalog publication boundary.
      const workflowFs={...filesystem,existsSync:()=>true,mkdirSync(){}};
      const stubs={
        fs:workflowFs,path:path.posix,'./work-pages':pages,'./path-identity':{physicalPath:realpath},
        // This isolated identity fixture has no rotation transaction. Exercise
        // the production barrier separately in page-history-barrier.test.cjs.
        './page-history-barrier':{assertNoPageHistoryRotation:runtime=>assert.equal(runtime,page.directory)},
        './installed-workflow-location':{resolveInstalledWorkflowLocation:()=>({runtimeDirectory:page.directory,configurationFile:'/synthetic/data.json'}),ensureInstalledWorkflowRuntime(){}},
        './catalog-transaction':{catalogTransaction:async(f,fn)=>fn({})},
        './execution-coordinator':{executionCoordinator:()=>({knows:()=>true,admit:()=>admission})},
        './execution-history':{captureExecutionHistoryPolicy:()=>({})},
        './execution-history-cleanup':{maintainExecutionHistory:async()=>undefined},
        './workflow-definition':{prepareWorkflowDefinition:()=>def},'./workflow-nesting':{workflowClosure:()=>[]},
        './catalog-availability':{assertWorkflowEnabled(){}},'./workflow-preflight':{preflightInstalledWorkflow(){}},
        './workflow-task-adapters':{createWorkflowTaskAdapter:()=>({})},'./workflow-evaluation':{createWorkflowEvaluator:()=>({})},
        './workflow-stop':{readStopRequest:()=>undefined},'./execution-journal':{checkpointUncertainties:()=>[]},
        './code-workflow-host':{runCodeWorkflowHost:async options=>{
          reached=true;const cp={runId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',workflowId:'@page:identity:workflow:w',
            phase:'completed',revision:1,createdAt:'2026-11-29T00:00:00Z',steps:[]};
          await options.onCheckpoint(cp);return cp;
        }}
      };
      let error;
      try{await sourceModule('page-workflow.ts',stubs).runPageWorkflow({pageId:page.id,workflowId:'w',vault:'/synthetic',
        lease:{directory:page.directory,assertOwned(){}},catalogWriter:{loadAsync:async()=>++reads===1?original:changed,
          save:async()=>saves++,confirmedVersion:()=>({})}});}
      catch(e){error=String(e);}
      assert.equal(reached,true,error);assert.equal(bindings,1);assert.equal(reads,2);
      assert.equal(JSON.stringify(changed),before,'catalog/history unchanged');
      const foreignCalls=traces.filter(x=>isForeign(x[1]));
      assert.deepEqual(foreignCalls,[],kind+': no foreign checkpoint access');
      assert.equal(saves,kind==='native-positive'?1:0,kind+': Page progress publication');
      if(kind==='native-positive')assert.equal(error,undefined);
      else assert.match(error,/Page changed|native absolute/,kind);
      results.push({case:'checkpoint-'+kind,reached,bindings,reads,saves,error,foreignCalls});
    }
    const obsidian={Modal:class{},Notice:class{constructor(text){notices.push(text)}},Setting:class{}};
    const ui=sourceModule('work-pages-ui.ts',{'./work-pages':pages,obsidian,path:path.posix},'\nexport {renderPageControls};');
    class Element{
      constructor(text=''){this.text=text;this.children=[];}
      createEl(tag,options={}){const e=new Element(options.text);this.children.push(e);return e;}
      createDiv(){return this.createEl('div');}addClass(){}
      all(){return [this,...this.children.flatMap(e=>e.all())];}
    }
    async function restore(kind){
      traces.length=0;notices.length=0;let saves=0,editable=0,gitReached=0;
      const stored={...page};
      if(kind==='foreign-repository')stored.repository=foreign;
      if(kind==='branch-mismatch')stored.branch='feat/wrong';
      if(kind==='repository-mismatch')stored.repository=page.directory;
      const host={settings:{workPages:[stored],pageRuns:[history]},assertPagesEditable(){editable++},isLifecycleStopped:()=>false,
        redactSecrets:s=>s,saveSettings:async()=>saves++};
      let expected=JSON.stringify(host.settings);
      duringGit=()=>{
        gitReached++;
        if(kind.startsWith('async-')&&gitReached===1){
          const replacement={...stored};
          if(kind==='async-repository')replacement.repository=foreign;
          if(kind==='async-branch')replacement.branch='feat/changed';
          if(kind==='async-kind')replacement.kind='folder';
          if(kind==='async-directory')replacement.directory=foreign;
          host.settings.workPages=[replacement];expected=JSON.stringify(host.settings);
        }
      };
      const parent=new Element();
      ui.renderPageControls(parent,{},host,stored,()=>{},()=>{},()=>{});
      const button=parent.all().find(e=>e.text==='Restore page');assert.ok(button);assert.equal(button.disabled,false);
      await button.onclick();
      assert.ok(editable>0,'handler reached editability boundary');
      const positive=kind==='native-positive';
      assert.equal(saves,positive?1:0,kind+': Restore saves; '+notices.join('; '));
      assert.equal(host.settings.workPages[0].archived,!positive,kind+': archived state');
      assert.deepEqual(traces.filter(x=>isForeign(x[1])),[],kind+': no foreign Restore access');
      if(positive){assert.ok(gitReached>0);assert.deepEqual(notices,[]);assert.deepEqual(host.settings.pageRuns,[history]);}
      else {assert.equal(JSON.stringify(host.settings),expected,'rejected Restore preserves latest catalog/history');assert.ok(notices.length);}
      if(kind==='foreign-repository')assert.equal(gitReached,0,'foreign stored identity rejected before Git');
      else assert.ok(gitReached>0,'actual describe/Git reached');
      results.push({case:'restore-'+kind,handlerReached:true,gitReached,editable,saves,notices:[...notices]});
    }
    if(only!=='restore')for(const kind of ['native-positive','foreign-directory','foreign-repository','changed-branch','archived'])await checkpoint(kind);
    if(only!=='checkpoint')for(const kind of ['native-positive','foreign-repository','branch-mismatch','repository-mismatch','async-repository','async-branch','async-kind','async-directory'])await restore(kind);
    if(native)assert.equal(fs.readFileSync(path.join(temporary,foreign,'sentinel.txt'),'utf8'),'preserved');
    return {platform:process.platform,boundary:native?'native POSIX filesystem/Git; isolated host/DOM':'injected POSIX filesystem/Git and host/DOM',results};
  }finally{
    process.chdir(previous);
    if(temporary){assert.match(path.basename(temporary),/^autooc-identity-/);fs.rmSync(temporary,{recursive:true,force:true});}
  }
};
if(require.main===module)module.exports({native:process.argv.includes('--native')}).then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
