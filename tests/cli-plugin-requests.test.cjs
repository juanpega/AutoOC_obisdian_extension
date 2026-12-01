const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const {randomUUID}=require('node:crypto');
const ts=require('typescript');
function load(name){const file=path.resolve(__dirname,'..',name+'.ts'),mod=new Module(file,module);mod.filename=file;mod.paths=module.paths;mod.require=name=>name.startsWith('.')?load(name):require(name);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,file);return mod.exports;}
const {createPluginRequestHost,requestPluginExecution,requestPluginWorkflowEdit,requestPluginPageCreation}=load('cli-plugin-requests');
const {acquireExecutionLease}=load('execution-lease');
function fixture(t,execute,edit,getConcurrency=()=>({maxConcurrentExecutions:2}),capabilities={}){
  const runtime=fs.mkdtempSync(path.join(os.tmpdir(),'autooc-mailbox-')),lease=acquireExecutionLease(runtime);
  const host=createPluginRequestHost(lease,execute,edit,getConcurrency,capabilities),directory=path.join(runtime,'cli-'+lease.token);
  let released=false;const release=()=>{lease.release();released=true;};
  t.after(async()=>{host.close();await host.drain?.().catch(()=>{});if(!released)release();assert.equal(path.dirname(fs.realpathSync(runtime)),fs.realpathSync(os.tmpdir()));assert.ok(path.basename(runtime).startsWith('autooc-mailbox-'));fs.rmSync(runtime,{recursive:true,force:true});});
  const request=(changes={})=>{const id=randomUUID(),data={protocol:1,owner:lease.token,id,command:'run',workflowId:'w',expiresAt:Date.now()+30000,...changes};fs.writeFileSync(path.join(directory,id+'.request'),JSON.stringify(data));return id;};
  const receipt=id=>JSON.parse(fs.readFileSync(path.join(directory,id+'.receipt')));
  return {runtime,lease,release,host,directory,request,receipt};
}
const state={runId:'aa11',workflowId:'w',phase:'completed',revision:2,nextStepId:null};
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('history review mailbox excludes execution in both directions without another executor',async t=>{
  const selection={requestId:'source-1',selectedRunIds:['aa11']},hash='a'.repeat(64);
  let release,entered=false,executions=0;
  const gate=new Promise(resolve=>{release=resolve;});
  const result={schemaVersion:1,status:'reviewed',authorizesCreation:false,applyAvailable:false,sourceRequestId:'source-1',
    reviewHash:hash,pageId:randomUUID(),selectedRunIds:['aa11'],closureRunIds:['aa11'],
    sourceHash:hash,settingsHash:hash,evidenceHash:hash,operationalHash:hash,unknownEffectsPreserved:true};
  const f=fixture(t,async()=>{executions++;await gate;return state;},undefined,()=>({maxConcurrentExecutions:2}),
    {reviewHistory:async()=>{entered=true;await gate;return result;}});
  try{
    const review=f.request({command:'review-page-history',workflowId:undefined,request:selection});
    await f.host.poll();assert.equal(entered,true);
    const denied=f.request();await f.host.poll();assert.equal(f.receipt(denied).status,'rejected');assert.equal(executions,0);
    release();await f.host.drain();assert.equal(f.receipt(review).status,'completed');
  }finally{release();}
  let finish,started=false;
  const hold=new Promise(resolve=>{finish=resolve;});
  const other=fixture(t,async()=>{started=true;await hold;return state;},undefined,()=>({maxConcurrentExecutions:2}),
    {reviewHistory:async()=>{throw Error('review must not run');}});
  try{
    other.request();await other.host.poll();assert.equal(started,true);
    const denied=other.request({command:'review-page-history',workflowId:undefined,request:selection});
    await other.host.poll();assert.equal(other.receipt(denied).status,'rejected');
  }finally{finish();await other.host.drain();}
});

test('page creation requires its own capability and never falls back to a legacy owner',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;});
  const request={requestId:'new-page',name:'Page',mode:'folder',directory:path.resolve(os.tmpdir())};
  await assert.rejects(requestPluginPageCreation(f.runtime,request),/does not support page creation/);
  assert.equal(fs.readdirSync(f.directory).some(n=>n.endsWith('.request')),false);
  const id=f.request({command:'create-page',workflowId:undefined,request});await f.host.poll();await f.host.drain();
  assert.equal(f.receipt(id).status,'rejected');assert.equal(effects,0);
});

