/**
 * P5-REMEDIATION-BATCH05 — AT09 ECONNRESET causal experiment (AT09-R02..R07).
 *
 * Arms (interleaved round by round so slow host-load drift hits both arms equally):
 *   reuse = CONTROL  : unchanged lab, default undici keep-alive connection reuse
 *   close = TREATMENT: harness-only wrapper adds `Connection: close` to every fetch (lab source is NOT modified)
 * One "run" = two concurrent lab executions (exactly what the AT09 test does).
 *
 * Observation only. No retry, no error swallowing, no change to lab expectations. The treatment is a candidate hypothesis test,
 * NOT a formal fix. Records (sanitised: paths and ports only, no headers/bodies/tokens):
 *   - per-request socket lifecycle (new vs reused socket, idle time before reuse, peer FIN / reset events)  [AT09-R04]
 *   - bao child state (spawned / exit / alive at failure) and sanitised boot tail                           [AT09-R05]
 *   - failure rate AND error type per arm                                                                   [AT09-R06]
 *   - security-state invariants of every result                                                              [AT09-R07]
 *
 * Usage: node tools/p5-b05-at09-causal.mjs <runsPerArm> <outJson> [armOrderSeed]
 */
import dc from 'node:diagnostics_channel';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {runOpenBaoNonDevLabCases} from '../src/p09/openbao-nondev-lab.mjs';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(labRoot, 'upstream', 'openbao-bin', 'bao.exe');
const runsPerArm = Number(process.argv[2] ?? 15);
const outFile = process.argv[3];
// Optional controlled host-load factor: N busy-loop node processes for the whole experiment (0 = none). Recorded in the output.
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

// ---------- connection lifecycle recorder (diagnostics_channel; Node-bundled undici) ----------
let tRun = Date.now();
let timeline = [];
const sockets = new Map(); // socket -> {id, localPort, remotePort, bornMs, lastUseMs, requests}
let socketSeq = 0;
const rel = () => Date.now() - tRun;
const note = (e) => timeline.push({ms: rel(), ...e});

dc.subscribe('undici:client:connected', ({socket}) => {
  const rec = {id: ++socketSeq, localPort: socket.localPort, remotePort: socket.remotePort, bornMs: rel(), lastUseMs: null, requests: 0};
  sockets.set(socket, rec);
  note({ev: 'socket-new', sid: rec.id, local: rec.localPort, remote: rec.remotePort});
  socket.once('end', () => note({ev: 'socket-peer-fin', sid: rec.id, remote: rec.remotePort, idleMs: rec.lastUseMs === null ? null : rel() - rec.lastUseMs}));
  socket.once('error', (e) => note({ev: 'socket-error', sid: rec.id, remote: rec.remotePort, code: e?.code, idleMs: rec.lastUseMs === null ? null : rel() - rec.lastUseMs}));
  socket.once('close', (hadError) => note({ev: 'socket-close', sid: rec.id, remote: rec.remotePort, hadError}));
});
dc.subscribe('undici:client:sendHeaders', ({request, socket}) => {
  const rec = sockets.get(socket);
  if (!rec) return;
  const reused = rec.requests > 0;
  note({ev: 'req-send', sid: rec.id, remote: rec.remotePort, path: request.path.split('?')[0], reused, idleBeforeMs: reused ? rel() - rec.lastUseMs : null});
  rec.requests += 1;
  rec.lastUseMs = rel();
});
dc.subscribe('undici:request:headers', ({request, response}) => {
  note({ev: 'req-response', path: request.path.split('?')[0], status: response.statusCode});
});
dc.subscribe('undici:request:error', ({request, error}) => {
  note({ev: 'req-error', path: request.path.split('?')[0], code: error?.code, cause: error?.cause?.code, message: String(error?.message ?? error).slice(0, 80)});
});

// ---------- treatment wrapper (harness only) ----------
const realFetch = globalThis.fetch;
let arm = 'reuse';
globalThis.fetch = (input, init = {}) => {
  if (arm !== 'close') return realFetch(input, init);
  const headers = new Headers(init.headers ?? {});
  headers.set('connection', 'close');
  return realFetch(input, {...init, headers});
};

