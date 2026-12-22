// P5 Batch03: mutation-verify test/p17-batch03-test-infra-guards.test.mjs on a TEMP copy (live files untouched).
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const LAB = path.resolve(here, '..');
const V2 = path.resolve(LAB, '../syncnode-v2.4');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-b03-mut-'));
const COPY_LAB = path.join(TMP, 'lab');
fs.cpSync(LAB, COPY_LAB, {recursive: true, filter: (s) => !/[\\/](node_modules|evidence|upstream)([\\/]|$)/.test(s)});
// OpenBao binary is read-only reused through a junction; helper copy is real so it can be mutated.
fs.mkdirSync(path.join(COPY_LAB, 'upstream'), {recursive: true});
fs.symlinkSync(path.join(LAB, 'upstream', 'openbao-bin'), path.join(COPY_LAB, 'upstream', 'openbao-bin'), 'junction');
const HELPER_REL = 'syncnode-v2.4/test-v25/helpers/tron-hex-leak.mjs';
fs.mkdirSync(path.join(TMP, 'syncnode-v2.4/test-v25/helpers'), {recursive: true});
fs.copyFileSync(path.join(V2, 'test-v25/helpers/tron-hex-leak.mjs'), path.join(TMP, HELPER_REL));
fs.symlinkSync(path.resolve(LAB, '../../node_modules'), path.join(TMP, 'node_modules'), 'junction');

const TEST = 'test/p17-batch03-test-infra-guards.test.mjs';
const helperPristine = fs.readFileSync(path.join(TMP, HELPER_REL), 'utf8');
const nondevPristine = fs.readFileSync(path.join(LAB, 'src/p09/openbao-nondev-lab.mjs'), 'utf8');
const MUTATIONS = [
  {id: 'B1-old-unanchored-pattern', file: HELPER_REL, root: TMP, pristine: helperPristine,
    from: '/(?<![0-9a-f])41[0-9a-f]{40}(?![0-9a-f])/gi', to: '/41[0-9a-f]{40}/gi'},
  {id: 'B2-never-detects', file: HELPER_REL, root: TMP, pristine: helperPristine,
    from: "return typeof text === 'string' ? text.match(TRON_HEX_ADDRESS) ?? [] : [];", to: 'return [];'},
  {id: 'B3-lookahead-removed', file: HELPER_REL, root: TMP, pristine: helperPristine,
    from: '(?![0-9a-f])', to: ''},
  {id: 'B4-shared-work-dir', file: 'lab/src/p09/openbao-nondev-lab.mjs', root: TMP, pristine: nondevPristine,
    from: "const WORK = fs.mkdtempSync(path.join(WORK_ROOT, 'run-'));", to: "const WORK = WORK_ROOT; fs.rmSync(WORK, {recursive: true, force: true}); fs.mkdirSync(WORK, {recursive: true});"},
];
const count = (t, n) => t.split(n).length - 1;
const run = () => {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', TEST], {cwd: COPY_LAB, encoding: 'utf8'});
  const out = `${r.stdout}\n${r.stderr}`;
  return {status: r.status, failed: [...new Set([...out.matchAll(/^✖ (.+?) \(\d[\d.]*ms\)\r?$/gm)].map((m) => m[1].trim()))]};
};
const report = {tmp: TMP, baseline: run(), mutations: []};
try {
  for (const m of MUTATIONS) {
    const n = count(m.pristine, m.from);
    if (n !== 1) { report.mutations.push({id: m.id, error: `anchor found ${n}x`}); continue; }
    const target = path.join(m.root, m.file);
    fs.writeFileSync(target, m.pristine.replace(m.from, m.to));
    const res = run();
    report.mutations.push({id: m.id, killed: res.status !== 0 && res.failed.length > 0, failedTests: res.failed});
    fs.writeFileSync(target, m.pristine);
  }
} finally {
  for (const l of [path.join(TMP, 'node_modules'), path.join(COPY_LAB, 'upstream', 'openbao-bin')]) { try { fs.unlinkSync(l); } catch { try { fs.rmdirSync(l); } catch { /* ignore */ } } }
  fs.rmSync(TMP, {recursive: true, force: true});
}
report.baselineClean = report.baseline.status === 0 && report.baseline.failed.length === 0;
report.allKilled = report.mutations.length === MUTATIONS.length && report.mutations.every((m) => m.killed === true);
console.log(JSON.stringify(report, null, 2));
process.exit(report.baselineClean && report.allKilled ? 0 : 1);
