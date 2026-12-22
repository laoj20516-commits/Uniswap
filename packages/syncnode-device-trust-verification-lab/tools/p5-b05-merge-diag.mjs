/**
 * P5-REMEDIATION-BATCH05 B05-06 — merge FAILURE-DIAG lines from test logs into one cross-test timeline (BC01-BC12) and join them with
 * the external resource monitor CSV. Read-only. Usage:
 *   node tools/p5-b05-merge-diag.mjs <logDir> [resource-monitor.csv] [outJson]
 * Every *.log in <logDir> is one round. Nothing is inferred as "root cause": the output only lays facts side by side.
 */
import fs from 'node:fs';
import path from 'node:path';

const [logDir, csvPath, outJson] = process.argv.slice(2);
if (!logDir) throw new Error('usage: <logDir> [resource-monitor.csv] [outJson]');

function loadMonitor(file) {
  if (!file || !fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .slice(1)
    .filter(Boolean)
    .map((l) => {
      const [iso, epoch, free, node, chrome, drift] = l.split(',');
      return {t: Number(epoch), freeMB: Number(free), node: Number(node), chrome: Number(chrome), driftMs: Number(drift)};
    });
}
const monitor = loadMonitor(csvPath);
const nearest = (t) => {
  let best = null;
  for (const m of monitor) if (m.t <= t && (!best || m.t > best.t)) best = m; // latest sample at/before t
  return best;
};

const findings = [];
const roundSummaries = [];
for (const file of fs.readdirSync(logDir).filter((f) => f.endsWith('.log')).sort()) {
  const text = fs.readFileSync(path.join(logDir, file), 'utf8');
  const diags = [];
  for (const line of text.split(/\r?\n/)) {
    const i = line.indexOf('FAILURE-DIAG ');
    if (i < 0) continue;
    try {
      diags.push(JSON.parse(line.slice(i + 'FAILURE-DIAG '.length)));
    } catch {
      diags.push({parseError: true, label: 'unparsable'});
    }
  }
  // older inline diagnostics (explicit-migration-browser) are counted but not parsed
  const legacyInline = (text.match(/Workflow navigation server timeline/g) || []).length;
  const resets = (text.match(/ECONNRESET/g) || []).length;
  const aborted = (text.match(/ERR_ABORTED/g) || []).length;
  const absTimes = [];
  for (const d of diags) {
    if (d.parseError) {
      findings.push({round: file, label: d.label, parseError: true});
      continue;
    }
    const reportedAt = Date.parse(d.at);
    const startedAt = reportedAt - d.elapsedMs;
    const nav = d.navStarts?.[0];
    const navAbs = nav ? startedAt + nav.startMs : null;
    const serverAfterNav = nav ? (d.server ?? []).filter((e) => e.ev === 'request' && e.ms >= nav.startMs) : [];
    const mStart = nearest(startedAt);
    const mNav = navAbs ? nearest(navAbs) : null;
    absTimes.push({label: d.label, reportedAt});
    findings.push({
      round: file,
      label: d.label,
      testStartedAtIso: new Date(startedAt).toISOString(),
      // BC01 first-navigation start (relative to test start) / BC02 did the server receive anything after it
      firstNavStartMs: nav?.startMs ?? null,
      currentPhase: d.currentPhase?.name ?? null,
      currentPhaseRunningMs: d.currentPhase?.runningMs ?? null,
      serverRequestsAfterNavStart: nav ? serverAfterNav.length : null,
      firstServerRequestAfterNavMs: serverAfterNav[0] ? serverAfterNav[0].ms - nav.startMs : null,
      serverEventsCapped: d.serverEventsCapped ?? null,
      // BC03/BC04 browser process count in the test itself and in the external monitor (start vs navigation)
      chromeAtNavStartInTest: nav?.processCounts?.chrome ?? null,
      nodeAtNavStartInTest: nav?.processCounts?.node ?? null,
      chromeMonitorAtTestStart: mStart?.chrome ?? null,
      chromeMonitorAtNavStart: mNav?.chrome ?? null,
      // BC05
      freeMBAtNavStart: nav?.freeMB ?? null,
      freeMBAtFailure: d.host?.freeMB ?? null,
      freeMBMonitorAtNavStart: mNav?.freeMB ?? null,
      // BC06 page lifecycle
      pageEvents: (d.page ?? []).map((e) => `${e.ev}${e.nav ? '(nav)' : ''}@${e.ms}`).slice(0, 12),
      inflightRequests: (d.inflightRequests ?? []).length,
      // BC07 server health
      serverCounters: d.serverCounters ?? null,
      tlsClientErrors: (d.server ?? []).filter((e) => e.ev === 'tlsClientError' || e.ev === 'clientError').length,
      // BC08 / BC10
      loopLagMaxMs: d.host?.lagMaxMs ?? null,
      clockDriftMaxMs: d.host?.clockDriftMaxMs ?? null,
      error: d.error?.abort ?? (d.error?.stack ?? '').split('\n')[0],
      // BC12
      longTokenLikeRuns: (JSON.stringify(d).match(/[A-Za-z0-9+/_=-]{40,}/g) || []).length,
    });
  }
  // BC09 time relation between failures inside one round
  const sorted = absTimes.sort((a, b) => a.reportedAt - b.reportedAt);
  roundSummaries.push({
    round: file,
    failureDiagLines: diags.length,
    legacyInlineDiagBlocks: legacyInline,
    econnresetMentions: resets,
    errAbortedMentions: aborted,
    failureLabels: sorted.map((a) => a.label),
    spreadBetweenFirstAndLastFailureMs: sorted.length > 1 ? sorted.at(-1).reportedAt - sorted[0].reportedAt : 0,
  });
}

const out = {
  tool: 'p5-b05-merge-diag',
  rounds: roundSummaries.length,
  monitorSamples: monitor.length,
  monitorMinFreeMB: monitor.length ? Math.min(...monitor.map((m) => m.freeMB)) : null,
  monitorMaxChrome: monitor.length ? Math.max(...monitor.map((m) => m.chrome)) : null,
  monitorMaxNode: monitor.length ? Math.max(...monitor.map((m) => m.node)) : null,
  monitorMaxAbsClockDriftMs: monitor.length ? Math.max(...monitor.map((m) => Math.abs(m.driftMs))) : null,
  roundSummaries,
  findings,
  note: 'REPORTED. Facts laid side by side; no root cause is asserted. Controlled failures are not part of this input.',
};
console.log(JSON.stringify(out, null, 2));
if (outJson) fs.writeFileSync(outJson, JSON.stringify(out, null, 2));
