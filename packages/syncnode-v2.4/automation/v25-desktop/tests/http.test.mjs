import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import selfsigned from 'selfsigned';
import { createV25App } from '../../../server/v25-workflow.mjs';

test('should expose desktop modules and pipeline without claiming E2E success', async (t) => {
  const origin = 'https://localhost:8785';
  const cert = selfsigned.generate(
    [{ name: 'commonName', value: 'localhost' }],
    { keySize: 2048, algorithm: 'sha256', extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }] }] },
  );
  const app = createV25App({
    engine: {},
    services: { signerAddress: () => null },
    origin,
  });
  const server = https.createServer({ key: cert.private, cert: cert.cert }, app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));

  const call = (path) => new Promise((resolve, reject) => {
    const q = https.request({
      hostname: 'localhost',
      port: server.address().port,
      path,
      method: 'GET',
      ca: cert.cert,
      headers: { origin },
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    });
    q.on('error', reject);
    q.end();
  });

  const mods = await call('/api/v25/desktop-modules');
  assert.equal(mods.status, 200);
  assert.equal(mods.body.PRODUCTION_E2E_SUCCESS, false);
  assert.ok(mods.body.modules.some((m) => m.id === 'WalletConnect'));
  assert.equal(mods.body.steps.length, 5);

  const pipe = await call('/api/v25/desktop-pipeline');
  assert.equal(pipe.status, 200);
  assert.equal(pipe.body.goal, 'DESKTOP_INDEPENDENT_AUTH_AND_EXECUTE');
  assert.equal(pipe.body.currentStep, 'connect_phone_wallet');
  assert.equal(pipe.body.PRODUCTION_E2E_SUCCESS, false);
});
