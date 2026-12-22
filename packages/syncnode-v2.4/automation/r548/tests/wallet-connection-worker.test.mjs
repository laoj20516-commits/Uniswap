import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import express from 'express';
import { defaultAcl } from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { createR548Router } from '../http.mjs';
import { drainWalletConnectionWrites } from '../service.mjs';

const address = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';

test('connection evidence is serialized, ACL protected and rejected writes do not stop the queue', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-evidence-worker-'));
  const previous = process.env.R564_EVIDENCE;
  process.env.R564_EVIDENCE = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.R564_EVIDENCE;
    else process.env.R564_EVIDENCE = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const origin = 'https://syncnode.test';
  const { router, service } = createR548Router({ origin });
  const app = express();
  app.use(express.json(), router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const completed = [];
  const writes = ['first', 'second'].map(async bindingId => {
    const row = await service.recordWalletConnectionFromHttp({ address, bindingId });
    completed.push(row.pack.bindingId);
  });
  await Promise.all(writes);
  assert.deepEqual(completed, ['first', 'second']);

  const submit = (body) => fetch(`http://127.0.0.1:${server.address().port}/in-dapp/wallet-connection`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const res = await submit({ address: 'invalid' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).ok, false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'wallet-connection.json'))).bindingId, 'second');

  const occupied = path.join(dir, 'occupied');
  fs.mkdirSync(path.join(occupied, 'wallet-connection.json'), { recursive: true });
  process.env.R564_EVIDENCE = occupied;
  try {
    const response = await submit({ address, bindingId: 'blocked-publish' });
    assert.equal(response.ok, false);
    assert.equal((await response.json()).ok, false);
    assert.equal(fs.readdirSync(occupied).filter(name => /^wallet-connection-\d+-/.test(name)).length, 1);
  } finally {
    process.env.R564_EVIDENCE = dir;
  }

  if (process.platform === 'win32') {
    const originalOnce = Worker.prototype.once;
    const fault = t.mock.method(Worker.prototype, 'once', function (event, listener) {
      const result = originalOnce.call(this, event, listener);
      if (event === 'exit') void this.terminate();
      return result;
    });
    try {
      await assert.rejects(service.recordWalletConnectionFromHttp({ address, bindingId: 'interrupted' }),
        /evidence worker exited/);
    } finally {
      fault.mock.restore();
    }
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'wallet-connection.json'))).bindingId, 'second');
  }

  const finalWrite = service.recordWalletConnectionFromHttp({ address, bindingId: 'third' });
  const drained = drainWalletConnectionWrites();
  if (process.platform === 'win32') {
    assert.throws(() => service.recordWalletConnectionFromHttp({ address, bindingId: 'late' }),
      { code: 'EVIDENCE_BUSY' });
  }
  await drained;
  await finalWrite;
  const snapshots = fs.readdirSync(dir).filter(name => /^wallet-connection-\d+-[\da-f-]+\.json$/.test(name)).sort();
  assert.equal(snapshots.length, 3);
  assert.deepEqual(snapshots.map(name => JSON.parse(fs.readFileSync(path.join(dir, name))).bindingId).sort(),
    ['first', 'second', 'third']);
  const latest = path.join(dir, 'wallet-connection.json');
  assert.equal(JSON.parse(fs.readFileSync(latest)).bindingId, 'third');
  for (const file of [latest, ...snapshots.map(name => path.join(dir, name))]) {
    assert.deepEqual(defaultAcl().inspect(file).problems, []);
  }
});
