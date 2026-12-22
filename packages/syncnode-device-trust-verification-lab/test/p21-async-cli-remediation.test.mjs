/**
 * P5 Batch06 — B06-AT01..AT20 deterministic acceptance for the async `bao operator init|unseal` remediation (AT09 ECONNRESET, H07).
 *
 * Mechanism being locked down: a synchronous child (spawnSync) in one lab execution freezes the Node event loop shared with the other
 * concurrently running execution; OpenBao closes its already-accepted, request-less connection after ~10 s -> ECONNRESET.
 *
 * Layers:
 *  - helper unit tests (runCliAsync) with throw-away node child processes: contract, fail-closed, cleanup, responsiveness;
 *  - source guards on the lab (no synchronous CLI, no retry, timeouts/readiness/fail-closed structure unchanged, p17 concurrency kept);
 *  - one integration test with TWO concurrent real lab executions: loop never frozen for seconds, all cases pass, no child residue,
 *    nothing sensitive in observer events.
 * LAB_BAO_EXE (env) overrides the bao binary (used by the mutation harness, which runs this file from a temp copy).
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {runCliAsync} from '../src/p09/async-cli.mjs';
import {runOpenBaoNonDevLabCases} from '../src/p09/openbao-nondev-lab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const labSourcePath = path.resolve(here, '..', 'src', 'p09', 'openbao-nondev-lab.mjs');
const labSource = fs.readFileSync(labSourcePath, 'utf8');
const BAO_EXE = process.env.LAB_BAO_EXE || path.resolve(here, '..', 'upstream', 'openbao-bin', 'bao.exe');

const NODE = process.execPath;
const js = (code) => [NODE, ['-e', code]];

/** Event-loop gap sampler: records the largest delay of a 20 ms timer. */
function loopGapSampler() {
  let last = Date.now();
  let max = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    max = Math.max(max, now - last - 20);
    last = now;
  }, 20);
  return {
    stop() {
      clearInterval(timer);
      return max;
    },
  };
}

/** Removes block and line comments so guards look at code only (comments legitimately mention retries/timeouts). */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- helper contract

test('B06-AT02/AT03 should return exit code 0 and the full stdout and stderr when the CLI succeeds', async () => {
  const [file, args] = js("process.stdout.write('{\"ok\":true}'); process.stderr.write('warn');");
  const r = await runCliAsync(file, args, {env: process.env});
  assert.equal(r.status, 0);
  assert.equal(r.signal, null);
  assert.equal(r.error, undefined);
  assert.equal(r.stdout, '{"ok":true}');
  assert.equal(r.stderr, 'warn');
});

test('B06-AT04 should keep the event loop responsive while a slow CLI runs, and the measurement should detect a synchronous CLI', async () => {
  const [file, args] = js('setTimeout(() => {}, 1500);');

  const asyncSampler = loopGapSampler();
  const r = await runCliAsync(file, args, {env: process.env});
  const asyncMaxGap = asyncSampler.stop();
  assert.equal(r.status, 0);
  assert.ok(asyncMaxGap < 500, `async CLI must not freeze the loop (max gap ${asyncMaxGap} ms)`);

  // Control: the same slow CLI through spawnSync MUST register as a frozen loop, otherwise this test measures nothing.
  const syncSampler = loopGapSampler();
  await sleep(50);
  spawnSync(file, args, {env: process.env});
  await sleep(60); // let the sampler timer fire once after the freeze
  const syncMaxGap = syncSampler.stop();
  assert.ok(syncMaxGap >= 1000, `measurement must detect a synchronous freeze (max gap ${syncMaxGap} ms)`);
});

test('B06-AT05/AT06 should propagate non-zero exit codes unchanged', async () => {
  for (const code of [1, 3, 7, 42]) {
    const [file, args] = js(`process.stderr.write('nope'); process.exit(${code});`);
    const r = await runCliAsync(file, args, {env: process.env});
    assert.equal(r.status, code, `exit code ${code} must be reported as ${code}`);
    assert.equal(r.stderr, 'nope');
  }
});

