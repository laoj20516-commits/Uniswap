// P5-R09 independent-review package builder. COPIES evidence (originals stay in place), keeps failures / invalid rounds /
// first-run mutation survivors, writes SHA256SUMS + STATUS.json. It never marks anything as independently reviewed.
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const LAB = path.resolve(here, '..');
const V2 = path.resolve(LAB, '../syncnode-v2.4');
const EV = path.join(LAB, 'evidence/p5-device-trust-regression');
const PKG = path.join(EV, 'P5-R09-INDEPENDENT-REVIEW');

fs.rmSync(PKG, {recursive: true, force: true});
const put = (section, src, name = path.basename(src)) => {
  if (!fs.existsSync(src)) { missing.push(`${section}/${name} <- ${src}`); return; }
  const dest = path.join(PKG, section, name);
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  fs.cpSync(src, dest, {recursive: true});
};
const missing = [];
const ev = (n) => path.join(EV, n);

// 01 baseline
put('01-BASELINE', ev('P5-R01-BASELINE-SHA256.txt'));
put('01-BASELINE', ev('full-run-1.log'));
put('01-BASELINE', ev('before'), 'before-copies');
put('01-BASELINE', ev('batch02/AR01-before-copies-CURRENT-SHA256.txt'));
// 02 root cause
for (const f of ['P5-ROOT-CAUSE-REPORT.zh.md', 'P5-R02-FAMILY-A-REVIEW.zh.md', 'P5-R04-FAMILY-C-STATE-MACHINE-REVIEW.zh.md', 'P5-A2-LEGACY-BINDING-POLICY.zh.md', 's05-diag.log', 'sandbox-baseline-validator.log', 'sandbox-diag.log', 'sandbox-live-validator.log']) put('02-ROOT-CAUSE-REPORT', ev(f));
// 03 batch01
for (const f of ['P5-R03-family-B-after.log', 'P5-R05-browser-after-fix.log', 'P5-R05-family-D-after-fix.log', 'P5-R05-family-D-before-fix.log', 'P5-R07-full-run-after.log', 'P5-R08-before-after.patch', 'P5-R08-SHA256.txt', 'P5-R09-A-MANIFEST.sha256', 'P5-R09-PHASE1-REVIEW.zh.md', 'P5-C-CT01-CT10.log', 'diff-routes.patch', 'diff-v25-workflow.patch', 'diff-validator.patch']) put('03-BATCH01', ev(f));
// 04 / 05 batches
put('04-BATCH02', ev('batch02'), 'batch02');
put('05-BATCH03', ev('batch03'), 'batch03');
// 06 source (current copies of every file touched since the P5 baseline + patches)
const touched = [
  'test-v25/password-unlock-http-r535.test.mjs', 'test-v25/key-import-http.test.mjs', 'test-v25/r52-http.test.mjs', 'test-v25/v3-keystore-landing.test.mjs',
  'test-v25/device-binding-http.test.mjs', 'test-v25/g5-security-acceptance.test.mjs', 'test-v25/explicit-migration-browser.test.mjs',
  'test-v25/helpers/tron-hex-leak.mjs', 'test-v25/workflow-static-module-graph.test.mjs', 'test-v25/device-trust-gate-rejections.test.mjs',
  'server/v25-workflow.mjs',
];
for (const f of touched) put('06-SOURCE-DIFF/current-v2.4', path.join(V2, f), f.replace(/\//g, '__'));
const labTouched = [
  'src/p13/lab-custody-state-machine.mjs', 'src/p14/lab-approval-evidence.mjs', 'src/p15/relay-clock-gate.mjs', 'src/p09/openbao-nondev-lab.mjs',
  'web/fixtures/relay-clock-lab.html', 'web/fixtures/relay-clock-lab.mjs', 'tools/module-graph-ast.mjs',
  'test/p13-lab-custody-state-machine.test.mjs', 'test/p14-lab-approval-evidence.test.mjs', 'test/p15-relay-clock-lab.test.mjs', 'test/p16-module-graph-ast-eval.test.mjs', 'test/p17-batch03-test-infra-guards.test.mjs',
  'tools/p5-ar03-mutation-check.mjs', 'tools/p5-ae-dc-mutation-check.mjs', 'tools/p5-b03-mutation-check.mjs', 'tools/p5-b03-suite-rounds.ps1', 'tools/p5-b03-browser-rounds.ps1', 'tools/p5-b03-acceptance.ps1', 'tools/p5-b03-make-browser-diag.mjs', 'tools/p5-at09-collision-repro.mjs',
];
for (const f of labTouched) put('06-SOURCE-DIFF/current-lab', path.join(LAB, f), f.replace(/\//g, '__'));
put('06-SOURCE-DIFF', ev('batch03/B03-SOURCE-CHANGES.patch.txt'));
// 07 regression logs
put('07-REGRESSION-LOGS', ev('stability-01'), 'stability-01');
put('07-REGRESSION-LOGS', ev('batch02/stability-02'), 'stability-02');
put('07-REGRESSION-LOGS', ev('batch03/acceptance'), 'batch03-acceptance');
// 08 mutation
for (const f of ['batch02/AR03-mutation-result.json', 'batch02/AEDC-mutation-result.json', 'batch03/B03-mutation-result.json', 'batch03/MUTATION-FIRST-RUN-SURVIVORS.zh.md']) put('08-MUTATION-EVIDENCE', ev(f));
// 09 stability
put('09-STABILITY-EVIDENCE', ev('P5-STABILITY-01-REPORT.zh.md'));
put('09-STABILITY-EVIDENCE', ev('batch02/P5-BATCH02-REPORT.zh.md'));
put('09-STABILITY-EVIDENCE', ev('batch03/P5-BATCH03-REPORT.zh.md'));
// 10 / 11 / 12 authored documents
for (const [sec, f] of [['10-SECURITY-INVARIANTS', 'batch03/10-SECURITY-INVARIANTS.zh.md'], ['11-KNOWN-LIMITATIONS', 'batch03/11-KNOWN-LIMITATIONS.zh.md'], ['12-INDEPENDENT-REVIEW', 'batch03/12-INDEPENDENT-REVIEW-TEMPLATE.zh.md']]) put(sec, ev(f));

// SHA256SUMS
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, {withFileTypes: true})) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } };
walk(PKG);
const rel = (p) => path.relative(PKG, p).replace(/\\/g, '/');
const sums = files.filter((p) => path.basename(p) !== 'SHA256SUMS' && path.basename(p) !== 'STATUS.json')
  .sort().map((p) => `${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}  ${rel(p)}`);
fs.writeFileSync(path.join(PKG, 'SHA256SUMS'), `${sums.join('\n')}\n`);
const status = JSON.parse(fs.readFileSync(path.join(LAB, 'STATUS.json'), 'utf8'));
const pick = Object.fromEntries(Object.entries(status).filter(([k]) => /^(P5_|K04_|RUNNING_STACK|FIELD0|DEVICE_TRUST_VERIFIED|DEVICE_APPROVAL_ISSUED|REAL_WALLET_V3|BROADCAST_ENABLED|PRODUCTION_E2E|RELEASE_STATUS)/.test(k)));
fs.writeFileSync(path.join(PKG, 'STATUS.json'), `${JSON.stringify({PACKAGE: 'P5-R09-INDEPENDENT-REVIEW', INDEPENDENT_REVIEW: 'NOT_PERFORMED', SIGN_OFF: 'PENDING', files: sums.length, missingAtBuild: missing, labStatusSnapshot: pick}, null, 2)}\n`);
console.log(JSON.stringify({package: PKG, files: sums.length, missing}, null, 2));
