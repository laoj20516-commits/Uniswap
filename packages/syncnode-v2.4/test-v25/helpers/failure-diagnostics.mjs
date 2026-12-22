// Event-triggered failure diagnostics for browser-driven node:test tests (P5-STABILITY-01-RC2-DIAGNOSTICS).
//
// OBSERVATION ONLY. Nothing here changes a test's expectations, timeout, retry behaviour or outcome:
//  - on a passing test it prints NOTHING (timers are unref'd and stopped in t.after);
//  - it prints ONE JSON line only when the test body throws or node:test aborts the test (timeout / cancel);
//  - it never captures request/response bodies, headers, cookies, console output or query strings (URLs → pathname only),
//    and redacts long token-like strings from error text.
import os from 'node:os';
import path from 'node:path';
import {createRequire, syncBuiltinESMExports} from 'node:module';
import {execFile, spawnSync} from 'node:child_process';

const requireCjs = createRequire(import.meta.url);

const CAP = 200;
const SAMPLE_MS = 50;

export function redact(text, max = 400) {
  const s = String(text ?? '');
  // long hex / base64 / base58-looking runs (keys, tokens, addresses, hashes) are never useful for timing diagnosis
  return s.replace(/[A-Za-z0-9+/_=-]{32,}/g, '[REDACTED]').slice(0, max);
}

// A path segment that looks like an id/token (>= 24 token chars containing a digit) is never logged.
export function safePath(pathname) {
  return String(pathname ?? '')
    .split('/')
    .map((seg) => (/^[A-Za-z0-9+_=-]{24,}$/.test(seg) && /\d/.test(seg) ? '[REDACTED]' : seg))
    .join('/');
}

function pathOf(url) {
  try {
    return safePath(new URL(url).pathname);
  } catch {
    return '(unparsable)';
  }
}

function countProcesses(out) {
  return {
    node: (String(out).match(/\bnode(\.exe)?\b/gi) || []).length,
    chrome: (String(out).match(/\b(chrome|chromium)(\.exe)?\b/gi) || []).length,
  };
}

function processCounts() {
  try {
    const win = process.platform === 'win32';
    const out = spawnSync(win ? 'tasklist' : 'ps', win ? ['/fo', 'csv', '/nh'] : ['-A', '-o', 'comm='], {encoding: 'utf8', timeout: 5000}).stdout || '';
    return countProcesses(out);
  } catch {
    return 'unavailable';
  }
}

