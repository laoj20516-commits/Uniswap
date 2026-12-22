import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACCEPTANCE, SERVER_MANAGED_MODE } from '../modes.mjs';
import { assertServerManagedPlan, runServerManagedLoop } from '../managed-loop.mjs';
import { mountR563Api } from '../http.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';

test('should keep PRODUCTION_E2E_SUCCESS false', () => {
  assert.equal(ACCEPTANCE.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(ACCEPTANCE.NILE_BROADCAST_VERIFIED, false);
});

test('should reject external recipient in SERVER_MANAGED_MODE', () => {
  assert.throws(
    () => assertServerManagedPlan({
      network: 'nile',
      mode: SERVER_MANAGED_MODE,
      owner: OWNER,
      spender: SIGNER,
      recipient: SIGNER,
      token: 'USDT',
      amount: '1',
    }),
    /PLAN_REJECTED/,
  );
});

test('should dry-run managed loop without broadcast', async () => {
  const out = await runServerManagedLoop({
    plan: {
      network: 'nile',
      mode: SERVER_MANAGED_MODE,
      owner: OWNER,
      spender: SIGNER,
      recipient: OWNER,
      token: 'USDT',
      amount: '1',
    },
  });
  assert.equal(out.approval, 'DRY_APPROVE');
  assert.equal(out.transfer, 'DRY_TRANSFER');
  assert.equal(out.realTransaction, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('should keep preview dry-run even if broadcastEnabled is passed', async () => {
  const out = await runServerManagedLoop({
    broadcastEnabled: true,
    plan: {
      network: 'nile',
      mode: SERVER_MANAGED_MODE,
      owner: OWNER,
      spender: SIGNER,
      recipient: OWNER,
      token: 'USDT',
      amount: '1',
    },
  });
  assert.equal(out.realTransaction, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('should mount r563 simulation routes on the V2.5 app', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'r563-'));
  const app = express();
  app.use(express.json());
  mountR563Api(app, {
    dataDir: dir,
    onlyKeys: () => {},
    getSignerAddress: () => SIGNER,
    broadcastEnabled: false,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  const call = async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json() };
  };
  try {
    const status = await call('GET', '/api/r563/status');
    assert.equal(status.json.PRODUCTION_E2E_SUCCESS, false);
    assert.equal(status.json.broadcastEnabled, false);
    const created = await call('POST', '/api/r563/plan', { network: 'nile', mode: 'SIMULATION', amount: '1' });
    assert.equal(created.status, 201);
    const ran = await call('POST', '/api/r563/run', { id: created.json.id });
    assert.equal(ran.json.event, 'SIMULATED');
    assert.equal(ran.json.data?.realTransaction, false);
    const live = await call('POST', '/api/r563/plan', { network: 'nile', mode: 'LIVE', amount: '1' });
    assert.equal(live.status, 400);
    const preview = await call('POST', '/api/r563/managed/preview', {
      network: 'nile',
      mode: SERVER_MANAGED_MODE,
      owner: OWNER,
      spender: SIGNER,
      recipient: OWNER,
      token: 'USDT',
      amount: '1',
    });
    assert.equal(preview.json.PRODUCTION_E2E_SUCCESS, false);
    assert.equal(preview.json.approval, 'DRY_APPROVE');
  } finally {
    await new Promise((r) => server.close(r));
    rmSync(dir, { recursive: true, force: true });
  }
});
