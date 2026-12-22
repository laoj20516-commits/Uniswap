import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app.mjs';
import {pairingQrText} from '../scripts/pairing-qr.mjs';
import {pairingQrPng} from '../scripts/pairing-qr-display.mjs';

const origin = 'https://syncnode.tail99c1b6.ts.net:8443';
const adminToken = 'c'.repeat(40);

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

test('should keep pairing images off the admin API, URLs, and browser cache', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-pairing-image-security-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const server = http.createServer(createApp({dir, adminToken, deviceWebAuthn: {origin, rpId: 'syncnode.tail99c1b6.ts.net'}}));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const created = JSON.parse((await call(server, 'POST', '/admin/pairings', Buffer.from('{"noExpiry":true}'), {'content-type': 'application/json', authorization: 'Bearer ' + adminToken})).body.toString());
  const png = await pairingQrPng(pairingQrText(origin, created.code));
  const unpublished = await call(server, 'POST', '/admin/pairing-image', png, {'content-type': 'image/png', 'content-length': String(png.length)});
  assert.equal(unpublished.status, 401);
  await call(server, 'POST', '/admin/pairing-image', png, {authorization: 'Bearer ' + adminToken, 'content-type': 'image/png', 'content-length': String(png.length)});
  const anonymous = await call(server, 'GET', '/pwa/pairing-image');
  assert.equal(anonymous.status, 401);
  const adminAsImage = await call(server, 'GET', '/pwa/pairing-image', undefined, {authorization: 'Bearer ' + adminToken});
  assert.equal(adminAsImage.status, 401);
  const foreign = await call(server, 'POST', '/pwa/pairing-image/session', undefined, {origin: 'https://evil.example'});
  assert.equal(foreign.status, 403);
  const opened = JSON.parse((await call(server, 'POST', '/pwa/pairing-image/session', undefined, {origin})).body.toString());
  assert.equal(Object.keys(opened).join(), 'token');
  assert.equal(opened.token.includes(created.code), false);
  const adminState = await call(server, 'GET', '/admin/state', undefined, {authorization: 'Bearer ' + opened.token});
  assert.equal(adminState.status, 401);
  const queried = await call(server, 'GET', '/pwa/pairing-image?payload=1', undefined, {authorization: 'Bearer ' + opened.token});
  assert.equal(queried.status, 400);
  assert.equal(queried.body.toString().includes(created.code), false);
  const image = await call(server, 'GET', '/pwa/pairing-image', undefined, {authorization: 'Bearer ' + opened.token});
  assert.equal(image.headers['cache-control'], 'no-store');
  const worker = fs.readFileSync(new URL('../web/pwa/service-worker.js', import.meta.url), 'utf8');
  const files = worker.slice(worker.indexOf('const FILES'), worker.indexOf('];'));
  assert.equal(files.includes('/pwa/pairing-image\''), false);
  assert.equal(files.includes('/pwa/pairing-image/session'), false);
  const guard = worker.indexOf("url.pathname === '/pwa/pairing-image'");
  assert.ok(guard > -1 && guard < worker.indexOf('event.respondWith'));
  const put = worker.indexOf('cache.put');
  assert.ok(put === -1 || guard < put);
  const saved = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
  assert.equal(saved.includes(created.code), false);
  assert.equal(saved.includes(opened.token), false);
});
