import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {RELAY_CLOCK_FORMAL_FLAGS, createRelayClockGate} from '../src/p15/relay-clock-gate.mjs';

// P5-D02-RELAY-CLOCK-DEPENDENCY lab acceptance DC01–DC08.
// Synthetic time service on 127.0.0.1 only; the production relay-clock.js is read (never modified); no credentials.
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const LAB_ROOT = path.join(here, '..');
const PROD_RELAY_CLOCK = path.join(LAB_ROOT, '../syncnode-v2.4/web/pwa/relay-clock.js');
const FILES = {
  '/lab/relay-clock-lab.html': path.join(LAB_ROOT, 'web/fixtures/relay-clock-lab.html'),
  '/lab/relay-clock-lab.mjs': path.join(LAB_ROOT, 'web/fixtures/relay-clock-lab.mjs'),
  '/lab/relay-clock-gate.mjs': path.join(LAB_ROOT, 'src/p15/relay-clock-gate.mjs'),
  '/lab/shared/relay-clock.js': PROD_RELAY_CLOCK,
};
const MIME = {'.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript'};
const DAY = 86_400_000;

async function startService(t, {omit = []} = {}) {
  const state = {mode: 'ok', skewMs: 0, requests: [], sockets: new Set()};
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    state.requests.push(`${req.method} ${url.pathname}`);
    if (req.method !== 'GET') { res.writeHead(405); res.end(); return; } // the lab service never reads request bodies
    if (FILES[url.pathname] && !omit.includes(url.pathname)) {
      res.writeHead(200, {'content-type': MIME[path.extname(url.pathname)]});
      res.end(fs.readFileSync(FILES[url.pathname]));
      return;
    }
    if (url.pathname !== '/device/time') { res.writeHead(404); res.end(); return; }
    const now = Date.now() + state.skewMs;
    const send = (status, body, type = 'application/json') => { res.writeHead(status, {'content-type': type, 'cache-control': 'no-store'}); res.end(body); };
    switch (state.mode) {
      case 'ok': return send(200, JSON.stringify({serverTime: now}));
      case 'unavailable': return send(503, JSON.stringify({error: 'down'}));
      case 'hang': return undefined; // never answers
      case 'badjson': return send(200, 'not json', 'text/plain');
      case 'missing': return send(200, '{}');
      case 'string': return send(200, JSON.stringify({serverTime: String(now)}));
      case 'float': return send(200, JSON.stringify({serverTime: now + 0.5}));
      case 'null': return send(200, JSON.stringify({serverTime: null}));
      case 'negative': return send(200, JSON.stringify({serverTime: -5}));
      case 'tiny': return send(200, JSON.stringify({serverTime: 1}));
      default: return send(500, '{}');
    }
  });
  server.on('connection', (socket) => { state.sockets.add(socket); socket.on('close', () => state.sockets.delete(socket)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => { for (const s of state.sockets) s.destroy(); server.close(resolve); }));
  return {state, base: `http://127.0.0.1:${server.address().port}`};
}

let counter = 0;
/** Fresh copy of the production helper per test (it keeps module-level offset/cache state). */
async function freshRelayClock() {
  return import(`${pathToFileURL(PROD_RELAY_CLOCK).href}?lab=${++counter}`);
}
const absoluteFetch = (base) => (url, init) => fetch(new URL(url, base), init);

async function makeGate(base, over = {}) {
  const clock = await freshRelayClock();
  const gate = createRelayClockGate({
    syncRelayClock: clock.syncRelayClock,
    relayClockOffsetMs: clock.relayClockOffsetMs,
    fetchImpl: absoluteFetch(base),
    timeoutMs: 400,
    ...over,
  });
  return {clock, gate};
}
const assertFlagsFalse = (result) => {
  assert.equal(result.readyClaim, false);
  for (const [flag, value] of Object.entries(RELAY_CLOCK_FORMAL_FLAGS)) assert.equal(result[flag], value, flag);
};

