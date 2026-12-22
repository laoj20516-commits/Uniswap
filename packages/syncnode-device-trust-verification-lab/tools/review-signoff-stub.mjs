/**
 * Create empty Independent Sign-Off templates (all PENDING).
 * Does not grant PASS; does not flip formal gates.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'review', 'INDEPENDENT');
fs.mkdirSync(outDir, {recursive: true});

const now = new Date().toISOString();
const ids = [
  ['IR01', 'ZIP integrity'],
  ['IR02', 'Upstream authenticity'],
  ['IR03', 'Junction independence'],
  ['IR04', 'Version consistency'],
  ['IR05', 'Supply chain / vulns'],
  ['IR06', 'Independent build'],
  ['IR07', 'Automation regression'],
  ['IR08', 'Formal TLC'],
  ['IR09', 'OPA policy'],
  ['IR10', 'DT01—DT12'],
  ['IR11', 'INV01—INV10'],
  ['IR12', 'Four-team'],
  ['IR13', 'Cross-platform'],
  ['IR14', 'Frontend'],
  ['IR15', 'D01—D20'],
  ['IR16', 'Release gate'],
];

const candidateSha = fs.existsSync(path.join(root, 'STATUS.json'))
  ? JSON.parse(fs.readFileSync(path.join(root, 'STATUS.json'), 'utf8')).REVIEW_CANDIDATE_SHA256
  : null;

for (const [id, name] of ids) {
  const body = {
    id,
    name,
    role: 'INDEPENDENT_REVIEWER',
    status: 'PENDING',
    reviewer: null,
    reviewedAt: null,
    evidenceRefs: [],
    conclusion: null,
    formalPass: false,
    notes: 'Fill only after independent verification. Do not copy Lab REPORTED_* as PASS.',
    templateGeneratedAt: now,
  };
  fs.writeFileSync(path.join(outDir, `${id}-VERIFY.json`), `${JSON.stringify(body, null, 2)}\n`);
}

const signOff = {
  id: 'SIGN-OFF',
  project: 'SyncNode-Device-Trust-Verification-Lab',
  version: '1.0',
  candidateZip: 'SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate.zip',
  candidateSha256Expected: candidateSha,
  IR_INDEPENDENT_VERIFIED: '0/16',
  UPSTREAM_VERIFIED: '0/14',
  FINAL_RELEASE: 'BLOCKED',
  DEVICE_TRUST_VERIFIED: false,
  reviewer: null,
  signedAt: null,
  decision: 'PENDING',
  mayPublishFinalZip: false,
  templateGeneratedAt: now,
};
fs.writeFileSync(path.join(outDir, 'SIGN-OFF.json'), `${JSON.stringify(signOff, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      outDir: 'review/INDEPENDENT/',
      templates: 16,
      signOff: 'review/INDEPENDENT/SIGN-OFF.json',
      IR_INDEPENDENT_VERIFIED: '0/16',
      formalPassAdded: false,
    },
    null,
    2,
  ),
);