test('page selection requires an advertised capability; old hosts still accept legacy commands',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;});
  await assert.rejects(requestPluginExecution(f.runtime,{command:'run',workflowId:'w',pageId:'a'}),/does not support page selection/);
  assert.equal(fs.readdirSync(f.directory).some(n=>n.endsWith('.request')),false);assert.equal(effects,0);
  const bypass=f.request({pageId:'a'});await f.host.poll();await f.host.drain();assert.equal(f.receipt(bypass).status,'rejected');assert.equal(effects,0);
  const legacy=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'});await f.host.poll();await f.host.drain();
  assert.deepEqual(await legacy,state);assert.equal(effects,1);
});

test('page receipts must match the selected scope and invalid page selectors never reach the executor',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;},undefined,()=>({}),{pageSelection:true});
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.directory,'host'))).pageSelection,1);
  for(const fields of [{pageId:'general'},{pageId:'../a'},{pageId:null},{pageId:'main'},{pageId:'a',stepId:'s'}]){
    const id=f.request(fields);await f.host.poll();await f.host.drain();assert.equal(f.receipt(id).status,'rejected');
  }
  const previous=new Set(fs.readdirSync(f.directory));
  const request=requestPluginExecution(f.runtime,{command:'run',workflowId:'w',pageId:'a'});
  const rejected=assert.rejects(request,/Invalid CLI receipt checkpoint/);
  const name=fs.readdirSync(f.directory).find(n=>n.endsWith('.request')&&!previous.has(n)),id=name.slice(0,-8);
  fs.writeFileSync(path.join(f.directory,id+'.receipt'),JSON.stringify({protocol:1,owner:f.lease.token,id,status:'completed',checkpoint:{...state,workflowId:'@page:b:workflow:w'}}));
  await rejected;assert.equal(effects,0);
});

test('mailbox advertises and applies configured capacity, including Unlimited above two',async t=>{
  let finish;const gate=new Promise(resolve=>{finish=resolve;});
  const settings={maxConcurrentExecutions:4},started=[];
  const f=fixture(t,async command=>{started.push(command.workflowId);await gate;return {...state,workflowId:command.workflowId};},undefined,()=>settings);
  try {
    const initial=JSON.parse(fs.readFileSync(path.join(f.directory,'host')));
    assert.equal(initial.concurrentExecutions,4);assert.equal(initial.sharedWorkspaceConcurrency,true);
    for(let i=0;i<4;i++)f.request({workflowId:'first-'+i});
    await f.host.poll();await settle();assert.equal(started.length,4);
    const rejected=f.request({workflowId:'capacity-exceeded'});await f.host.poll();
    assert.match(f.receipt(rejected).error,/limit reached \(4\)/);
    settings.maxConcurrentExecutions=0;
    for(let i=0;i<8;i++)f.request({workflowId:'unlimited-'+i});
    await f.host.poll();await settle();assert.equal(started.length,12);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.directory,'host'))).concurrentExecutions,0);
  } finally {finish();await f.host.drain();}
});

test('Code selection is preserved in mailbox progress and terminal identity',async t=>{
  const f=fixture(t,async(command,signal,report)=>{
    assert.equal(command.stepId,'code');
    const metadata={executionKind:'workflow',stepId:'code'};
    await report(state,metadata);return {...state,...metadata};
  });
  const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w',stepId:'code'});
  await f.host.poll();assert.equal((await running).stepId,'code');
});

test('an old host cannot silently run the whole workflow for a Code selection',async t=>{
  const f=fixture(t,async()=>{throw Error('must not execute');});
  const file=path.join(f.directory,'host'),descriptor=JSON.parse(fs.readFileSync(file));delete descriptor.codeStepSelection;
  fs.writeFileSync(file,JSON.stringify(descriptor));
  await assert.rejects(requestPluginExecution(f.runtime,{command:'run',workflowId:'w',stepId:'code'}),/does not support code step selection/);
  assert.equal(fs.readdirSync(f.directory).filter(n=>n.endsWith('.request')).length,0);
});

