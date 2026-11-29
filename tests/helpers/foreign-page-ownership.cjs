// Native POSIX regression; only temporary synthetic repositories and lookalikes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {execFileSync}=require('node:child_process'),{createRequire}=require('node:module');
const archivedPage=require('./archived-pages.cjs');
async function main() {
  assert.notEqual(process.platform,'win32');
  const mainFile=path.resolve(process.argv[2]),pagesFile=path.resolve(process.argv[3]),cwd=process.cwd();
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-foreign-ownership-')));
  try {
    process.chdir(root);
    const git=(directory,...args)=>execFileSync('git',args,{cwd:directory,encoding:'utf8',stdio:'pipe'}).trim();
    const repo=path.join(root,'repo'),worktree=path.join(root,'worktree');fs.mkdirSync(repo);
    git(repo,'init','-b','main');git(repo,'config','user.name','Synthetic test');git(repo,'config','user.email','test@example.invalid');
    fs.writeFileSync(path.join(repo,'tracked.txt'),'preserve native contents');git(repo,'add','tracked.txt');git(repo,'commit','-m','synthetic base');
    git(repo,'worktree','add','-b','feat/native',worktree);
    const native={id:'native',name:'Native',objective:'',directory:worktree,repository:repo,branch:'feat/native',kind:'worktree',workflowIds:[],taskIds:[]};
    const foreign=archivedPage(),lookalike=path.join(root,foreign.directory);
    fs.mkdirSync(lookalike);fs.writeFileSync(path.join(lookalike,'sentinel.txt'),'preserve lookalike');
    const catalog=path.join(root,'catalog.json'),history=path.join(root,'history.txt');
    fs.writeFileSync(history,'preserve historical bytes');
    const calls=[],processes=[],guarded={...fs};
    const observed=p=>typeof p==='string' && p.includes('C:');
    const wrap=(name,fn)=>(...args)=>{if(observed(args[0]))calls.push([name,args[0]]);return fn(...args);};
    for(const name of ['realpathSync','lstatSync','statSync','existsSync','readFileSync','writeFileSync','readdirSync'])
      guarded[name]=wrap(name,fs[name].bind(fs));
    guarded.realpathSync.native=wrap('realpathSync.native',fs.realpathSync.native.bind(fs.realpathSync));
    const childProcess={...require('node:child_process')};
    for(const name of ['execFile','execFileSync','spawn'])childProcess[name]=(...args)=>{
      processes.push({command:args[0],cwd:args[2]?.cwd});
      assert.equal(args[0],'git');assert.ok([repo,worktree].includes(args[2]?.cwd));
      return require('node:child_process')[name](...args);
    };
    const loadRequire=file=>{const local=createRequire(file);return name=>
      ['fs','node:fs'].includes(name)?guarded:['child_process','node:child_process'].includes(name)?childProcess:local(name);};
    const mod={exports:{}},obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
    const pluginRequire=loadRequire(mainFile);
    vm.runInNewContext(fs.readFileSync(mainFile,'utf8'),{module:mod,exports:mod.exports,require:n=>n==='obsidian'?obsidian:pluginRequire(n),
      process,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
    const plugin=new mod.exports.default();
    // Isolate the removal-review consumer, not Obsidian ownership/startup.
    plugin.pageProtectedDirectories=()=>[];plugin.pageFinishBlockers=()=>[];
    const source={exports:{}};
    new Function('require','module','exports',fs.readFileSync(pagesFile,'utf8'))(loadRequire(pagesFile),source,source.exports);
    const results=[];
    for(const kind of ['folder','pending','removed']) {
      const other=kind==='folder'?foreign:archivedPage(true);
      if(kind==='pending')other.worktreeRemoval.status='pending';
      const settings={workPages:[native,other],pageRuns:[]},before=JSON.stringify(settings);
      fs.writeFileSync(catalog,before);plugin.settings=settings;
      const review=await plugin.reviewPageFinish(native.id);
      if(kind==='removed')assert.ok(review.proof,'Completed removals keep their existing non-ownership treatment');
      else {assert.equal(review.proof,undefined);assert.match(review.removalBlockers.join('\n'),/native absolute/);}
      for(const target of [undefined,path.join(root,'new')]) {
        if(kind==='removed')source.exports.assertPageDirectoryAvailable(settings,target);
        else assert.throws(()=>source.exports.assertPageDirectoryAvailable(settings,target),e=>e.code==='PAGE_DIRECTORY_UNAVAILABLE' && e.pageId===other.id);
      }
      assert.deepEqual(calls,[]);assert.equal(JSON.stringify(settings),before);
      assert.equal(fs.readFileSync(catalog,'utf8'),before);assert.equal(fs.readFileSync(history,'utf8'),'preserve historical bytes');
      assert.deepEqual(fs.readdirSync(lookalike),['sentinel.txt']);assert.equal(fs.readFileSync(path.join(lookalike,'sentinel.txt'),'utf8'),'preserve lookalike');
      results.push({kind,proof:!!review.proof,blockers:review.removalBlockers,foreignAccesses:[...calls]});
    }
    // Existing local ownership must not be released by the foreign-path fix.
    const child={...native,id:'child',directory:path.join(worktree,'child'),kind:'folder'};fs.mkdirSync(child.directory);
    for(const target of [worktree,child.directory])assert.throws(()=>source.exports.assertPageDirectoryAvailable({workPages:[child]},target),e=>e.code==='PAGE_DIRECTORY_IN_USE');
    console.log(JSON.stringify({platform:process.platform,results,nativeGitCalls:processes.length,foreignAccesses:calls}));
  } finally {
    process.chdir(cwd);
    assert.equal(path.dirname(root),fs.realpathSync(os.tmpdir()));assert.match(path.basename(root),/^autooc-foreign-ownership-/);
    fs.rmSync(root,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