test('DC01: should handle a healthy simulated time service and still never claim readiness', async (t) => {
  const {state, base} = await startService(t);
  state.skewMs = 90_000;
  const {gate} = await makeGate(base);
  const result = await gate.run();
  assert.equal(result.status, 'CLOCK_SYNCED');
  assert.ok(Math.abs(result.offsetMs - 90_000) < 5_000, `offset ${result.offsetMs}`);
  assertFlagsFalse(result);
});

test('DC02: should stop safely when the simulated time service is unavailable', async (t) => {
  const {state, base} = await startService(t);
  state.mode = 'unavailable';
  const {gate, clock} = await makeGate(base);
  const result = await gate.run();
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.code, 'CLOCK_SYNC_FAILED');
  assert.equal(clock.relayClockOffsetMs(), 0, 'no offset committed on failure');
  assertFlagsFalse(result);

  // connection refused (nothing listening)
  const dead = http.createServer();
  await new Promise((resolve) => dead.listen(0, '127.0.0.1', resolve));
  const deadBase = `http://127.0.0.1:${dead.address().port}`;
  await new Promise((resolve) => dead.close(resolve));
  const refused = await (await makeGate(deadBase)).gate.run();
  assert.equal(refused.status, 'BLOCKED');
  assert.equal(refused.code, 'CLOCK_UNAVAILABLE');
});

test('DC03: should stop safely on timeout while the production helper alone would hang', async (t) => {
  const {state, base} = await startService(t);
  state.mode = 'hang';
  // Characterization of the production gap: no timeout -> still pending long after the lab timeout would have fired.
  const rawClock = await freshRelayClock();
  const aborter = new AbortController();
  const raw = rawClock.syncRelayClock({fetchImpl: (url, init) => fetch(new URL(url, base), {...init, signal: aborter.signal}), force: true});
  raw.catch(() => {});
  const verdict = await Promise.race([raw.then(() => 'SETTLED', () => 'SETTLED'), new Promise((resolve) => setTimeout(() => resolve('PENDING'), 700))]);
  assert.equal(verdict, 'PENDING', 'production syncRelayClock has no timeout (documented gap)');
  aborter.abort();

  const {gate, clock} = await makeGate(base, {timeoutMs: 150});
  const started = Date.now();
  const result = await gate.run();
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.code, 'CLOCK_TIMEOUT');
  assert.ok(Date.now() - started < 1_500);
  assert.equal(clock.relayClockOffsetMs(), 0);
  assertFlagsFalse(result);
});

test('DC04: should reject malformed or implausible time responses before any offset is committed', async (t) => {
  const {state, base} = await startService(t);
  for (const mode of ['badjson', 'missing', 'string', 'float', 'null', 'negative', 'tiny']) {
    state.mode = mode;
    const {gate, clock} = await makeGate(base);
    const result = await gate.run();
    assert.equal(result.status, 'BLOCKED', mode);
    assert.equal(result.code, 'CLOCK_RESPONSE_IMPLAUSIBLE', mode);
    assert.equal(clock.relayClockOffsetMs(), 0, `${mode}: offset must stay untouched`);
    assertFlagsFalse(result);
  }
  // Characterization of the production helper alone (documented gap): negative / tiny serverTime is accepted.
  for (const mode of ['negative', 'tiny']) {
    state.mode = mode;
    const clock = await freshRelayClock();
    const accepted = await clock.syncRelayClock({fetchImpl: absoluteFetch(base), force: true});
    assert.equal(accepted.ok, true, `${mode}: raw helper accepts it`);
    assert.ok(Math.abs(clock.relayClockOffsetMs()) > DAY, `${mode}: absurd offset ${clock.relayClockOffsetMs()}`);
  }
  for (const mode of ['missing', 'string', 'float']) {
    state.mode = mode;
    await assert.rejects(() => freshRelayClock().then((c) => c.syncRelayClock({fetchImpl: absoluteFetch(base), force: true})), {code: 'RELAY_CLOCK_SYNC_FAILED'}, mode);
  }
});

