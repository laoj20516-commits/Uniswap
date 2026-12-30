import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import selfsigned from 'selfsigned';
import {createV25App} from '../server/v25-workflow.mjs';
import {harness, A, KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';

isolateWorkflowArtifacts();

test('current workflow lookup retires an expired idle plan so a new plan can be prepared', async (t) => {
  const h = harness({allowBroadcast: false});
  t.after(() => h.store.close());
  const origin = 'https://localhost:8785';
  const cert = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
    keySize: 2048, algorithm: 'sha256',
    extensions: [{name: 'subjectAltName', altNames: [{type: 2, value: 'localhost'}]}],
  });
  const server = https.createServer({key: cert.private, cert: cert.cert}, createV25App({
    engine: h.engine, services: h.services, origin, signerReady: true, broadcastEnabled: false,
    now: () => h.clock.now,
  }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const call = (method, url, body, token) => new Promise((resolve, reject) => {
    const q = https.request({
      hostname: '127.0.0.1', servername: 'localhost', port: server.address().port,
      path: url, method, ca: cert.cert,
      headers: {origin, 'content-type': 'application/json', ...(token ? {authorization: 'Bearer ' + token} : {})},
    }, (r) => {
      let raw = '';
      r.on('data', (c) => { raw += c; });
      r.on('end', () => resolve({status: r.statusCode, body: raw ? JSON.parse(raw) : null}));
    });
    q.on('error', reject);
    q.end(body ? JSON.stringify(body) : undefined);
  });

  const challenge = (await call('POST', '/api/session/challenge', {owner: A})).body;
  const login = await call('POST', '/api/session', {id: challenge.id, signatures: [await Trx.signMessageV2(challenge.message, KEY_A)]});
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const token = login.body.token;
  const first = await call('POST', '/api/workflows', h.request, token);
  assert.equal(first.status, 200, JSON.stringify(first.body));

  h.clock.now = first.body.plan.policy.expiresAt + 1;
  const challenge2 = (await call('POST', '/api/session/challenge', {owner: A})).body;
  const login2 = await call('POST', '/api/session', {id: challenge2.id, signatures: [await Trx.signMessageV2(challenge2.message, KEY_A)]});
  assert.equal(login2.status, 200, JSON.stringify(login2.body));
  const token2 = login2.body.token;
  const current = await call('GET', '/api/workflows/current', undefined, token2);
  assert.equal(current.status, 200, JSON.stringify(current.body));
  assert.equal(current.body.workflow, null);

  const second = await call('POST', '/api/workflows', {
    ...h.request,
    policy: {...h.request.policy, expiresAt: h.clock.now + 3_600_000},
    proof: {...h.request.proof, requestId: 'proof-request-2'},
  }, token2);
  assert.equal(second.status, 200, JSON.stringify(second.body));
  assert.notEqual(second.body.id, first.body.id);
  assert.equal(second.body.state, 'AWAITING_OWNER_APPROVAL');
  assert.equal(h.sent.length, 0);
});