function fisherTwoSided(a, b, c, d) {
  // 2x2 [[a,b],[c,d]] exact two-sided p
  const lf = (n) => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
  const n = a + b + c + d;
  const p = (x, y, z, w) => Math.exp(lf(x + y) + lf(z + w) + lf(x + z) + lf(y + w) - lf(n) - lf(x) - lf(y) - lf(z) - lf(w));
  const p0 = p(a, b, c, d);
  let sum = 0;
  const r1 = a + b, c1 = a + c;
  for (let x = Math.max(0, c1 - (n - r1)); x <= Math.min(r1, c1); x++) {
    const q = p(x, r1 - x, c1 - x, n - r1 - c1 + x);
    if (q <= p0 + 1e-12) sum += q;
  }
  return Math.min(1, sum);
}

const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'b05-at09-'));
const runs = [];
const plan = [];
for (let i = 0; i < runsPerArm; i++) plan.push(...(i % 2 === 0 ? ['reuse', 'close'] : ['close', 'reuse']));

for (let n = 0; n < plan.length; n++) {
  arm = plan[n];
  timeline = [];
  sockets.clear();
  tRun = Date.now();
  const labEvents = [[], []];
  const observerFor = (k) => (e) => labEvents[k].push(e);
  const [a, b] = await Promise.all([
    runOpenBaoNonDevLabCases({exe, workRoot, observer: observerFor(0)}),
    runOpenBaoNonDevLabCases({exe, workRoot, observer: observerFor(1)}),
  ]);
  const results = [a, b];
  const failedCases = results.flatMap((r, k) => r.cases.filter((c) => !c.pass).map((c) => ({lab: k, name: c.name, error: c.error, cause: c.cause, afterCase: c.afterCase})));
  const sends = timeline.filter((e) => e.ev === 'req-send');
  const reusedRequests = sends.filter((e) => e.reused).length;
  const security = results.every(
    (r) => r.productionAcceptance === false && r.DEVICE_TRUST_VERIFIED === false && r.formalPassAdded === false && (r.cases.find((c) => c.name === 'ND09_FormalFlagUnchanged')?.pass ?? true),
  );
  const pass = a.ok && b.ok;
  const rec = {
    n: n + 1,
    arm,
    pass,
    failedCases,
    securityInvariantsHold: security,
    requests: sends.length,
    newSockets: timeline.filter((e) => e.ev === 'socket-new').length,
    reusedRequests,
    maxIdleBeforeReuseMs: Math.max(0, ...sends.filter((e) => e.reused).map((e) => e.idleBeforeMs ?? 0)),
    peerFinBeforeNextUse: timeline.filter((e) => e.ev === 'socket-peer-fin').length,
    childEvents: labEvents.map((evs) => evs.filter((e) => e.ev.startsWith('child') || e.ev === 'exception')),
    // full timeline only for failing runs (keeps the file readable); passing runs keep the counters above
    timeline: pass ? undefined : timeline,
    freeMB: Math.round(os.freemem() / 1048576),
  };
  runs.push(rec);
  process.stderr.write(`#${n + 1} ${arm.padEnd(5)} ${pass ? 'PASS' : 'FAIL ' + JSON.stringify(failedCases)} reusedReq=${reusedRequests} newSockets=${rec.newSockets}\n`);
}

fs.rmSync(workRoot, {recursive: true, force: true});
stopBurners();

const stat = (a) => {
  const rs = runs.filter((r) => r.arm === a);
  const failed = rs.filter((r) => !r.pass);
  const types = {};
  for (const r of failed) for (const c of r.failedCases) { const k = `${c.name}|${c.error ?? ''}|${c.cause ?? ''}|${c.afterCase ?? ''}`; types[k] = (types[k] ?? 0) + 1; }
  return {runs: rs.length, passed: rs.length - failed.length, failed: failed.length, errorTypes: types, reusedRequestsTotal: rs.reduce((s, r) => s + r.reusedRequests, 0), securityInvariantViolations: rs.filter((r) => !r.securityInvariantsHold).length};
};
const control = stat('reuse');
const treatment = stat('close');
const summary = {
  tool: 'p5-b05-at09-causal',
  runsPerArm,
  hostLoadBurners: burners,
  cpus: os.cpus().length,
  control_reuse: control,
  treatment_close: treatment,
  fisherTwoSidedP: Number(fisherTwoSided(control.failed, control.passed, treatment.failed, treatment.passed).toFixed(4)),
  treatmentValid: treatment.reusedRequestsTotal === 0,
  note: 'REPORTED. Small samples: even 15/15 supports the candidate only preliminarily; not a confirmed root cause. Lab source not modified by the treatment.',
};
console.log(JSON.stringify(summary, null, 2));
if (outFile) fs.writeFileSync(outFile, JSON.stringify({summary, runs}, null, 2));