test('Code receipt mismatches and task/step combinations are rejected',async t=>{
  const f=fixture(t,async()=>({...state,executionKind:'workflow',stepId:'different'}));
  const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w',stepId:'code'});
  const rejected=assert.rejects(running,/code step identity mismatch/);await f.host.poll();await rejected;
  await assert.rejects(requestPluginExecution(f.runtime,{command:'run',taskId:'t',stepId:'code'}),/Invalid CLI command/);
});

test('presentation survives both mailbox projections before releasing execution; private fields are excluded',async t=>{
  const metadata={workflowName:'Prueba "ñ"\n第二行',executionKind:'workflow'};
  let release;const gate=new Promise(resolve=>release=resolve);t.after(()=>release());
  const f=fixture(t,async(command,signal,report)=>{
    await report({...state,phase:'ready',revision:0,steps:[{output:'PRIVATE_RESULT'}]}, {...metadata,private:'PRIVATE_CONFIG'});
    await gate;
    return {...state,...metadata,private:'PRIVATE_RESULT'};
  });
  let early;const observed=new Promise(resolve=>early=resolve),progress=[];
  const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'},undefined,s=>{progress.push(s);early(s);});
  await f.host.poll();
  const first=await observed;
  assert.equal(first.phase,'ready');assert.equal(first.workflowName,metadata.workflowName);assert.equal(first.runId,state.runId);
  release();assert.deepEqual(await running,{...state,...metadata});
  const receipts=fs.readdirSync(f.directory).filter(n=>n.endsWith('.receipt')).map(n=>fs.readFileSync(path.join(f.directory,n),'utf8')).join('');
  assert.doesNotMatch(receipts+JSON.stringify(progress),/PRIVATE_|steps/);
});

for(const metadata of [{workflowName:42,executionKind:'workflow'},{workflowName:'Name'},{workflowName:'Name',executionKind:'task'}]) {
  test('client rejects malformed or mismatched presentation without replay: '+JSON.stringify(metadata),async t=>{
    let effects=0;const f=fixture(t,async()=>{effects++;return state;});
    const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'});
    const rejected=assert.rejects(running,/presentation|execution kind/);
    const request=fs.readdirSync(f.directory).find(n=>n.endsWith('.request')),id=request.slice(0,-8);
    fs.writeFileSync(path.join(f.directory,id+'.receipt'),JSON.stringify({protocol:1,owner:f.lease.token,id,status:'completed',checkpoint:{...state,...metadata}}));
    await rejected;assert.equal(effects,0);
  });
}

test('summary accepts legacy hosts and rejects invalid presentation at publication',()=>{
  const {executionSummary}=load('cli-plugin-requests');
  assert.deepEqual(executionSummary({...state,steps:[{output:'PRIVATE'}]}),state);
  assert.throws(()=>executionSummary({...state,workflowName:'Name'}),/presentation/);
});

test('distinct CLI requests overlap and cancellation never reaches their peer',async t=>{
  const entries=new Map(),finish=new Map();
  const f=fixture(t,async(command,signal,progress)=>{
    entries.set(command.workflowId,signal);
    const checkpoint={...state,workflowId:command.workflowId,runId:command.workflowId+'-run',phase:'in_flight'};
    await progress(checkpoint,{workflowName:'Shared name',executionKind:'workflow'});
    await new Promise(resolve=>{finish.set(command.workflowId,resolve);signal.addEventListener('abort',resolve,{once:true});});
    return {...checkpoint,workflowName:'Shared name',executionKind:'workflow',phase:signal.aborted?'failed':'completed'};
  });
  const a=f.request({workflowId:'a'});await f.host.poll();
  const b=f.request({workflowId:'b'});await f.host.poll();
  while(!finish.has('b'))await settle();
  const third=f.request({workflowId:'c'});await f.host.poll();assert.equal(f.receipt(third).status,'rejected');assert.match(f.receipt(third).error,/limit reached \(2\)/);
  fs.writeFileSync(path.join(f.directory,a+'.cancel'),'{}');await f.host.poll();
  assert.equal(entries.get('a').aborted,true);assert.equal(entries.get('b').aborted,false);
  finish.get('b')();await f.host.drain();
  assert.equal(f.receipt(a).checkpoint.runId,'a-run');assert.equal(f.receipt(b).checkpoint.runId,'b-run');
  assert.equal(f.receipt(b).checkpoint.phase,'completed');
  assert.equal(f.receipt(a).checkpoint.workflowName,'Shared name');assert.equal(f.receipt(b).checkpoint.workflowName,'Shared name');
  assert.equal(f.receipt(a).checkpoint.phase,'failed');
});

