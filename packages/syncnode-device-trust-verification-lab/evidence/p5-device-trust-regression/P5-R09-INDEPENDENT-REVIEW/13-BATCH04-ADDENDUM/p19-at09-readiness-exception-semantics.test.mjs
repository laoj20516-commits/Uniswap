/**
 * P5-AT09-READINESS-EXCEPTION-SEMANTICS — acceptance of the exception-handling change made in Batch04:
 *   before: a throwing KV probe aborted the run (ND_EXCEPTION, fail-closed)
 *   after : a throwing probe means "not ready yet" and polling continues until the deadline
 * Required invariants: transient errors tolerated; persistent errors NEVER read as ready; the deadline is enforced;
 * the failure state is preserved in the result; cleanup still happens. Lab-level cases use a fake executable
 * (node itself, which exits immediately) so no OpenBao process is needed.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {runOpenBaoNonDevLabCases} from '../src/p09/openbao-nondev-lab.mjs';
import {isKvV2UpgradeComplete, waitUntilReady} from '../src/p09/readiness-wait.mjs';

function fakeClock() {
  let t = 5_000_000;
  return {
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  };
}

test('should tolerate a transient exception and report ready once the probe succeeds', async () => {
  const c = fakeClock();
  let calls = 0;
  const ok = await waitUntilReady({
    probe: async () => {
      calls += 1;
      if (calls <= 4) throw new Error('ECONNRESET');
      return true;
    },
    timeoutMs: 60_000,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, true);
  assert.equal(calls, 5);
});

test('should never report ready when the probe throws on every attempt until the deadline', async () => {
  const c = fakeClock();
  const start = c.now();
  let calls = 0;
  const ok = await waitUntilReady({
    probe: async () => {
      calls += 1;
      throw new Error('ECONNREFUSED');
    },
    timeoutMs: 60_000,
    intervalMs: 200,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, false);
  assert.ok(c.now() - start >= 60_000, 'deadline must elapse before giving up');
  assert.ok(calls >= 300 && calls <= 302, `polled at the configured interval (calls=${calls})`);
});

test('should treat non-Error throws (string, undefined, null, object) as not ready', async () => {
  const c = fakeClock();
  for (const thrown of ['boom', undefined, null, {code: 1}, 42]) {
    const ok = await waitUntilReady({
      probe: async () => {
        throw thrown;
      },
      timeoutMs: 1_000,
      now: c.now,
      sleep: c.sleep,
    });
    assert.equal(ok, false, `thrown=${String(thrown)}`);
  }
});

test('should not let a late exception override an earlier ready result (first ready wins, no further probing)', async () => {
  const c = fakeClock();
  let calls = 0;
  const ok = await waitUntilReady({
    probe: async () => {
      calls += 1;
      if (calls === 1) return true;
      throw new Error('must not be called after ready');
    },
    timeoutMs: 60_000,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, true);
  assert.equal(calls, 1);
});

test('should keep KV exception semantics fail-closed: a thrown KV probe never counts as upgrade complete', async () => {
  const c = fakeClock();
  const ok = await waitUntilReady({
    probe: async () => isKvV2UpgradeComplete(await Promise.reject(new Error('fetch failed'))),
    timeoutMs: 2_000,
    now: c.now,
    sleep: c.sleep,
  });
  assert.equal(ok, false);
});

test('should preserve the failure state, enforce the deadline and clean up when the listener never comes up', async () => {
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'p19-at09-'));
  try {
    const started = Date.now();
    // process.execPath as "bao": `node server -config=…` exits at once, so every readiness probe is ECONNREFUSED (persistent exception).
    const result = await runOpenBaoNonDevLabCases({exe: process.execPath, readyTimeoutMs: 1_500, workRoot});
    const elapsed = Date.now() - started;

    assert.equal(result.ok, false, 'persistent probe exceptions must not be read as ready');
    assert.equal(result.cases[0].name, 'ND01_FileServerListening');
    assert.equal(result.cases[0].pass, false);
    assert.deepEqual(result.failed, ['ND01_FileServerListening']);
    assert.ok(!result.cases.some((c) => c.name === 'ND_EXCEPTION'), 'readiness errors are not escalated to ND_EXCEPTION');
    assert.ok(!result.cases.some((c) => c.name === 'ND02_OperatorInit'), 'must stop before init when the listener is not up');
    assert.equal(result.productionAcceptance, false);
    assert.equal(result.DEVICE_TRUST_VERIFIED, false);
    assert.ok(elapsed >= 1_400, `deadline honoured, not abandoned early (elapsed=${elapsed})`);
    assert.ok(elapsed < 30_000, `bounded by the deadline plus cleanup (elapsed=${elapsed})`);
    assert.deepEqual(fs.readdirSync(workRoot), [], 'run directory removed on the failure path');
  } finally {
    fs.rmSync(workRoot, {recursive: true, force: true});
  }
});

test('should use the full default readiness budget unless explicitly lowered (production semantics unchanged)', () => {
  const src = fs.readFileSync(new URL('../src/p09/openbao-nondev-lab.mjs', import.meta.url), 'utf8');
  assert.match(src, /readyTimeoutMs = 60_000/);
});
