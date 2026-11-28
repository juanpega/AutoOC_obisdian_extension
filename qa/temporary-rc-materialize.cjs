// QA only: rebuild from already-public base bytes and the reviewed skill delta.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path'), cp=require('node:child_process'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const ref='3efdd5354c4d08740bba19d26115079423917502', expected='9d8054cc13813f0cd8cb041bb956efa69c60d30d';
const archive='release/auto-oc-1.7.33.zip';
const patch=cp.execFileSync('git',['show','HEAD:qa/temporary-skill.patch']);
cp.execFileSync('git',['apply','--check','-'],{input:patch});
cp.execFileSync('git',['apply','-'],{input:patch});
cp.execFileSync(process.execPath,['scripts/package-release.mjs']);
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),'3abae4629b7ed9920100ae53dfb615d4ed32639e2142fd8b0d9eb9f8562f4775');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-index-'));
try {
  const git=args=>cp.execFileSync('git',args,{encoding:'utf8',env:{...process.env,GIT_INDEX_FILE:path.join(dir,'index')}});
  git(['read-tree',ref]);
  git(['add','--','execution-history-cleanup.ts','tests/execution-history.test.cjs','autooc-cli.cjs','autooc-runtime.cjs','main.js','release-integrity.json']);
  git(['add','-f','--','skills/autooc-runtime/SKILL.md',archive]);
  assert.equal(git(['write-tree']).trim(),expected);
  git(['diff','--exit-code','--','.',':!.github/workflows/ci.yml']);
} finally {fs.rmSync(dir,{recursive:true,force:true});}
console.log('Verified complete candidate tree '+expected+' and exact RC archive SHA-256.');