test('mailbox returns fixed admission reasons while keeping provider details private',async t=>{
  for(const [message,expected] of [['Execution resource is occupied (workspace or Git repository)','Execution resource is occupied'],['private-provider-value','Plugin execution or receipt publication failed']]) {
    const f=fixture(t,async()=>{throw new Error(message);});
    const id=f.request();await f.host.poll();await f.host.drain();
    assert.ok(f.receipt(id).error.startsWith(expected));assert.doesNotMatch(f.receipt(id).error,/private-provider-value/);
  }
});
test('external workflow editing uses the live owner, durable receipt and no execution or replay',async t=>{
  let effects=0,edits=0;
  const result={workflowId:'w',definitionHash:'a'.repeat(64)};
  const f=fixture(t,async()=>{effects++;return state;},async()=>{edits++;return result;});
  const running=requestPluginWorkflowEdit(f.runtime,{command:'edit-workflow',workflowId:'w',expectedHash:'b'.repeat(64),changes:{description:'new'}});
  await f.host.poll();await f.host.drain();assert.deepEqual(await running,result);
  await f.host.poll();assert.equal(edits,1);assert.equal(effects,0);
});
test('failed edit receipt never repeats an edit or falls back to execution',async t=>{
  let edits=0,effects=0;
  const f=fixture(t,async()=>{effects++;return state;},async()=>{edits++;throw Error('synthetic conflict');});
  const running=requestPluginWorkflowEdit(f.runtime,{command:'edit-workflow',workflowId:'w',expectedHash:'b'.repeat(64),changes:{name:'new'}});
  const rejected=assert.rejects(running,/Workflow edit failed.*keep Obsidian open.*Request/);
  await f.host.poll();await f.host.drain();await rejected;await f.host.poll();assert.equal(edits,1);assert.equal(effects,0);
});
test('old loaded host and oversized edit reject before publishing a request',async t=>{
 const f=fixture(t,async()=>state),command={command:'edit-workflow',workflowId:'w',expectedHash:'b'.repeat(64),changes:{name:'new'}};
 await assert.rejects(requestPluginWorkflowEdit(f.runtime,command),/reload the updated plugin once/);
 assert.equal(fs.readdirSync(f.directory).some(n=>n.endsWith('.request')),false);
 const g=fixture(t,async()=>state,async()=>({workflowId:'w',definitionHash:'a'.repeat(64)}));
 await assert.rejects(requestPluginWorkflowEdit(g.runtime,{...command,changes:{description:'x'.repeat(3*1024*1024)}}),/limit|maximum/);
 assert.equal(fs.readdirSync(g.directory).some(n=>n.endsWith('.request')),false);
});
test('mailbox heartbeat and acceptance flush asynchronously and recheck temporary identity before publication',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;});
  t.mock.method(fs,'fsyncSync',()=>assert.fail('recurring mailbox flush blocks input'));
  let release,entered;const entry=new Promise(resolve=>entered=resolve),barrier=new Promise(resolve=>release=resolve);
  const flush=fs.fsync;
  t.mock.method(fs,'fsync',(fd,callback)=>{entered(fd);void barrier.then(()=>flush(fd,callback));});
  const id=f.request();const polling=f.host.poll();await entry;
  assert.equal(effects,0);assert.equal(fs.existsSync(path.join(f.directory,id+'.receipt')),false);
  assert.equal(f.host.hasPendingWork,true);
  release();await polling;await f.host.drain();assert.equal(effects,1);assert.equal(f.receipt(id).status,'completed');
});
test('heartbeat flush yields and closing during it drains without recreating the host',async t=>{
  const f=fixture(t,async()=>state),file=path.join(f.directory,'host'),now=Date.now();
  t.mock.method(Date,'now',()=>now+2000);
  t.mock.method(fs,'fsyncSync',()=>assert.fail('heartbeat flush must leave the input thread'));
  let release,entered;const entry=new Promise(r=>entered=r),barrier=new Promise(r=>release=r),flush=fs.fsync;
  t.mock.method(fs,'fsync',(fd,callback)=>{entered();void barrier.then(()=>flush(fd,callback));});
  const polling=f.host.poll();await entry;
  assert.equal(f.host.hasPendingWork,true);f.host.close();assert.equal(fs.existsSync(file),false);
  release();await polling;await f.host.drain();assert.equal(f.host.hasPendingWork,false);assert.equal(fs.existsSync(file),false);
});
test('temporary changed during asynchronous acceptance is preserved and cannot authorize effects',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;}),flush=fs.fsync;
  let altered;
  t.mock.method(fs,'fsync',(fd,callback)=>{
    if(!altered){altered=fs.readdirSync(f.directory).find(n=>n.endsWith('.tmp'));fs.writeFileSync(path.join(f.directory,altered),'synthetic foreign temporary');}
    flush(fd,callback);
  });
  const id=f.request();await f.host.poll();await f.host.drain();
  assert.equal(effects,0);assert.equal(f.receipt(id).status,'failed');
  assert.equal(fs.readFileSync(path.join(f.directory,altered),'utf8'),'synthetic foreign temporary');
  await f.host.poll();assert.equal(effects,0);
});
test('JSON null and malformed requests are rejected without disabling the receiver',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;});
  for(const contents of ['null','{','[]','"text"']) {
    const id=randomUUID();fs.writeFileSync(path.join(f.directory,id+'.request'),contents);
    await f.host.poll();assert.equal(f.receipt(id).status,'rejected');
  }
  const valid=f.request();await f.host.poll();await f.host.drain();assert.equal(effects,1);assert.equal(f.receipt(valid).status,'completed');
});
test('durable acceptance precedes effects and repeated polls never repeat an accepted request',async t=>{
  let effects=0,f;
  f=fixture(t,async()=>{effects++;const receipts=fs.readdirSync(f.directory).filter(n=>n.endsWith('.receipt'));assert.equal(JSON.parse(fs.readFileSync(path.join(f.directory,receipts[0]))).status,'accepted');return state;});
  const id=f.request();await f.host.poll();await f.host.drain();
  for(let i=0;i<4;i++)await f.host.poll();
  assert.equal(effects,1);assert.equal(f.receipt(id).status,'completed');
});
test('expired, wrong-owner, malformed, cancelled and concurrent requests have no effects',async t=>{
  let finish,effects=0;const f=fixture(t,async()=>{effects++;return new Promise(resolve=>finish=resolve);});
  for(const changes of [{expiresAt:0},{owner:randomUUID()},{command:'erase'},{taskId:'t'},{command:'resume'},{expiresAt:Date.now()+120000}]){
    const id=f.request(changes);await f.host.poll();assert.equal(f.receipt(id).status,'rejected');
  }
  const cancelled=f.request();fs.writeFileSync(path.join(f.directory,cancelled+'.cancel'),'{}');await f.host.poll();assert.equal(f.receipt(cancelled).status,'rejected');
  assert.equal(effects,0);
  const first=f.request();await f.host.poll();const second=f.request();await f.host.poll();
  assert.equal(effects,1);assert.equal(f.receipt(second).status,'rejected');
  finish(state);await f.host.drain();assert.equal(f.receipt(first).status,'completed');
});
test('client gets progress and result; closing host never triggers a second executor',async t=>{
  let finish,effects=0;const completed=new Promise(resolve=>finish=resolve),progress=[];
  const f=fixture(t,async(command,signal,report)=>{
    effects++;await report({...state,phase:'in_flight'});await completed;return state;
  });
  const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'},undefined,s=>progress.push(s));
  // A latest-state receipt may legitimately coalesce short-lived progress between
  // client polls. Hold execution until the real client observes this boundary.
  try {await f.host.poll();await until(()=>progress.some(s=>s.phase==='in_flight'));}
  finally {finish();}
  assert.deepEqual(await running,state);assert.equal(effects,1);
  f.host.close();await assert.rejects(requestPluginExecution(f.runtime,{command:'run',workflowId:'w'}));
  assert.equal(effects,1);
});
test('cancelling the CLI wait requests cooperative stop and preserves accepted receipt',async t=>{
  let signal,finish;const f=fixture(t,async(command,s)=>{signal=s;return new Promise(resolve=>finish=resolve);});
  const controller=new AbortController(),running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'},controller.signal);
  const rejected=assert.rejects(running,/cancellation requested.*Request/);
  await f.host.poll();controller.abort();await rejected;await f.host.poll();assert.equal(signal.aborted,true);
  finish({...state,phase:'ready'});await settle();
});
test('lost owner after acceptance reports uncertainty without retrying effects',async t=>{
  let finish,effects=0;const f=fixture(t,async()=>{effects++;return new Promise(resolve=>finish=resolve);});
  const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'});
  const rejected=assert.rejects(running,/unavailable.*Request/);
  await f.host.poll();f.host.close();await rejected;assert.equal(effects,1);
  finish(state);await settle();
});
test('invalid result cannot be mistaken for an absent host and fall back',async t=>{
  const f=fixture(t,async()=>state),running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'});
  const rejected=assert.rejects(running,/Missing CLI result checkpoint/);
  const name=fs.readdirSync(f.directory).find(n=>n.endsWith('.request')),id=name.slice(0,-8);
  fs.writeFileSync(path.join(f.directory,id+'.receipt'),JSON.stringify({protocol:1,owner:f.lease.token,id,status:'completed'}));await rejected;
});
test('request file hard links are rejected without reading or modifying their target',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;}),id=randomUUID();
  const target=path.join(f.runtime,'unrelated');fs.writeFileSync(target,'{"private":"preserved"}');
  fs.linkSync(target,path.join(f.directory,id+'.request'));await f.host.poll();await settle();
  assert.equal(effects,0);assert.equal(f.receipt(id).status,'rejected');assert.equal(fs.readFileSync(target,'utf8'),'{"private":"preserved"}');
});