test('DC05: should not promote readiness on any clock offset and should refuse out-of-range skew', async (t) => {
  const {state, base} = await startService(t);
  for (const skewMs of [-90_000, 0, 90_000]) {
    state.skewMs = skewMs;
    const result = await (await makeGate(base)).gate.run();
    assert.equal(result.status, 'CLOCK_SYNCED', String(skewMs));
    assertFlagsFalse(result);
  }
  for (const skewMs of [10 * DAY, -10 * DAY, 2 * 60 * 60_000]) {
    state.skewMs = skewMs;
    const {gate, clock} = await makeGate(base);
    const result = await gate.run();
    assert.equal(result.status, 'BLOCKED', String(skewMs));
    assert.equal(result.code, 'CLOCK_RESPONSE_IMPLAUSIBLE');
    assert.equal(clock.relayClockOffsetMs(), 0);
  }
  assert.throws(() => createRelayClockGate({}), TypeError);
  assert.throws(() => createRelayClockGate({syncRelayClock() {}, relayClockOffsetMs() {}, timeoutMs: 0}), RangeError);
});

const SCRIPT_SRC = /<script[^>]*\ssrc=["']([^"']+)["']/g;
const IMPORT_SPEC = /(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g;
async function crawl(base) {
  const entry = new URL('/lab/relay-clock-lab.html', base);
  const html = await (await fetch(entry)).text();
  const queue = [...html.matchAll(SCRIPT_SRC)].map((m) => new URL(m[1], entry).href);
  const sources = {[entry.pathname]: html};
  const failures = [];
  const seen = new Set();
  while (queue.length) {
    const href = queue.shift();
    if (seen.has(href)) continue;
    seen.add(href);
    const res = await fetch(href);
    const pathname = new URL(href).pathname;
    if (res.status !== 200) { failures.push(`${res.status} ${pathname}`); continue; }
    const body = await res.text();
    sources[pathname] = body;
    for (const m of body.matchAll(IMPORT_SPEC)) queue.push(new URL(m[1], href).href);
  }
  return {failures, sources};
}

test('DC05: should block when a sync helper commits an out-of-range offset without going through the guarded fetch', async () => {
  for (const offset of [10 * 365 * 24 * 3_600_000, -10 * 365 * 24 * 3_600_000, 1.5, Number.NaN]) {
    const gate = createRelayClockGate({
      syncRelayClock: async () => ({ok: true}),
      relayClockOffsetMs: () => offset,
    });
    const result = await gate.run();
    assert.equal(result.status, 'BLOCKED', String(offset));
    assert.equal(result.code, 'CLOCK_RESPONSE_IMPLAUSIBLE');
    assert.equal(result.readyClaim, false);
  }
  const healthy = await createRelayClockGate({syncRelayClock: async () => ({ok: true}), relayClockOffsetMs: () => 1_000}).run();
  assert.equal(healthy.status, 'CLOCK_SYNCED');
  assert.equal(healthy.readyClaim, false);
});
test('DC04: should reject a zero server time even when the local clock is also at zero', async () => {
  const gate = createRelayClockGate({
    now: () => 0,
    fetchImpl: async () => new Response(JSON.stringify({serverTime: 0}), {status: 200, headers: {'content-type': 'application/json'}}),
    syncRelayClock: async ({fetchImpl}) => { await fetchImpl('/device/time'); return {ok: true}; },
    relayClockOffsetMs: () => 0,
  });
  const result = await gate.run();
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.code, 'CLOCK_RESPONSE_IMPLAUSIBLE');
});
test('DC06: should load the lab page without a missing module', async (t) => {
  const {base} = await startService(t);
  const {failures, sources} = await crawl(base);
  assert.deepEqual(failures, []);
  assert.deepEqual(Object.keys(sources).sort(), Object.keys(FILES).sort());
  // negative control: the crawler does detect a missing relay-clock.js (the original P5 family D defect shape)
  const broken = await startService(t, {omit: ['/lab/shared/relay-clock.js']});
  assert.deepEqual((await crawl(broken.base)).failures, ['404 /lab/shared/relay-clock.js']);
});

