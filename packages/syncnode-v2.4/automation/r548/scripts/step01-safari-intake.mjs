#!/usr/bin/env node
/**
 * STEP01-B — merge Safari FN01–FN08 observations into evidence.
 * Does NOT re-run host lab simulation.
 * Does NOT flip DEVICE_TRUST_VERIFIED / PRODUCTION_E2E_SUCCESS / broadcast.
 *
 * Fill: packages/syncnode-device-trust-verification-lab/evidence/p0-remediation/FIELD01-FN01-FN08-SAFARI-INTAKE.json
 * Run:  node automation/r548/scripts/step01-safari-intake.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '../../..');
const labEvidence = path.resolve(
  pkg,
  '../syncnode-device-trust-verification-lab/evidence/p0-remediation',
);
const labStatus = path.resolve(
  pkg,
  '../syncnode-device-trust-verification-lab/STATUS.json',
);
const evidenceFile = path.join(labEvidence, 'FIELD01-FN01-FN08-EVIDENCE.json');
const runbookFile = path.join(labEvidence, 'FIELD01-FN01-FN08-SAFARI-NEGATIVE-RUNBOOK.json');
const intakeFile = path.join(labEvidence, 'FIELD01-FN01-FN08-SAFARI-INTAKE.json');
const field01File = path.join(labEvidence, 'FIELD01-SAFARI-ACCEPTANCE.json');

const FN_IDS = ['FN01', 'FN02', 'FN03', 'FN04', 'FN05', 'FN06', 'FN07', 'FN08'];

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj) {
  fs.writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
}

if (!fs.existsSync(intakeFile)) {
  console.error(JSON.stringify({ ok: false, error: 'missing_intake', intakeFile }, null, 2));
  process.exit(2);
}
if (!fs.existsSync(evidenceFile)) {
  console.error(JSON.stringify({ ok: false, error: 'missing_evidence', evidenceFile }, null, 2));
  process.exit(2);
}

const intake = readJson(intakeFile);
const evidence = readJson(evidenceFile);
const generatedAt = new Date().toISOString();

let filled = 0;
let passCount = 0;
let failCount = 0;
let pendingCount = 0;

for (const id of FN_IDS) {
  const src = intake.scenarios?.[id] || {};
  const dst = evidence.scenarios?.[id];
  if (!dst) continue;

  const observed = src.safariObserved;
  const artifact = typeof src.safariArtifact === 'string' ? src.safariArtifact : '';
  const safariPass = src.safariPass;

  dst.safariObserved = observed === undefined ? null : observed;
  dst.safariArtifact = artifact;
  dst.safariPass = safariPass === undefined ? null : safariPass;
  if (src.notes) dst.safariNotes = src.notes;

  if (observed != null && String(observed).trim() !== '') {
    filled += 1;
    if (safariPass === true) passCount += 1;
    else if (safariPass === false) failCount += 1;
    else pendingCount += 1;
  } else {
    pendingCount += 1;
  }
}

const safariComplete = filled === 8;
const safariAllPass = safariComplete && passCount === 8 && failCount === 0;

evidence.STEP01 = safariComplete
  ? safariAllPass
    ? 'SAFARI_8/8_OBSERVED_PENDING_FORMAL'
    : 'SAFARI_FILLED_NOT_ALL_PASS'
  : 'HOST_COMPLETE_SAFARI_PENDING';
evidence.STEP01_HOST_EVIDENCE = evidence.STEP01_HOST_EVIDENCE || 'REPORTED_COMPLETE_8/8';
evidence.STEP01_SAFARI_EVIDENCE = `${filled}/8_FILLED`;
evidence.STEP01_DO_NOT_RERUN_HOST_SIM = true;
evidence.safariIntakeMergedAt = generatedAt;
evidence.safariOperator = intake.operator || '';
evidence.safariDevice = intake.device || {};
evidence.safariObservedAt = intake.observedAt || '';
evidence.safariUrlOpened = intake.urlOpened || '';
evidence.safariPwaRevConfirmed = intake.pwaRevConfirmed;
evidence.execution = evidence.execution || {};
evidence.execution.safariField = {
  surface: 'SAFARI_FIELD',
  status: safariComplete ? (safariAllPass ? 'OBSERVED_8/8' : 'FILLED_WITH_FAILURES') : `PENDING_${filled}/8`,
  coverage: `${filled}/8`,
  passCount,
  failCount,
  note: safariAllPass
    ? 'Safari 8/8 observed — FIELD01 still requires formal acceptance checklist; gates stay false until independent review'
    : 'Fill remaining safariObserved in SAFARI-INTAKE.json then re-run this merge only',
};

evidence.gates = {
  ...(evidence.gates || {}),
  P01_NEGATIVE_FIELD: safariAllPass ? 'OBSERVED_PENDING_FORMAL' : 'PENDING',
  P01_FIELD_VALIDATED: false,
  R05_FAIL_CLOSED_VERIFIED: false,
  FIELD01: 'PENDING',
  DEVICE_TRUST_VERIFIED: false,
  DEVICE_APPROVAL_ISSUED: false,
  REAL_WALLET_V3_IMPORT_ALLOWED: false,
  PRODUCTION_E2E_SUCCESS: false,
  RELEASE_STATUS: 'PENDING_VALIDATION',
};
evidence.scorekeeping = {
  doNotPromoteHostSimToFieldPass: true,
  doNotSumIntoCompositePassRate: true,
  doNotAutoFlipProductionGates: true,
};

writeJson(evidenceFile, evidence);

if (fs.existsSync(runbookFile)) {
  const runbook = readJson(runbookFile);
  runbook.updatedAt = generatedAt;
  runbook.STEP01_HOST_EVIDENCE = 'REPORTED_COMPLETE_8/8';
  runbook.STEP01_SAFARI_EVIDENCE = `${filled}/8_FILLED`;
  runbook.STEP01_SAFARI_FIELD = safariComplete
    ? safariAllPass
      ? 'OBSERVED_8/8_PENDING_FORMAL'
      : 'FILLED_NOT_ALL_PASS'
    : `PENDING_${filled}/8`;
  runbook.STEP01_DO_NOT_RERUN_HOST_SIM = true;
  for (const id of FN_IDS) {
    if (!runbook.scenarios?.[id]) continue;
    const row = evidence.scenarios[id];
    runbook.scenarios[id].observed = row.safariObserved;
    runbook.scenarios[id].artifact = row.safariArtifact || '';
    runbook.scenarios[id].note = row.safariPass === true
      ? 'Safari observed PASS (formal FIELD01 still PENDING)'
      : row.safariObserved != null
        ? 'Safari observed — score via safariPass / formal checklist'
        : 'safari observed remains null until FIELD';
  }
  writeJson(runbookFile, runbook);
}

if (fs.existsSync(field01File)) {
  const field01 = readJson(field01File);
  field01.STEP01 = safariComplete
    ? 'STEP01_B_SAFARI_FILLED_FORMAL_PENDING'
    : 'STEP01_B_SAFARI_PENDING';
  field01.STEP01_HOST_EVIDENCE = 'REPORTED_COMPLETE_8/8';
  field01.STEP01_SAFARI_EVIDENCE = `${filled}/8_FILLED`;
  field01.P01_NEGATIVE_FIELD = safariAllPass ? 'OBSERVED_PENDING_FORMAL' : 'PENDING';
  field01.P01_FIELD_VALIDATED = false;
  field01.R05_FAIL_CLOSED_VERIFIED = false;
  field01.status = 'FIELD_PENDING';
  if (intake.operator) field01.operator = intake.operator;
  if (intake.device) field01.device = { ...field01.device, ...intake.device };
  if (intake.urlOpened) field01.urlOpened = intake.urlOpened;
  writeJson(field01File, field01);
}

if (fs.existsSync(labStatus)) {
  const status = readJson(labStatus);
  status.updatedAt = generatedAt;
  status.STEP01 = safariComplete
    ? safariAllPass
      ? 'SAFARI_8/8_OBSERVED_FORMAL_PENDING'
      : 'SAFARI_FILLED_NOT_ALL_PASS'
    : 'HOST_COMPLETE_SAFARI_PENDING';
  status.STEP01_HOST_EVIDENCE = 'REPORTED_COMPLETE_8/8';
  status.STEP01_SAFARI_EVIDENCE = `${filled}/8_FILLED`;
  status.STEP01_FN_SAFARI_FIELD = `${filled}/8`;
  status.FN_SAFARI_FIELD = `${filled}/8 ${safariAllPass ? 'OBSERVED' : 'PENDING'}`;
  status.FIELD01 = 'PENDING';
  status.P01_NEGATIVE_FIELD = safariAllPass ? 'OBSERVED_PENDING_FORMAL' : 'PENDING';
  status.P01_FIELD_VALIDATED = false;
  status.R05_FAIL_CLOSED_VERIFIED = false;
  status.DEVICE_TRUST_VERIFIED = false;
  status.DEVICE_APPROVAL_ISSUED = false;
  status.PRODUCTION_E2E_SUCCESS = false;
  status.BROADCAST_ENABLED = false;
  status.REAL_WALLET_KEY_IMPORT = false;
  status.NEXT_FIELD_JUDGMENT = safariAllPass
    ? 'Safari 8/8 observed — run FIELD01 formal checklist; do not flip production gates yet'
    : `STEP01-B: fill SAFARI-INTAKE (${filled}/8) then merge; host 8/8 ≠ FIELD01 PASS`;
  status.CURRENT_COMPONENT = safariAllPass
    ? 'STEP01_B_FORMAL_FIELD01_CHECKLIST'
    : 'STEP01_B_SAFARI_FN01_FN08';
  writeJson(labStatus, status);
}

console.log(JSON.stringify({
  ok: true,
  filled: `${filled}/8`,
  passCount,
  failCount,
  safariComplete,
  safariAllPass,
  FIELD01: 'PENDING',
  DEVICE_TRUST_VERIFIED: false,
  PRODUCTION_E2E_SUCCESS: false,
  evidenceFile,
  intakeFile,
  note: 'Host sim not re-run. Production gates unchanged.',
}, null, 2));

process.exit(0);
