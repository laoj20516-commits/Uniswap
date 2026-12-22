import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {createApp} from '../server/app.mjs';
import {deviceIdFromCoseBytes} from '../server/webauthn-device.mjs';
import {p256Passkey} from '../../sync-node-tron/test-node/helpers/p256-passkey.mjs';
import {digest, hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const origin = 'https://syncnode.tail99c1b6.ts.net:8443';
const rpId = 'syncnode.tail99c1b6.ts.net';
const adminToken = 'a'.repeat(40);

function listen(t, deviceWebAuthn) {
  const server = http.createServer(createApp({dir: t.tmp, adminToken, deviceWebAuthn}));
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
async function call(server, method, route, body, headers = {}) {
  const response = await new Promise((resolve, reject) => {
    const request = http.request({host: '127.0.0.1', port: server.address().port, path: route, method, headers: {'content-type': 'application/json', ...headers}}, result => {
      let raw = '';
      result.on('data', chunk => { raw += chunk; });
      result.on('end', () => resolve({status: result.statusCode, body: JSON.parse(raw)}));
    });
    request.on('error', reject);
    request.end(body === undefined ? undefined : JSON.stringify(body));
  });
  return response;
}

test('should keep native P-256 enrollment on check() and reject a mixed proof', async t => {
  const dir = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  t.tmp = dir.mkdtempSync(path.join(os.tmpdir(), 'syncnode-webauthn-'));
  t.after(() => dir.rmSync(t.tmp, {recursive: true, force: true}));
  const server = await listen(t, {origin, rpId});
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const code = (await call(server, 'POST', '/admin/pairings', {noExpiry: true}, {authorization: 'Bearer ' + adminToken})).body.code;
  const keys = (await import('node:crypto')).generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const publicKey = keys.publicKey.export({format: 'der', type: 'spki'}).toString('base64');
  const payload = Buffer.from(JSON.stringify({action: 'enroll', code, publicKey})).toString('base64');
  const signature = (await import('node:crypto')).sign('sha256', Buffer.from(payload, 'base64'), keys.privateKey).toString('base64');
  const pass = p256Passkey({rpId, origin});
  const mixed = await call(server, 'POST', '/enroll', {code, publicKey, payload, signature, webauthn: pass.register({challenge: 'A'.repeat(43)}).response});
  assert.equal(mixed.status, 400);
  const enrolled = await call(server, 'POST', '/enroll', {code, publicKey, payload, signature});
  assert.equal(enrolled.status, 200);
  assert.equal(enrolled.body.deviceId, createHash('sha256').update(Buffer.from(publicKey, 'base64')).digest('hex'));
  assert.equal(enrolled.body.deviceType, undefined);
});

test('should enroll a WebAuthn device from its COSE key and approve with a one-time challenge', async t => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  t.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-webauthn-'));
  t.after(() => fs.rmSync(t.tmp, {recursive: true, force: true}));
  const server = await listen(t, {origin, rpId});
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const admin = {authorization: 'Bearer ' + adminToken};
  const code = (await call(server, 'POST', '/admin/pairings', {noExpiry: true}, admin)).body.code;
  const options = await call(server, 'POST', '/enroll/webauthn/options', {code});
  const pass = p256Passkey({rpId, origin});
  const created = pass.register({challenge: options.body.challenge});
  const enrolled = await call(server, 'POST', '/enroll', {code, webauthn: {credentialId: created.id, clientDataJSON: created.response.clientDataJSON, attestationObject: created.response.attestationObject}});
  assert.equal(enrolled.status, 200);
  assert.equal(enrolled.body.deviceId, deviceIdFromCoseBytes(pass.publicKeyCose));
  assert.equal(enrolled.body.deviceType, 'webauthn');
  const state = JSON.parse(fs.readFileSync(path.join(t.tmp, 'state.json'), 'utf8'));
  assert.equal(state.devices[enrolled.body.deviceId].publicKey, undefined);
  assert.equal(state.devices[enrolled.body.deviceId].cosePublicKey, Buffer.from(pass.publicKeyCose).toString('base64url'));
  const owner = hexAddress('TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
  const plan = {id: 'wf-webauthn', walletAddress: owner, expiresAt: Date.now() + 120000};
  const nonce = 'n'.repeat(32);
  const expiresAt = Date.now() + 60000;
  const opened = await call(server, 'POST', '/admin/device-approvals', {deviceId: enrolled.body.deviceId, plan, planHash: digest(plan), nonce, expiresAt}, admin);
  assert.equal(opened.status, 200, opened.body.error);
  const session = {authorization: 'Bearer ' + enrolled.body.session};
  const pending = await call(server, 'POST', '/device/webauthn/poll', {}, session);
  assert.equal(pending.body.approval.id, opened.body.id);
  const assertion = pass.assert({challenge: pending.body.challenge});
  const approved = await call(server, 'POST', '/device/webauthn/approval', {approvalId: opened.body.id, webauthn: {credentialId: assertion.id, clientDataJSON: assertion.response.clientDataJSON, authenticatorData: assertion.response.authenticatorData, signature: assertion.response.signature}}, session);
  assert.equal(approved.status, 200, approved.body.error);
  const replay = await call(server, 'POST', '/device/webauthn/approval', {approvalId: opened.body.id, webauthn: {credentialId: assertion.id, clientDataJSON: assertion.response.clientDataJSON, authenticatorData: assertion.response.authenticatorData, signature: assertion.response.signature}}, session);
  assert.equal(replay.status, 400);
  const after = JSON.parse(fs.readFileSync(path.join(t.tmp, 'state.json'), 'utf8'));
  assert.equal(after.approvals[opened.body.id].status, 'approved');
  assert.equal(after.approvals[opened.body.id].protocol, 'webauthn');
  assert.equal(typeof after.webauthnChallenges[pending.body.challenge].consumedAt, 'number');
  assert.equal(after.approvals[opened.body.id].approval.protocol, 'webauthn');
  assert.equal(after.approvals[opened.body.id].approval.challengeConsumed, true);
  assert.equal(after.approvals[opened.body.id].approval.approvalId, opened.body.id);
  assert.equal(after.approvals[opened.body.id].approval.credentialId, created.id);
  assert.equal(after.approvals[opened.body.id].approval.receivedAt, after.webauthnChallenges[pending.body.challenge].consumedAt);
});

async function appDir(t) {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  t.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-webauthn-'));
  t.after(() => fs.rmSync(t.tmp, {recursive: true, force: true}));
  return fs;
}

function webauthnBody(created) {
  return {credentialId: created.id, clientDataJSON: created.response.clientDataJSON, attestationObject: created.response.attestationObject};
}

test('should reject a WebAuthn enrollment with the wrong origin, RP ID, or challenge and keep the pairing code', async t => {
  const fs = await appDir(t);
  const server = await listen(t, {origin, rpId});
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const code = (await call(server, 'POST', '/admin/pairings', {noExpiry: true}, {authorization: 'Bearer ' + adminToken})).body.code;
  const options = await call(server, 'POST', '/enroll/webauthn/options', {code});
  const pass = p256Passkey({rpId, origin});
  const wrongOrigin = pass.register({challenge: options.body.challenge}, {atOrigin: 'https://evil.example'});
  const originRejected = await call(server, 'POST', '/enroll', {code, webauthn: webauthnBody(wrongOrigin)});
  assert.equal(originRejected.status, 401);
  const wrongRp = pass.register({challenge: options.body.challenge}, {forRpId: 'evil.example'});
  const rpRejected = await call(server, 'POST', '/enroll', {code, webauthn: webauthnBody(wrongRp)});
  assert.equal(rpRejected.status, 401);
  const wrongChallenge = pass.register({challenge: 'B'.repeat(43)});
  const challengeRejected = await call(server, 'POST', '/enroll', {code, webauthn: webauthnBody(wrongChallenge)});
  assert.equal(challengeRejected.status, 401);
  const created = pass.register({challenge: options.body.challenge});
  const enrolled = await call(server, 'POST', '/enroll', {code, webauthn: webauthnBody(created)});
  assert.equal(enrolled.status, 200);
  assert.equal(enrolled.body.deviceId, deviceIdFromCoseBytes(pass.publicKeyCose));
  const state = JSON.parse(fs.readFileSync(t.tmp + '/state.json', 'utf8'));
  assert.equal(Object.keys(state.devices).length, 1);
  assert.equal(state.devices[enrolled.body.deviceId].publicKey, undefined);
});

test('should reject an unverified or expired WebAuthn approval and refuse a COSE key on the P-256 path', async t => {
  const fs = await appDir(t);
  let clock = Date.parse('2026-11-13T00:00:00Z');
  const server = http.createServer(createApp({dir: t.tmp, adminToken, deviceWebAuthn: {origin, rpId}, now: () => clock}));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const admin = {authorization: 'Bearer ' + adminToken};
  const code = (await call(server, 'POST', '/admin/pairings', {noExpiry: true}, admin)).body.code;
  const options = await call(server, 'POST', '/enroll/webauthn/options', {code});
  const pass = p256Passkey({rpId, origin});
  const created = pass.register({challenge: options.body.challenge});
  const enrolled = await call(server, 'POST', '/enroll', {code, webauthn: webauthnBody(created)});
  assert.equal(enrolled.status, 200);
  const another = (await call(server, 'POST', '/admin/pairings', {noExpiry: true}, admin)).body.code;
  const coseKey = Buffer.from(pass.publicKeyCose).toString('base64');
  const payload = Buffer.from(JSON.stringify({action: 'enroll', code: another, publicKey: coseKey})).toString('base64');
  const signature = (await import('node:crypto')).sign('sha256', Buffer.from(payload, 'base64'), pass.privateKey).toString('base64');
  const native = await call(server, 'POST', '/enroll', {code: another, publicKey: coseKey, payload, signature});
  assert.equal(native.status, 400);
  const owner = hexAddress('TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
  const plan = {id: 'wf-reject', walletAddress: owner, expiresAt: clock + 120000};
  const opened = await call(server, 'POST', '/admin/device-approvals', {deviceId: enrolled.body.deviceId, plan, planHash: digest(plan), nonce: 'e'.repeat(32), expiresAt: clock + 60000}, admin);
  assert.equal(opened.status, 200, opened.body.error);
  const session = {authorization: 'Bearer ' + enrolled.body.session};
  const pending = await call(server, 'POST', '/device/webauthn/poll', {}, session);
  const unverified = pass.assert({challenge: pending.body.challenge}, {userVerified: false});
  const unverifiedResult = await call(server, 'POST', '/device/webauthn/approval', {approvalId: opened.body.id, webauthn: {credentialId: unverified.id, clientDataJSON: unverified.response.clientDataJSON, authenticatorData: unverified.response.authenticatorData, signature: unverified.response.signature}}, session);
  assert.equal(unverifiedResult.status, 401);
  const stillPending = await call(server, 'POST', '/device/webauthn/poll', {}, session);
  assert.equal(stillPending.body.challenge, pending.body.challenge);
  clock += 60001;
  const expiredAssertion = pass.assert({challenge: pending.body.challenge});
  const expired = await call(server, 'POST', '/device/webauthn/approval', {approvalId: opened.body.id, webauthn: {credentialId: expiredAssertion.id, clientDataJSON: expiredAssertion.response.clientDataJSON, authenticatorData: expiredAssertion.response.authenticatorData, signature: expiredAssertion.response.signature}}, session);
  assert.equal(expired.status, 400);
  const state = JSON.parse(fs.readFileSync(t.tmp + '/state.json', 'utf8'));
  assert.equal(state.webauthnChallenges[pending.body.challenge].consumedAt, null);
  assert.equal(state.devices[enrolled.body.deviceId].publicKey, undefined);
  assert.equal(Object.keys(state.devices).length, 1);
});
