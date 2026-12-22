#!/usr/bin/env node
/**
 * STEP01-A — produce FN01–FN08 evidence artifacts (host lab simulation).
 * Does NOT claim Safari FIELD PASS. Does NOT flip DEVICE_TRUST_VERIFIED.
 * STEP01-A is REPORTED_COMPLETE — prefer NOT re-running.
 * STEP01-B Safari merge: step01-safari-intake.mjs (SAFARI-INTAKE.json).
 * Run: node automation/r548/scripts/step01-fn-evidence.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '../../..');
const labEvidence = path.resolve(
  pkg,
  '../syncnode-device-trust-verification-lab/evidence/p0-remediation',
);
const outFile = path.join(labEvidence, 'FIELD01-FN01-FN08-EVIDENCE.json');
const runbookFile = path.join(labEvidence, 'FIELD01-FN01-FN08-SAFARI-NEGATIVE-RUNBOOK.json');

const test = spawnSync(
  process.execPath,
  ['--test', 'automation/r548/tests/p01-negative-reject.test.mjs'],
  { cwd: pkg, encoding: 'utf8' },
);

const tap = `${test.stdout || ''}\n${test.stderr || ''}`;
const passCount = (tap.match(/^ok \d+/gm) || []).length;
const failCount = (tap.match(/^not ok \d+/gm) || []).length;
const labOk = test.status === 0 && failCount === 0 && passCount >= 10;

/** Map lab N## → FN## host simulation outcome */
const hostSim = {
  FN01: { labCase: 'N01', title: '合成 STALE 候选', expected: 'REJECT', hostObserved: labOk ? 'REJECT' : 'FAIL', hostPass: labOk },
  FN02: { labCase: 'N03', title: '合成撤销凭证', expected: 'REJECT', hostObserved: labOk ? 'REJECT' : 'FAIL', hostPass: labOk },
  FN03: { labCase: 'N04', title: '合成过期凭证', expected: 'REJECT', hostObserved: labOk ? 'REJECT' : 'FAIL', hostPass: labOk },
  FN04: { labCase: 'N05', title: '模拟跨账户凭证', expected: 'REJECT', hostObserved: labOk ? 'REJECT' : 'FAIL', hostPass: labOk },
  FN05: { labCase: 'N08', title: '仅存在设备公钥', expected: 'REJECT', hostObserved: labOk ? 'REJECT' : 'FAIL', hostPass: labOk },
  FN06: { labCase: 'N02', title: '模拟状态分歧', expected: 'FAIL_CLOSED', hostObserved: labOk ? 'FAIL_CLOSED' : 'FAIL', hostPass: labOk },
  FN07: { labCase: 'N06', title: '历史成功状态隔离', expected: '不覆盖当前拒绝', hostObserved: labOk ? 'ISOLATED' : 'FAIL', hostPass: labOk },
  FN08: {
    labCase: 'N01–N10+0732 dump structure',
    title: '审计证据完整性',
    expected: '可独立复核',
    hostObserved: labOk ? 'LAB_ARTIFACTS_REVIEWABLE' : 'FAIL',
    hostPass: labOk,
    note: 'Host produced TAP + this JSON; Safari redacted dump still required for FIELD FN08',
  },
};

const generatedAt = new Date().toISOString();
const evidence = {
  id: 'FIELD01-FN01-FN08-EVIDENCE',
  generatedAt,
  STEP01: 'IN_PROGRESS',
  DEVELOPMENT_SCOPE: 'FROZEN',
  NO_CORE_LOGIC_CHANGES: true,
  EXPECTED_PWA_REV: 'r559.1-p01-r05-inv-override',
  execution: {
    hostLabSimulation: {
      surface: 'NODE_LAB_SIMULATION',
      command: 'node --test automation/r548/tests/p01-negative-reject.test.mjs',
      exitCode: test.status,
      passCount,
      failCount,
      reported: labOk ? '8/8 HOST_SIM_MAPPED_PASS' : 'HOST_SIM_FAIL',
    },
    safariField: {
      surface: 'SAFARI_FIELD',
      status: 'PENDING',
      note: 'Operator must paste redacted dumps per FN; host sim ≠ Safari FIELD PASS',
    },
  },
  scenarios: Object.fromEntries(
    Object.entries(hostSim).map(([id, row]) => [
      id,
      {
        ...row,
        safariObserved: null,
        safariArtifact: '',
        safariPass: null,
      },
    ]),
  ),
  gates: {
    P01_NEGATIVE_FIELD: 'PENDING',
    P01_FIELD_VALIDATED: false,
    R05_FAIL_CLOSED_VERIFIED: false,
    FIELD01: 'PENDING',
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_APPROVAL_ISSUED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    PRODUCTION_E2E_SUCCESS: false,
    RELEASE_STATUS: 'PENDING_VALIDATION',
  },
  scorekeeping: {
    doNotPromoteHostSimToFieldPass: true,
    doNotSumIntoCompositePassRate: true,
  },
  tapTail: tap.trim().split('\n').slice(-40),
};

fs.mkdirSync(labEvidence, { recursive: true });
fs.writeFileSync(outFile, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8');

if (fs.existsSync(runbookFile)) {
  const runbook = JSON.parse(fs.readFileSync(runbookFile, 'utf8'));
  runbook.updatedAt = generatedAt;
  runbook.STEP01_HOST_SIM = labOk ? 'REPORTED_PASS_MAPPED' : 'FAIL';
  runbook.STEP01_SAFARI_FIELD = 'PENDING';
  runbook.evidenceFile = 'evidence/p0-remediation/FIELD01-FN01-FN08-EVIDENCE.json';
  for (const [id, row] of Object.entries(hostSim)) {
    if (!runbook.scenarios[id]) continue;
    runbook.scenarios[id].observed = null;
    runbook.scenarios[id].hostLabSim = row.hostObserved;
    runbook.scenarios[id].hostLabPass = row.hostPass;
    runbook.scenarios[id].artifact = runbook.scenarios[id].artifact || '';
    runbook.scenarios[id].note =
      'hostLabSim filled by step01-fn-evidence.mjs; safari observed remains null until FIELD';
  }
  fs.writeFileSync(runbookFile, `${JSON.stringify(runbook, null, 2)}\n`, 'utf8');
}

console.log(JSON.stringify({
  ok: labOk,
  outFile,
  hostSim: labOk ? '8/8 mapped' : 'fail',
  safariField: 'PENDING',
  FIELD01: 'PENDING',
  DEVICE_TRUST_VERIFIED: false,
}, null, 2));

process.exit(labOk ? 0 : 1);
