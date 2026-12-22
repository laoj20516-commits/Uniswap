/**
 * F03 — AT01—AT16 independent sign-off package.
 * Lists evidence paths for an independent reviewer. Does NOT mark any AT as independently verified.
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'evidence', 'at-defense');

function sha256File(p) {
  if (!fs.existsSync(p)) return null;
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function rel(p) {
  return path.relative(root, p).replace(/\\/g, '/');
}

const required = [
  path.join(outDir, 'AT01-AT16-CHECK.json'),
  path.join(outDir, 'AT06-SERVER-RESTART-CHECK.json'),
  path.join(root, 'evidence', 'p0-remediation', 'F02-G4-G5-P02-SNAPSHOT-CHECK.json'),
  path.join(root, 'evidence', 'p0-remediation', 'FIELD-TRUST-R02-ALIGN.json'),
  path.join(root, 'evidence', 'p0-remediation', 'V01-V14-FIELD-HANDOFF.json'),
  path.join(root, 'STATUS.json'),
  path.join(root, '../syncnode-v2.4/web/pwa/vendor/VUE-PIN.json'),
];

const artifacts = required.map((p) => ({
  path: rel(p),
  present: fs.existsSync(p),
  sha256: sha256File(p),
}));

let atCheck = null;
try {
  atCheck = JSON.parse(fs.readFileSync(path.join(outDir, 'AT01-AT16-CHECK.json'), 'utf8'));
} catch {
  atCheck = null;
}

const cases = (atCheck?.cases || []).map((c) => ({
  id: c.id,
  title: c.title,
  labStatus: c.status,
  independentVerified: false,
  evidenceHint:
    c.id === 'AT06'
      ? 'evidence/at-defense/AT06-SERVER-RESTART-CHECK.json'
      : c.id === 'AT01'
        ? 'evidence/p0-remediation/F02-G4-G5-P02-SNAPSHOT-CHECK.json'
        : 'evidence/at-defense/AT01-AT16-CHECK.json',
}));

const allPresent = artifacts.every((a) => a.present);
const report = {
  id: 'F03-AT-INDEPENDENT-SIGNOFF-PACK',
  generatedAt: new Date().toISOString(),
  FIELD_BASELINE: 'SyncNode R5.48 + V2.5 — FIELD VALIDATION BASELINE',
  FEATURE_EXPANSION_THIS_ROUND: false,
  AT_REPORTED_PASS: atCheck?.AT_REPORTED_PASS || null,
  AT_INDEPENDENT_VERIFIED: '0/16',
  independentCases: cases,
  artifacts,
  reviewerChecklist: [
    'Re-run npm run at:defense on a clean checkout; compare AT01-AT16-CHECK.json sha256',
    'Re-run npm run at06:restart; confirm isolated 11/11 and live owners/sha stable',
    'Re-run npm run f02:snapshot; confirm G4/G5 soft-stale ≠ INCONSISTENT and P02 validBoundCount shared',
    'Confirm DEVICE_TRUST_VERIFIED remains false in STATUS.json and all evidence files',
    'Do not accept Lab REPORTED_PASS as independent PASS',
    'Do not upload real wallet V3 / mnemonic / password',
  ],
  F03: allPresent && atCheck?.AT_INDEPENDENT_VERIFIED === '0/16' ? 'PACK_READY_0_OF_16' : 'PACK_INCOMPLETE',
  DEVICE_TRUST_VERIFIED: false,
  ACCOUNT_KEYVAULT_CONFIGURED: false,
  DEVICE_APPROVAL_REQUIRED: true,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  note: 'Package only. Independent party must sign each AT01—AT16; this tool never increments AT_INDEPENDENT_VERIFIED.',
};

fs.mkdirSync(outDir, {recursive: true});
const outPath = path.join(outDir, 'F03-AT-INDEPENDENT-SIGNOFF-PACK.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (report.F03 !== 'PACK_READY_0_OF_16') process.exitCode = 1;
