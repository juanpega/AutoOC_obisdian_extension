// Built-plugin session review, with injected POSIX boundaries or native POSIX lookalikes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module');
const archivedPage=require('./archived-pages.cjs');
function verify(mainFile,native=false) {
  if(native)assert.notEqual(process.platform,'win32');
  mainFile=path.resolve(mainFile);
  const cwd=process.cwd(),root=native?fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-foreign-sessions-'))):'/synthetic';
  const calls=[],processes=[],results=[],guarded={...fs};
  const observe=(name,fn)=>(...args)=>{calls.push([name,args[0]]);return fn(...args);};
  for(const name of ['realpathSync','lstatSync','statSync','existsSync','readFileSync','writeFileSync','readdirSync'])
    guarded[name]=observe(name,native?fs[name].bind(fs):p=>{
      if(!path.posix.isAbsolute(p))throw Error('Foreign location intercepted');
      return name==='existsSync'?false:p;
    });
  guarded.realpathSync.native=guarded.realpathSync;
  const childProcess={...require('node:child_process')};
  for(const name of ['execFile','execFileSync','spawn','spawnSync'])childProcess[name]=(...args)=>{
    processes.push([name,args[0]]);throw Error('Session review must not launch a process in this fixture');
  };
  try {
    const foreign=archivedPage(),local=path.posix.join(root,'local'),other=path.posix.join(root,'other');
    if(native) {
      process.chdir(root);fs.mkdirSync(local);fs.mkdirSync(other);fs.mkdirSync(foreign.directory);
      fs.writeFileSync(path.join(foreign.directory,'sentinel.txt'),'preserve lookalike');
      fs.writeFileSync('history.txt','preserve history');
    }
    const localRequire=createRequire(mainFile),mod={exports:{}};
    const obsidian=Object.fromEntries(['Plugin','Notice','Modal','Setting','ItemView','PluginSettingTab','WorkspaceLeaf'].map(k=>[k,class{}]));
    const host=Object.create(process);Object.defineProperty(host,'platform',{value:'linux'});
    vm.runInNewContext(fs.readFileSync(mainFile,'utf8'),{module:mod,exports:mod.exports,
      require:n=>n==='obsidian'?obsidian:['fs','node:fs'].includes(n)?guarded:['path','node:path'].includes(n)?path.posix:
        ['child_process','node:child_process'].includes(n)?childProcess:localRequire(n),
      process:host,Buffer,console,AbortController,setTimeout,clearTimeout,setInterval,clearInterval,window:{setInterval,clearInterval,clearTimeout}});
    const plugin=new mod.exports.default(),claim={id:'local',pageId:'main',directory:local,createdAt:'2026-11-27T00:00:00.000Z'};
    const variants=['folder','removed','pending','commonDirectory','gitDirectory','repository','session'];
    for(const kind of variants) {
      const page=kind==='folder'?archivedPage():archivedPage(true);
      if(kind==='pending')page.worktreeRemoval.status='pending';
      if(['commonDirectory','gitDirectory','repository','session'].includes(kind)) {
        page.directory=other;page.repository=local;
        Object.assign(page.worktreeRemoval.proof,{directory:other,repository:local,commonDirectory:local,gitDirectory:local});
        if(kind==='repository')page.repository=page.worktreeRemoval.proof.repository=foreign.directory;
        else if(kind!=='session')page.worktreeRemoval.proof[kind]=foreign.directory;
      }
      plugin.settings={workPages:[page],pageRuns:[{pageId:page.id,runId:'abc-def',sourceId:'workflow',task:false,
        workflowId:'workflow',name:'Preserved history',phase:'failed',revision:1,uncertain:false,createdAt:claim.createdAt}],pageTerminalClaims:[{...claim}]};
      plugin.cliTerminals=kind==='session'?{sessions:[{id:9,label:'Unverifiable',cwd:foreign.directory,exited:false}]}:undefined;
      const before=JSON.stringify(plugin.settings);if(native)fs.writeFileSync('catalog.json',before);
      calls.length=0;
      const rows=plugin.pageBlockingSessions(page.id);
      const uncertain=kind==='session'?rows.filter(row=>row.sessionId===9):rows;
      results.push({kind,retained:uncertain.length,calls:[...calls]});
      assert.equal(JSON.stringify(plugin.settings),before);
      if(native) {
        assert.equal(fs.readFileSync('catalog.json','utf8'),before);
        assert.equal(fs.readFileSync('history.txt','utf8'),'preserve history');
        assert.deepEqual(fs.readdirSync(foreign.directory),['sentinel.txt']);
        assert.equal(fs.readFileSync(path.join(foreign.directory,'sentinel.txt'),'utf8'),'preserve lookalike');
      }
    }
    console.log(JSON.stringify({semantics:native?'native POSIX, built plugin with host stubs':'injected POSIX, built plugin',results,processes}));
    for(const result of results) {
      assert.equal(result.retained,1,result.kind+' must retain the unverifiable reservation');
      // The session variant also reviews a separate, entirely native claim.
      assert.deepEqual(result.kind==='session'?result.calls.filter(([,p])=>!path.posix.isAbsolute(p)):result.calls,[],result.kind+' must not probe before admission');
    }
    assert.deepEqual(processes,[]);
    // Native disjoint sessions remain independent; overlapping and unknown claims remain blockers.
    plugin.settings={workPages:[{...foreign,directory:other,archived:false}],pageTerminalClaims:[{...claim}]};
    plugin.cliTerminals=undefined;
    assert.equal(plugin.pageBlockingSessions(foreign.id).length,0);
    plugin.settings.pageTerminalClaims[0].directory=other;
    assert.equal(plugin.pageBlockingSessions(foreign.id).length,1);
    plugin.settings.pageTerminalClaims[0].pageId=foreign.id;
    assert.equal(plugin.pageBlockingSessions(foreign.id).length,1);
    plugin.settings.pageTerminalClaims=[];
    plugin.cliTerminals={sessions:[{id:10,label:'Unknown',exited:false}]};
    assert.equal(plugin.pageBlockingSessions(foreign.id).length,1);
  } finally {
    if(native) {
      process.chdir(cwd);assert.equal(path.dirname(root),fs.realpathSync(os.tmpdir()));assert.match(path.basename(root),/^autooc-foreign-sessions-/);
      fs.rmSync(root,{recursive:true,force:true});
    }
  }
}
module.exports=verify;
if(require.main===module)verify(process.argv[2],true);