// Inject only at the filesystem boundary; real mailbox files, readers and leases
// still run. A reader sharing a Windows receipt can transiently deny rename.
function denyReceiptRenames(t,select) {
  const rename=fs.renameSync;let failures=0;
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(String(to).endsWith('.receipt')) {
      const value=JSON.parse(fs.readFileSync(from,'utf8'));
      if(select(value,failures)){failures++;throw Object.assign(new Error('synthetic sharing violation'),{code:'EPERM'});}
    }
    return rename(from,to);
  });
  return ()=>failures;
}
async function until(predicate,ms=4000) {
  const end=Date.now()+ms;
  while(!predicate()){assert.ok(Date.now()<end,'bounded mailbox watchdog');await new Promise(r=>setTimeout(r,5));}
}
for(const stage of ['accepted','running','completed']) {
  test(`receipt EPERM transient at ${stage} yields, preserves atomic reads and executes once`,async t=>{
    let effects=0,f;
    f=fixture(t,async(command,signal,report)=>{
      assert.equal(f.receipt(id).status,'accepted','durable acceptance before effects');
      await report({...state,phase:'in_flight',revision:1});
      effects++;return state;
    });
    const count=denyReceiptRenames(t,(v,n)=>v.status===stage&&n<3);
    const id=f.request();let ticks=0;const seen=[];
    const timer=setInterval(()=>{ticks++;const file=path.join(f.directory,id+'.receipt');if(fs.existsSync(file))seen.push(JSON.parse(fs.readFileSync(file,'utf8')).status);},1);
    try {
      await f.host.poll();await until(()=>fs.existsSync(path.join(f.directory,id+'.receipt'))&&f.receipt(id).status==='completed');
      await f.host.drain();for(let i=0;i<4;i++)await f.host.poll();
      assert.equal(effects,1);assert.equal(count(),3);assert.ok(ticks>=2,'retries let other input run');
      assert.ok(seen.every(s=>['accepted','running','completed'].includes(s)));
      assert.deepEqual(fs.readdirSync(f.directory).filter(n=>n.endsWith('.tmp')),[]);
    }finally{clearInterval(timer);}
  });
  test(`receipt EPERM persistent at ${stage} stops with identity and no replay`,async t=>{
    const controller=new AbortController(),watchdog=setTimeout(()=>controller.abort(),8000);
    t.after(()=>clearTimeout(watchdog));
    let effects=0;const f=fixture(t,async(command,signal,report)=>{
      await report({...state,phase:'in_flight',revision:1});effects++;return state;
    });
    denyReceiptRenames(t,v=>v.status===stage||v.status==='failed');
    const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'},controller.signal);
    const rejected=assert.rejects(running,/Request [a-f0-9-]+.*inspect status and receipt/);
    await f.host.poll();await rejected;
    await assert.rejects(f.host.drain(),/receipt|publication/i);
    assert.equal(effects,stage==='completed'?1:0);
    await assert.rejects(f.host.poll());assert.equal(effects,stage==='completed'?1:0);
  });
}
test('unawaited progress remains ordered before terminal publication',async t=>{
  const f=fixture(t,async(command,signal,report)=>{report({...state,revision:1,phase:'in_flight'});report(state);return state;});
  denyReceiptRenames(t,(v,n)=>v.status==='running'&&n<2);
  const id=f.request();await f.host.poll();await f.host.drain();
  assert.equal(f.receipt(id).status,'completed');assert.deepEqual(f.receipt(id).checkpoint,state);
});
test('failed terminal publication reports uncertainty even with a completed checkpoint and a live host',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;});
  denyReceiptRenames(t,v=>v.status==='completed');
  const running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'});
  const rejected=assert.rejects(running,/publication failed.*Request/);
  await f.host.poll();await rejected;await f.host.drain();
  const name=fs.readdirSync(f.directory).find(n=>n.endsWith('.request')),id=name.slice(0,-8);
  assert.equal(f.receipt(id).status,'failed');assert.ok(fs.existsSync(path.join(f.directory,'host')));
  await f.host.poll();assert.equal(effects,1);
});
test('late progress cannot replace a terminal receipt or write after host drain',async t=>{
  let late;const f=fixture(t,async(command,signal,report)=>{late=report;return state;});
  const id=f.request();await f.host.poll();await f.host.drain();
  f.host.close();f.release();
  await late({...state,phase:'in_flight',revision:1});
  assert.equal(f.receipt(id).status,'completed');assert.deepEqual(f.receipt(id).checkpoint,state);
});
test('closing during acceptance drains retries before lease release and starts no effects',async t=>{
  let effects=0;const f=fixture(t,async()=>{effects++;return state;});
  const count=denyReceiptRenames(t,(v,n)=>v.status==='accepted'&&n<2);
  const id=f.request(),polling=f.host.poll();await until(()=>count()>0);
  f.host.close();assert.equal(f.host.hasPendingWork,true);assert.ok(fs.existsSync(path.join(f.runtime,'execution.lock')));
  await polling;await f.host.drain();assert.equal(f.host.hasPendingWork,false);assert.equal(effects,0);
  assert.equal(f.receipt(id).status,'failed');
});
test('stale host heartbeat bounds accepted CLI wait without treating completed progress as success',async t=>{
  const controller=new AbortController(),watchdog=setTimeout(()=>controller.abort(),1500);
  t.after(()=>clearTimeout(watchdog));
  const f=fixture(t,async()=>state),running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'},controller.signal);
  const rejected=assert.rejects(running,/unavailable|heartbeat|publication/);
  const name=fs.readdirSync(f.directory).find(n=>n.endsWith('.request')),id=name.slice(0,-8);
  fs.writeFileSync(path.join(f.directory,id+'.receipt'),JSON.stringify({protocol:1,owner:f.lease.token,id,status:'running',checkpoint:state}));
  fs.writeFileSync(path.join(f.directory,'host'),JSON.stringify({protocol:1,owner:f.lease.token,pid:process.pid,heartbeatAt:Date.now()-60000}));
  await rejected;assert.equal(f.receipt(id).status,'running');
});
test('accepted CLI wait has a monotonic deadline even when host heartbeats stay fresh',async t=>{
  let now=0;t.mock.method(require('node:perf_hooks').performance,'now',()=>now);
  const controller=new AbortController(),watchdog=setTimeout(()=>controller.abort(),1500);
  t.after(()=>clearTimeout(watchdog));
  const f=fixture(t,async()=>state),running=requestPluginExecution(f.runtime,{command:'run',workflowId:'w'},controller.signal);
  const rejected=assert.rejects(running,/wait deadline.*Request .*run aa11.*inspect status and receipt/);
  const name=fs.readdirSync(f.directory).find(n=>n.endsWith('.request')),id=name.slice(0,-8);
  fs.writeFileSync(path.join(f.directory,id+'.receipt'),JSON.stringify({protocol:1,owner:f.lease.token,id,status:'running',checkpoint:state}));
  now=24*60*60*1000+1;await rejected;assert.equal(f.receipt(id).status,'running');
});
test('heartbeat renewal never overwrites or removes a descriptor with changed identity',async t=>{
  const f=fixture(t,async()=>state),file=path.join(f.directory,'host');
  const changed=JSON.stringify({protocol:1,owner:randomUUID(),pid:process.pid,heartbeatAt:Date.now()});
  fs.writeFileSync(file,changed);
  const now=Date.now();t.mock.method(Date,'now',()=>now+2000);
  await assert.rejects(f.host.poll(),/publication failed/);
  assert.equal(fs.readFileSync(file,'utf8'),changed);await assert.rejects(f.host.drain());
});

