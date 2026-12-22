// P5 batch02: mutation-verify the AE (p14) evaluator and DC (p15) clock gate tests.
// Works on a TEMP copy of the lab (never touches the live files); outputs JSON.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const LAB = path.resolve(here, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-aedc-'));
const COPY = path.join(TMP, 'lab');
fs.cpSync(LAB, COPY, {recursive: true, filter: (s) => !/[\\/]node_modules([\\/]|$)/.test(s) && !/[\\/]evidence([\\/]|$)/.test(s)});
// reuse hoisted dependencies (zod, playwright) through a junction next to the copy
fs.symlinkSync(path.resolve(LAB, '../../node_modules'), path.join(TMP, 'node_modules'), 'junction');
// the DC test reads production relay-clock.js read-only from syncnode-v2.4 via a relative path
fs.symlinkSync(path.resolve(LAB, '../syncnode-v2.4'), path.join(TMP, 'syncnode-v2.4'), 'junction');

const AE = {file: 'src/p14/lab-approval-evidence.mjs', test: 'test/p14-lab-approval-evidence.test.mjs'};
const DC = {file: 'src/p15/relay-clock-gate.mjs', test: 'test/p15-relay-clock-lab.test.mjs'};
const MUTATIONS = [
  {id: 'AE-M1', ...AE, from: "return reject('EVIDENCE_MISSING', 'no record for this owner/device');", to: "return {decision: 'LAB_EVIDENCE_VERIFIED', code: 'OK'};"},
  {id: 'AE-M2', ...AE, from: "if (records.length < anchor.count) return reject(", to: "if (false) return reject("},
  {id: 'AE-M3', ...AE, from: "if (previous !== anchor.headSeal) return reject(", to: "if (false) return reject("},
  {id: 'AE-M4', ...AE, from: "if (records.some((r) => r.deviceId === deviceId && r.owner !== owner)) return reject(", to: "if (false) return reject("},
  {id: 'AE-M5', ...AE, from: "if (lastRevoke >= 0) return reject(", to: "if (false) return reject("},
  {id: 'AE-M6', ...AE, from: "if (approval.expiresAt === null || now > approval.expiresAt) return reject(", to: "if (false) return reject("},
  {id: 'AE-M7', ...AE, from: "if (matching.length === 0) return reject(", to: "if (false) return reject("},
  {id: 'AE-M8', ...AE, from: "if (!text.endsWith('\\n')) return reject(", to: "if (false) return reject("},
  {id: 'DC-M1', ...DC, from: "const timer = setTimeout(() => controller.abort(), timeoutMs);", to: "const timer = setTimeout(() => {}, timeoutMs);"},
  {id: 'DC-M2', ...DC, from: "Math.abs(serverTime - now()) > maxSkewMs", to: "false"},
  {id: 'DC-M3', ...DC, from: "!Number.isSafeInteger(serverTime) || serverTime <= 0 ||", to: "!Number.isSafeInteger(serverTime) ||"},
  {id: 'DC-M4', ...DC, from: "!Number.isSafeInteger(offsetMs) || Math.abs(offsetMs) > maxSkewMs", to: "false"},
];

const count = (t, n) => t.split(n).length - 1;
const run = (testRel) => {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', testRel], {cwd: COPY, encoding: 'utf8'});
  const out = `${r.stdout}\n${r.stderr}`;
  return {status: r.status, failed: [...new Set([...out.matchAll(/^✖ (.+?) \(\d[\d.]*ms\)\r?$/gm)].map((m) => m[1].trim()))]};
};

const report = {tmp: TMP, baseline: {}, mutations: []};
try {
  for (const t of [AE.test, DC.test]) report.baseline[t] = run(t);
  for (const m of MUTATIONS) {
    const target = path.join(COPY, m.file);
    const pristine = fs.readFileSync(path.join(LAB, m.file), 'utf8');
    const n = count(pristine, m.from);
    if (n !== 1) { report.mutations.push({id: m.id, error: `anchor found ${n}x`}); continue; }
    fs.writeFileSync(target, pristine.replace(m.from, m.to));
    const res = run(m.test);
    report.mutations.push({id: m.id, file: m.file, killed: res.failed.length > 0 || res.status !== 0, failedTests: res.failed});
    fs.writeFileSync(target, pristine);
  }
} finally {
  report.allKilled = report.mutations.length === MUTATIONS.length && report.mutations.every((m) => m.killed === true);
  report.baselineClean = Object.values(report.baseline).every((b) => b.status === 0 && b.failed.length === 0);
  for (const l of ['node_modules', 'syncnode-v2.4']) { try { fs.unlinkSync(path.join(TMP, l)); } catch { try { fs.rmdirSync(path.join(TMP, l)); } catch {} } }
  fs.rmSync(TMP, {recursive: true, force: true});
}
console.log(JSON.stringify(report, null, 2));
process.exit(report.allKilled && report.baselineClean ? 0 : 1);
