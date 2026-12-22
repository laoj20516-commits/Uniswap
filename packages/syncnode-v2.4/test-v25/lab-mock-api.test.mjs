import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mountLabApi } from '../server/lab/http.mjs';
import { createMockLabService } from '../server/lab/mock-lab-service.mjs';

async function withApp(run, serviceOpts = {}) {
  const app = express();
  app.use(express.json({ limit: '32kb' }));
  const service = createMockLabService(serviceOpts);
  mountLabApi(app, { service });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await run(base, service);
  } finally {
    await new Promise((r) => {
      server.closeAllConnections?.();
      server.close(r);
    });
  }
}

async function login(base, accountId = 'LAB-001') {
  return (
    await fetch(`${base}/api/lab/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accountId, network: 'nile' }),
    })
  ).json();
}

test('API01 health v1.1', async () => {
  await withApp(async (base) => {
    const body = await (await fetch(`${base}/api/lab/health`)).json();
    assert.equal(body.ok, true);
    assert.equal(body.version, '1.1');
    assert.equal(body.FINAL_RELEASE, 'BLOCKED');
    assert.equal(body.broadcastEnabled, false);
  });
});

test('ML04 account isolation + ML11 no broadcast', async () => {
  await withApp(async (base) => {
    const a = await login(base, 'LAB-001');
    const b = await login(base, 'LAB-002');
    assert.notEqual(a.session.address, b.session.address);
    const auth = {
      authorization: `Bearer ${a.token}`,
      'content-type': 'application/json',
    };
    const sim = await (
      await fetch(`${base}/api/lab/simulate`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ amount: '1' }),
      })
    ).json();
    assert.equal(sim.result.broadcast, false);
  });
});

test('P05/P06 device + approval replay reject ML08', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    await fetch(`${base}/api/lab/device/bind`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ deviceId: 'D1' }),
    });
    const ok = await (
      await fetch(`${base}/api/lab/approval`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ decision: 'approve', requestId: 'REQ-1' }),
      })
    ).json();
    assert.equal(ok.approval.status, 'APPROVED_LAB');
    const replay = await fetch(`${base}/api/lab/approval`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ decision: 'approve', requestId: 'REQ-1' }),
    });
    assert.equal(replay.status, 409);
    const body = await replay.json();
    assert.equal(body.code, 'LAB_APPROVAL_REPLAY');
  });
});

test('P08 illegal downgrade rejected ML10-style', async () => {
  await withApp(async (base) => {
    const { token } = await login(base, 'LAB-001');
    const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    await fetch(`${base}/api/lab/permissions`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ state: 'ACTIVE3' }),
    });
    const bad = await fetch(`${base}/api/lab/permissions`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ state: 'ACTIVE2' }),
    });
    assert.equal(bad.status, 403);
  });
});

test('ML07 expired session rejected', async () => {
  await withApp(
    async (base) => {
      const { token } = await login(base);
      await new Promise((r) => setTimeout(r, 30));
      const res = await fetch(`${base}/api/lab/session`, {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 401);
    },
    { sessionTtlMs: 10 },
  );
});

test('ML06 persist restore across service instances', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-mock-'));
  const persistPath = path.join(dir, 'store.json');
  const s1 = createMockLabService({ persistPath });
  const { token, session } = s1.login({ accountId: 'LAB-003' });
  assert.ok(token);
  const s2 = createMockLabService({ persistPath });
  const restored = s2.session(`Bearer ${token}`);
  assert.equal(restored.accountId, session.accountId);
});

test('ML12 audit has no secrets', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    await fetch(`${base}/api/lab/connect`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: '{}',
    });
    const audit = await (await fetch(`${base}/api/lab/audit`)).json();
    const blob = JSON.stringify(audit);
    assert.equal(blob.includes('privateKey'), false);
    assert.equal(blob.includes('mnemonic'), false);
  });
});
