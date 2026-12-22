/**
 * P5-STABILITY-02-LAB-AT09 — deterministic tests (no bao process, no real time, no network).
 * Covers: deadline semantics, async readiness, probe-error handling, KV v2 upgrade signal,
 * raft-active signal, per-run directory isolation and cleanup.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {
  createRunWorkDir,
  isKvV2UpgradeComplete,
  isRaftActiveHealthStatus,
  waitUntilReady,
} from '../src/p09/readiness-wait.mjs';

function fakeClock() {
  let t = 1_000_000;
  const sleeps = [];
  return {
    now: () => t,
    sleep: async (ms) => {
      // Legit worst case is 60 000 / 200 = 300 sleeps; a runaway loop (deadline not enforced) fails fast instead of hanging.
      if (sleeps.length >= 1000) throw new Error('runaway wait loop: deadline not enforced');
      sleeps.push(ms);
      t += ms;
    },
    sleeps,
    advance: (ms) => {
      t += ms;
    },
  };
}

test('should return true on first probe without sleeping when already ready', async () => {
  const c = fakeClock();
  const ok = await waitUntilReady({probe: async () => true, timeoutMs: 60_000, now: c.now, sleep: c.sleep});
  assert.equal(ok, true);
  assert.deepEqual(c.sleeps, []);
});

test('should keep polling until probe turns ready when it becomes ready after N attempts', async () => {
  const c = fakeClock();
  let calls = 0;
  const ok = await waitUntilReady({
    probe: async () => ++calls >= 5,
    timeoutMs: 60_000,
    intervalMs: 200,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, true);
  assert.equal(calls, 5);
  assert.equal(c.sleeps.length, 4);
});

test('should return false only after the full deadline elapsed when never ready', async () => {
  const c = fakeClock();
  const start = c.now();
  const ok = await waitUntilReady({probe: async () => false, timeoutMs: 60_000, intervalMs: 200, now: c.now, sleep: c.sleep});
  assert.equal(ok, false);
  assert.ok(c.now() - start >= 60_000, 'must not give up before the deadline (cold start > 12 s must be tolerated)');
  assert.ok(c.now() - start < 60_000 + 200 + 1, 'must not overshoot the deadline by more than one interval');
});

test('should tolerate a cold start longer than the old 12 s budget', async () => {
  const c = fakeClock();
  const start = c.now();
  const ok = await waitUntilReady({
    probe: async () => c.now() - start >= 20_000,
    timeoutMs: 60_000,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, true);
});

test('should treat probe exceptions as not-ready and recover afterwards', async () => {
  const c = fakeClock();
  let calls = 0;
  const ok = await waitUntilReady({
    probe: async () => {
      calls += 1;
      if (calls < 3) throw new Error('ECONNREFUSED');
      return true;
    },
    timeoutMs: 60_000,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, true);
  assert.equal(calls, 3);
});

test('should return false when the probe always throws', async () => {
  const c = fakeClock();
  const ok = await waitUntilReady({
    probe: async () => {
      throw new Error('ECONNREFUSED');
    },
    timeoutMs: 1_000,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, false);
});

test('should not treat truthy non-true probe results as ready', async () => {
  const c = fakeClock();
  for (const v of [1, 'yes', {}, [], 200]) {
    assert.equal(await waitUntilReady({probe: async () => v, timeoutMs: 0, now: c.now, sleep: c.sleep}), false);
  }
});

test('should probe once and return deterministically for invalid timeout or probe', async () => {
  const c = fakeClock();
  let calls = 0;
  for (const timeoutMs of [0, -5, NaN, undefined, Infinity]) {
    calls = 0;
    const ok = await waitUntilReady({
      probe: async () => {
        calls += 1;
        return false;
      },
      timeoutMs,
      now: c.now,
      sleep: c.sleep,
    });
    assert.equal(ok, false);
    assert.equal(calls, 1, `timeoutMs=${String(timeoutMs)} must probe exactly once`);
  }
  assert.equal(await waitUntilReady({probe: undefined, timeoutMs: 1000, now: c.now, sleep: c.sleep}), false);
  assert.equal(await waitUntilReady({probe: 'x', timeoutMs: 1000, now: c.now, sleep: c.sleep}), false);
});

test('should not sleep with a non-positive interval (falls back to 200 ms)', async () => {
  const c = fakeClock();
  let calls = 0;
  await waitUntilReady({probe: async () => ++calls >= 2, timeoutMs: 5_000, intervalMs: 0, now: c.now, sleep: c.sleep});
  assert.deepEqual(c.sleeps, [200]);
});

test('should report KV v2 not ready only for the 400 upgrade-in-progress response', () => {
  const upgrading = {status: 400, json: {errors: ['Upgrading from non-versioned to versioned data. This backend will be unavailable for a brief period.']}};
  assert.equal(isKvV2UpgradeComplete(upgrading), false);
  assert.equal(isKvV2UpgradeComplete({status: 200, json: {data: {}}}), true);
  assert.equal(isKvV2UpgradeComplete({status: 404, json: null}), true);
  assert.equal(isKvV2UpgradeComplete({status: 400, json: {errors: ['some other 400']}}), true);
  assert.equal(isKvV2UpgradeComplete({status: 400, json: null}), true);
});

test('should report KV v2 not ready for malformed probe results (deterministic false)', () => {
  for (const v of [null, undefined, 'x', 42, {}, {status: 0}, {json: {}}]) {
    assert.equal(isKvV2UpgradeComplete(v), false);
  }
});

test('should consider raft ready only for HTTP 200 on /v1/sys/health', () => {
  assert.equal(isRaftActiveHealthStatus(200), true);
  for (const s of [429, 472, 473, 501, 503, 0, '200', undefined, null]) {
    assert.equal(isRaftActiveHealthStatus(s), false, `status ${String(s)}`);
  }
});

test('should give each run a distinct private directory so concurrent runs cannot delete each other', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p18-at09-'));
  try {
    const dirs = Array.from({length: 50}, () => createRunWorkDir(root));
    assert.equal(new Set(dirs).size, 50);
    for (const d of dirs) {
      assert.equal(path.dirname(d), root);
      fs.writeFileSync(path.join(d, 'marker'), 'x');
    }
    // "cleanup" of one run leaves every other run's files intact
    fs.rmSync(dirs[0], {recursive: true, force: true});
    for (const d of dirs.slice(1)) assert.ok(fs.existsSync(path.join(d, 'marker')));
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('should create the work root when it does not exist yet', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'p18-at09-'));
  try {
    const d = createRunWorkDir(path.join(base, 'a', 'b'));
    assert.ok(fs.statSync(d).isDirectory());
  } finally {
    fs.rmSync(base, {recursive: true, force: true});
  }
});

test('should keep the lab using the shared readiness helpers and per-run dirs (no raw wait loops or fixed work dir)', () => {
  const src = fs.readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/p09/openbao-nondev-lab.mjs'),
    'utf8',
  );
  assert.match(src, /createRunWorkDir\(workRoot\)/);
  assert.match(src, /workRoot = WORK_ROOT/, 'workRoot must default to the shared evidence root');
  assert.match(src, /readyTimeoutMs = 60_000/, 'default readiness budget must stay 60 s');
  assert.equal((src.match(/timeoutMs: readyTimeoutMs/g) ?? []).length, 3, 'all three waits use the same budget');
  assert.equal((src.match(/waitUntilReady\(/g) ?? []).length, 3, 'listener, raft-active and KV v2 waits');
  // each wait result must be consumed directly (no short-circuit such as `true || await waitUntilReady(...)`)
  for (const name of ['up', 'active', 'kvReady']) {
    assert.match(src, new RegExp(`const ${name} = await waitUntilReady\\(\\{`), `${name} must come straight from waitUntilReady`);
  }
  assert.match(src, /isRaftActiveHealthStatus\(/);
  assert.match(src, /isKvV2UpgradeComplete\(/);
  assert.doesNotMatch(src, /while\s*\(.*Date\.now\(\)/, 'no hand-rolled Date.now wait loops');
  assert.doesNotMatch(src, /rmSync\(WORK_ROOT/, 'must not wipe the shared root');
});
