// Installer filesystem tests use a synthetic tar/digest and injected transport.
// Native Ubuntu/Obsidian acceptance must use the actual pinned npm artifact.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto'),zlib=require('node:zlib'),ts=require('typescript');
const {EventEmitter}=require('node:events');
const root=path.resolve(__dirname,'..');
const integrity='sha512-3Rej3788OnasAwoSmTZhlCeUraJ9CQldtL5b571b9+3Nv47+PaxA5VPIGOOs+16OYQePTrC1Lrs8a9/df5WPRg==';
const linuxFiles=['package.json','LICENSE','lib/index.js','lib/utils.js','lib/unixTerminal.js',
  'lib/terminal.js','lib/eventEmitter2.js','prebuilds/linux-x64/pty.node'];
function archive({omit,type='0'}={}){
  const files=Object.fromEntries(linuxFiles.map(n=>[n,n==='package.json'?
    JSON.stringify({name:'node-pty',version:'1.2.0-beta.18',license:'MIT'}):n]));
  files['lib/windowsTerminal.js']='unneeded';files['prebuilds/linux-arm64/pty.node']='unsupported';
  const chunks=[];
  for(const [name,text]of Object.entries(files)){
    if(name===omit)continue;
    const b=Buffer.from(text),h=Buffer.alloc(512);h.write('package/'+name);h.write('0000644\0',100);
    h.write(b.length.toString(8).padStart(11,'0')+'\0',124);h.fill(32,148,156);h[156]=type.charCodeAt(0);
    h.write([...h].reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148);
    chunks.push(h,b,Buffer.alloc((512-b.length%512)%512));
  }
  return zlib.gzipSync(Buffer.concat([...chunks,Buffer.alloc(1024)]));
}
function fixture(t,{arch='x64',body=archive(),corrupt=false,nativeError,synthetic=true}={}){
  const plugin=fs.mkdtempSync(path.join(os.tmpdir(),'autooc-ubuntu-pty-'));
  t.after(()=>fs.rmSync(plugin,{recursive:true,force:true}));
  const urls=[],requires=[];
  const backend={spawn(){throw Error('Installer test must not spawn');}};
  let source=fs.readFileSync(path.join(root,'terminal-pty.ts'),'utf8');
  if(synthetic)source=source.replace(integrity,'sha512-'+crypto.createHash('sha512').update(body).digest('base64'));
  const module={exports:{}};
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const dependencies={
    './terminal-pty-posix':{createPosixTerminalBackend:b=>b},
    'node:module':{createRequire:()=>file=>{
      requires.push(file);if(nativeError)throw Error(nativeError);
      return file.endsWith('index.js')?backend:{};
    }},
    'node:https':{get(url,options,callback){
      urls.push(url);const req=new EventEmitter(),res=new EventEmitter();
      res.statusCode=200;req.destroy=e=>req.emit('error',e);
      queueMicrotask(()=>{callback(res);const bytes=Buffer.from(body);if(corrupt)bytes[0]^=1;
        res.emit('data',bytes);res.emit('end');req.emit('close');});return req;
    }},
  };
  vm.runInNewContext(code,{module,exports:module.exports,Buffer,console,setTimeout,clearTimeout,
    process:{platform:'linux',arch,versions:{napi:'8',node:'22.14.0'}},
    require:id=>Object.hasOwn(dependencies,id)?dependencies[id]:require(id)},{filename:'terminal-pty.ts'});
  return {api:module.exports,plugin,urls,requires,backend};
}
function inventory(dir,prefix=''){
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>
    e.isDirectory()?inventory(path.join(dir,e.name),prefix+e.name+'/'):[prefix+e.name]).sort();
}
test('Linux trust pin is fixed in source, not supplied by registry metadata',t=>{
  const f=fixture(t,{synthetic:false});
  // Metadata is observable without downloading or executing package content.
  assert.equal(f.api.TERMINAL_SUPPORT.version,'1.2.0-beta.18');
  assert.equal(f.api.TERMINAL_SUPPORT.integrity,integrity);
  assert.equal(f.api.TERMINAL_SUPPORT.url,'https://registry.npmjs.org/node-pty/-/node-pty-1.2.0-beta.18.tgz');
  assert.equal(f.urls.length,0);
});
test('Linux x64 installs only required regular files in separate layout; verifies/reinstalls/loads offline',async t=>{
  const f=fixture(t);await f.api.installTerminalSupport(f.plugin);
  const dir=await f.api.verifyTerminalSupport(f.plugin);
  assert.equal(path.basename(dir),'node-pty-1.2.0-beta.18-linux-x64');
  assert.deepEqual(inventory(dir),[...linuxFiles,'source.tgz'].sort());
  assert.deepEqual(fs.readFileSync(path.join(dir,'lib/unixTerminal.js')),Buffer.from('lib/unixTerminal.js'));
  assert.equal(await f.api.loadTerminalPty(f.plugin),f.backend);
  assert.deepEqual(f.requires,[path.join(dir,'prebuilds/linux-x64/pty.node'),path.join(dir,'lib/index.js')]);
  await f.api.installTerminalSupport(f.plugin);assert.equal(f.urls.length,1);
  assert.deepEqual(fs.readdirSync(path.dirname(dir)),[path.basename(dir)]);
});
test('Linux ARM64 rejects before download, filesystem writes or native load',async t=>{
  const f=fixture(t,{arch:'arm64'});
  for(const action of ['installTerminalSupport','verifyTerminalSupport','loadTerminalPty'])
    await assert.rejects(f.api[action](f.plugin),/linux\/arm64/);
  assert.deepEqual(fs.readdirSync(f.plugin),[]);assert.equal(f.urls.length,0);assert.equal(f.requires.length,0);
});
test('Missing support is read-only and never downloads or loads',async t=>{
  const f=fixture(t);await assert.rejects(f.api.loadTerminalPty(f.plugin),/no instalado/);
  assert.deepEqual(fs.readdirSync(f.plugin),[]);assert.equal(f.urls.length,0);assert.equal(f.requires.length,0);
});
for(const [label,options,reason]of [
  ['bad digest',{corrupt:true},/SHA-512/],
  ['missing required JS',{body:archive({omit:'lib/utils.js'})},/incompleto/],
  ['archive link',{body:archive({type:'2'})},/tar/],
])test(`Linux installer rejects ${label} without publishing`,async t=>{
  const f=fixture(t,options);await assert.rejects(f.api.installTerminalSupport(f.plugin),reason);
  assert.deepEqual(fs.readdirSync(path.join(f.plugin,'terminal-support')),[]);assert.equal(f.requires.length,0);
});
for(const [label,change,reason]of [
  ['missing file',d=>fs.unlinkSync(path.join(d,'lib/unixTerminal.js')),/incomplet/],
  ['altered JS',d=>fs.writeFileSync(path.join(d,'lib/index.js'),'x'),/alterad/],
  ['altered archive',d=>fs.appendFileSync(path.join(d,'source.tgz'),'x'),/SHA-512/],
  ['extra file',d=>fs.writeFileSync(path.join(d,'extra.js'),'x'),/inesperad/],
  ['extra build directory',d=>fs.mkdirSync(path.join(d,'build')), /inesperad/],
  ['directory link',d=>fs.symlinkSync(d,path.join(d,'link'),'junction'),/enlace/],
])test(`Linux ${label} is diagnosed without repair, network or native execution`,async t=>{
  const f=fixture(t);await f.api.installTerminalSupport(f.plugin);const dir=await f.api.verifyTerminalSupport(f.plugin);
  change(dir);const before=fs.readdirSync(dir).sort();
  await assert.rejects(f.api.loadTerminalPty(f.plugin),label==='missing file'?/incompleto/:reason);
  await assert.rejects(f.api.installTerminalSupport(f.plugin),reason);
  assert.deepEqual(fs.readdirSync(dir).sort(),before);assert.equal(f.urls.length,1);assert.equal(f.requires.length,0);
});
test('Linux native failure identifies platform/Node and never falls back to Windows or compilation',async t=>{
  const f=fixture(t,{nativeError:'ABI mismatch'});await f.api.installTerminalSupport(f.plugin);
  await assert.rejects(f.api.loadTerminalPty(f.plugin),/Ubuntu.*x64.*Node 22\.14\.0.*node-gyp.*ABI mismatch/);
  assert.equal(f.requires.length,1);assert.match(f.requires[0],/linux-x64/);assert.equal(f.urls.length,1);
});

