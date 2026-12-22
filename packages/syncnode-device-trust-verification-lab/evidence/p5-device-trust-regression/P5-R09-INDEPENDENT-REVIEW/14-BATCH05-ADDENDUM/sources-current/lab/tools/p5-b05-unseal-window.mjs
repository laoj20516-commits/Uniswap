/**
 * P5-REMEDIATION-BATCH05 — AT09 mechanism probe (H02 state-transition reset / H06 "ready" mismatch).
 *
 * Hypothesis under test: right after `operator unseal` returns, OpenBao is still finishing post-unseal setup and resets
 * connections that arrive in that window (even brand-new ones).
 * Method: the moment the lab emits case ND03_Unseal (unseal CLI just returned, BEFORE the lab's own seal-status request) a probe
 * fires GET /v1/sys/seal-status on a FRESH connection (`Connection: close`) every 10 ms for 4 s and records status / error code per
 * request against the time since unseal returned; server log lines are time-aligned through the lab observer.
 * The probe is an additional client (it can perturb timing); the lab's own outcome is recorded alongside.
 *
 * Observation only. No retries, nothing is swallowed in the lab. Sanitised: ports, paths, status codes, server log lines (redacted).
 * Usage: node tools/p5-b05-unseal-window.mjs <runs> <outJson> [burners]
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';

// argv[5] (optional): alternative lab module (candidate experiment copy). Default = the frozen current lab.
const labModule = process.argv[5] ? path.resolve(process.argv[5]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'p09', 'openbao-nondev-lab.mjs');
const {runOpenBaoNonDevLabCases} = await import(pathToFileURL(labModule).href);

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(labRoot, 'upstream', 'openbao-bin', 'bao.exe');
const runs = Number(process.argv[2] ?? 10);
const outFile = process.argv[3];
const burners = Number(process.argv[4] ?? 0);
const burnerProcs = Array.from({length: burners}, () => spawn(process.execPath, ['-e', 'for(;;){}'], {stdio: 'ignore', windowsHide: true}));
const stopBurners = () => burnerProcs.forEach((c) => {
  try {
    c.kill('SIGKILL');
  } catch {
    /* already gone */
  }
});
process.on('exit', stopBurners);

const PROBE_MS = 4000;
const PROBE_EVERY = 10;
const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'b05-win-'));
const records = [];

// The probe stops (and later results are dropped) when the lab reaches its last case or an exception: after that the lab
// tears the server down itself, and the resulting ECONNREFUSED/ECONNRESET would be an artefact of this experiment.
async function probe(apiPort, tUnseal, sink, lab) {
  const base = `http://127.0.0.1:${apiPort}`;
  const inflight = [];
  while (Date.now() - tUnseal < PROBE_MS && !lab.stopAt) {
    const sent = Date.now() - tUnseal;
    inflight.push(
      fetch(`${base}/v1/sys/seal-status`, {headers: {connection: 'close'}})
        .then(async (r) => {
          await r.text();
          sink.push({t: sent, status: r.status});
        })
        .catch((e) => sink.push({t: sent, error: e?.cause?.code ?? e?.code ?? String(e?.message).slice(0, 40)})),
    );
    await sleep(PROBE_EVERY);
  }
  await Promise.allSettled(inflight);
}

// Direct event-loop stall measurement (the lab's spawnSync calls freeze this shared loop). Records stalls >= 1 s with the last
// case each lab had reached, so a stall can be tied to the step that caused it.
const LAG_TICK = 20;
let lagLast = Date.now();
let lagSink = null;
const lagTimer = setInterval(() => {
  const now = Date.now();
  const lag = now - lagLast - LAG_TICK;
  lagLast = now;
  if (lagSink && lag >= 1000) lagSink.push({at: now, lagMs: lag});
}, LAG_TICK);
lagTimer.unref();

