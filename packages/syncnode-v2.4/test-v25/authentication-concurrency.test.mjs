import assert from 'node:assert/strict';
import test from 'node:test';
import {fork} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {request} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const origin = 'https://candidate.example';
const api = '/api/unified-auth';
const fixture = fileURLToPath(new URL('./fixtures/authentication-process.mjs', import.meta.url));

async function environment(t) {
  const directory = await mkdtemp(join(tmpdir(), 'syncnode-auth-processes-'));
  const children = [];
  const token = randomBytes(32).toString('base64url');
  async function stop(child) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  t.after(async () => {
    await Promise.all(children.map(stop));
    await rm(directory, {recursive: true, force: true});
  });
  async function start(mode) {
    const child = fork(fixture, [], {env: {...process.env, AUTH_PROCESS_TEST_MODE: mode,
      AUTH_PROCESS_TEST_DATABASE: join(directory, 'shared.sqlite'), AUTH_PROCESS_TEST_ORIGIN: origin,
      AUTH_PROCESS_TEST_TOKEN: token}, execArgv: [], stdio: ['ignore', 'ignore', 'inherit', 'ipc']});
    children.push(child);
    const ready = await new Promise((resolve, reject) => {
      child.once('message', resolve);
      child.once('error', reject);
      child.once('exit', code => reject(Error('Fixture exited before readiness: ' + code)));
    });
    assert.equal(ready.pid, child.pid);
    return {child, port: ready.port};
  }
  return {start, stop, token};
}

function post(port, route, payload = {}, edge = {}) {
  const body = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = request({hostname: '127.0.0.1', port, path: api + route, method: 'POST',
      headers: {host: 'candidate.example', origin, 'x-syncnode-csrf': '1',
        'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...edge}}, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('independent gateways enforce one shared limit and retain it after process exit', {timeout: 40_000}, async t => {
  const {start, stop, token} = await environment(t);
  const edge = client => ({'x-syncnode-edge-token': token, 'x-syncnode-client-ip': '192.0.2.' + client});
  const first = await start('gateway');
  const second = await start('gateway');
  assert.notEqual(first.child.pid, second.child.pid);
  const results = await Promise.all(Array.from({length: 40}, (_, i) =>
    post(i % 2 ? first.port : second.port, '/login/options', {}, edge(1 + i % 4))));
  assert.equal(results.filter(status => status === 200).length, 30);
  assert.equal(results.filter(status => status === 429).length, 10);
  await Promise.all([stop(first.child), stop(second.child)]);
  const restarted = await start('gateway');
  assert.equal(await post(restarted.port, '/login/options', {}, edge(1)), 429);
  const lock = await start('lock');
  assert.equal(await post(restarted.port, '/login/verify', {}, edge(1)), 503);
  await stop(lock.child);
  assert.equal(await post(restarted.port, '/login/verify', {}, edge(1)), 200);
});

test('concurrent enrollment consumes the token once after database lock recovery', {timeout: 40_000}, async t => {
  const {start, stop, token} = await environment(t);
  const first = await start('backend');
  const second = await start('backend');
  const lock = await start('lock');
  assert.equal(await post(first.port, '/register/options', {token}), 503);
  await stop(lock.child);
  const outcomes = await Promise.all([first, second].map(({port}) => post(port, '/register/options', {token})));
  assert.deepEqual(outcomes.sort(), [200, 403]);
  await Promise.all([stop(first.child), stop(second.child)]);
  const restarted = await start('backend');
  assert.equal(await post(restarted.port, '/register/options', {token}), 403);
});