// The verified Linux loader selects this production adapter. These are native
// event doubles; only the disposable Ubuntu GUI run can prove waitpid/PTY I/O.
function posix(){
  const events=new EventEmitter(),signals=[],writes=[],sizes=[],timers=new Set();
  let failCleanup=false,disposed=0,captured;
  const module={exports:{}},code=ts.transpileModule(fs.readFileSync(path.join(root,'terminal-pty-posix.ts'),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,console:{error(){}},require:()=>path.posix,
    setTimeout(fn){timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
  const backend=module.exports.createPosixTerminalBackend({spawn(...args){
    captured=args;return {pid:1234,write:d=>writes.push(d),resize:(...s)=>sizes.push(s),kill:s=>signals.push(s),
      _writeStream:{dispose(){if(failCleanup)throw Error('writer busy');disposed++;}},
      onData(fn){events.on('data',fn);return{dispose:()=>events.off('data',fn)};},
      onExit(fn){events.on('exit',fn);return{dispose:()=>events.off('exit',fn)};}};
  }});
  const options={cwd:'/home/qa/Page café',env:{PATH:'/usr/bin:/bin',HOME:'/home/qa'},cols:80,rows:24,name:'xterm-256color'};
  const pty=backend.spawn('/bin/bash',['literal $(no) ñ'],options);
  return{pty,events,signals,writes,sizes,captured,options,timers,disposed:()=>disposed,
    fail(value){failCleanup=value;},timeout(){for(const fn of [...timers]){timers.delete(fn);fn();}}};
}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
test('Linux POSIX adapter preserves literal argv/cwd/env, I/O, resize and natural exit',async()=>{
  const h=posix(),output=[],exits=[];
  assert.equal(h.captured[0],'/bin/bash');assert.deepEqual(Array.from(h.captured[1]),['literal $(no) ñ']);
  assert.equal(h.captured[2].cwd,h.options.cwd);assert.equal(h.captured[2].env.PATH,h.options.env.PATH);
  h.pty.onData(d=>output.push(d));h.pty.onExit(e=>exits.push(e));
  h.pty.write('hello\n');h.events.emit('data','ñ');h.pty.resize(107,41);
  assert.deepEqual(h.writes,['hello\n']);assert.deepEqual(output,['ñ']);assert.deepEqual(h.sizes,[[107,41]]);
  h.events.emit('exit',{exitCode:7});await flush();await h.pty.kill();
  assert.equal(exits[0].exitCode,7);assert.equal(h.disposed(),1);assert.deepEqual(h.signals,[]);
});
test('Linux POSIX Stop withholds exit until confirmed cleanup; retry never signals stale PID',async()=>{
  const h=posix(),exits=[];h.pty.onExit(e=>exits.push(e));h.fail(true);
  const stop=h.pty.kill(),rejected=assert.rejects(stop,/cleanup/);
  assert.equal(h.pty.kill(),stop);h.pty.write('ignored');h.pty.resize(90,30);
  h.events.emit('exit',{exitCode:0,signal:1});await rejected;assert.deepEqual(exits,[]);
  assert.deepEqual(h.writes,[]);assert.deepEqual(h.sizes,[]);h.fail(false);await h.pty.kill();
  assert.equal(exits.length,1);assert.equal(h.disposed(),1);assert.deepEqual(h.signals,['SIGHUP']);
});
test('Linux POSIX uncertain Stop retains exit observation and retries without another signal',async()=>{
  const h=posix(),exits=[];h.pty.onExit(e=>exits.push(e));
  const first=h.pty.kill(),rejected=assert.rejects(first,/no confirmada/);h.timeout();await rejected;
  assert.deepEqual(exits,[]);const retry=h.pty.kill();h.events.emit('exit',{exitCode:0});await retry;
  assert.equal(exits.length,1);assert.deepEqual(h.signals,['SIGHUP']);assert.equal(h.timers.size,0);
});
