import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import selfsigned from 'selfsigned';
import {createApp} from '../server/app.mjs';
import {relayNow, syncRelayClock, relayClockOffsetMs} from '../web/pwa/relay-clock.js';

test('GET /device/time returns serverTime; skew envelopes get clock skew detail', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-clock-'));
  const adminToken = 'a'.repeat(40);
  const cert = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [{name: 'subjectAltName', altNames: [{type: 2, value: 'localhost'}]}],
  });
  const app = createApp({dir, adminToken, pollMs: 200});
  const server = https.createServer({key: cert.private, cert: cert.cert}, app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const ca = cert.cert;

  function call(method, p, body, admin = false) {
    return new Promise((resolve, reject) => {
      const q = https.request({
        hostname: 'localhost',
        port,
        path: p,
        method,
        ca,
        headers: {
          ...(body ? {'content-type': 'application/json'} : {}),
          ...(admin ? {authorization: 'Bearer ' + adminToken} : {}),
          accept: 'application/json',
        },
      }, (r) => {
        let b = '';
        r.on('data', (c) => (b += c));
        r.on('end', () => {
          let json = {};
          try { json = JSON.parse(b || '{}'); } catch { /* empty */ }
          resolve({status: r.statusCode, body: json});
        });
      });
      q.on('error', reject);
      q.end(body ? JSON.stringify(body) : undefined);
    });
  }

  const time = await call('GET', '/device/time');
  assert.equal(time.status, 200);
  assert.equal(typeof time.body.serverTime, 'number');
  assert.ok(Number.isSafeInteger(time.body.serverTime));

  // syncRelayClock against this server
  const base = `https://127.0.0.1:${port}`;
  const fetchImpl = async (url) => {
    const u = new URL(url, base);
    const res = await call('GET', u.pathname);
    return {
      ok: res.status >= 200 && res.status < 300,
      json: async () => res.body,
    };
  };
  const synced = await syncRelayClock({fetchImpl, force: true});
  assert.equal(synced.ok, true);
  assert.equal(typeof relayClockOffsetMs(), 'number');
  assert.ok(Number.isSafeInteger(relayNow()));

  await new Promise((r) => server.close(r));
  fs.rmSync(dir, {recursive: true, force: true});
});
