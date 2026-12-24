import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { persistDeviceOwners } from '../server/v24-device-owner-autobind.mjs';

const DEVICE = 'a'.repeat(64);
const OWNER = 'TCLBgkbfVkJroVBJVqBEsxtPNQEQMTQCLQ';
const busy = (code) => Object.assign(new Error(code), { code });

function configFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'device-owner-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'v25.local.json');
  fs.writeFileSync(file, JSON.stringify({ origin: 'https://localhost', v24DeviceOwners: {} }));
  return file;
}

test('should persist device bindings after transient Windows locks on the config clear', (t) => {
  const file = configFile(t);
  const realRename = fs.renameSync;
  let calls = 0;
  mock.method(fs, 'renameSync', (from, to) => {
    calls++;
    if (calls < 3) throw busy(calls === 1 ? 'EPERM' : 'EBUSY');
    return realRename(from, to);
  });
  t.after(() => mock.restoreAll());

  persistDeviceOwners(file, { [DEVICE]: [OWNER] }, [], undefined);

  assert.equal(calls, 3);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(saved.v24DeviceOwners, { [DEVICE]: [OWNER] });
  assert.deepEqual(saved.v24DeviceUnbound, []);
  assert.equal(saved.origin, 'https://localhost');
  assert.equal(fs.existsSync(file + '.tmp'), false);
});

test('should still fail the write when the config stays locked', (t) => {
  const file = configFile(t);
  const before = fs.readFileSync(file, 'utf8');
  mock.method(fs, 'renameSync', () => { throw busy('EACCES'); });
  t.after(() => mock.restoreAll());

  assert.throws(() => persistDeviceOwners(file, { [DEVICE]: [OWNER] }, [], undefined), { code: 'EACCES' });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'a failed write must leave the committed config untouched');
});
