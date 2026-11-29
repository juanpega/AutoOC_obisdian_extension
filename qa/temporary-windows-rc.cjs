// Temporary PR-only check. The seven release files are extracted, never rebuilt.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict'), crypto = require('node:crypto'), cp = require('node:child_process');
const zip = path.resolve('release/auto-oc-1.7.35.zip');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
assert.equal(hash(fs.readFileSync(zip)), '85f929c734fb529c7ed95672e7e20c3a9e5c0269f9e8b3f93e097f988a739aab');
const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'autooc-rc-fixture-'));
const install = path.join(vault, '.obsidian', 'plugins', 'auto-oc');
fs.mkdirSync(install, {recursive: true});
cp.execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
  'Expand-Archive -LiteralPath $env:QA_ZIP -DestinationPath $env:QA_INSTALL'], {
  env: {...process.env, QA_ZIP: zip, QA_INSTALL: install}
});
const manifest = JSON.parse(fs.readFileSync(path.join(install, 'release-integrity.json')));
const names = ['main.js','manifest.json','styles.css','autooc-cli.cjs','autooc-runtime.cjs','skills/autooc-runtime/SKILL.md'];
const entries = fs.readdirSync(install,{recursive:true}).filter(p=>fs.statSync(path.join(install,p)).isFile()).map(p=>p.split(path.sep).join('/'));
assert.deepEqual(entries.sort(), [...names,'release-integrity.json'].sort());
assert.equal(manifest.version,'1.7.35');
assert.deepEqual(Object.keys(manifest.sha256).sort(), [...names].sort());
for (const p of names) assert.equal(hash(fs.readFileSync(path.join(install,p))),manifest.sha256[p],p);
const cli = (...args) => {
  const result = cp.spawnSync(process.execPath,[path.join(install,'autooc-cli.cjs'),...args],{cwd:vault,encoding:'utf8',timeout:90000});
  if (result.status !== 0) throw Error(JSON.stringify({verb:args[0],status:result.status,signal:result.signal,code:result.error?.code,diagnostic:result.stderr}));
  return JSON.parse(result.stdout);
};
assert.equal(cli('version').version,'1.7.35');
cli('help');
fs.writeFileSync(path.join(install,'data.json'),JSON.stringify({tasks:[],workflows:[{
  id:'smoke', name:'Synthetic two-step workflow', steps:[
    {id:'one',stepKind:'code',code:'output="one";'},
    {id:'two',stepKind:'code',codeAllowVault:true,code:'if(input!=="one")throw Error("handoff");vault.write("output.txt","verified");output="done";'}
  ]
}]}));
const run=cli('run','--vault',vault,'--workflow','smoke');
assert.equal(run.phase,'completed'); assert.match(run.runId,/^[a-zA-Z0-9-]+$/);
const journal=JSON.parse(fs.readFileSync(path.join(install,'runtime',run.runId+'.json')));
assert.equal(journal.runId,run.runId); assert.equal(journal.phase,'completed');
assert.deepEqual(journal.steps.map(s=>[s.stepId,s.status]),[['one','completed'],['two','completed']]);
assert.equal(fs.readFileSync(path.join(vault,'output.txt'),'utf8'),'verified');
console.log(JSON.stringify({version:manifest.version,sha256:hash(fs.readFileSync(zip)),journalPhase:journal.phase,workflow:'smoke',runId:run.runId,phase:run.phase,steps:journal.steps.map(s=>[s.stepId,s.status]),output:'verified'}));
