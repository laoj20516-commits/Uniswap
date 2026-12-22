/**
 * U10 — run TLC on formal/DeviceTrust.tla with pinned tla2tools.jar.
 * Writes evidence/u10-tlaplus/U10-TLC-CHECK.json. Never claims UPSTREAM_VERIFIED alone.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jar = path.join(root, 'upstream', 'tlc', 'tla2tools.jar');
const formalDir = path.join(root, 'formal');
const evidenceDir = path.join(root, 'evidence', 'u10-tlaplus');
const outLog = path.join(evidenceDir, 'U10-TLC-CHECK.log');

fs.mkdirSync(evidenceDir, {recursive: true});

if (!fs.existsSync(jar)) {
  const report = {
    id: 'U10',
    TLC: 'BLOCKED_MISSING_JAR',
    detail: 'Run npm run u10:acquire first',
    UPSTREAM_VERIFIED: false,
    formalPassAdded: false,
  };
  fs.writeFileSync(path.join(evidenceDir, 'U10-TLC-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
  process.exit();
}

const r = spawnSync(
  'java',
  [
    '-XX:+UseParallelGC',
    '-jar',
    jar,
    '-config',
    'DeviceTrust.cfg',
    '-workers',
    'auto',
    '-cleanup',
    'DeviceTrust.tla',
  ],
  {cwd: formalDir, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024},
);

const stdout = `${r.stdout || ''}${r.stderr || ''}`;
fs.writeFileSync(outLog, stdout);

const modelSuccess = /Model checking completed\. No error has been found\./.test(stdout);
const states = (stdout.match(/(\d+) states generated/) || [])[1] || null;
const distinct = (stdout.match(/(\d+) distinct states found/) || [])[1] || null;
const invFail = /Invariant .+ is violated/.test(stdout);

const report = {
  id: 'U10',
  name: 'TLA+',
  module: 'formal/DeviceTrust.tla',
  config: 'formal/DeviceTrust.cfg',
  jar: 'upstream/tlc/tla2tools.jar',
  exitCode: r.status,
  TLC: modelSuccess ? 'REPORTED_PASS_NO_ERROR' : invFail ? 'INVARIANT_VIOLATED' : 'FAILED_OR_INCONCLUSIVE',
  statesGenerated: states ? Number(states) : null,
  distinctStates: distinct ? Number(distinct) : null,
  invariants: [
    'INV01_StatusFormalSplit',
    'INV02_NoCrossAccountShare',
    'INV03_DeviceApprovalRequired',
    'INV04_InvalidCredentialReject',
    'INV05_AccountBound',
    'INV06_NoImplicitEscalate',
    'INV07_RevokedUnusable',
    'INV08_AbnormalExitNoExtra',
    'INV09_LabNotProduction',
    'INV10_EvidenceRequired',
  ],
  log: 'evidence/u10-tlaplus/U10-TLC-CHECK.log',
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  note: modelSuccess
    ? 'TLC found no invariant violation on Lab DeviceTrust model. Not a claim of UPSTREAM_VERIFIED or R5.59.1 FIELD PASS.'
    : 'TLC did not report clean success — inspect U10-TLC-CHECK.log',
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U10-TLC-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!modelSuccess) process.exitCode = 1;
