import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import {
  createTestWallet,
  decryptTestWallet,
  issueDeviceApproval,
  publicIdentityOf,
  runAuthorizedRecovery,
  verifyDeviceApproval,
} from '../src/lab.mjs';

const password = 'correct-test-password';

function approvalFor(now, ttlMs = 60_000) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return issueDeviceApproval({ privateKey, deviceId: 'device-1', taskId: 'task-1', ttlMs, now });
}

test('should decrypt the self-built test wallet when the password is correct', () => {
  const record = createTestWallet(password);
  const pkcs8 = decryptTestWallet(record, password);
  assert.equal(publicIdentityOf(pkcs8), record.publicIdentity);
  pkcs8.fill(0);
});

test('should reject a wrong test password', () => {
  const record = createTestWallet(password);
  assert.throws(() => decryptTestWallet(record, 'wrong-password'), { code: 'DECRYPT_FAILED' });
});

test('should detect a modified ciphertext', () => {
  const record = createTestWallet(password);
  const bytes = Buffer.from(record.ciphertext, 'base64');
  bytes[bytes.length - 1] ^= 0x01;
  const tampered = { ...record, ciphertext: bytes.toString('base64') };
  assert.throws(() => decryptTestWallet(tampered, password), { code: 'DECRYPT_FAILED' });
});

test('should reject an unrecognized wallet format before decryption', () => {
  const record = createTestWallet(password);
  assert.throws(() => decryptTestWallet({ ...record, format: 'other-wallet-db' }, password), { code: 'FORMAT_UNKNOWN' });
});

test('should verify one P-256 DeviceApproval for the test task', () => {
  const now = 1_700_000_000_000;
  const approval = approvalFor(now);
  const payload = verifyDeviceApproval(approval, { now, nonces: new Set() });
  assert.equal(payload.taskId, 'task-1');
  const broken = { ...approval, signature: Buffer.from('00', 'hex').toString('base64') };
  assert.throws(() => verifyDeviceApproval(broken, { now, nonces: new Set() }), { code: 'APPROVAL' });
});

test('should reject a replayed DeviceApproval nonce', () => {
  const now = 1_700_000_000_000;
  const approval = approvalFor(now);
  const nonces = new Set();
  verifyDeviceApproval(approval, { now, nonces });
  assert.throws(() => verifyDeviceApproval(approval, { now, nonces }), { code: 'APPROVAL_REPLAY' });
});

test('should reject an expired DeviceApproval', () => {
  const now = 1_700_000_000_000;
  const approval = approvalFor(now - 120_000, 60_000);
  assert.throws(() => verifyDeviceApproval(approval, { now, nonces: new Set() }), { code: 'APPROVAL_EXPIRED' });
});

test('should reject a test record whose TRON address does not match the key', () => {
  const record = createTestWallet(password);
  record.tronAddress = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
  assert.throws(
    () => runAuthorizedRecovery({
      record,
      password,
      approval: approvalFor(1_700_000_000_000),
      now: 1_700_000_000_000,
      nonces: new Set(),
    }),
    { code: 'ADDRESS_MISMATCH' },
  );
});

test('should sign with the recovered test key and leave real wallet A unverified', () => {
  const now = 1_700_000_000_000;
  const record = createTestWallet(password);
  const report = runAuthorizedRecovery({
    record,
    password,
    approval: approvalFor(now),
    now,
    nonces: new Set(),
  });
  assert.equal(report.decrypted, true);
  assert.equal(report.testIdentityVerified, true);
  assert.equal(report.testAddressVerified, true);
  assert.equal(report.testAddress, record.tronAddress);
  assert.equal(report.testAddressHex41, record.tronHex41);
  assert.equal(report.signatureVerified, true);
  assert.equal(report.signatureAddress, record.tronAddress);
  assert.equal(report.ownerKeyVaultCompatible, true);
  assert.equal(report.independentSignerVerified, true);
  assert.equal(report.addressEvidence.scope, 'SELF_BUILT_TEST_WALLET');
  assert.equal(report.addressEvidence.verified, true);
  assert.equal(report.addressEvidence.realWalletA, false);
  assert.equal(report.addressVerified, false);
  assert.equal(report.realWalletRecovered, false);
  assert.equal(report.nileBroadcast, false);
  assert.equal(report.externalWalletRead, false);
  const text = JSON.stringify(report);
  assert.equal(text.includes('privateKey'), false);
  assert.equal(text.includes(password), false);
});
