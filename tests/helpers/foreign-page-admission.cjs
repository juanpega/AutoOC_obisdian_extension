// Run in a child process: changing cwd makes a real POSIX lookalike observable.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createRequire}=require('node:module');
const archivedPage=require('./archived-pages.cjs');
async function main() {
  assert.notEqual(process.platform,'win32','This probe requires native POSIX path semantics');
  const runtimeFile=path.resolve(process.argv[2]),originalCwd=process.cwd();
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'autooc-foreign-admission-')));
  try {
    process.chdir(root);
    const page=archivedPage(),installation=path.join(root,'.obsidian/plugins/auto-oc'),runtimeDirectory=path.join(installation,'runtime');
    fs.mkdirSync(runtimeDirectory,{recursive:true});
    const local=path.join(root,'native-terminal');fs.mkdirSync(local);
    const lookalike=path.join(root,page.directory);fs.mkdirSync(lookalike);
    fs.writeFileSync(path.join(lookalike,'sentinel.txt'),'preserve local lookalike');
    const config={tasks:[],workflows:[],workPages:[page],pageRuns:[],
      pageTerminalClaims:[{id:'native-terminal',pageId:'main',directory:local,createdAt:'2026-11-27T00:00:00.000Z'}]};
    const file=path.join(installation,'data.json'),history=path.join(runtimeDirectory,'synthetic-history.txt');
    fs.writeFileSync(file,JSON.stringify(config));fs.writeFileSync(history,'preserve historical journal bytes');
    const before=fs.readFileSync(file),calls=[],gitCalls=[];
    const observed=location=>typeof location==='string'&&(location.includes(page.directory)||location===page.repository);
    const wrap=fn=>(...args)=>{if(observed(args[0]))calls.push(args[0]);return fn(...args);};
    const guarded={...fs};
    for(const name of ['realpathSync','statSync','lstatSync','existsSync','readFileSync','readdirSync','writeFileSync','mkdirSync'])guarded[name]=wrap(fs[name].bind(fs));
    guarded.realpathSync.native=wrap(fs.realpathSync.native.bind(fs.realpathSync));
    const module={exports:{}},localRequire=createRequire(runtimeFile);
    new Function('require','module','exports','__filename','__dirname',fs.readFileSync(runtimeFile,'utf8'))(name=>{
      if(name==='fs'||name==='node:fs')return guarded;
      if(name==='child_process'||name==='node:child_process')return {...localRequire(name),
        execFile(...args){gitCalls.push(args[0]);throw Error('Unexpected process launch');},
        execFileSync(...args){gitCalls.push(args[0]);throw Error('Unexpected process launch');},
        spawn(...args){gitCalls.push(args[0]);throw Error('Unexpected process launch');}};
      return localRequire(name);
    },module,module.exports,runtimeFile,path.dirname(runtimeFile));
    const results=[];
    for(const reconcile of [false,true]) {
      let error;
      try {await module.exports.runInstalledWorkflow({vault:root,pageId:page.id,workflowId:'portable',
        resumeRunId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',reconcile,redact:s=>s});}
      catch(e){error=e;}
      assert.match(String(error),/native absolute/);
      assert.deepEqual(fs.readFileSync(file),before);
      assert.equal(fs.readFileSync(history,'utf8'),'preserve historical journal bytes');
      assert.deepEqual(fs.readdirSync(lookalike),['sentinel.txt']);
      assert.equal(fs.readFileSync(path.join(lookalike,'sentinel.txt'),'utf8'),'preserve local lookalike');
      results.push({operation:reconcile?'reconcile':'resume',error:String(error),foreignAccesses:[...calls],processLaunches:[...gitCalls]});
    }
    console.log(JSON.stringify({platform:process.platform,results}));
    assert.deepEqual(calls,[],'Historical paths must never reach overlap, identity or filesystem probes');
    assert.deepEqual(gitCalls,[],'Admission must never launch Git or execution');
  } finally {
    process.chdir(originalCwd);
    assert.equal(path.dirname(root),fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root),/^autooc-foreign-admission-/);
    fs.rmSync(root,{recursive:true,force:true});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
