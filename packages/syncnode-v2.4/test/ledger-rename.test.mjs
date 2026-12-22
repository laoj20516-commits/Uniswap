import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renameWithRetry } from '../server/ledger-rename.mjs';

const busy = (code) => Object.assign(new Error(code), { code });

test('should replace the ledger after transient Windows locks clear', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-rename-'));
  const from = path.join(dir, 'state.json.tmp');
  const to = path.join(dir, 'state.json');
  fs.writeFileSync(to, 'old');
  fs.writeFileSync(from, 'new');
  let calls = 0;
  const slept = [];
  renameWithRetry(from, to, {
    rename: (a, b) => {
      calls++;
      if (calls < 3) throw busy(calls === 1 ? 'EPERM' : 'EBUSY');
      return fs.renameSync(a, b);
    },
    sleep: (ms) => slept.push(ms),
  });
  assert.equal(fs.readFileSync(to, 'utf8'), 'new');
  assert.equal(fs.existsSync(from), false);
  assert.equal(calls, 3);
  assert.deepEqual(slept, [15, 30]);
});

test('should give up after the bounded retries so the relay still fails closed', () => {
  let calls = 0;
  assert.throws(
    () => renameWithRetry('a', 'b', { rename: () => { calls++; throw busy('EACCES'); }, sleep: () => {}, delays: [1, 1, 1] }),
    { code: 'EACCES' },
  );
  assert.equal(calls, 4);
});

test('should not retry non-transient errors', () => {
  let calls = 0;
  assert.throws(
    () => renameWithRetry('a', 'b', { rename: () => { calls++; throw busy('ENOENT'); }, sleep: () => {} }),
    { code: 'ENOENT' },
  );
  assert.equal(calls, 1);
});
