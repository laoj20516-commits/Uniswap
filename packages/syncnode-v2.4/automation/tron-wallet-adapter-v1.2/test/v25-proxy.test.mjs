import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createV25Proxy, resolveV25ProxyConfig} from '../v25-proxy.mjs';

const OWNER = 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH';

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

async function setup(t, {upstream} = {}) {
  const received = [];
  const target = upstream ?? await listen(t, (req, res) => {
    received.push({method: req.method, url: req.url, headers: req.headers});
    res.writeHead(200, {'content-type': 'application/json'}).end('{"ok":true}');
  });
  const proxy = createV25Proxy({target: new URL(target), timeoutMs: 500});
  const page = await listen(t, (req, res) => {
    if (!proxy(req, res, req.url)) res.writeHead(req.method === 'GET' ? 404 : 405).end();
  });
  return {page, received};
}

test('should forward only the read-only lane routes with the browser credentials', async t => {
  const {page, received} = await setup(t);
  const credentials = {authorization: 'Bearer ' + 'a'.repeat(43), cookie: 'session=abc; theme=dark'};
  assert.equal((await fetch(page + '/api/r52/status', {headers: {...credentials, 'x-other': '1'}})).status, 200);
  assert.equal((await fetch(page + '/api/lanes?owner=' + OWNER)).status, 200);
  assert.deepEqual(received.map(r => [r.method, r.url]), [['GET', '/api/r52/status'], ['GET', '/api/lanes?owner=' + OWNER]]);
  assert.equal(received[0].headers.authorization, credentials.authorization);
  assert.equal(received[0].headers.cookie, credentials.cookie);
  assert.equal(received[0].headers['x-other'], undefined);
  assert.equal(received[1].headers.authorization, undefined);
  assert.equal(received[1].headers.cookie, undefined);
});

test('should refuse oversized credential headers before contacting V2.5', async t => {
  const {page, received} = await setup(t);
  const response = await fetch(page + '/api/r52/status', {headers: {cookie: 'a=' + 'x'.repeat(8200)}});
  assert.equal(response.status, 431);
  assert.deepEqual(received, []);
});

test('should reject unexpected queries before contacting V2.5', async t => {
  const {page, received} = await setup(t);
  for (const query of ['?owner=' + OWNER + '&deviceId=x', '?owner=a%2Fb', '?owner=' + OWNER + '&owner=' + OWNER, '?owner=' + 'T'.repeat(65)]) {
    assert.equal((await fetch(page + '/api/lanes' + query)).status, 400, query);
  }
  assert.equal((await fetch(page + '/api/r52/status?x=1')).status, 400);
  assert.deepEqual(received, []);
});

test('should keep every write and every other api route closed', async t => {
  const {page, received} = await setup(t);
  for (const path of ['/api/session', '/api/session/challenge', '/api/owner-migration/handoff-status', '/api/sign']) {
    assert.equal((await fetch(page + path, {method: 'POST'})).status, 405, path);
    assert.equal((await fetch(page + path)).status, 404, path);
  }
  assert.equal((await fetch(page + '/api/lanes?owner=' + OWNER, {method: 'POST'})).status, 405);
  assert.deepEqual(received, []);
});

test('should answer 502 when V2.5 is unreachable', async t => {
  const {page} = await setup(t, {upstream: 'http://127.0.0.1:1'});
  const response = await fetch(page + '/api/r52/status');
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), {error: 'V25_UNAVAILABLE'});
});

test('should default to the local V2.5 with its pinned certificate', () => {
  const resolved = resolveV25ProxyConfig({});
  assert.equal(resolved.target.href, 'https://127.0.0.1:8785/');
  assert.ok(resolved.ca, 'trusts the V2.5 certificate');
  assert.equal(resolveV25ProxyConfig({SYNCNODE_V25_URL: 'http://127.0.0.1:9'}).ca, undefined);
});
