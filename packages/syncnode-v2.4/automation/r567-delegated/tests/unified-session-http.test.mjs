import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createUnifiedAuthHub } from '../unified-session.mjs';
import { mountDelegatedExecutionApi } from '../http.mjs';
import { onlyKeys } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const PAIR = '7640fce8-1aeb-49a6-b656-bf33587cb129';

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, origin: `http://127.0.0.1:${port}` });
    });
  });
}

test('should sync WalletConnect POST into GET unified-session after desktop observes pair', async () => {
  const app = express();
  app.use(express.json());
  const hub = createUnifiedAuthHub();
  let sessionPair = null;
  mountDelegatedExecutionApi(app, {
    auth: (_req, _res, next) => next(),
    onlyKeys,
    unifiedAuth: hub,
    getSessionPair: () => sessionPair,
  });
  const { server, origin } = await listen(app);
  try {
    const posted = await fetch(`${origin}/api/v25/unified-session/walletconnect`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pairId: PAIR, address: OWNER, status: 'connected', source: 'pwa' }),
    });
    const body = await posted.json();
    assert.equal(posted.ok, true);
    assert.equal(body.connectionStatus, 'CONNECTED');
    assert.equal(body.sessionSync, false);

    sessionPair = { status: 'connected', pairId: PAIR, address: OWNER };
    const got = await fetch(`${origin}/api/v25/unified-session`);
    const snap = await got.json();
    assert.equal(got.ok, true);
    assert.equal(snap.sessionSync, true);
    assert.equal(snap.v24Relay, 'CONNECTED');
    assert.equal(snap.walletAddress, OWNER);
    assert.equal(snap.PRODUCTION_E2E_SUCCESS, false);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('approval evidence fails closed without a chain verifier', async (t) => {
  const app = express();
  app.use(express.json());
  const plan = { id: 'plan', owner: OWNER, holderConfirmed: true };
  mountDelegatedExecutionApi(app, {
    auth: (_req, _res, next) => next(),
    onlyKeys,
    resolveSession: () => ({ owner: OWNER }),
    service: {
      getPlan: () => plan,
      recordApprove: () => assert.fail('Unverified evidence must never be recorded'),
    },
  });
  const { server, origin } = await listen(app);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(origin + '/api/v25/delegated/plan/plan/approve-evidence', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ txid: 'ab'.repeat(32), allowanceBaseUnits: '1000000' }),
  });
  assert.equal(response.status, 501);
  assert.equal((await response.json()).error, 'APPROVE_VERIFIER_UNAVAILABLE');
});
