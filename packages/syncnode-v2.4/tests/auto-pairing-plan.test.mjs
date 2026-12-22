import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app.mjs';
import {decodePairingImageText} from '../server/pairing-image.mjs';
import {deviceIdFromCoseBytes} from '../server/webauthn-device.mjs';
import {p256Passkey} from '../../sync-node-tron/test-node/helpers/p256-passkey.mjs';

const origin = 'https://syncnode.tail99c1b6.ts.net:8443';
const rpId = 'syncnode.tail99c1b6.ts.net';
const adminToken = 'c'.repeat(40);
const owner = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';

function call(server, method, route, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request({host: '127.0.0.1', port: server.address().port, path: route, method, headers}, result => {
      const chunks = [];
      result.on('data', chunk => chunks.push(chunk));
      result.on('end', () => resolve({status: result.statusCode, headers: result.headers, body: Buffer.concat(chunks)}));
    });
    request.on('error', reject);
    request.end(body);
  });
}

async function start(t, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-auto-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const server = http.createServer(createApp({dir, adminToken, deviceWebAuthn: {origin, rpId}, ...options}));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {server, dir};
}

async function imageSession(server) {
  const opened = JSON.parse((await call(server, 'POST', '/pwa/pairing-image/session', undefined, {origin})).body.toString());
  return call(server, 'GET', '/pwa/pairing-image', undefined, {authorization: 'Bearer ' + opened.token});
}

test('should mint a new one-time pairing image when none is active and replace it after it is consumed', async t => {
  const {server, dir} = await start(t, {autoPairing: true});
  const anonymous = await call(server, 'GET', '/pwa/pairing-image');
  assert.equal(anonymous.status, 401);
  const first = await imageSession(server);
  assert.equal(first.status, 200);
  assert.equal(first.headers['cache-control'], 'no-store');
  const firstText = decodePairingImageText(first.body);
  const again = await imageSession(server);
  assert.equal(decodePairingImageText(again.body), firstText);
  const code = JSON.parse(firstText).code;
  const saved = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
  assert.equal(saved.includes(code), false);
  assert.equal((await call(server, 'DELETE', '/admin/pairings', undefined, {authorization: 'Bearer ' + adminToken})).status, 200);
  const next = await imageSession(server);
  const nextText = decodePairingImageText(next.body);
  assert.notEqual(nextText, firstText);
  assert.equal(fs.readFileSync(path.join(dir, 'state.json'), 'utf8').includes(JSON.parse(nextText).code), false);
});

test('should open a fresh acceptance plan for a new device and replace it only after it expires', async t => {
  let clock = Date.parse('2026-11-14T00:00:00Z');
  const {server, dir} = await start(t, {acceptanceOwner: owner, now: () => clock});
  const admin = {authorization: 'Bearer ' + adminToken, 'content-type': 'application/json'};
  const code = JSON.parse((await call(server, 'POST', '/admin/pairings', Buffer.from('{"noExpiry":true}'), admin)).body.toString()).code;
  const options = JSON.parse((await call(server, 'POST', '/enroll/webauthn/options', Buffer.from(JSON.stringify({code})), {'content-type': 'application/json'})).body.toString());
  const pass = p256Passkey({rpId, origin});
  const created = pass.register({challenge: options.challenge});
  const enrolled = JSON.parse((await call(server, 'POST', '/enroll', Buffer.from(JSON.stringify({code, webauthn: {credentialId: created.id, clientDataJSON: created.response.clientDataJSON, attestationObject: created.response.attestationObject}})), {'content-type': 'application/json'})).body.toString());
  assert.equal(enrolled.deviceId, deviceIdFromCoseBytes(pass.publicKeyCose));
  const session = {'content-type': 'application/json', authorization: 'Bearer ' + enrolled.session};
  const pending = JSON.parse((await call(server, 'POST', '/device/webauthn/poll', Buffer.from('{}'), session)).body.toString());
  const repeat = JSON.parse((await call(server, 'POST', '/device/webauthn/poll', Buffer.from('{}'), session)).body.toString());
  assert.equal(pending.approval.workflowId, 'device-approval-acceptance');
  assert.equal(pending.approval.purpose, 'DEVICE_APPROVAL_ACCEPTANCE');
  assert.equal(repeat.approval.id, pending.approval.id);
  clock += 240001;
  const refreshed = JSON.parse((await call(server, 'POST', '/device/webauthn/poll', Buffer.from('{}'), session)).body.toString());
  assert.notEqual(refreshed.approval.id, pending.approval.id);
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  const live = Object.values(state.approvals).filter(row => row.status === 'pending' && row.expiresAt > clock);
  assert.equal(live.length, 1);
  assert.equal(live[0].deviceId, enrolled.deviceId);
  assert.equal(state.devices[enrolled.deviceId].publicKey, undefined);
  assert.equal(JSON.stringify(state).includes(enrolled.session), false);
});
