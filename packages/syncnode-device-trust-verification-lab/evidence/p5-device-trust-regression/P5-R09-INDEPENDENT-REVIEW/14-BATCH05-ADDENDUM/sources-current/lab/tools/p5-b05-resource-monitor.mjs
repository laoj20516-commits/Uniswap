/**
 * P5-REMEDIATION-BATCH05 B05-06/07 — external host resource sampler (observation only, sandbox).
 * Samples every <intervalMs> (default 2000): free memory, node / chrome process counts (tasklist/ps, names only — no command lines),
 * and wall-vs-monotonic clock drift (suspend / clock step). Writes a CSV; touches no test, no service, no credentials.
 * Stop it with Ctrl+C / kill, or pass <durationSec>. Usage: node tools/p5-b05-resource-monitor.mjs <outCsv> [intervalMs] [durationSec]
 */
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const outFile = process.argv[2];
const intervalMs = Number(process.argv[3] ?? 2000);
const durationSec = Number(process.argv[4] ?? 0);
if (!outFile) throw new Error('usage: <outCsv> [intervalMs] [durationSec]');

const win = process.platform === 'win32';
const base = {wall: Date.now(), mono: performance.now()};
fs.writeFileSync(outFile, 'iso,epoch_ms,free_mb,node_procs,chrome_procs,clock_drift_ms,sample_took_ms\n');

function sample() {
  const started = performance.now();
  execFile(win ? 'tasklist' : 'ps', win ? ['/fo', 'csv', '/nh'] : ['-A', '-o', 'comm='], {encoding: 'utf8', timeout: 8000, maxBuffer: 16 * 1024 * 1024}, (err, out) => {
    const now = Date.now();
    const drift = Math.round(now - base.wall - (performance.now() - base.mono));
    const count = (re) => (err ? '' : (String(out).match(re) || []).length);
    fs.appendFileSync(
      outFile,
      `${new Date(now).toISOString()},${now},${Math.round(os.freemem() / 1048576)},${count(/\bnode(\.exe)?\b/gi)},${count(/\b(chrome|chromium)(\.exe)?\b/gi)},${drift},${Math.round(performance.now() - started)}\n`,
    );
  });
}
const timer = setInterval(sample, intervalMs);
sample();
if (durationSec > 0) setTimeout(() => {
  clearInterval(timer);
  setTimeout(() => process.exit(0), 1500);
}, durationSec * 1000);
