// Isolated diagnostic for the published plugin; no real vault or journal is opened.
// AUTOOC_TEST_REVISION optionally selects a local Git revision instead of the checkout.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const Module = require('node:module');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');

function validator(paths) {
  const cache = new Map();
  function load(name) {
    if (cache.has(name)) return cache.get(name).exports;
    const file = path.join(root, name + '.ts');
    const m = new Module(file, module);
    cache.set(name, m);
    const revision = process.env.AUTOOC_TEST_REVISION;
    const source = revision
      ? execFileSync('git', ['show', `${revision}:${name}.ts`], { cwd: root, encoding: 'utf8' })
      : fs.readFileSync(file, 'utf8');
    m.require = id => id === 'path' || id === 'node:path' ? paths
      : id.startsWith('./') ? load(id.slice(2)) : require(id);
    m._compile(ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020
    } }).outputText, file);
    return m.exports;
  }
  return load('execution-journal').validateExecutionCheckpoint;
}

function history() {
  const hash = 'a'.repeat(64);
  return {
    schemaVersion: 1, runId: 'example', workflowId: 'workflow', definitionHash: hash,
    revision: 3, phase: 'failed', nextStepId: null,
    steps: [{ stepId: 'one', status: 'failed', output: '', result: { succeeded: false, cancelled: true, output: '' } }],
    disposition: {
      runId: 'example', workflowId: 'workflow', definitionHash: hash, previousRevision: 2,
      at: '2026-11-01T00:00:00Z', reason: 'Synthetic historical decision', outcome: 'unknown',
      acknowledgedUnknownEffects: true, causes: ['0:cancelled'],
      snapshot: 'disposition-example-2.snapshot', snapshotHash: hash,
      vault: 'C:\\example', installationDirectory: 'C:\\example\\plugin',
      runtimeDirectory: 'C:\\example\\plugin\\runtime',
      vaultIdentity: 'v', installationIdentity: 'i', runtimeIdentity: 'r'
    }
  };
}

for (const [label, paths] of [['Windows', path.win32], ['POSIX', path.posix]]) {
  test(`${label} reads the same Windows history and preserves identity checks`, () => {
    const validate = validator(paths);
    const record = history();
    assert.doesNotThrow(() => validate(record));
    assert.deepEqual(record, history());
    const {vault, installationDirectory, runtimeDirectory, vaultIdentity, installationIdentity, runtimeIdentity} = record.disposition;
    record.historyPolicy = {schemaVersion:1, retainResolvedExecutions:false, vault, installationDirectory, runtimeDirectory, vaultIdentity, installationIdentity, runtimeIdentity};
    assert.doesNotThrow(() => validate(record));
    assert.throws(() => validate({...record,historyPolicy:{...record.historyPolicy,vault:'C:relative'}}), /Invalid execution history policy/);
    record.disposition.runId = 'other';
    assert.throws(() => validate(record), /Invalid terminal disposition/);
    record.disposition = { ...history().disposition, runtimeDirectory: 'relative/runtime' };
    assert.throws(() => validate(record), /Invalid terminal disposition/);
  });
}
