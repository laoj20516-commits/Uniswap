import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createPublicPasskeyGateway} from '../server/public-passkey-gateway.mjs';

test('public gateway enforces exact routes, sessions, origin, enrollment window and rate limits', async t => {
  let now = Date.now();
  const origin = 'https://candidate.example';
  const backendCalls = [];
  const directory = await mkdtemp(join(tmpdir(), 'gateway-rate-'));
  const rateDatabase = join(directory, 'gateway.sqlite');
  const create = () => createPublicPasskeyGateway({origin, rateDatabase, now: () => now, enrollmentUntil: now + 120_000,
    backend: async (route, method, metadata) => {
      backendCalls.push([route, method]);
      if (route === '/session' && method === 'GET') return {status: 200, body: JSON.stringify({
        systemAuthenticated: metadata.cookie === 'test=valid', enrollmentAvailable: true,
      })};
      if (route === '/session' && method === 'DELETE') return {status: 204, body: ''};
      return {status: 200, body: '{}', cookies: ['test=valid; Secure; HttpOnly; SameSite=Strict']};
    }});
  const servers = [];
  async function start() {
    const app = create();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    servers.push({server, close: app.locals.closeRateDatabase});
    return server;
  }
  async function stop({server, close}) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    close();
  }
  t.after(async () => {
    await Promise.all(servers.map(stop));
    await rm(directory, {recursive: true, force: true});
  });
  const server = await start();
  const second = await start();
  const send = (route, method = 'GET', headers = {}, listener = server) => new Promise((resolve, reject) => {
    const body = method === 'POST' ? '{}' : undefined;
    const req = request({hostname: '127.0.0.1', port: listener.address().port, path: route, method,
      headers: {host: 'candidate.example', origin, 'x-syncnode-csrf': '1', ...headers, ...(body ? {'content-type': 'application/json', 'content-length': 2} : {})}},
    res => {
      res.resume();
      res.on('end', () => resolve({status: res.statusCode, headers: res.headers}));
    });
    req.on('error', reject);
    req.end(body);
  });
  assert.equal((await send('/')).status, 200);
  assert.equal((await send('/system-authentication.mjs')).status, 200);
  assert.equal((await send('/', 'GET', {host: 'other.example'})).status, 421);
  for (const route of ['/api/unified-auth/internal/status', '/admin/state', '/api/rc2/tron/workflow-session',
    '/api/rc2/tron/transfer', '/api/unified-auth/login/verify?x=1', '/api/unified-auth/login/%76erify']) {
    assert.equal((await send(route, 'POST')).status, 404);
  }
  const api = '/api/unified-auth';
  assert.equal((await send(api + '/login/verify', 'POST', {origin: 'https://other.example'})).status, 403);
  assert.equal((await send(api + '/login/verify', 'POST', {'x-syncnode-csrf': ''})).status, 403);
  assert.deepEqual(backendCalls, []);
  assert.equal((await send(api + '/session')).status, 401);
  assert.equal((await send(api + '/session', 'DELETE')).status, 401);
  assert.equal((await send(api + '/session', 'GET', {cookie: 'test=valid'})).status, 200);
  assert.equal((await send(api + '/session', 'DELETE', {cookie: 'test=valid'})).status, 204);
  assert.equal((await send(api + '/register/options', 'POST')).status, 200);
  now += 120_000;
  assert.equal((await send(api + '/register/options', 'POST')).status, 404);
  assert.equal((await send(api + '/register/verify', 'POST')).status, 404);
  for (let i = 0; i < 10; i++) assert.equal((await send(api + '/login/options', 'POST', {}, i % 2 ? second : server)).status, 200);
  assert.equal((await send(api + '/login/options', 'POST', {'x-forwarded-for': '192.0.2.1'})).status, 429);
  await Promise.all(servers.splice(0).map(stop));
  const restarted = await start();
  assert.equal((await send(api + '/login/options', 'POST', {}, restarted)).status, 429);
  now += 60_000;
  assert.equal((await send(api + '/login/options', 'POST', {}, restarted)).status, 200);
  const verify = await send(api + '/login/verify', 'POST', {}, restarted);
  assert.equal(verify.status, 200);
  assert.match(verify.headers['set-cookie'][0], /Secure; HttpOnly; SameSite=Strict/);
});
