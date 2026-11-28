// QA only: rebuild from already-public base bytes and the reviewed skill delta.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path'), cp=require('node:child_process'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const ref='3efdd5354c4d08740bba19d26115079423917502', expected='b9de2f594a2cf6b5c580fed2a115c7e38255046e';
const archive='release/auto-oc-1.7.33.zip';
const patch=cp.execFileSync('git',['show','HEAD:qa/temporary-skill.patch']);
cp.execFileSync('git',['apply','--check','-'],{input:patch});
cp.execFileSync('git',['apply','-'],{input:patch});
cp.execFileSync(process.execPath,['scripts/package-release.mjs']);
assert.equal(crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex'),'a9bec34e042718c448939aa8280124d21b4a9d7e00a56934d64dda0727d4366d');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-index-'));
try {
  const git=args=>cp.execFileSync('git',args,{encoding:'utf8',env:{...process.env,GIT_INDEX_FILE:path.join(dir,'index')}});
  git(['read-tree',ref]);
  git(['add','-f','--','skills/autooc-runtime/SKILL.md',archive]);
  assert.equal(git(['write-tree']).trim(),expected);
  git(['diff','--exit-code','--','.',':!.github/workflows/ci.yml']);
} finally {fs.rmSync(dir,{recursive:true,force:true});}
console.log('Verified complete candidate tree '+expected+' and exact RC archive SHA-256.');
