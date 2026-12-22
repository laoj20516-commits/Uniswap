import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {request} from 'node:https';
import path from 'node:path';
import {internalSignature} from '../server/unified-authentication.mjs';

const base = 'https://localhost:8826';
const tlsCa = readFileSync(new URL('../certs/cert.pem', import.meta.url));
function call(route, method = 'GET', headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = request(base + route, {method, headers, ca: tlsCa, family: 4, timeout: 7000}, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve({status: res.statusCode, data, cookie: res.headers['set-cookie']}));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(Error('Candidate HTTPS timeout')));
    req.end(body);
  });
}
const health = await call('/api/unified-auth/health');
assert.equal(health.status, 200);
console.log('U01 candidate health HTTP 200');
const settings = await call('/api/rc2/tron/config');
assert.equal(settings.status, 200);
const {systemAuthenticationRequired, broadcast} = JSON.parse(settings.data);
assert.equal(systemAuthenticationRequired, true);
assert.deepEqual(broadcast, {Nile: false, Mainnet: false});
console.log('U02 RC2 system authentication required; broadcast disabled on both networks');

const keyPath = path.join(process.env.LOCALAPPDATA, 'SyncNode', 'unified-auth-candidate-8826', 'hmac.key');
const key = Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'base64url');
const route = '/api/unified-auth/internal/status';
const method = 'POST';
const timestamp = String(Date.now());
const nonce = randomBytes(32).toString('base64url');
const body = Buffer.from('isolated-health');
const headers = {'content-type': 'application/octet-stream', 'content-length': body.length,
  'x-syncnode-timestamp': timestamp, 'x-syncnode-nonce': nonce,
  'x-syncnode-signature': internalSignature({method, path: route, timestamp, nonce, body}, key)};
assert.equal((await call(route, method, headers, Buffer.from('modified-health'))).status, 401);
const verified = await call(route, method, headers, body);
assert.equal(verified.status, 200);
assert.equal(verified.cookie, undefined);
assert.equal((await call(route, method, headers, body)).status, 409);
console.log('U05 HMAC accepted; modified message rejected and replay returned HTTP 409');
const state = JSON.parse((await call('/api/unified-auth/session')).data);
assert.equal(state.systemAuthenticated, false);
assert.equal(state.transactionExecution, false);
assert.equal(state.permissionModification, false);
assert.equal(state.broadcast, false);
assert.equal(state.enrollmentAvailable, true);
assert.equal((await call('/api/rc2/tron/workflow-session?network=Mainnet', 'POST', {origin: base})).status, 404);
console.log('U08 no session, signing or broadcast entitlement; Passkey enrollment remains available');
