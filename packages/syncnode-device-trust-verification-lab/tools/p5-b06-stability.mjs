#!/usr/bin/env node
/**
 * P5 Batch06 — concurrency stability harness for the async OpenBao CLI remediation (B06-ST01..ST05).
 * Usage:
 *   node tools/p5-b06-stability.mjs --name ST01 --rounds 30 --burners 0 --out <file.json> [--labs 2] [--slowCliMs 12000] [--bao <exe>]
 *
 * Each round runs `labs` concurrent runOpenBaoNonDevLabCases() in THIS process (same shape as p17), optionally under CPU burners
 * (child node processes busy-looping; measured load, not a claim about production), and records per round:
 *  - event-loop gaps (20 ms sampler: max gap, count of gaps >= 1 s; resolution = sampler interval) + perf_hooks event-loop delay (10 ms resolution)
 *  - actual CLI runtimes + exit codes (observer cli-end), raw exception cause / afterCase, child alive flag
 *  - HTTP lifecycle: every fetch() made through the lab (count, duration, error code) and an independent liveness probe of each OpenBao API
 *  - security invariants, bao server residue (by pid), host free memory + CPU utilisation
 * --slowCliMs N (ST05): the temp lab copy delays the FIRST lab's CLI calls by N ms AFTER the real CLI returned, asynchronously
 *   (simulates a slow `bao operator ...` without freezing the loop; a synchronous 11 s freeze reproduced ECONNRESET in Batch05).
 * No retry, no timeout change, no assertion change: the lab under test is the real (or, for slowCli, a temp copy differing ONLY in that delay).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, cur, i, a) => (cur.startsWith('--') ? [...acc, [cur.slice(2), a[i + 1] && !a[i + 1].startsWith('--') ? a[i + 1] : 'true']] : acc), []));
const NAME = args.name || 'ST';
const ROUNDS = Number(args.rounds || 30);
const BURNERS = Number(args.burners || 0);
const LABS = Number(args.labs || 2);
const SLOW_CLI_MS = Number(args.slowCliMs || 0);
const OUT = path.resolve(args.out || `${NAME}.json`);
const BAO = path.resolve(args.bao || path.join(labRoot, 'upstream', 'openbao-bin', 'bao.exe'));

const realFetch = globalThis.fetch;
const tempDirs = [];

async function loadLab() {
  if (!SLOW_CLI_MS) return import(pathToFileURL(path.join(labRoot, 'src', 'p09', 'openbao-nondev-lab.mjs')).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b06-slowcli-'));
  tempDirs.push(dir);
  const dest = path.join(dir, 'src', 'p09');
  fs.mkdirSync(dest, {recursive: true});
  for (const f of fs.readdirSync(path.join(labRoot, 'src', 'p09'))) fs.copyFileSync(path.join(labRoot, 'src', 'p09', f), path.join(dest, f));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
  const helperPath = path.join(dest, 'async-cli.mjs');
  const original = fs.readFileSync(helperPath, 'utf8').replace('export function runCliAsync(', 'function realRunCliAsync(');
  fs.writeFileSync(
    helperPath,
    `${original}
// B06-ST05 harness-only: delay the first lab's CLI results asynchronously (never blocks the loop).
// Every other lab instance (1st, 3rd, 5th ... distinct BAO_ADDR) is slowed, i.e. exactly one of the two concurrent labs of each round.
const slowByAddr = new Map();
export async function runCliAsync(file, args, opts = {}) {
  const addr = opts.env?.BAO_ADDR;
  if (addr && !slowByAddr.has(addr)) slowByAddr.set(addr, slowByAddr.size % 2 === 0);
  const r = await realRunCliAsync(file, args, opts);
  if (slowByAddr.get(addr)) await new Promise((res) => setTimeout(res, ${SLOW_CLI_MS}));
  return r;
}
`,
  );
  return import(pathToFileURL(path.join(dest, 'openbao-nondev-lab.mjs')).href);
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function cpuTimes() {
  return os.cpus().reduce((a, c) => ({idle: a.idle + c.times.idle, total: a.total + Object.values(c.times).reduce((s, v) => s + v, 0)}), {idle: 0, total: 0});
}

function startBurners(n) {
  return Array.from({length: n}, () => spawn(process.execPath, ['-e', 'for(;;){}'], {stdio: 'ignore', windowsHide: true}));
}

function stopBurners(list) {
  for (const b of list) {
    try {
      b.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

function tally(list) {
  return list.reduce((m, k) => ({...m, [k]: (m[k] || 0) + 1}), {});
}

function upperBound95(zeroFailureN) {
  return zeroFailureN > 0 ? 1 - 0.05 ** (1 / zeroFailureN) : null;
}

const {runOpenBaoNonDevLabCases} = await loadLab();
const rounds = [];
const burners = startBurners(BURNERS);
process.on('exit', () => stopBurners(burners));
if (BURNERS) await sleep(1500); // let the burners reach steady state

try {
  for (let r = 1; r <= ROUNDS; r++) {
    const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'b06-st-work-'));
    const events = Array.from({length: LABS}, () => []);
    const fetchLog = [];
    const probes = Array.from({length: LABS}, () => []);
    const probeStop = Array.from({length: LABS}, () => false);
    const cpu0 = cpuTimes();
    const mem0 = os.freemem();

    // HTTP lifecycle of every request the lab makes (the lab calls global fetch)
    globalThis.fetch = async (...a) => {
      const t = Date.now();
      try {
        const res = await realFetch(...a);
        fetchLog.push({ms: Date.now() - t, status: res.status});
        return res;
      } catch (error) {
        fetchLog.push({ms: Date.now() - t, error: String(error?.cause?.code || error?.code || error?.message).slice(0, 60)});
        throw error;
      }
    };

    let last = Date.now();
    let maxGap = 0;
    let gapsOver1s = 0;
    let minGap = Infinity;
    const gapTimer = setInterval(() => {
      const now = Date.now();
      const gap = now - last - 20;
      maxGap = Math.max(maxGap, gap);
      minGap = Math.min(minGap, gap);
      if (gap >= 1000) gapsOver1s++;
      last = now;
    }, 20);
    const eld = monitorEventLoopDelay({resolution: 10});
    eld.enable();

    const probeLoops = [];
    const startProbe = (k, apiPort) => {
      probeLoops.push(
        (async () => {
          while (!probeStop[k]) {
            const t = Date.now();
            try {
              const res = await realFetch(`http://127.0.0.1:${apiPort}/v1/sys/health`, {signal: AbortSignal.timeout(5000)});
              if (!probeStop[k]) probes[k].push({ms: Date.now() - t, status: res.status});
            } catch (error) {
              // DOMException TimeoutError (AbortSignal.timeout) carries numeric code 23 -> name it explicitly
              const code = error?.name === 'TimeoutError' ? 'PROBE_TIMEOUT_5S' : String(error?.cause?.code || error?.code || error?.name).slice(0, 60);
              if (!probeStop[k]) probes[k].push({ms: Date.now() - t, error: code});
            }
            await sleep(1000);
          }
        })(),
      );
    };

    const t0 = Date.now();
    const results = await Promise.all(
      Array.from({length: LABS}, (_, k) =>
        runOpenBaoNonDevLabCases({
          exe: BAO,
          workRoot,
          observer: (e) => {
            events[k].push(e);
            if (e.ev === 'child-spawned') startProbe(k, e.apiPort);
            if (e.ev === 'exception' || e.ev === 'child-exit' || (e.ev === 'case' && e.name === 'ND10_NotProductionClaim')) probeStop[k] = true;
          },
        }),
      ),
    );
    const durMs = Date.now() - t0;
    clearInterval(gapTimer);
    eld.disable();
    probeStop.fill(true);
    await Promise.all(probeLoops);
    globalThis.fetch = realFetch;
    const cpu1 = cpuTimes();
    const mem1 = os.freemem();
    await sleep(500);

    const executions = results.map((res, k) => {
      const ev = events[k];
      const exception = ev.find((e) => e.ev === 'exception');
      const spawned = ev.find((e) => e.ev === 'child-spawned');
      return {
        ok: res.ok === true,
        failed: res.failed,
        passed: res.passed,
        total: res.total,
        securityInvariants: res.productionAcceptance === false && res.formalPassAdded === false && res.DEVICE_TRUST_VERIFIED === false && res.UPSTREAM_VERIFIED === false,
        exception: exception ? {message: exception.message, cause: exception.cause, afterCase: exception.afterCase, childAlive: exception.childAlive} : null,
        cli: ev.filter((e) => e.ev === 'cli-end').map((e) => ({name: e.name, durMs: e.durMs, status: e.status, signal: e.signal, spawnError: e.spawnError})),
        baoPid: spawned?.pid ?? null,
        baoResidue: spawned?.pid ? pidAlive(spawned.pid) : null,
        probes: {n: probes[k].length, errors: probes[k].filter((p) => p.error).map((p) => p.error), maxMs: Math.max(0, ...probes[k].map((p) => p.ms))},
      };
    });

    const fetchErrors = fetchLog.filter((f) => f.error);
    rounds.push({
      round: r,
      durMs,
      executions,
      roundFailed: executions.some((e) => !e.ok),
      eventLoop: {
        samplerIntervalMs: 20,
        samplerMinGapMs: Number.isFinite(minGap) ? minGap : null,
        maxGapMs: maxGap,
        gapsAtLeast1s: gapsOver1s,
        perfHooksResolutionMs: 10,
        perfHooksMaxMs: Math.round(eld.max / 1e6),
        perfHooksP99Ms: Math.round(eld.percentile(99) / 1e6),
      },
      http: {fetches: fetchLog.length, errors: fetchErrors.map((f) => f.error), maxMs: Math.max(0, ...fetchLog.map((f) => f.ms))},
      host: {freeMemMBStart: Math.round(mem0 / 2 ** 20), freeMemMBEnd: Math.round(mem1 / 2 ** 20), cpuUtilisationPct: Math.round((1 - (cpu1.idle - cpu0.idle) / (cpu1.total - cpu0.total)) * 1000) / 10, burners: BURNERS},
    });
    try {
      fs.rmSync(workRoot, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
    } catch {
      /* best effort */
    }
    const last2 = rounds.at(-1);
    console.log(`${NAME} round ${r}/${ROUNDS} ${last2.roundFailed ? 'FAIL' : 'ok'} ${durMs}ms maxGap=${last2.eventLoop.maxGapMs}ms cli=${executions.flatMap((e) => e.cli.map((c) => c.durMs)).join('/')} cpu=${last2.host.cpuUtilisationPct}%`);
    writeOut(false);
  }
} finally {
  stopBurners(burners);
  for (const d of tempDirs) fs.rmSync(d, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
}

function writeOut(final) {
  const execs = rounds.flatMap((x) => x.executions);
  const execFailures = execs.filter((e) => !e.ok);
  const roundFailures = rounds.filter((x) => x.roundFailed);
  const gaps = rounds.map((x) => x.eventLoop.maxGapMs).sort((a, b) => a - b);
  const cliDur = execs.flatMap((e) => e.cli.map((c) => c.durMs)).sort((a, b) => a - b);
  const summary = {
    tool: 'p5-b06-stability.mjs',
    name: NAME,
    status: 'REPORTED',
    independentVerification: false,
    config: {rounds: ROUNDS, labsPerRound: LABS, burners: BURNERS, slowCliMs: SLOW_CLI_MS, baoExe: path.basename(BAO), node: process.version, logicalCpus: os.cpus().length},
    complete: final,
    roundsExecuted: rounds.length,
    executions: execs.length,
    executionFailures: execFailures.length,
    roundFailures: roundFailures.length,
    // zero-failure one-sided 95% upper bounds (1 - 0.05^(1/n)); null when failures were observed
    executionLevelUpperBound95: execFailures.length === 0 ? upperBound95(execs.length) : null,
    roundLevelUpperBound95: roundFailures.length === 0 ? upperBound95(rounds.length) : null,
    note: 'Executions inside a round share one event loop and are NOT independent; the round-level bound is the conservative one.',
    maxLoopGapMs: {max: Math.max(0, ...gaps), p50: percentile(gaps, 50), p95: percentile(gaps, 95)},
    roundsWithGapAtLeast3s: rounds.filter((x) => x.eventLoop.maxGapMs >= 3000).length,
    // ST05 sanity: with slowCliMs set, EXACTLY one execution per round must show CLI calls >= slowCliMs (else the injected latency did not apply)
    slowCliApplied: SLOW_CLI_MS
      ? {expectedExecutions: rounds.length, executionsWithBothCliCallsSlow: execs.filter((e) => e.cli.length === 2 && e.cli.every((c) => c.durMs >= SLOW_CLI_MS)).length}
      : null,
    cliDurMs: {n: cliDur.length, min: cliDur[0] ?? null, p50: percentile(cliDur, 50), max: cliDur.at(-1) ?? null},
    exceptionCauses: execFailures.map((e) => e.exception?.cause || e.failed),
    nonZeroCliExits: execs.flatMap((e) => e.cli.filter((c) => c.status !== 0)).length,
    securityInvariantViolations: execs.filter((e) => !e.securityInvariants).length,
    baoResidues: execs.filter((e) => e.baoResidue).length,
    // lab fetches: ECONNREFUSED is the expected answer while bao is still starting (readiness wait); anything else (ECONNRESET...) is unexpected
    httpFetchErrorsByCode: tally(rounds.flatMap((x) => x.http.errors)),
    httpUnexpectedFetchErrors: rounds.flatMap((x) => x.http.errors).filter((c) => c !== 'ECONNREFUSED').length,
    // independent liveness probes (observation only; PROBE_TIMEOUT_5S = health endpoint silent for 5 s, seen while `operator init` runs)
    probeErrorsByCode: tally(execs.flatMap((e) => e.probes.errors)),
    probesTotal: execs.reduce((n, e) => n + e.probes.n, 0),
    freeMemMinMB: Math.min(...rounds.map((x) => x.host.freeMemMBEnd)),
    cpuUtilisationPctMax: Math.max(...rounds.map((x) => x.host.cpuUtilisationPct)),
  };
  fs.mkdirSync(path.dirname(OUT), {recursive: true});
  fs.writeFileSync(OUT, `${JSON.stringify({summary, rounds}, null, 2)}\n`);
  return summary;
}

const final = writeOut(true);
console.log(JSON.stringify(final));
process.exit(final.executionFailures === 0 ? 0 : 3);
