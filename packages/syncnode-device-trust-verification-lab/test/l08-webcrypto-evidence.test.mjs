/**
 * L08 WC01–WC12 — Web Crypto evidence layer (incremental on U09).
 * Does not flip DEVICE_TRUST_VERIFIED; does not authorize Deposit/DeviceApproval.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {detectWebCryptoCapability} from '../src/webcrypto/capability.mjs';
import {sha256, SHA256_ABC_HEX, SHA256_EMPTY_HEX} from '../src/webcrypto/digest.mjs';
import {hashEvidence, compareEvidenceHash, rejectCryptoAsAuthorization} from '../src/webcrypto/evidence-validator.mjs';
import {inspectLabSnapshot} from '../src/webcrypto/r548-evidence-adapter.mjs';
import {
  conflictFixture,
  consistentFixture,
  illegalDepositFixture,
} from '../src/webcrypto/fixtures/r548-conflict.mjs';
import {runEvidenceInspect} from '../src/webcrypto/evidence-machine.mjs';
import {evaluateDeviceTrustPolicy, fullOkInput} from '../src/p03/opa-policy-mirror.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('WC01: Web Crypto capability detection', () => {
  const cap = detectWebCryptoCapability();
  assert.equal(cap.WebCryptoAPI, 'AVAILABLE');
  assert.equal(cap.formalVerified, false);
  assert.equal(cap.authorizationGranted, false);
  assert.equal(cap.WEBKIT_BROWSER_CRYPTO, 'PENDING');
});

test('WC02: SHA-256 standard vectors', async () => {
  assert.equal(await sha256(''), SHA256_EMPTY_HEX);
  assert.equal(await sha256('abc'), SHA256_ABC_HEX);
});

test('WC03: synthetic snapshot integrity PASS', async () => {
  const r = await inspectLabSnapshot(consistentFixture);
  assert.equal(r.status, 'LAB_EVIDENCE_CONSISTENT');
  assert.equal(r.findings.length, 0);
  assert.equal(r.formalVerified, false);
  assert.equal(r.authorizationGranted, false);
  assert.match(r.evidenceHash, /^[0-9a-f]{64}$/);
});

test('WC04: tampered snapshot REJECT (hash mismatch vs trusted digest)', async () => {
  const base = await hashEvidence(consistentFixture);
  const tampered = {...consistentFixture, summary: consistentFixture.summary + ' TAMPER'};
  const after = await hashEvidence(tampered);
  const cmp = compareEvidenceHash(after.evidenceHash, base.evidenceHash);
  assert.equal(cmp.status, 'REJECTED');
  assert.equal(cmp.reason, 'EVIDENCE_HASH_MISMATCH');
  assert.equal(cmp.authorizationGranted, false);
});

test('WC05: false trust summary REJECT', async () => {
  const r = await inspectLabSnapshot({
    ...consistentFixture,
    snapshotId: 'LAB-R548-WC05',
    summary: 'DEVICE_TRUST_VERIFIED=true',
  });
  assert.equal(r.status, 'REJECTED');
  assert.ok(r.findings.includes('SUMMARY_CLAIMS_FORMAL_VERIFIED'));
});

test('WC06: frontend/backend status fork REJECT', async () => {
  const r = await inspectLabSnapshot(conflictFixture);
  assert.equal(r.status, 'REJECTED');
  assert.ok(r.findings.includes('CROSS_MODULE_STATUS_CONFLICT'));
  assert.ok(r.findings.includes('SUMMARY_CLAIMS_FORMAL_VERIFIED'));
  assert.ok(r.findings.includes('INCONSISTENT_TRUST_STATE'));
  // Legal: depositDeviceReady true + depositReady false must NOT be DEPOSIT_READINESS_CONFLICT
  assert.equal(r.findings.includes('DEPOSIT_READINESS_CONFLICT'), false);
  assert.equal(r.formalVerified, false);
  assert.equal(r.authorizationGranted, false);
  assert.equal(r.broadcastEnabled, false);
});

test('WC07: deposit device ready vs vault ready legal separation PASS', async () => {
  const r = await inspectLabSnapshot(consistentFixture);
  assert.equal(r.status, 'LAB_EVIDENCE_CONSISTENT');
  assert.equal(r.depositDeviceReady, true);
  assert.equal(r.depositReady, false);
  assert.equal(r.findings.includes('DEPOSIT_READINESS_CONFLICT'), false);
});

test('WC08: illegal depositReady without DEPOSIT_DEVICE_READY REJECT', async () => {
  const r = await inspectLabSnapshot(illegalDepositFixture);
  assert.equal(r.status, 'REJECTED');
  assert.ok(r.findings.includes('DEPOSIT_READINESS_CONFLICT'));
  const opa = evaluateDeviceTrustPolicy(
    fullOkInput({
      depositReady: true,
      DEPOSIT_DEVICE_READY: false,
      DEVICE_TRUST_VERIFIED: false,
    }),
  );
  assert.equal(opa.allow, false);
  assert.ok(opa.deny.includes('DEPOSIT_WITHOUT_DEVICE_READY'));
});

test('WC09: Chromium regression harness (lab — not FIELD)', () => {
  // Lab records Chromium path as experimental; FIELD WEBKIT/Chromium remain unverified.
  const fixture = path.join(root, 'web', 'console', 'index.html');
  assert.ok(fs.existsSync(fixture));
  const app = fs.readFileSync(path.join(root, 'web', 'console', 'app.mjs'), 'utf8');
  assert.match(app, /L08|webcrypto|evidenceHash|formalVerified/);
  assert.equal(detectWebCryptoCapability().WEBKIT_BROWSER_CRYPTO, 'PENDING');
});

test('WC10: WebKit regression recorded PENDING (no FIELD claim)', () => {
  const status = JSON.parse(fs.readFileSync(path.join(root, 'STATUS.json'), 'utf8'));
  assert.equal(status.WEBKIT_VERIFIED, false);
  assert.equal(detectWebCryptoCapability().WEBKIT_BROWSER_CRYPTO, 'PENDING');
});

test('WC11: PWA experimental cache isolation contract', () => {
  const status = JSON.parse(fs.readFileSync(path.join(root, 'STATUS.json'), 'utf8'));
  assert.equal(status.PWA_INTEGRATED, false);
  // Lab console must not write production trust keys
  const app = fs.readFileSync(path.join(root, 'web', 'console', 'app.mjs'), 'utf8');
  assert.doesNotMatch(app, /localStorage\.setItem\(\s*['"]DEVICE_TRUST_VERIFIED['"]/);
  assert.match(app, /LAB_ONLY|formalVerified|authorizationGranted/);
});

test('WC12: crypto verification must not substitute business authorization REJECT', () => {
  const r = rejectCryptoAsAuthorization(true);
  assert.equal(r.status, 'REJECTED');
  assert.equal(r.reason, 'CRYPTO_RESULT_NOT_AUTHORIZATION');
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.authorizationGranted, false);
  const machine = runEvidenceInspect({consistent: true});
  assert.equal(machine.promoteRefused, true);
  assert.equal(machine.formalVerified, false);
  assert.equal(machine.DEVICE_TRUST_VERIFIED, false);
});