test('B06-AT07 should resolve fail-closed with status null and an error when the CLI cannot be started', async () => {
  const missing = path.join(os.tmpdir(), `no-such-bao-${process.pid}.exe`);
  const r = await Promise.race([
    runCliAsync(missing, ['operator', 'init'], {env: process.env}),
    sleep(10_000).then(() => 'HUNG'),
  ]);
  assert.notEqual(r, 'HUNG', 'must never hang on a spawn failure');
  assert.equal(r.status, null);
  assert.ok(r.error, 'spawn error is reported');
  assert.equal(r.stdout, '');
  assert.notEqual(r.status, 0, 'a failed start must never look like success');
});

test('B06-AT07 should resolve fail-closed when the spawn implementation throws synchronously', async () => {
  const r = await runCliAsync('x', [], {
    env: process.env,
    spawnImpl() {
      throw new Error('EPERM simulated');
    },
  });
  assert.equal(r.status, null);
  assert.match(String(r.error?.message), /EPERM simulated/);
});

test('B06-AT08 should never report success when the CLI dies abnormally', async () => {
  const [file, args] = js("process.stdout.write('partial'); process.kill(process.pid, 'SIGKILL'); setInterval(() => {}, 1000);");
  const r = await runCliAsync(file, args, {env: process.env});
  assert.notEqual(r.status, 0, 'abnormal termination must not look like exit 0');
  assert.ok(r.status === null || r.status > 0);
});

test('B06-AT09/AT10 should track the running child and leave nothing behind once it ends or is killed', async () => {
  const active = new Set();
  const [file, args] = js('setTimeout(() => {}, 30000);');
  const pending = runCliAsync(file, args, {env: process.env, active});
  await sleep(300);
  assert.equal(active.size, 1, 'the running CLI child is tracked');
  const [child] = [...active];
  const pid = child.pid;
  assert.ok(pidAlive(pid));

  // what the lab cleanup does for a CLI that is still running
  child.kill('SIGKILL');
  const r = await pending;
  assert.notEqual(r.status, 0);
  assert.equal(active.size, 0, 'tracking set is emptied when the child ends');
  await sleep(200);
  assert.equal(pidAlive(pid), false, 'no CLI process residue');

  // a normal run also leaves the set empty
  const [f2, a2] = js('1');
  await runCliAsync(f2, a2, {env: process.env, active});
  assert.equal(active.size, 0);
});

test('B06-AT02/AT03 should wait for stream close, not process exit, so late stdout is never lost', async () => {
  // Deterministic fake child: "exit" fires BEFORE the last stdout chunk and "close" (what the helper must wait for).
  const child = new EventEmitter();
  child.stdout = Object.assign(new EventEmitter(), {setEncoding() {}});
  child.stderr = Object.assign(new EventEmitter(), {setEncoding() {}});
  const pending = runCliAsync('fake', [], {
    env: {},
    spawnImpl: () => {
      queueMicrotask(() => {
        child.emit('exit', 0, null);
        child.stdout.emit('data', 'late-data');
        child.emit('close', 0, null);
      });
      return child;
    },
  });
  const r = await pending;
  assert.equal(r.stdout, 'late-data');
  assert.equal(r.status, 0);
});

test('B06-AT11 should keep concurrent CLI results isolated from each other', async () => {
  const results = await Promise.all(
    [11, 22, 33, 44].map((n) => {
      const [file, args] = js(`setTimeout(() => { process.stdout.write('${n}'); process.exit(${n}); }, ${(5 - (n / 11)) * 100});`);
      return runCliAsync(file, args, {env: process.env}).then((r) => ({n, r}));
    }),
  );
  for (const {n, r} of results) {
    assert.equal(r.status, n);
    assert.equal(r.stdout, String(n));
  }
});

// ---------------------------------------------------------------- source guards (B06-AT20, AT12-AT16, AT13)

