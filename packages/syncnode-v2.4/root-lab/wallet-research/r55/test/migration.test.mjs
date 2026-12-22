import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WALLET_A,
  assessGeneratedV3,
  custodyGap,
  generatedV3Json,
  rejectNonV3,
  runMigrationValidation,
  v3PasswordRejected,
  vaultInitializationGate,
  verifyDeviceApprovalJoint,
  verifyServerIndependentSigner,
} from '../src/migration.mjs';

const password = 'r55-format-probe-password';

test('should decrypt a generated V3 keystore without treating it as wallet A', async () => {
  const probe = await assessGeneratedV3(password);
  assert.equal(probe.recognizedV3, true);
  assert.equal(probe.decrypted, true);
  assert.equal(probe.helperAgrees, true);
  assert.equal(probe.matchesWalletA, false);
  assert.notEqual(probe.derivedAddress, WALLET_A);
});

test('should reject a wrong V3 password', async () => {
  const json = await generatedV3Json(password);
  assert.equal(v3PasswordRejected(json, 'wrong-password'), true);
});

test('should reject a non-V3 record before treating it as an authorized backup', () => {
  assert.equal(rejectNonV3('{"format":"syncnode-r53-test-wallet-v1"}'), true);
  assert.equal(rejectNonV3('not-json'), true);
});

test('should pause when no authorized backup is configured', () => {
  const gap = custodyGap();
  assert.equal(gap.problem, 'KEY_SOURCE_NOT_CONFIGURED');
  assert.equal(gap.supported, false);
  assert.equal(gap.backupConfigured, false);
});

test('should leave Owner KeyVault uninitialized without an authorized backup', () => {
  const vault = vaultInitializationGate();
  assert.equal(vault.initialized, false);
  assert.equal(vault.configured, false);
  assert.equal(vault.explicitMigrationRequired, true);
  assert.equal(vault.keySourceProblem, 'KEY_SOURCE_NOT_CONFIGURED');
});

test('should recover the server independent signer address and keep it distinct from wallet A', async () => {
  const signer = await verifyServerIndependentSigner();
  assert.equal(signer.serverModule, true);
  assert.equal(signer.digestRecovered, true);
  assert.equal(signer.matchesWalletA, false);
  assert.notEqual(signer.signerAddress, WALLET_A);
});

test('should bind DeviceApproval to the existing 12 workflow states', async () => {
  const joint = await verifyDeviceApprovalJoint();
  assert.equal(joint.domain, 'SyncNode.V25.DeviceApproval');
  assert.equal(joint.planBound, true);
  assert.equal(joint.foreignOwnerRejected, true);
  assert.equal(joint.workflowStateCount, 12);
  assert.equal(joint.statesUnchanged, true);
});

test('should keep wallet A unverified and leave Nile unbroadcast', async () => {
  const report = await runMigrationValidation(password);
  assert.equal(report.addressVerified, false);
  assert.equal(report.realWalletRecovered, false);
  assert.equal(report.nileBroadcast, false);
  assert.equal(report.nileReceipt, null);
  assert.equal(report.externalWalletRead, false);
  assert.equal(report.rootTreatedAsKeyExport, false);
  assert.equal(report.formatProbe.matchesWalletA, false);
  assert.equal(report.ownerKeyVault.initialized, false);
  const text = JSON.stringify(report);
  assert.equal(text.includes('privateKey'), false);
  assert.equal(text.includes(password), false);
  assert.equal(text.includes('ciphertext'), false);
});
