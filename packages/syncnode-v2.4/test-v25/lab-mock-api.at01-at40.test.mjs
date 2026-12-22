/**
 * P11 extended regression AT01—AT40 (keeps original 7 in lab-mock-api.test.mjs).
 * No new core modules — exercises existing Lab Mock runtime + static entry contracts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountLabApi } from '../server/lab/http.mjs';
import { createMockLabService } from '../server/lab/mock-lab-service.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V24 = path.resolve(__dirname, '..');
const ORG_LAB = path.resolve(
  V24,
  '../sync-node-tron/upstream/tronlink/tronlink-org-lab',
);
const PWA_LAB = path.join(V24, 'web/pwa/lab');

function read(p) {
  return fs.readFileSync(p, 'utf8');
}

function exists(p) {
  return fs.existsSync(p);
}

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

function authHeaders(token) {
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

// ─── AT01—AT04 page entry & route consistency ───────────────────────────────

test('AT01 root login.html loads Mock Login without redirect', () => {
  const html = read(path.join(ORG_LAB, 'login.html'));
  assert.match(html, /LAB \/ MOCK WALLET/);
  assert.match(html, /mock-shared\/login-app\.js/);
  assert.equal(/location\.href\s*=\s*['"].*unified-lab/.test(html), false);
  assert.equal(/meta[^>]+http-equiv\s*=\s*["']refresh/i.test(html), false);
  assert.equal(/window\.location\s*=/.test(html), false);
});

test('AT02 lab/login.html is compact phone Mock Login', () => {
  const html = read(path.join(ORG_LAB, 'lab/login.html'));
  assert.match(html, /LAB \/ MOCK WALLET/);
  assert.ok(exists(path.join(ORG_LAB, 'lab/login.html')));
});

test('AT03 unified-lab console entry exists with Mock badge', () => {
  const idx = read(path.join(ORG_LAB, 'unified-lab/index.html'));
  assert.match(idx, /LAB \/ MOCK WALLET|MOCK|unified/i);
  assert.ok(exists(path.join(ORG_LAB, 'unified-lab/login.html')));
});

test('AT04 V2.5 /pwa/lab login uses /api/lab only', () => {
  const html = read(path.join(PWA_LAB, 'login.html'));
  const client = read(path.join(PWA_LAB, 'lab-client.js'));
  assert.match(html, /LAB \/ MOCK WALLET/);
  assert.match(client, /\/api\/lab/);
  assert.equal(client.includes('/api/r548'), false);
  assert.equal(client.includes('/api/wallet'), false);
});

// ─── AT05—AT08 account & session isolation ──────────────────────────────────

test('AT05 three lab accounts listed with distinct addresses', async () => {
  await withApp(async (base) => {
    const body = await (await fetch(`${base}/api/lab/accounts`)).json();
    assert.equal(body.accounts.length, 3);
    const addrs = new Set(body.accounts.map((a) => a.address));
    assert.equal(addrs.size, 3);
  });
});

test('AT06 concurrent sessions for different accounts stay isolated', async () => {
  await withApp(async (base) => {
    const a = await login(base, 'LAB-001');
    const b = await login(base, 'LAB-002');
    assert.notEqual(a.token, b.token);
    assert.notEqual(a.session.sessionId, b.session.sessionId);
    assert.notEqual(a.session.address, b.session.address);
  });
});

test('AT07 session endpoint returns LAB_MOCK mode and blocked real channel', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/session`, { headers: authHeaders(token) })
    ).json();
    assert.equal(body.session.mode, 'LAB_MOCK');
    assert.equal(body.session.realChannelBlocked, true);
    assert.equal(body.session.broadcastEnabled, false);
    assert.match(body.session.badge, /LAB \/ MOCK WALLET/);
  });
});

test('AT08 unknown account login rejected', async () => {
  await withApp(async (base) => {
    const res = await fetch(`${base}/api/lab/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accountId: 'REAL-WALLET-001' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, 'LAB_ACCOUNT_UNKNOWN');
  });
});

// ─── AT09—AT12 device bind / revoke / expire / restore ──────────────────────

test('AT09 device bind registers BOUND_LAB', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/device/bind`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ deviceId: 'IPHONE-LAB-1' }),
      })
    ).json();
    assert.equal(body.device.status, 'BOUND_LAB');
    assert.equal(body.device.deviceId, 'IPHONE-LAB-1');
    assert.equal(body.device.bound, true);
  });
});

test('AT10 device revoke clears bound flag', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const h = authHeaders(token);
    await fetch(`${base}/api/lab/device/bind`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ deviceId: 'D-REV' }),
    });
    const body = await (
      await fetch(`${base}/api/lab/device/revoke`, { method: 'POST', headers: h, body: '{}' })
    ).json();
    assert.equal(body.device.status, 'REVOKED');
    assert.equal(body.device.bound, false);
  });
});

test('AT11 device expires after ttl', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const h = authHeaders(token);
    await fetch(`${base}/api/lab/device/bind`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ deviceId: 'D-TTL', ttlMs: 15 }),
    });
    await new Promise((r) => setTimeout(r, 40));
    const st = await (
      await fetch(`${base}/api/lab/device/status`, { headers: h })
    ).json();
    assert.equal(st.device.status, 'EXPIRED');
    assert.equal(st.device.bound, false);
  });
});

test('AT12 device binding survives persist restore', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-at12-'));
  const persistPath = path.join(dir, 'store.json');
  const s1 = createMockLabService({ persistPath });
  const { token } = s1.login({ accountId: 'LAB-001' });
  s1.bindDevice(`Bearer ${token}`, { deviceId: 'PERSIST-D1' });
  const s2 = createMockLabService({ persistPath });
  const device = s2.deviceStatus(`Bearer ${token}`);
  assert.equal(device.deviceId, 'PERSIST-D1');
  assert.equal(device.status, 'BOUND_LAB');
});

// ─── AT13—AT16 approval / reject / timeout / replay ─────────────────────────

test('AT13 approval approve sets APPROVED_LAB', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/approval`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ decision: 'approve', requestId: 'AT13' }),
      })
    ).json();
    assert.equal(body.approval.status, 'APPROVED_LAB');
  });
});

test('AT14 approval reject sets REJECTED_LAB', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/approval`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ decision: 'reject', requestId: 'AT14' }),
      })
    ).json();
    assert.equal(body.approval.status, 'REJECTED_LAB');
  });
});

test('AT15 approval timeout sets TIMEOUT_LAB', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/approval`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ decision: 'timeout', requestId: 'AT15' }),
      })
    ).json();
    assert.equal(body.approval.status, 'TIMEOUT_LAB');
  });
});

test('AT16 approval replay rejected with 409', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const h = authHeaders(token);
    const payload = JSON.stringify({ decision: 'approve', requestId: 'AT16-R' });
    await fetch(`${base}/api/lab/approval`, { method: 'POST', headers: h, body: payload });
    const replay = await fetch(`${base}/api/lab/approval`, {
      method: 'POST',
      headers: h,
      body: payload,
    });
    assert.equal(replay.status, 409);
    assert.equal((await replay.json()).code, 'LAB_APPROVAL_REPLAY');
  });
});

// ─── AT17—AT20 synthetic KeyVault ───────────────────────────────────────────

test('AT17 keyvault returns synthetic configured vault', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/keyvault`, { headers: authHeaders(token) })
    ).json();
    assert.equal(body.keyVault.configured, true);
    assert.equal(body.keyVault.integrityVerified, true);
    assert.match(body.keyVault.note, /cannot authorize production/i);
  });
});

test('AT18 vault materialHints differ per account', async () => {
  await withApp(async (base) => {
    const a = await login(base, 'LAB-001');
    const b = await login(base, 'LAB-002');
    const va = await (
      await fetch(`${base}/api/lab/keyvault`, { headers: authHeaders(a.token) })
    ).json();
    const vb = await (
      await fetch(`${base}/api/lab/keyvault`, { headers: authHeaders(b.token) })
    ).json();
    assert.notEqual(va.keyVault.materialHint, vb.keyVault.materialHint);
  });
});

test('AT19 vault response has no privateKey or mnemonic fields', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/keyvault`, { headers: authHeaders(token) })
    ).json();
    const blob = JSON.stringify(body);
    assert.equal(blob.includes('privateKey'), false);
    assert.equal(blob.includes('mnemonic'), false);
    assert.equal(blob.includes('password'), false);
  });
});

test('AT20 session pipeline s09 reports LAB_VAULT_OK', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/session`, { headers: authHeaders(token) })
    ).json();
    assert.equal(body.session.pipeline.s09_keyVault, 'LAB_VAULT_OK');
  });
});

// ─── AT21—AT24 permission state machine ─────────────────────────────────────

test('AT21 forward permission transition ACTIVE3 allowed from OWNER', async () => {
  await withApp(async (base) => {
    const { token } = await login(base, 'LAB-001');
    const body = await (
      await fetch(`${base}/api/lab/permissions`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ state: 'ACTIVE3' }),
      })
    ).json();
    assert.equal(body.to, 'ACTIVE3');
  });
});

test('AT22 illegal downgrade ACTIVE3→ACTIVE2 rejected 403', async () => {
  await withApp(async (base) => {
    const { token } = await login(base, 'LAB-001');
    const h = authHeaders(token);
    await fetch(`${base}/api/lab/permissions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ state: 'ACTIVE3' }),
    });
    const bad = await fetch(`${base}/api/lab/permissions`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ state: 'ACTIVE2' }),
    });
    assert.equal(bad.status, 403);
    assert.equal((await bad.json()).code, 'LAB_PERM_ILLEGAL');
  });
});

test('AT23 invalid permission state rejected', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const bad = await fetch(`${base}/api/lab/permissions`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ state: 'PRODUCTION_OWNER' }),
    });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).code, 'LAB_PERM_INVALID');
  });
});

test('AT24 permission flags are simulated-only note', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/permissions`, { headers: authHeaders(token) })
    ).json();
    assert.match(body.permissions.note, /not on-chain/i);
  });
});

// ─── AT25—AT28 virtual ledger ───────────────────────────────────────────────

test('AT25 simulate debit updates virtual balance', async () => {
  await withApp(async (base) => {
    const { token, session } = await login(base, 'LAB-001');
    const before = Number(session.ledger.balanceUsdt);
    const sim = await (
      await fetch(`${base}/api/lab/simulate`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ amount: '10' }),
      })
    ).json();
    assert.equal(sim.result.broadcast, false);
    assert.equal(sim.result.ledger, 'VIRTUAL');
    assert.equal(Number(sim.result.after), before - 10);
  });
});

test('AT26 insufficient virtual balance returns 402', async () => {
  await withApp(async (base) => {
    const { token } = await login(base, 'LAB-003');
    const res = await fetch(`${base}/api/lab/simulate`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ amount: '99999' }),
    });
    assert.equal(res.status, 402);
    assert.equal((await res.json()).code, 'LAB_INSUFFICIENT');
  });
});

test('AT27 rollback restores balance', async () => {
  await withApp(async (base) => {
    const { token, session } = await login(base, 'LAB-001');
    const before = session.ledger.balanceUsdt;
    const sim = await (
      await fetch(`${base}/api/lab/simulate`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ amount: '5', rollback: true }),
      })
    ).json();
    assert.equal(sim.result.rolledBack, true);
    assert.equal(sim.result.after === before || sim.result.before === before, true);
    const sess = await (
      await fetch(`${base}/api/lab/session`, { headers: authHeaders(token) })
    ).json();
    assert.equal(sess.session.ledger.balanceUsdt, before);
  });
});

test('AT28 ledger mutations do not affect sibling account', async () => {
  await withApp(async (base) => {
    const a = await login(base, 'LAB-001');
    const b = await login(base, 'LAB-002');
    const balB = b.session.ledger.balanceUsdt;
    await fetch(`${base}/api/lab/simulate`, {
      method: 'POST',
      headers: authHeaders(a.token),
      body: JSON.stringify({ amount: '50' }),
    });
    const sessB = await (
      await fetch(`${base}/api/lab/session`, { headers: authHeaders(b.token) })
    ).json();
    assert.equal(sessB.session.ledger.balanceUsdt, balB);
  });
});

// ─── AT29—AT32 console & audit ──────────────────────────────────────────────

test('AT29 console snapshot lists accounts and sessions', async () => {
  await withApp(async (base) => {
    await login(base, 'LAB-001');
    const snap = await (await fetch(`${base}/api/lab/console`)).json();
    assert.equal(snap.FINAL_RELEASE, 'BLOCKED');
    assert.ok(snap.accounts.length >= 3);
    assert.ok(snap.sessions.length >= 1);
    assert.equal(snap.health.broadcastEnabled, false);
  });
});

test('AT30 audit channel is LAB_MOCK only', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    await fetch(`${base}/api/lab/connect`, {
      method: 'POST',
      headers: authHeaders(token),
      body: '{}',
    });
    const audit = await (await fetch(`${base}/api/lab/audit`)).json();
    assert.ok(audit.audit.length > 0);
    for (const row of audit.audit) {
      assert.equal(row.channel, 'LAB_MOCK');
    }
  });
});

test('AT31 audit export has no secrets', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    await fetch(`${base}/api/lab/device/bind`, {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({ deviceId: 'AUD' }),
    });
    const audit = await (await fetch(`${base}/api/lab/audit?limit=100`)).json();
    const blob = JSON.stringify(audit);
    assert.equal(blob.includes('privateKey'), false);
    assert.equal(blob.includes('mnemonic'), false);
    assert.equal(/Bearer\s+[A-Za-z0-9_-]{20,}/.test(blob), false);
  });
});

test('AT32 logout invalidates session then console drops it', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    await fetch(`${base}/api/lab/logout`, {
      method: 'POST',
      headers: authHeaders(token),
      body: '{}',
    });
    const sess = await fetch(`${base}/api/lab/session`, { headers: authHeaders(token) });
    assert.equal(sess.status, 401);
    const snap = await (await fetch(`${base}/api/lab/console`)).json();
    assert.equal(
      snap.sessions.some((s) => s.tokenHint && JSON.stringify(s).includes(token)),
      false,
    );
  });
});

// ─── AT33—AT36 restart & recovery ───────────────────────────────────────────

test('AT33 persist restores session after new service instance', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-at33-'));
  const persistPath = path.join(dir, 'store.json');
  const s1 = createMockLabService({ persistPath });
  const { token, session } = s1.login({ accountId: 'LAB-002' });
  const s2 = createMockLabService({ persistPath });
  const restored = s2.session(`Bearer ${token}`);
  assert.equal(restored.accountId, session.accountId);
  assert.equal(restored.mode, 'LAB_MOCK');
});

test('AT34 persist restores permissions and ledger', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-at34-'));
  const persistPath = path.join(dir, 'store.json');
  const s1 = createMockLabService({ persistPath });
  const { token } = s1.login({ accountId: 'LAB-001' });
  s1.setPermission(`Bearer ${token}`, { state: 'ACTIVE3' });
  s1.simulate(`Bearer ${token}`, { amount: '3' });
  const mid = s1.session(`Bearer ${token}`);
  const s2 = createMockLabService({ persistPath });
  const restored = s2.session(`Bearer ${token}`);
  assert.equal(restored.permissionState, 'ACTIVE3');
  assert.equal(restored.ledger.balanceUsdt, mid.ledger.balanceUsdt);
});

test('AT35 expired session not restored', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-at35-'));
  const persistPath = path.join(dir, 'store.json');
  const s1 = createMockLabService({ persistPath, sessionTtlMs: 20 });
  const { token } = s1.login({ accountId: 'LAB-001' });
  await new Promise((r) => setTimeout(r, 40));
  // force persist of expired state by touching audit via a fresh short-lived login
  const s1b = createMockLabService({ persistPath, sessionTtlMs: 20 });
  assert.throws(() => s1b.session(`Bearer ${token}`), /expired|missing|required/i);
});

test('AT36 health always reports FINAL_RELEASE BLOCKED after ops', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    await fetch(`${base}/api/lab/connect`, {
      method: 'POST',
      headers: authHeaders(token),
      body: '{}',
    });
    const h = await (await fetch(`${base}/api/lab/health`)).json();
    assert.equal(h.FINAL_RELEASE, 'BLOCKED');
    assert.equal(h.broadcastEnabled, false);
    assert.equal(h.mode, 'LAB_MOCK');
  });
});

// ─── AT37—AT40 real vs mock isolation ───────────────────────────────────────

test('AT37 mock client never targets real wallet API paths', () => {
  const client = read(path.join(PWA_LAB, 'lab-client.js'));
  const orgClient = read(path.join(ORG_LAB, 'mock-shared/lab-client.js'));
  for (const src of [client, orgClient]) {
    assert.match(src, /\/api\/lab/);
    assert.equal(src.includes('/api/r548'), false);
    assert.equal(src.includes('/api/r549'), false);
    assert.equal(src.includes('/api/r562'), false);
    assert.equal(src.includes('tronweb'), false);
  }
});

test('AT38 login pages refuse password/private-key collection', () => {
  const pages = [
    path.join(ORG_LAB, 'login.html'),
    path.join(ORG_LAB, 'lab/login.html'),
    path.join(PWA_LAB, 'login.html'),
  ];
  for (const p of pages) {
    const html = read(p);
    assert.equal(/type=["']password["']/i.test(html), false);
    assert.equal(/name=["']mnemonic["']/i.test(html), false);
    assert.equal(/private.?key/i.test(html) && /input/i.test(html), false);
  }
});

test('AT39 simulate always broadcast false and VIRTUAL ledger', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const sim = await (
      await fetch(`${base}/api/lab/simulate`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ amount: '1' }),
      })
    ).json();
    assert.equal(sim.result.broadcast, false);
    assert.equal(sim.result.ledger, 'VIRTUAL');
    assert.match(String(sim.result.txId), /^lab-mock-tx-/);
  });
});

test('AT40 approval note states production gates unsatisfied', async () => {
  await withApp(async (base) => {
    const { token } = await login(base);
    const body = await (
      await fetch(`${base}/api/lab/approval`, {
        method: 'POST',
        headers: authHeaders(token),
        body: JSON.stringify({ decision: 'approve', requestId: 'AT40' }),
      })
    ).json();
    assert.match(body.approval.note || '', /does not satisfy production/i);
    assert.equal(body.FINAL_RELEASE, 'BLOCKED');
  });
});
