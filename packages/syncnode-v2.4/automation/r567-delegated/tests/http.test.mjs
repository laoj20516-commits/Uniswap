import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import selfsigned from 'selfsigned';
import { createV25App } from '../../../server/v25-workflow.mjs';

test('should expose delegated status without owner migration or E2E success', async (t) => {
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

  const call = (path, { method = 'GET', body, token } = {}) => new Promise((resolve, reject) => {
    const q = https.request({
      hostname: 'localhost',
      port: server.address().port,
      path,
      method,
      ca: cert.cert,
      headers: { origin, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
    });
    q.on('error', reject);
    q.end(body ? JSON.stringify(body) : undefined);
  });

  const st = await call('/api/v25/delegated/status');
  assert.equal(st.status, 200);
  assert.equal(st.body.branch, 'TRON_DELEGATED_EXECUTION');
  assert.equal(st.body.ownerMigrationRequired.exportV3Keystore, false);
  assert.equal(st.body.HARD_LIMITS.firstOnChainApproveWithoutHolder, false);
  assert.equal(st.body.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(st.body.phases[0].id, 'P01');
  assert.equal(st.body.phases[0].state, 'complete');

  const denied = await call('/api/v25/delegated/plan', { method: 'POST', body: {} });
  assert.equal(denied.status, 401);
});
