/**
 * P5-STABILITY-01-RC2-DIAGNOSTICS — verification of the failure-triggered diagnostics helper using SIMULATED, controlled failures
 * (RC11 silent on pass, RC02-RC06 content, RC07-RC09 outcome untouched, RC10 no sensitive data).
 * A controlled failure here is NOT a reproduction of the original RC2 timeout.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {redact, safePath, withFailureDiagnostics} from '../../syncnode-v2.4/test-v25/helpers/failure-diagnostics.mjs';
import {CANARIES} from './fixtures/p20-canaries.mjs';

const fixture = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'p20-failure-diagnostics-fixture.mjs');

function run(mode) {
  // NODE_TEST_CONTEXT is inherited when this file itself runs under `node --test`; it would turn the nested run into a
  // reporter-less "child" run whose exit code does not reflect failures.
  const {NODE_TEST_CONTEXT: _ctx, ...baseEnv} = process.env;
  const r = spawnSync(process.execPath, ['--test', fixture], {
    encoding: 'utf8',
    env: {...baseEnv, DIAG_MODE: mode},
    timeout: 60_000,
  });
  const out = `${r.stdout}\n${r.stderr}`;
  const lines = out.split(/\r?\n/).map((l) => l.replace(/^[#\s]+/, '')).filter((l) => l.startsWith('FAILURE-DIAG '));
  return {status: r.status, out, lines, diag: lines[0] ? JSON.parse(lines[0].slice('FAILURE-DIAG '.length)) : null};
}

function assertNoSecrets(out) {
  for (const [name, value] of Object.entries(CANARIES)) {
    assert.ok(!out.includes(value), `canary "${name}" must never appear in diagnostics output`);
  }
}

test('should print nothing and exit 0 when the test passes (RC11)', () => {
  const r = run('pass');
  assert.equal(r.status, 0);
  assert.equal(r.lines.length, 0);
  assert.ok(!r.out.includes('FAILURE-DIAG'));
});

test('should emit exactly one diagnostics line and keep the failure when the test body throws (RC02-RC06, RC07)', () => {
  const r = run('throw');
  assert.notEqual(r.status, 0, 'the failure must still fail the run (no swallowing, no retry)');
  assert.equal(r.lines.length, 1, 'exactly one diagnostics line');
  const d = r.diag;

  // RC02 phase timeline
  assert.deepEqual(d.phases.map((p) => p.name), ['phase-a', 'phase-b']);
  assert.equal(d.currentPhase.name, 'phase-b');
  assert.equal(d.phases[0].finished, true);
  assert.equal(d.phases[1].finished, false);

  // RC04 http lifecycle: pathname only, status, duration; no query string
  const ping = d.http.find((h) => h.path === '/api/ping');
  assert.ok(ping, 'ping request recorded');
  assert.equal(ping.method, 'POST');
  assert.equal(ping.status, 200);
  assert.equal(typeof ping.durMs, 'number');
  assert.ok(!JSON.stringify(d).includes('token='), 'query strings are dropped');

  // RC03 page lifecycle
  assert.ok(d.page.some((e) => e.ev === 'navigated' && e.path === '/home'));
  assert.ok(d.page.some((e) => e.ev === 'request-failed' && e.path === '/gone' && e.nav === true));
  assert.ok(d.page.some((e) => e.ev === 'pageerror'));
  assert.ok(d.inflightRequests.some((q) => q.path === '/pending'), 'requests still in flight at failure time are listed');
  assert.ok(!d.inflightRequests.some((q) => q.path === '/gone'), 'failed requests are not in flight');

  // RC05 host resources
  assert.equal(typeof d.host.lagMaxMs, 'number');
  assert.equal(typeof d.host.freeMB, 'number');
  assert.equal(typeof d.host.clockDriftMaxMs, 'number');

  // RC06 original exception + stack retained (redacted)
  assert.equal(d.error.name, 'Error');
  assert.match(d.error.stack, /failed with/);
  assert.match(d.error.stack, /\[REDACTED\]/);

  // RC10 sensitive data isolation
  assertNoSecrets(r.out.replace(/^.*(?:failed with)[^\n]*$/gm, '')); // the runner's own failure message is outside our control; check our line below
  assertNoSecrets(r.lines[0]);
});

test('should record server-side requests, client errors and first-navigation resource sample without secrets (BC01-BC04, BC07, BC12)', () => {
  const r = run('throw');
  assert.equal(r.lines.length, 1);
  const d = r.diag;

  // BC02: the server saw this request (pathname only, no query)
  assert.ok(d.server.some((e) => e.server === 'fixture-http' && e.ev === 'request' && e.method === 'POST' && e.path === '/api/ping'));
  // BC07: connection counters + client-level error, text redacted
  assert.ok(d.serverCounters['fixture-http'].connections >= 1);
  const clientError = d.server.find((e) => e.ev === 'clientError');
  assert.ok(clientError, 'clientError recorded');
  assert.equal(clientError.code, 'HPE_FIXTURE');
  assert.match(clientError.msg, /\[REDACTED\]/);
  // BC01/BC03/BC04/BC05: navigation start time, free memory, process counts sampled asynchronously
  assert.equal(d.navStarts.length, 1);
  assert.equal(d.navStarts[0].name, 'fixture-nav');
  assert.equal(typeof d.navStarts[0].startMs, 'number');
  assert.equal(typeof d.navStarts[0].freeMB, 'number');
  assert.ok(d.navStarts[0].processCounts && typeof d.navStarts[0].processCounts === 'object', 'process counts were sampled (not left pending)');
  assert.equal(typeof d.navStarts[0].processCounts.chrome, 'number');
  // BC12
  assertNoSecrets(r.lines[0]);
});

test('should emit diagnostics from the abort signal when node:test times out, naming the hung phase (RC06, RC08)', () => {
  const started = Date.now();
  const r = run('timeout');
  assert.notEqual(r.status, 0, 'a timeout must still fail the run');
  assert.equal(r.lines.length, 1);
  const d = r.diag;
  assert.ok(d.error.abort, 'abort reason recorded, not a thrown error');
  assert.equal(d.currentPhase.name, 'hang');
  assert.ok(d.elapsedMs >= 1_000 && d.elapsedMs < 10_000, `snapshot taken at the (unchanged) timeout, elapsed=${d.elapsedMs}`);
  assert.ok(d.inflightRequests.some((q) => q.path === '/pending'));
  assert.ok(Date.now() - started < 50_000);
  assertNoSecrets(r.lines[0]);
});

function fakeTestContext() {
  const ac = new AbortController();
  const afters = [];
  return {t: {signal: ac.signal, after: (fn) => afters.push(fn)}, ac, runAfters: () => afters.forEach((fn) => fn())};
}

async function captureLogs(fn) {
  const logs = [];
  const original = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  try {
    await fn();
  } finally {
    console.log = original;
  }
  return logs.filter((l) => l.startsWith('FAILURE-DIAG'));
}

test('should stay silent when node:test aborts the signal AFTER the body already returned normally (regression: printed on pass)', async () => {
  const ctx = fakeTestContext();
  const logs = await captureLogs(async () => {
    await withFailureDiagnostics('unit', async (_t, diag) => {
      diag.phase('only');
    })(ctx.t);
    ctx.ac.abort(); // node:test also aborts the signal once a test has finished
    ctx.runAfters();
  });
  assert.deepEqual(logs, []);
});

test('should report once when the signal aborts while the body is still running (timeout)', async () => {
  const ctx = fakeTestContext();
  const logs = await captureLogs(async () => {
    const running = withFailureDiagnostics('unit', async (_t, diag) => {
      diag.phase('stuck');
      await new Promise((resolve) => setTimeout(resolve, 50));
    })(ctx.t);
    ctx.ac.abort();
    await running;
    ctx.runAfters();
  });
  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0].slice('FAILURE-DIAG '.length)).currentPhase.name, 'stuck');
});

test('should report once and rethrow the original error when the body throws, even if the signal aborts later', async () => {
  const ctx = fakeTestContext();
  const boom = new Error('original');
  let thrown;
  const logs = await captureLogs(async () => {
    try {
      await withFailureDiagnostics('unit', async () => {
        throw boom;
      })(ctx.t);
    } catch (e) {
      thrown = e;
    }
    ctx.ac.abort();
    ctx.runAfters();
  });
  assert.equal(thrown, boom, 'the very same error object is rethrown (outcome untouched)');
  assert.equal(logs.length, 1);
});

test('should redact id/token-like path segments but keep ordinary route and file names', () => {
  assert.equal(safePath('/workflow/walletconnect-diagnostics'), '/workflow/walletconnect-diagnostics');
  assert.equal(safePath('/workflow/vendor/imtoken-adapter.bundle.mjs'), '/workflow/vendor/imtoken-adapter.bundle.mjs');
  assert.equal(safePath('/api/rc2/tron/pair'), '/api/rc2/tron/pair');
  assert.equal(safePath(`/api/session/${CANARIES.token}/close`), '/api/session/[REDACTED]/close');
  assert.equal(safePath('/api/device/4ffe046bc6e4514116bc30c8bd549d88706ed4b4233ab5bf3cd729f394d9a48e'), '/api/device/[REDACTED]');
  assert.equal(safePath(undefined), '');
});

test('should redact token-like strings and keep short text when redacting error text', () => {
  assert.equal(redact('abc def'), 'abc def');
  assert.ok(!redact(`x ${CANARIES.token} y`).includes(CANARIES.token));
  assert.ok(!redact(CANARIES.address).includes(CANARIES.address));
  assert.equal(redact(undefined), '');
  assert.equal(redact('a'.repeat(10), 5), 'aaaaa');
});
