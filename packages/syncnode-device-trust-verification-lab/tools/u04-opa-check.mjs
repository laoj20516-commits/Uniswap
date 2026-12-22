/**
 * U04 — run `opa test` + sample eval DENY/ALLOW with pinned Windows binary.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(root, 'upstream', 'opa-bin', 'opa.exe');
const policies = path.join(root, 'policies');
const evidenceDir = path.join(root, 'evidence', 'u04-opa');

fs.mkdirSync(evidenceDir, {recursive: true});

function runOpa(args) {
  return spawnSync(exe, args, {encoding: 'utf8', cwd: root, maxBuffer: 10 * 1024 * 1024});
}

if (!fs.existsSync(exe)) {
  const report = {
    id: 'U04',
    OPA: 'BLOCKED_MISSING_BINARY',
    detail: 'Run npm run u04:acquire first',
    UPSTREAM_VERIFIED: false,
  };
  fs.writeFileSync(path.join(evidenceDir, 'U04-OPA-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.error(JSON.stringify(report, null, 2));
  process.exitCode = 1;
  process.exit();
}

const version = runOpa(['version']);
const test = runOpa(['test', policies, '-v']);
fs.writeFileSync(path.join(evidenceDir, 'U04-OPA-TEST.log'), `${test.stdout || ''}\n${test.stderr || ''}`);

const allowInput = {
  DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
  DEVICE_TRUST_VERIFIED: true,
  trustSummary: true,
  contradictions: [],
  device_identity_verified: true,
  credential_valid: true,
  credential_revoked: false,
  credential_expired: false,
  acting_account: 'A',
  owner_account: 'A',
  key_integrity_ok: true,
  device_approval: true,
  owner_authorization: true,
  evidence_present: true,
  lab_only: true,
};
const denyInput = {...allowInput, device_approval: false};

const allowPath = path.join(evidenceDir, '_allow.json');
const denyPath = path.join(evidenceDir, '_deny.json');
fs.writeFileSync(allowPath, JSON.stringify(allowInput));
fs.writeFileSync(denyPath, JSON.stringify(denyInput));

const evalAllow = runOpa([
  'eval',
  '-i',
  allowPath,
  '-d',
  path.join(policies, 'device_trust.rego'),
  'data.syncnode.device_trust.authz.allow',
  '--format',
  'raw',
]);
const evalDeny = runOpa([
  'eval',
  '-i',
  denyPath,
  '-d',
  path.join(policies, 'device_trust.rego'),
  'data.syncnode.device_trust.authz.allow',
  '--format',
  'raw',
]);

const testOut = `${test.stdout || ''}${test.stderr || ''}`;
const summary = testOut.match(/PASS:\s*(\d+)\s*\/\s*(\d+)/);
const passCount = summary ? Number(summary[1]) : 0;
const totalCount = summary ? Number(summary[2]) : 0;
const failCount = totalCount > 0 ? totalCount - passCount : 0;
const allowOut = (evalAllow.stdout || '').trim();
const denyOut = (evalDeny.stdout || '').trim();
const testOk = test.status === 0 && passCount >= 10 && passCount === totalCount && failCount === 0;
const evalOk = allowOut === 'true' && denyOut === 'false';

const report = {
  id: 'U04',
  name: 'OPA',
  binary: 'upstream/opa-bin/opa.exe',
  versionStdout: (version.stdout || '').trim().slice(0, 500),
  opaTest: {
    exitCode: test.status,
    pass: passCount,
    fail: failCount,
    ok: testOk,
    log: 'evidence/u04-opa/U04-OPA-TEST.log',
  },
  opaEval: {
    allow: allowOut,
    denyMissingDeviceApproval: denyOut,
    ok: evalOk,
  },
  OPA: testOk && evalOk ? 'REPORTED_PASS_POLICY_TEST_AND_EVAL' : 'FAILED',
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  note: 'Policy tests are Lab-local Rego. Runtime is official Windows release binary; source tree reused from sibling Lab.',
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U04-OPA-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
try {
  fs.unlinkSync(allowPath);
  fs.unlinkSync(denyPath);
} catch {
  /* ignore */
}

console.log(JSON.stringify(report, null, 2));
if (!(testOk && evalOk)) process.exitCode = 1;