test('DC07: should not accept or request any wallet credential', async (t) => {
  const {state, base} = await startService(t);
  const {sources} = await crawl(base);
  const labOwned = Object.entries(sources).filter(([name]) => !name.endsWith('/shared/relay-clock.js'));
  for (const [name, text] of labOwned) {
    assert.equal(/type\s*=\s*["']?(password|file)|<textarea|keystore|privateKey|mnemonic|seed ?phrase/i.test(text), false, name);
  }
  for (const [name, text] of Object.entries(sources)) {
    assert.equal(/method\s*:\s*['"](POST|PUT|PATCH|DELETE)['"]/i.test(text), false, `${name} must only issue GET`);
  }
  // a credential-looking write is refused and never processed by the lab service
  const refused = await fetch(`${base}/device/time`, {method: 'POST', body: JSON.stringify({password: 'x', keystore: '{}'})});
  assert.equal(refused.status, 405);
  assert.ok(state.requests.every((line) => line.startsWith('GET ') || line === 'POST /device/time'));
});

test('DC08: should keep formal gates and production routes isolated', async () => {
  const gateSource = fs.readFileSync(path.join(LAB_ROOT, 'src/p15/relay-clock-gate.mjs'), 'utf8');
  assert.equal(/from\s+['"][^'"]*(syncnode-v2\.4|\/server\/)/.test(gateSource), false);
  assert.equal(/8785|8443|v25-workflow|device-binding/.test(gateSource), false);
  assert.ok(Object.isFrozen(RELAY_CLOCK_FORMAL_FLAGS) && Object.values(RELAY_CLOCK_FORMAL_FLAGS).every((v) => v === false));
  const status = JSON.parse(fs.readFileSync(path.join(LAB_ROOT, 'STATUS.json'), 'utf8'));
  for (const [flag, value] of Object.entries(RELAY_CLOCK_FORMAL_FLAGS)) if (flag in status) assert.equal(status[flag], value, flag);
  assert.equal(status.K04_ENFORCEMENT, 'UNCHANGED');
  assert.equal(status.RELEASE_STATUS, 'PENDING_VALIDATION');
  // the production V25 router is untouched by this lab: it still has no /device/time route
  const v25 = fs.readFileSync(path.join(LAB_ROOT, '../syncnode-v2.4/server/v25-workflow.mjs'), 'utf8');
  assert.equal(v25.includes("'/device/time'"), false);
});

test('DC01-DC03 (browser page): should render CLOCK_SYNCED / BLOCKED through the real page and helper', async (t) => {
  const {chromium} = require('playwright');
  const {state, base} = await startService(t);
  const browser = await chromium.launch({headless: true, channel: process.platform === 'win32' ? 'chrome' : undefined});
  t.after(() => browser.close());
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const run = async (mode, query = '') => {
    state.mode = mode;
    await page.goto(`${base}/lab/relay-clock-lab.html${query}`);
    await page.locator('#sync').click();
    await page.waitForFunction(() => document.getElementById('status').textContent !== '', null, {timeout: 5_000});
    return {status: await page.locator('#status').textContent(), result: JSON.parse(await page.locator('#result').textContent())};
  };
  const ok = await run('ok');
  assert.equal(ok.status, 'CLOCK_SYNCED');
  assert.equal(ok.result.readyClaim, false);
  const down = await run('unavailable');
  assert.equal(down.status, 'BLOCKED');
  assert.equal(down.result.code, 'CLOCK_SYNC_FAILED');
  const slow = await run('hang', '?timeout=300');
  assert.equal(slow.status, 'BLOCKED');
  assert.equal(slow.result.code, 'CLOCK_TIMEOUT');
  const bad = await run('negative');
  assert.equal(bad.result.code, 'CLOCK_RESPONSE_IMPLAUSIBLE');
  assert.deepEqual(errors, []);
  for (const value of [ok, down, slow, bad]) for (const flag of Object.keys(RELAY_CLOCK_FORMAL_FLAGS)) assert.equal(value.result[flag], false);
});
