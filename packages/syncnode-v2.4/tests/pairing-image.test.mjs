import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createApp} from '../server/app.mjs';
import {decodePairingImageText} from '../server/pairing-image.mjs';
import {pairingQrText} from '../scripts/pairing-qr.mjs';
import {pairingQrPng} from '../scripts/pairing-qr-display.mjs';

const origin = 'https://syncnode.tail99c1b6.ts.net:8443';
const rpId = 'syncnode.tail99c1b6.ts.net';
const adminToken = 'b'.repeat(40);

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

async function start(t, clock = Date.now()) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-pairing-image-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const server = http.createServer(createApp({dir, adminToken, now: () => clock.now, deviceWebAuthn: {origin, rpId}}));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {server, dir};
}

test('should serve the current pairing PNG and decode it to the same payload', async t => {
  const clock = {now: Date.now()};
  const {server, dir} = await start(t, clock);
  const created = JSON.parse((await call(server, 'POST', '/admin/pairings', Buffer.from('{"noExpiry":true}'), {'content-type': 'application/json', authorization: 'Bearer ' + adminToken})).body.toString());
  const text = pairingQrText(origin, created.code);
  const png = await pairingQrPng(text);
  const published = await call(server, 'POST', '/admin/pairing-image', png, {authorization: 'Bearer ' + adminToken, 'content-type': 'image/png', 'content-length': String(png.length)});
  assert.deepEqual(JSON.parse(published.body.toString()), {published: true});
  const opened = JSON.parse((await call(server, 'POST', '/pwa/pairing-image/session', undefined, {origin})).body.toString());
  const image = await call(server, 'GET', '/pwa/pairing-image', undefined, {authorization: 'Bearer ' + opened.token});
  assert.equal(image.status, 200);
  assert.equal(image.headers['content-type'], 'image/png');
  assert.equal(image.headers['cache-control'], 'no-store');
  assert.equal(createHash('sha256').update(image.body).digest('hex'), createHash('sha256').update(png).digest('hex'));
  assert.equal(decodePairingImageText(image.body), text);
  const saved = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
  assert.equal(saved.includes(created.code), false);
  assert.equal(saved.includes(opened.token), false);
});

test('should reject an expired or consumed pairing image', async t => {
  const clock = {now: Date.now()};
  const {server} = await start(t, clock);
  const admin = {authorization: 'Bearer ' + adminToken, 'content-type': 'application/json'};
  const created = JSON.parse((await call(server, 'POST', '/admin/pairings', Buffer.from('{}'), admin)).body.toString());
  const png = await pairingQrPng(pairingQrText(origin, created.code));
  const imageHeaders = {authorization: 'Bearer ' + adminToken, 'content-type': 'image/png', 'content-length': String(png.length)};
  assert.equal((await call(server, 'POST', '/admin/pairing-image', png, imageHeaders)).status, 200);
  clock.now = Date.now() + 300001;
  const opened = JSON.parse((await call(server, 'POST', '/pwa/pairing-image/session', undefined, {origin})).body.toString());
  const expired = await call(server, 'GET', '/pwa/pairing-image', undefined, {authorization: 'Bearer ' + opened.token});
  assert.equal(expired.status, 401);
  assert.equal(JSON.parse(expired.body.toString()).error, 'expired or consumed pairing');
  assert.equal((await call(server, 'POST', '/admin/pairing-image', png, imageHeaders)).status, 401);
});

test('should refuse a pairing image after the credential is revoked', async t => {
  const clock = {now: Date.now()};
  const {server} = await start(t, clock);
  const created = JSON.parse((await call(server, 'POST', '/admin/pairings', Buffer.from('{"noExpiry":true}'), {'content-type': 'application/json', authorization: 'Bearer ' + adminToken})).body.toString());
  const png = await pairingQrPng(pairingQrText(origin, created.code));
  assert.equal((await call(server, 'POST', '/admin/pairing-image', png, {authorization: 'Bearer ' + adminToken, 'content-type': 'image/png', 'content-length': String(png.length)})).status, 200);
  assert.equal((await call(server, 'DELETE', '/admin/pairings', undefined, {authorization: 'Bearer ' + adminToken})).status, 200);
  const opened = JSON.parse((await call(server, 'POST', '/pwa/pairing-image/session', undefined, {origin})).body.toString());
  const image = await call(server, 'GET', '/pwa/pairing-image', undefined, {authorization: 'Bearer ' + opened.token});
  assert.equal(image.status, 401);
  assert.equal(JSON.parse(image.body.toString()).error, 'expired or consumed pairing');
});
