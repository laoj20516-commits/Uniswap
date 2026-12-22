import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  createShortcutsMigrationService,
  createShortcutsRouter,
  mountShortcutsApi,
} from '../index.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';

test('should server-issue nonce and planHash on start', () => {
  const svc = createShortcutsMigrationService({ now: () => 1_000_000 });
  const out = svc.start({ ownerAddress: OWNER });
  assert.equal(out.accepted, true);
  assert.equal(out.status, 'CREATED');
  assert.ok(out.taskId);
  assert.ok(out.nonce.length > 20);
  assert.equal(out.planHash.length, 64);
  assert.equal(out.nextAction, 'WAIT');
  assert.equal(out.claims.uiAutomation, false);
});

test('should reject client-supplied nonce on start', () => {
  const svc = createShortcutsMigrationService();
  assert.throws(
    () => svc.start({ ownerAddress: OWNER, nonce: 'evil' }),
    (e) => e.code === 'CLIENT_NONCE_FORBIDDEN',
  );
});

test('should authorize only with server nonce/planHash then open TronLink', () => {
  const svc = createShortcutsMigrationService({ now: () => 2_000_000 });
  const started = svc.start({ ownerAddress: OWNER, taskId: 'task-a' });
  const auth = svc.authorize({
    taskId: started.taskId,
    nonce: started.nonce,
    planHash: started.planHash,
    deviceId: 'iphone-1',
  });
  assert.equal(auth.status, 'WAITING_FOR_WALLET');
  assert.equal(auth.nextAction, 'OPEN_TRONLINK');
  assert.equal(auth.deviceId, 'iphone-1');
  assert.equal(auth.tronLink.openMethod, 'OFFICIAL_OPEN_WALLET_DEEPLINK');
  assert.match(auth.tronLink.urlScheme, /^tronlinkoutside:\/\/pull\.activity\?param=/);
  const enc = auth.tronLink.urlScheme.split('param=')[1];
  assert.deepEqual(JSON.parse(decodeURIComponent(enc)), {
    action: 'open',
    protocol: 'tronlink',
    version: '1.0',
  });
  assert.equal(
    auth.tronLink.urlScheme,
    'tronlinkoutside://pull.activity?param=%7B%22action%22%3A%22open%22%2C%22protocol%22%3A%22tronlink%22%2C%22version%22%3A%221.0%22%7D',
  );

  const opened = svc.markOpenedTronLink(started.taskId);
  assert.equal(opened.status, 'OPENED_TRONLINK');
  assert.equal(opened.nextAction, 'HOLDER_OFFICIAL_CONFIRM');
});

test('should reject authorize with wrong planHash', () => {
  const svc = createShortcutsMigrationService();
  const started = svc.start({ ownerAddress: OWNER });
  assert.throws(
    () => svc.authorize({
      taskId: started.taskId,
      nonce: started.nonce,
      planHash: '0'.repeat(64),
    }),
    (e) => e.code === 'PLAN_HASH_MISMATCH',
  );
});

test('should expose HTTP start/authorize/status', async () => {
  const app = express();
  app.use(express.json());
  const { service } = mountShortcutsApi(app, { token: '' });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api/shortcuts`;

  const startRes = await fetch(`${base}/migration/start`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ownerAddress: OWNER }),
  });
  assert.equal(startRes.status, 201);
  const started = await startRes.json();
  assert.equal(started.accepted, true);

  const authRes = await fetch(`${base}/migration/authorize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      taskId: started.taskId,
      nonce: started.nonce,
      planHash: started.planHash,
      deviceId: 'shortcuts',
    }),
  });
  const auth = await authRes.json();
  assert.equal(auth.nextAction, 'OPEN_TRONLINK');

  const st = await (await fetch(`${base}/migration/${started.taskId}/status`)).json();
  assert.equal(st.status, 'WAITING_FOR_WALLET');
  assert.equal(service.health().ok, true);

  await new Promise((r) => server.close(r));
});

test('should expose wallet-a for Safari PWA when pinned', async () => {
  const app = express();
  app.use(express.json());
  mountShortcutsApi(app, {
    token: '',
    pinnedOwnerBase58: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const w = await (await fetch(`http://127.0.0.1:${port}/api/shortcuts/wallet-a`)).json();
  assert.equal(w.ok, true);
  assert.match(w.display, /…/);
  await new Promise((r) => server.close(r));
});

test('should require bearer token when configured', async () => {
  const app = express();
  app.use(express.json());
  const { router } = createShortcutsRouter({ token: 'secret' });
  app.use('/api/shortcuts', router);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const denied = await fetch(`http://127.0.0.1:${port}/api/shortcuts/health`);
  assert.equal(denied.status, 401);
  const ok = await fetch(`http://127.0.0.1:${port}/api/shortcuts/health`, {
    headers: { authorization: 'Bearer secret' },
  });
  assert.equal(ok.status, 200);
  await new Promise((r) => server.close(r));
});