export function createFailureDiagnostics(t, {label}) {
  const t0 = Date.now();
  const since = () => Date.now() - t0;
  const phases = [];
  const http = [];
  const pageEvents = [];
  const browserEvents = [];
  const serverEvents = [];
  const serverCounters = {};
  const navStarts = [];
  const childEvents = [];
  const liveChildren = new Map();
  const inflight = new Map();
  const lagEvents = [];
  let lagMax = 0;
  let clockDriftMax = 0;
  let lagLast = Date.now();
  const clockBase = {wall: Date.now(), mono: performance.now()};
  let reported = false;
  let bodyDone = false;

  const push = (arr, e) => {
    if (arr.length < CAP) arr.push({ms: since(), ...e});
  };

  // MON05/MON06 (host): event-loop lag + wall-vs-monotonic clock drift (suspend / clock step).
  const timer = setInterval(() => {
    const n = Date.now();
    const lag = n - lagLast - SAMPLE_MS;
    lagLast = n;
    if (lag > lagMax) lagMax = lag;
    if (lag > 200 && lagEvents.length < 20) lagEvents.push({ms: since(), lag});
    const drift = n - clockBase.wall - (performance.now() - clockBase.mono);
    if (Math.abs(drift) > Math.abs(clockDriftMax)) clockDriftMax = Math.round(drift);
    if (Math.abs(drift) > 1000) {
      push(browserEvents, {ev: 'clock-jump', driftMs: Math.round(drift)});
      clockBase.wall = n;
      clockBase.mono = performance.now();
    }
  }, SAMPLE_MS);
  timer.unref();
  t.after(() => clearInterval(timer));

  function phase(name) {
    const now = since();
    const last = phases.at(-1);
    if (last && last.endMs === undefined) last.endMs = now;
    if (phases.length < CAP) phases.push({name, startMs: now});
  }

  function report(error) {
    if (reported) return;
    reported = true;
    clearInterval(timer);
    const now = since();
    const last = phases.at(-1);
    const snapshot = {
      label,
      at: new Date().toISOString(),
      elapsedMs: now,
      // the phase that was running when the failure/abort happened (never finished)
      currentPhase: last && last.endMs === undefined ? {name: last.name, runningMs: now - last.startMs} : null,
      phases: phases.map((p) => ({name: p.name, startMs: p.startMs, durMs: (p.endMs ?? now) - p.startMs, finished: p.endMs !== undefined})),
      inflightRequests: [...inflight.values()].map((r) => ({page: r.page, path: r.path, runningMs: now - r.startMs})),
      http,
      page: pageEvents,
      browser: browserEvents,
      server: serverEvents,
      // arrays keep the FIRST CAP events (first-navigation analysis); true means later server events were not kept
      serverEventsCapped: serverEvents.length >= CAP,
      serverCounters,
      navStarts,
      // BF05-01: child-process lifecycle (e.g. the owner-migration import worker); spawned-but-not-exited children at report time
      children: childEvents,
      childrenStillRunning: [...liveChildren.values()].map((c) => ({pid: c.pid, file: c.file, script: c.script, runningMs: now - c.startMs})),
      host: {
        lagMaxMs: lagMax,
        lagEvents,
        clockDriftMaxMs: clockDriftMax,
        freeMB: Math.round(os.freemem() / 1048576),
        totalMB: Math.round(os.totalmem() / 1048576),
        cpus: os.cpus().length,
        loadavg: os.loadavg(), // always [0,0,0] on Windows (no meaning there)
        hostUptimeS: Math.round(os.uptime()),
        processCounts: processCounts(),
        nodeVersion: process.version,
      },
      error: error && error.name === 'AbortError' ? {abort: redact(error.message ?? error.cause ?? 'aborted')} : {name: error?.name, stack: redact(error?.stack ?? error, 2000)},
    };
    console.log(`FAILURE-DIAG ${JSON.stringify(snapshot)}`);
  }

  // node:test aborts t.signal on timeout/cancel; the body itself does not throw in that case. The signal is ALSO aborted once a
  // test has finished normally, so a body that already returned must never trigger a report (silent on pass).
  t.signal.addEventListener(
    'abort',
    () => !bodyDone && report(Object.assign(new Error(`node:test aborted: ${String(t.signal.reason?.message ?? t.signal.reason ?? 'unknown')}`), {name: 'AbortError'})),
    {once: true},
  );

  return {
    phase,
    report,
    /** Called by withFailureDiagnostics when the body returned normally. */
    markDone() {
      bodyDone = true;
    },
    /** Express/connect middleware: method + pathname + status + duration. Install FIRST on the app. */
    httpMiddleware() {
      return (req, res, next) => {
        const entry = {method: req.method, path: safePath(req.path), startMs: since()};
        res.on('finish', () => push(http, {method: entry.method, path: entry.path, status: res.statusCode, durMs: since() - entry.startMs}));
        res.on('close', () => {
          if (!res.writableFinished) push(http, {method: entry.method, path: entry.path, aborted: true, durMs: since() - entry.startMs});
        });
        next();
      };
    },
    /**
     * BF05-01: record spawn / exit / error of child processes started via child_process.spawn while this test runs, to tell a slow or
     * hung worker apart from a worker that never started. Records only the executable basename and the script basename (no args, env,
     * stdin or stdout). The patch is observation only (the real child is returned unchanged) and is undone in t.after.
     */
    watchChildProcesses() {
      const cp = requireCjs('node:child_process');
      const original = cp.spawn;
      cp.spawn = function patchedSpawn(file, spawnArgs, ...rest) {
        const child = original.call(this, file, spawnArgs, ...rest);
        const argv = Array.isArray(spawnArgs) ? spawnArgs.map(String) : [];
        const script = argv.find((a) => /\.(mjs|cjs|js)$/i.test(a));
        const info = {pid: child.pid, file: path.basename(String(file)), script: script ? path.basename(script) : undefined, startMs: since()};
        liveChildren.set(child, info);
        push(childEvents, {ev: 'spawn', ...info});
        child.once('error', (e) => push(childEvents, {ev: 'error', pid: info.pid, code: e?.code}));
        child.once('exit', (code, signal) => {
          liveChildren.delete(child);
          push(childEvents, {ev: 'exit', pid: info.pid, file: info.file, script: info.script, code, signal, runMs: since() - info.startMs});
        });
        return child;
      };
      syncBuiltinESMExports();
      t.after(() => {
        cp.spawn = original;
        syncBuiltinESMExports();
      });
    },
    watchBrowser(browser) {
      browser.on('disconnected', () => push(browserEvents, {ev: 'browser-disconnected'}));
    },
    /**
     * BC02/BC07: did the server ever see the request, and did TLS/HTTP-level errors happen? Works for http and https servers.
     * Records pathname only (no query, headers or bodies); TLS error text is redacted.
     */
    watchServer(server, name) {
      const tag = name ?? 'server';
      server.on('request', (req) => push(serverEvents, {server: tag, ev: 'request', method: req.method, path: pathOf(`http://x${req.url ?? ''}`)}));
      server.on('secureConnection', () => {
        serverCounters[tag] = {...(serverCounters[tag] ?? {}), tlsConnections: (serverCounters[tag]?.tlsConnections ?? 0) + 1};
      });
      server.on('connection', () => {
        serverCounters[tag] = {...(serverCounters[tag] ?? {}), connections: (serverCounters[tag]?.connections ?? 0) + 1};
      });
      server.on('tlsClientError', (e) => push(serverEvents, {server: tag, ev: 'tlsClientError', code: e?.code, msg: redact(e?.message, 120)}));
      server.on('clientError', (e) => push(serverEvents, {server: tag, ev: 'clientError', code: e?.code, msg: redact(e?.message, 120)}));
      server.on('close', () => push(serverEvents, {server: tag, ev: 'server-closed'}));
    },
    /**
     * BC01/BC03/BC04/BC05: call immediately BEFORE the first page.goto. Records the start time, free memory and (asynchronously,
     * so the test is not blocked) the node/chrome process counts at that moment. Adds one short `tasklist`/`ps` per test run.
     */
    navStart(name = 'first-navigation') {
      const entry = {name, startMs: since(), freeMB: Math.round(os.freemem() / 1048576), processCounts: 'pending'};
      navStarts.push(entry);
      execFile(
        process.platform === 'win32' ? 'tasklist' : 'ps',
        process.platform === 'win32' ? ['/fo', 'csv', '/nh'] : ['-A', '-o', 'comm='],
        {encoding: 'utf8', timeout: 5000},
        (err, out) => {
          entry.processCounts = err ? 'unavailable' : countProcesses(out);
          entry.sampledAtMs = since();
        },
      ).unref?.();
    },
    watchPage(page, name) {
      page.on('close', () => push(pageEvents, {page: name, ev: 'close'}));
      page.on('crash', () => push(pageEvents, {page: name, ev: 'crash'}));
      page.on('pageerror', (e) => push(pageEvents, {page: name, ev: 'pageerror', msg: redact(e?.message, 200)}));
      page.on('framenavigated', (f) => {
        if (f === page.mainFrame()) push(pageEvents, {page: name, ev: 'navigated', path: pathOf(f.url())});
      });
      page.on('request', (r) => inflight.set(r, {page: name, path: pathOf(r.url()), startMs: since()}));
      page.on('requestfinished', (r) => {
        const e = inflight.get(r);
        inflight.delete(r);
        if (e && since() - e.startMs > 1000) push(pageEvents, {page: name, ev: 'slow-request', path: e.path, durMs: since() - e.startMs});
      });
      page.on('requestfailed', (r) => {
        inflight.delete(r);
        push(pageEvents, {page: name, ev: 'request-failed', path: pathOf(r.url()), why: redact(r.failure()?.errorText, 80), nav: r.isNavigationRequest()});
      });
    },
  };
}

/** Wrap a node:test callback: `test(name, opts, withFailureDiagnostics('label', async (t, diag) => { ... }))`. */
export function withFailureDiagnostics(label, fn) {
  return async (t) => {
    const diag = createFailureDiagnostics(t, {label});
    try {
      const result = await fn(t, diag);
      diag.markDone();
      return result;
    } catch (error) {
      diag.report(error);
      throw error;
    }
  };
}