test('large edit travels through mailbox intact and keeps receipts small',async t=>{
 const {applyWorkflowEdit,workflowEditHash}=load('workflow-edit');const workflow={id:'w',steps:[{id:'s',stepKind:'code',code:'old',codeAllowFiles:false}],output:'history'};
 let saved;const f=fixture(t,async()=>{throw Error('must not execute');},c=>applyWorkflowEdit({settings:{workflows:[workflow]},assertIdle(){},async save(validate){validate();saved=JSON.parse(JSON.stringify(workflow));}},c));
 const code='á😀\n"\\'.repeat(40000),command={command:'edit-workflow',workflowId:'w',expectedHash:workflowEditHash(workflow),changes:{stepChanges:[{id:'s',code}]}};
 const pending=requestPluginWorkflowEdit(f.runtime,command);await f.host.poll();const result=await pending;
 assert.equal(saved.steps[0].code,code);assert.equal(saved.output,'history');assert.equal(saved.steps[0].codeAllowFiles,false);assert.equal(result.definitionHash,workflowEditHash(workflow));
 for(const file of fs.readdirSync(f.directory).filter(n=>n.endsWith('.receipt')))assert.ok(fs.statSync(path.join(f.directory,file)).size<65536);
});
test('large edit rejects an older host before publishing any request',async t=>{
 const f=fixture(t,async()=>state,async()=>({workflowId:'w',definitionHash:'a'.repeat(64)}));const file=path.join(f.directory,'host'),descriptor=JSON.parse(fs.readFileSync(file));delete descriptor.workflowEditMaxChangesBytes;fs.writeFileSync(file,JSON.stringify(descriptor));
 await assert.rejects(requestPluginWorkflowEdit(f.runtime,{command:'edit-workflow',workflowId:'w',expectedHash:'a'.repeat(64),changes:{description:'x'.repeat(307200)}}),/58000.*307218/);
 assert.equal(fs.readdirSync(f.directory).some(n=>n.endsWith('.request')),false);
});
test('oversized non-edit requests still reject at the original transport limit',async t=>{
 let effects=0;const f=fixture(t,async()=>{effects++;return state;});const id=f.request({extra:'x'.repeat(70000)});await f.host.poll();assert.equal(f.receipt(id).status,'rejected');assert.equal(effects,0);
});

test('edit envelope exact maximum is accepted and excess rejects with numeric diagnostic',async t=>{
 const {WORKFLOW_EDIT_MAX_REQUEST_BYTES:max}=load('workflow-edit');let edits=0;const f=fixture(t,async()=>state,async()=>{edits++;return {workflowId:'w',definitionHash:'a'.repeat(64)};});
 const writeSized=(size)=>{const id=randomUUID(),data={protocol:1,owner:f.lease.token,id,command:'edit-workflow',workflowId:'w',expectedHash:'b'.repeat(64),changes:{description:'small'},expiresAt:Date.now()+30000,padding:''};data.padding='x'.repeat(size-Buffer.byteLength(JSON.stringify(data)));const text=JSON.stringify(data);assert.equal(Buffer.byteLength(text),size);fs.writeFileSync(path.join(f.directory,id+'.request'),text);return id;};
 const valid=writeSized(max);await f.host.poll();await f.host.drain();assert.equal(f.receipt(valid).status,'completed');assert.equal(edits,1);
 const excessive=writeSized(max+1);await f.host.poll();assert.equal(f.receipt(excessive).status,'rejected');assert.match(f.receipt(excessive).error,new RegExp((max+1)+'.*'+max));assert.equal(edits,1);
});
