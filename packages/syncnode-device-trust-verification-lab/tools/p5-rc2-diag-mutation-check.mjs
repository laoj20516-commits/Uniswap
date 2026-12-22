/**
 * Mutation check for the failure-diagnostics helper (RC2-DIAGNOSTICS). Mutates TEMP COPIES only.
 * Usage: node tools/p5-rc2-diag-mutation-check.mjs [out.json]
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const labRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v2Root = path.resolve(labRoot, '..', 'syncnode-v2.4');
const helperRel = 'syncnode-v2.4/test-v25/helpers/failure-diagnostics.mjs';

const mutants = [
  {id: 'D1', desc: 'abort after a normal finish reports (noise on pass)', from: '() => !bodyDone && report(', to: '() => report('},
  {id: 'D2', desc: 'error swallowed instead of rethrown', from: '      diag.report(error);\n      throw error;', to: '      diag.report(error);\n      return undefined;'},
  {id: 'D3', desc: 'can report more than once', from: '    if (reported) return;\n    reported = true;', to: '    reported = true;'},
  {id: 'D4', desc: 'query string kept in page URLs', from: 'return safePath(new URL(url).pathname);', to: 'return new URL(url).pathname + new URL(url).search;'},
  {id: 'D5', desc: 'free-text redaction disabled', from: ".replace(/[A-Za-z0-9+/_=-]{32,}/g, '[REDACTED]')", to: ''},
  {id: 'D6', desc: 'path segment redaction disabled', from: "(/^[A-Za-z0-9+_=-]{24,}$/.test(seg) && /\\d/.test(seg) ? '[REDACTED]' : seg)", to: 'seg'},
  {id: 'D7', desc: 'in-flight requests never tracked', from: "page.on('request', (r) => inflight.set(", to: "page.on('request-disabled', (r) => inflight.set("},
  {id: 'D8', desc: 'http lifecycle not recorded', from: "res.on('finish', () => push(http,", to: "res.on('finish-disabled', () => push(http,"},
  {id: 'D9', desc: 'phase timeline never closes previous phase', from: 'if (last && last.endMs === undefined) last.endMs = now;', to: ''},
  {id: 'D10', desc: 'request-failed event not recorded', from: "page.on('requestfailed', (r) => {", to: "page.on('requestfailed-disabled', (r) => {"},
  // Batch05 additions (BC02/BC07/BC01/BC03/BC12)
  {id: 'D11', desc: 'server-received requests not recorded (BC02)', from: "server.on('request', (req) => push(serverEvents,", to: "server.on('request-disabled', (req) => push(serverEvents,"},
  {id: 'D12', desc: 'server request path keeps the query string (BC12)', from: 'path: pathOf(`http://x${req.url ?? \'\'}`)', to: 'path: String(req.url)'},
  {id: 'D13', desc: 'clientError text not redacted (BC12)', from: "ev: 'clientError', code: e?.code, msg: redact(e?.message, 120)", to: "ev: 'clientError', code: e?.code, msg: String(e?.message)"},
  {id: 'D14', desc: 'clientError not recorded (BC07)', from: "server.on('clientError', (e) =>", to: "server.on('clientError-disabled', (e) =>"},
  {id: 'D15', desc: 'navStart never completes the process-count sample (BC03/BC04)', from: "entry.processCounts = err ? 'unavailable' : countProcesses(out);", to: "entry.processCounts = 'pending';"},
  {id: 'D16', desc: 'navStart not recorded (BC01)', from: 'navStarts.push(entry);', to: ''},
  {id: 'D17', desc: 'connection counter never increments (BC07)', from: 'connections: (serverCounters[tag]?.connections ?? 0) + 1', to: 'connections: 0'},
];

function layout(dst) {
  const copy = (srcAbs, rel) => {
    const to = path.join(dst, rel);
    fs.mkdirSync(path.dirname(to), {recursive: true});
    fs.copyFileSync(srcAbs, to);
  };
  copy(path.join(v2Root, 'test-v25', 'helpers', 'failure-diagnostics.mjs'), helperRel);
  copy(path.join(labRoot, 'test', 'p20-failure-diagnostics-simulated.test.mjs'), 'lab/test/p20-failure-diagnostics-simulated.test.mjs');
  for (const f of ['p20-failure-diagnostics-fixture.mjs', 'p20-canaries.mjs']) {
    copy(path.join(labRoot, 'test', 'fixtures', f), `lab/test/fixtures/${f}`);
  }
  fs.writeFileSync(path.join(dst, 'lab', 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(dst, 'syncnode-v2.4', 'package.json'), '{"type":"module"}');
}

function runP20(dst) {
  const {NODE_TEST_CONTEXT: _ctx, ...env} = process.env;
  return spawnSync(process.execPath, ['--test', 'test/p20-failure-diagnostics-simulated.test.mjs'], {
    cwd: path.join(dst, 'lab'),
    encoding: 'utf8',
    env,
    timeout: 120_000,
    killSignal: 'SIGKILL',
  });
}

const results = [];
for (const m of mutants) {
  const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'rc2diag-mut-'));
  try {
    layout(dst);
    const p = path.join(dst, helperRel);
    const src = fs.readFileSync(p, 'utf8');
    if (!src.includes(m.from)) {
      results.push({id: m.id, desc: m.desc, status: 'NO_OP_INVALID'});
      continue;
    }
    fs.writeFileSync(p, src.replace(m.from, m.to));
    const r = runP20(dst);
    const fails = Number(/^# fail (\d+)/m.exec(r.stdout || '')?.[1] ?? NaN);
    results.push({id: m.id, desc: m.desc, status: r.status !== 0 ? 'KILLED' : 'SURVIVED', failedTests: Number.isNaN(fails) ? null : fails});
  } finally {
    fs.rmSync(dst, {recursive: true, force: true});
  }
}

const ctl = fs.mkdtempSync(path.join(os.tmpdir(), 'rc2diag-mut-'));
let control;
try {
  layout(ctl);
  const r = runP20(ctl);
  control = r.status === 0 ? 'PASS' : 'FAIL';
} finally {
  fs.rmSync(ctl, {recursive: true, force: true});
}

const killed = results.filter((r) => r.status === 'KILLED').length;
const out = {tool: 'p5-rc2-diag-mutation-check', control, total: results.length, killed, results, note: 'REPORTED; temp copies only; not independently reviewed'};
console.log(JSON.stringify(out, null, 2));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
process.exit(control === 'PASS' && killed === results.length ? 0 : 1);