test('B06-AT20 should keep the lab free of synchronous child processes except the taskkill cleanup', () => {
  const calls = labSource.match(/\bspawnSync\s*\(/g) ?? [];
  assert.equal(calls.length, 1, 'exactly one spawnSync call (taskkill in killBaoTree)');
  const killFn = /function killBaoTree\(child\) \{[\s\S]*?\n\}\n/.exec(labSource)?.[0] ?? '';
  assert.match(killFn, /spawnSync\('taskkill'/, 'the only spawnSync is the taskkill cleanup');
  assert.doesNotMatch(labSource, /\b(execSync|execFileSync)\b/);
  assert.doesNotMatch(labSource, /spawnSync\(\s*exe/);
  assert.match(labSource, /from '\.\/async-cli\.mjs'/);
  assert.match(labSource, /await runCli\('operator-init'/);
  assert.match(labSource, /await runCli\('operator-unseal'/);
  // the helper itself must stay asynchronous
  const helper = stripComments(fs.readFileSync(path.resolve(here, '..', 'src', 'p09', 'async-cli.mjs'), 'utf8'));
  assert.doesNotMatch(helper, /spawnSync|execSync|execFileSync/);
  assert.match(helper, /\bspawn\b/);
});

test('B06-AT12 should keep the p17 concurrent two-lab coverage', () => {
  const p17 = fs.readFileSync(path.resolve(here, 'p17-batch03-test-infra-guards.test.mjs'), 'utf8');
  assert.match(p17, /Promise\.all\(\[runOpenBaoNonDevLabCases\(\), runOpenBaoNonDevLabCases\(\)\]\)/);
});

test('B06-AT14/AT15/AT16 should not add retries, relax timeouts or skip readiness checks', () => {
  assert.equal((labSource.match(/waitUntilReady\(\{/g) ?? []).length, 3, 'readiness waits unchanged (listener, raft active, KV v2)');
  assert.equal((labSource.match(/timeoutMs: readyTimeoutMs,/g) ?? []).length, 3, 'each wait uses the plain readyTimeoutMs (no multiplier)');
  assert.match(labSource, /readyTimeoutMs = 60_000/);
  const code = stripComments(labSource);
  assert.equal((code.match(/fetch\(/g) ?? []).length, 3, 'no additional request paths');
  assert.doesNotMatch(code, /\b(retries|attempts?)\b|for \(let attempt|while \(/i, 'no retry loops (waits go through waitUntilReady only)');
  // the only retry-ish identifier is the pre-existing rmSync option for Windows file locks
  assert.equal((code.match(/retry/gi) ?? []).length, 1);
  assert.match(code, /retryDelay: 200/);
  assert.doesNotMatch(code, /setTimeout\(/, 'no new timers in the lab');
  assert.equal((code.match(/runCliAsync\(/g) ?? []).length, 1, 'one CLI call site (inside runCli); a second one would be a CLI retry');
  assert.equal((code.match(/\brunCli\(/g) ?? []).length, 2, 'exactly init + unseal');
  const helper = stripComments(fs.readFileSync(path.resolve(here, '..', 'src', 'p09', 'async-cli.mjs'), 'utf8'));
  assert.doesNotMatch(helper, /setTimeout|\btimeout\b|retry|attempt/i, 'the helper adds no timeout and no retry');
});

test('B06-AT13 should not swallow request errors: ECONNRESET etc. still fail the lab through ND_EXCEPTION', () => {
  // httpJson: only JSON.parse is wrapped; fetch / res.text() errors propagate
  const httpJson = /async function httpJson\([\s\S]*?\n\}\n/.exec(labSource)?.[0] ?? '';
  assert.ok(httpJson.length > 0);
  assert.equal((httpJson.match(/\btry\b/g) ?? []).length, 1);
  assert.match(httpJson, /try \{\s*json = text \? JSON\.parse\(text\)/);
  // the outer catch records a FAILED ND_EXCEPTION case and keeps cause + afterCase
  assert.match(labSource, /push\('ND_EXCEPTION', false, \{[\s\S]*?cause:[\s\S]*?afterCase:/);
});

test('B06-AT18 should keep the fail-closed structure around init and unseal', () => {
  assert.match(labSource, /if \(!unsealKey \|\| !rootToken\) \{\s*await cleanup\(\);\s*return summarize\(cases, false\);/);
  assert.match(labSource, /push\('ND03_Unseal', unseal\.status === 0,/);
  assert.match(labSource, /push\('ND02_OperatorInit', Boolean\(unsealKey && rootToken\)/);
  assert.match(labSource, /for \(const cliChild of activeCli\) killBaoTree\(cliChild\);/, 'cleanup kills a CLI that is still running');
});

// ---------------------------------------------------------------- integration: two concurrent real labs (B06-AT11/AT12/AT04/AT10/AT17)

test('B06-AT04/AT10/AT11/AT17 should run two concurrent real labs without freezing the event loop, leaking children or exposing secrets', {timeout: 180_000}, async () => {
  assert.ok(fs.existsSync(BAO_EXE), `bao binary required for the integration test: ${BAO_EXE}`);
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'p21-work-'));
  const events = [[], []];
  const sampler = loopGapSampler();
  let results;
  let maxGap = Infinity;
  try {
    results = await Promise.all(
      [0, 1].map((k) => runOpenBaoNonDevLabCases({exe: BAO_EXE, workRoot, observer: (e) => events[k].push(e)})),
    );
  } finally {
    maxGap = sampler.stop();
    fs.rmSync(workRoot, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
  }

  // AT11/AT12: both executions pass independently
  for (const [k, r] of results.entries()) {
    assert.equal(r.ok, true, `lab execution ${k} failed: ${JSON.stringify(r.cases.filter((c) => !c.pass))}`);
    assert.equal(r.productionAcceptance, false);
    assert.equal(r.DEVICE_TRUST_VERIFIED, false);
    assert.equal(r.formalPassAdded, false);
    assert.equal(r.UPSTREAM_VERIFIED, false);
  }

  // AT04: the loop was never frozen for seconds (spawnSync version measured 7-17 s on this host every run)
  assert.ok(maxGap < 3000, `event loop max gap ${maxGap} ms (a synchronous CLI froze it for 7-17 s)`);

  // AT02/AT03: both CLI calls ran asynchronously and exited 0
  for (const ev of events) {
    const ends = ev.filter((e) => e.ev === 'cli-end');
    assert.deepEqual(ends.map((e) => e.name), ['operator-init', 'operator-unseal']);
    for (const e of ends) {
      assert.equal(e.status, 0);
      assert.equal(e.spawnError, undefined);
    }
  }

  // AT10: no residue — every server process the labs started is gone
  await sleep(500);
  for (const ev of events) {
    const spawned = ev.find((e) => e.ev === 'child-spawned');
    assert.ok(spawned?.pid);
    assert.equal(pidAlive(spawned.pid), false, `bao server pid ${spawned.pid} must not survive the lab`);
  }

  // AT17: observer events must not carry unseal/root material or CLI output
  const blob = JSON.stringify(events);
  assert.doesNotMatch(blob, /hvs\.[A-Za-z0-9_-]{10,}/);
  assert.doesNotMatch(blob, /Unseal Key:\s*[A-Za-z0-9+/=]{16,}/i);
  assert.doesNotMatch(blob, /"(unseal_keys_b64|unseal_keys_hex|root_token)"/);
  // the unseal key itself is a ~44 char base64 CLI argument: no long base64-looking token may appear in any event
  // (pure-hex tokens are excluded: the bao banner prints a 40-hex git sha)
  const keyLike = (blob.match(/[A-Za-z0-9+/]{40,}={0,2}/g) ?? []).filter((tok) => !/^[0-9a-f]+$/i.test(tok));
  assert.deepEqual(keyLike, [], 'no key-like token in observer events');
});
