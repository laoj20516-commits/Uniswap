#!/usr/bin/env node
/**
 * P5 AR03 — per-test mutation verification of `device-trust-gate-rejections.test.mjs`.
 * Runs ONLY inside an isolated sandbox copy of the project (never edits the live tree):
 *   P5_SANDBOX=<abs path to sandbox>/packages/syncnode-v2.4 node tools/p5-ar03-mutation-check.mjs [out.json]
 * The sandbox must live outside any git repository and outside the live workspace.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const LIVE = path.resolve(here, '../../syncnode-v2.4');
const SANDBOX = process.env.P5_SANDBOX ? path.resolve(process.env.P5_SANDBOX) : '';
const OUT = process.argv[2] || '';
const TEST_REL = 'test-v25/device-trust-gate-rejections.test.mjs';
const SNAPSHOT_REL = 'server/device-trust-snapshot.mjs';

if (!SANDBOX || SANDBOX === LIVE || SANDBOX.startsWith(`${path.resolve(here, '../..')}${path.sep}`)) {
  console.error('P5_SANDBOX must point to an isolated copy outside the live workspace');
  process.exit(2);
}

const T = {
  orphan: 'should reject an orphan binding when the device has no Relay credential',
  accept: 'should accept a device that is both paired on the Relay and bound to the Owner',
  revoked: 'should reject a revoked binding as DEVICE_TRUST_REVOKED',
  cross: 'should reject a paired device that is only bound to another Owner (cross-account)',
  unpaired: 'should reject a paired but unbound device and an unknown device deterministically',
  sibling: 'should block a valid device while another binding of the same Owner is an orphan',
  invalid: 'should return DEVICE_ID_INVALID for malformed ids and treat hex case variants identically',
};

const MUTATIONS = [
  {id: 'M1', target: T.orphan, from: "if (row?.classification === 'ORPHAN_BOUND' || (row?.boundToThisOwner && !row?.pairedOnRelay)) {", to: 'if (false) {'},
  {id: 'M2', target: T.accept, from: '  return {ok: true, row};', to: "  return {ok: false, status: 500, code: 'MUTANT', error: 'mutant'};"},
  {id: 'M3', target: T.revoked, from: "if (row?.classification === 'REVOKED' || (row?.unboundTombstone && !row?.boundToThisOwner)) {", to: 'if (false) {'},
  {id: 'M4', target: T.cross, from: 'return hexAddress(o) === hexAddress(owner);', to: 'return true;'},
  {id: 'M5', target: T.unpaired, from: 'if (!row?.pairedOnRelay) {', to: 'if (false) {'},
  {id: 'M6', target: T.sibling, from: 'if ((snapshot.classification?.orphanBoundCount || 0) > 0) {', to: 'if (false) {'},
  {id: 'M7', target: T.invalid, from: 'if (!DEVICE_ID.test(id)) {', to: 'if (false) {'},
];

const count = (text, needle) => text.split(needle).length - 1;
const run = () => {
  const env = {...process.env};
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', TEST_REL], {cwd: SANDBOX, encoding: 'utf8', env});
  const out = `${result.stdout}\n${result.stderr}`;
  const failed = [...new Set([...out.matchAll(/^✖ (should .+?) \(\d[\d.]*ms\)\r?$/gm)].map((m) => m[1].trim()))];
  const passed = [...new Set([...out.matchAll(/^✔ (should .+?) \(\d[\d.]*ms\)\r?$/gm)].map((m) => m[1].trim()))];
  return {failed, passed};
};

fs.copyFileSync(path.join(LIVE, TEST_REL), path.join(SANDBOX, TEST_REL));
const pristine = fs.readFileSync(path.join(LIVE, SNAPSHOT_REL), 'utf8');
const snapshotPath = path.join(SANDBOX, SNAPSHOT_REL);
const report = {sandbox: SANDBOX, baseline: null, mutations: []};

fs.writeFileSync(snapshotPath, pristine);
report.baseline = run();
try {
  for (const m of MUTATIONS) {
    const occurrences = count(pristine, m.from);
    if (occurrences !== 1) { report.mutations.push({id: m.id, target: m.target, error: `mutation anchor found ${occurrences}x`}); continue; }
    fs.writeFileSync(snapshotPath, pristine.replace(m.from, m.to));
    const {failed} = run();
    report.mutations.push({id: m.id, target: m.target, killed: failed.includes(m.target), failedTests: failed});
  }
} finally {
  fs.writeFileSync(snapshotPath, pristine); // always restore
}
report.allKilled = report.mutations.length === MUTATIONS.length && report.mutations.every((m) => m.killed === true);
report.baselineClean = report.baseline.failed.length === 0 && report.baseline.passed.length === Object.keys(T).length;
if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exit(report.allKilled && report.baselineClean ? 0 : 1);