for (let n = 1; n <= runs; n++) {
  const lagEvents = [];
  lagSink = lagEvents;
  const labs = [0, 1].map((k) => ({k, apiPort: null, tUnseal: null, unsealMs: null, stopAt: null, lastCase: null, probeResults: [], logs: [], probePromise: null, events: []}));
  const results = await Promise.all(
    labs.map((lab) =>
      runOpenBaoNonDevLabCases({
        exe,
        workRoot,
        observer: (e) => {
          if (e.ev === 'child-spawned') lab.apiPort = e.apiPort;
          if (e.ev === 'boot-log') lab.logs.push({ms: e.ms, line: e.line});
          if (e.ev === 'case') lab.lastCase = e.name;
          if (e.ev === 'case' && e.name === 'ND03_Unseal') {
            lab.tUnseal = Date.now();
            lab.unsealMs = e.ms;
            lab.probePromise = probe(lab.apiPort, lab.tUnseal, lab.probeResults, lab);
          }
          if (e.ev === 'exception' || (e.ev === 'case' && e.name === 'ND10_NotProductionClaim') || e.ev === 'child-exit') {
            lab.stopAt ??= Date.now();
          }
          if (e.ev === 'exception' || (e.ev === 'case' && e.pass === false)) {
            lab.events.push({ev: e.ev, name: e.name, ms: e.ms, afterCase: e.afterCase, cause: e.cause, childAlive: e.childAlive});
          }
        },
      }),
    ),
  );
  await Promise.all(labs.map((l) => l.probePromise));
  lagSink = null;
  labs.forEach((lab, i) => {
    // keep only probes SENT before the lab began tearing the server down
    // (100 ms guard: a probe sent a few ms before the lab's own cleanup kills the server fails because of that kill — seen once in
    // the candidate no-load group, run 17 — and is a teardown race, not a post-unseal reset)
    const cutoff = lab.stopAt && lab.tUnseal ? lab.stopAt - lab.tUnseal - 100 : Infinity;
    lab.probeResults = lab.probeResults.filter((r) => r.t < cutoff);
    const errs = lab.probeResults.filter((r) => r.error);
    const oks = lab.probeResults.filter((r) => r.status);
    const unsealLogMs = lab.logs.find((l) => /post-unseal setup complete/.test(l.line))?.ms ?? null;
    records.push({
      run: n,
      lab: i,
      labOk: results[i].ok,
      labFailed: results[i].failed,
      unsealReturnedAtMs: lab.unsealMs,
      serverPostUnsealCompleteLoggedAtMs: unsealLogMs,
      serverLogLagAfterUnsealReturnMs: unsealLogMs !== null && lab.unsealMs !== null ? unsealLogMs - lab.unsealMs : null,
      probes: lab.probeResults.length,
      probeErrors: errs.length,
      probeErrorCodes: [...new Set(errs.map((e) => e.error))],
      firstErrorAtMs: errs.length ? Math.min(...errs.map((e) => e.t)) : null,
      lastErrorAtMs: errs.length ? Math.max(...errs.map((e) => e.t)) : null,
      firstOkAtMs: oks.length ? Math.min(...oks.map((e) => e.t)) : null,
      okStatuses: [...new Set(oks.map((e) => e.status))],
      labEvents: lab.events,
      // event-loop stalls >= 1 s seen during this run (shared by both executions) and the longest one
      loopStallsMs: lagEvents.map((l) => l.lagMs),
      maxLoopStallMs: lagEvents.length ? Math.max(...lagEvents.map((l) => l.lagMs)) : 0,
      // full detail only where something went wrong
      probeDetail: errs.length || !results[i].ok ? [...lab.probeResults].sort((a, b) => a.t - b.t).slice(0, 120) : undefined,
      serverLogAroundUnseal:
        errs.length || !results[i].ok ? lab.logs.filter((l) => l.ms >= (lab.unsealMs ?? 0) - 400 && l.ms <= (lab.unsealMs ?? 0) + 1500) : undefined,
    });
  });
  const e = records.filter((r) => r.run === n);
  process.stderr.write(
    `#${n} maxStall=${e[0].maxLoopStallMs} labOk=${e.map((r) => r.labOk).join('/')} probeErrors=${e.map((r) => r.probeErrors).join('/')} firstOk@=${e.map((r) => r.firstOkAtMs).join('/')} logLag=${e.map((r) => r.serverLogLagAfterUnsealReturnMs).join('/')}\n`,
  );
}
fs.rmSync(workRoot, {recursive: true, force: true});
stopBurners();

const withErr = records.filter((r) => r.probeErrors > 0);
const summary = {
  tool: 'p5-b05-unseal-window',
  runs,
  labExecutions: records.length,
  hostLoadBurners: burners,
  stallVsOutcome: {
    runsWithStallAtLeast10s: [...new Set(records.filter((r) => r.maxLoopStallMs >= 10_000).map((r) => r.run))].length,
    runsWithAnyLabFailure: [...new Set(records.filter((r) => !r.labOk).map((r) => r.run))].length,
    failedRunsWithStallBelow10s: [...new Set(records.filter((r) => !r.labOk && r.maxLoopStallMs < 10_000).map((r) => r.run))],
    // per RUN (both executions pass): runs whose longest stall was >= 10 s but nothing failed
    runsWithStallAtLeast10sAndNoFailure: [...new Set(records.filter((r) => r.maxLoopStallMs >= 10_000).map((r) => r.run))].filter(
      (run) => records.filter((r) => r.run === run).every((r) => r.labOk),
    ),
  },
  executionsWithProbeErrors: withErr.length,
  executionsWhereLabItselfFailed: records.filter((r) => !r.labOk).length,
  probeErrorCodesSeen: [...new Set(records.flatMap((r) => r.probeErrorCodes))],
  errorWindowMs: withErr.length ? {minFirst: Math.min(...withErr.map((r) => r.firstErrorAtMs)), maxLast: Math.max(...withErr.map((r) => r.lastErrorAtMs))} : null,
  firstOkAtMs: {min: Math.min(...records.map((r) => r.firstOkAtMs ?? Infinity)), max: Math.max(...records.map((r) => r.firstOkAtMs ?? -Infinity))},
  note: 'REPORTED. The probe is an extra client and may perturb timing; one host, one binary; mechanism evidence, not a fix.',
};
console.log(JSON.stringify(summary, null, 2));
if (outFile) fs.writeFileSync(outFile, JSON.stringify({summary, records}, null, 2));
