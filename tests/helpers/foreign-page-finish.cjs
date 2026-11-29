// Actual built-plugin finish review: historical paths are data, never Git cwd.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const cp=require('node:child_process'),{createRequire}=require('node:module');
const archivedPage=require('./archived-pages.cjs');
async function verify(mainFile,native=false) {
  if(native)assert.notEqual(process.platform,'win32');
  mainFile=path.resolve(mainFile);
  const cwd=process.cwd(),root=native?fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-foreign-finish-'))):'/synthetic';
  const calls=[],processes=[],results=[],guarded={...fs};
  for(const name of ['existsSync','lstatSync','statSync','realpathSync','readFileSync','writeFileSync','readdirSync'])
    guarded[name]=(...args)=>{
      if(!path.posix.isAbsolute(args[0]))calls.push([name,args[0]]);
      if(native)return fs[name](...args);
      throw Error('Unexpected filesystem probe '+name+' '+args[0]);
    };
  guarded.realpathSync.native=guarded.realpathSync;
  const childProcess={...cp,execFile(command,args,options,callback){
    processes.push({command,args,cwd:options.cwd});
    // Intercept foreign targeting even on POSIX: RED must not execute unauthorized Git.
    if(native && path.posix.isAbsolute(options.cwd))return cp.execFile(command,args,options,callback);
    callback(null,args.includes('--porcelain=v1')?'?? sentinel.txt\0':'','');
  }};
  for(const name of ['spawn','spawnSync','exec','execSync','execFileSync'])childProcess[name]=()=>{
    throw Error('Unexpected process API '+name);
  };
  try {
    const foreign=archivedPage(),local=path.posix.join(root,'local');
    if(native) {
      process.chdir(root);fs.mkdirSync(foreign.directory);fs.mkdirSync(local);
      cp.execFileSync('git',['init'],{cwd:foreign.directory,stdio:'pipe'});
      cp.execFileSync('git',['init'],{cwd:local,stdio:'pipe'});
      fs.writeFileSync(path.join(foreign.directory,'sentinel.txt'),'preserve lookalike');
      fs.writeFileSync(path.join(local,'sentinel.txt'),'native preview');
      fs.writeFileSync('history.txt','preserve history');
    }
    const localRequire=createRequire(mainFile),mod={exports:{}};
    const obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
    const host=Object.create(process);Object.defineProperty(host,'platform',{value:'linux'});
    vm.runInNewContext(fs.readFileSync(mainFile,'utf8'),{module:mod,exports:mod.exports,
      require:n=>n==='obsidian'?obsidian:['fs','node:fs'].includes(n)?guarded:['path','node:path'].includes(n)?path.posix:
        ['child_process','node:child_process'].includes(n)?childProcess:localRequire(n),
      process:host,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{}});
    const plugin=new mod.exports.default();
    plugin.pageProtectedDirectories=()=>[];plugin.pageFinishBlockers=()=>[];
    for(const kind of ['folder','worktree-without-proof','completed-proof','pending-proof']) {
      const page=archivedPage(kind!=='folder');
      if(kind==='worktree-without-proof')delete page.worktreeRemoval;
      if(kind==='pending-proof')page.worktreeRemoval.status='pending';
      plugin.settings={workPages:[page],pageRuns:[{pageId:page.id,runId:'abc-def',sourceId:'workflow',task:false,
        workflowId:'workflow',name:'Preserved history',phase:'failed',revision:1,uncertain:false,createdAt:'2026-11-27T00:00:00.000Z'}]};
      const before=JSON.stringify(plugin.settings);if(native)fs.writeFileSync('catalog.json',before);
      calls.length=0;processes.length=0;
      const review=await plugin.reviewPageFinish(page.id);
      results.push({kind,calls:[...calls],processes:[...processes],files:review.files});
      assert.equal(JSON.stringify(plugin.settings),before);
      assert.ok(review.removalBlockers.length,kind+' must retain removal blockers');
      if(native) {
        assert.equal(fs.readFileSync('catalog.json','utf8'),before);
        assert.equal(fs.readFileSync('history.txt','utf8'),'preserve history');
        assert.equal(fs.readFileSync(path.join(foreign.directory,'sentinel.txt'),'utf8'),'preserve lookalike');
        assert.equal(cp.execFileSync('git',['status','--porcelain=v1'],{cwd:foreign.directory,encoding:'utf8'}),'?? sentinel.txt\n');
      }
    }
    console.log(JSON.stringify({semantics:native?'native POSIX, built plugin with host stubs':'injected POSIX, built plugin',results}));
    for(const result of results) {
      assert.deepEqual(result.calls,[],result.kind+' must not probe a foreign location');
      assert.deepEqual(result.processes,[],result.kind+' must not target foreign Git cwd');
      assert.equal(result.files.length,0,result.kind+' must not consume lookalike status');
    }
    // Ordinary native folders still expose untracked-file previews without removal authority.
    const page={...archivedPage(),directory:local,archived:false};
    plugin.settings={workPages:[page],pageRuns:[]};processes.length=0;calls.length=0;
    const before=JSON.stringify(plugin.settings),review=await plugin.reviewPageFinish(page.id);
    assert.ok(review.files.some(file=>file.path==='sentinel.txt'));
    assert.ok(review.removalBlockers.some(message=>/Ordinary folders are kept/.test(message)));
    assert.ok(processes.length>0);
    assert.ok(processes.every(call=>call.cwd===local));
    assert.deepEqual(calls,[]);assert.equal(JSON.stringify(plugin.settings),before);
    console.log('Native folder fallback preview preserved; removal remains blocked.');
  } finally {
    if(native) {
      process.chdir(cwd);assert.equal(path.dirname(root),fs.realpathSync(os.tmpdir()));assert.match(path.basename(root),/^autooc-foreign-finish-/);
      fs.rmSync(root,{recursive:true,force:true});
    }
  }
}
module.exports=verify;
if(require.main===module)verify(process.argv[2],true).catch(error=>{console.error(error);process.exitCode=1;});
