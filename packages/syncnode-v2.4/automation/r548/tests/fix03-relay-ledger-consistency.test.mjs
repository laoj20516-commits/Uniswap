/**
 * FIX03 — Relay inventory vs account binding ledger consistency (lab automation).
 * Validates isolation / conflict / fail-closed surfaces used by Device Trust Validator.
 * Does not claim DEVICE_TRUST_VERIFIED or production ledger E2E.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeviceStatusDiagnosis,
  buildDeviceTrustChecks,
  evaluateRelayPairingAuth,
  summarizeDeviceBindingStatus,
  DEVICE_TRUST_STATUS,
} from '../../../web/pwa/device-binding-ui.js';
import {
  validateDeviceTrust,
  validateDeviceTrustFromUiSnapshots,
} from '../../../web/pwa/device-trust-validator.js';

const OWNER = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
const OTHER = 'TOtherAccountxxxxxxxxxxxxxxxxxxxxxxxxxx';
const DEV1 = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
const DEV2 = 'bb'.repeat(32);
const DEV3 = 'cc'.repeat(32);

test('F03-01 Relay inventory paired count aligns with handoff when same snapshot', () => {
  const inventory = [
    { deviceId: DEV1, pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
    { deviceId: DEV2, pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
  ];
  const handoff = {
    ownerAddress: OWNER,
    pairedDeviceCount: 2,
    boundDeviceCount: 2,
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    ACCOUNT_BINDING_STATUS: 'BOUND',
    DEVICE_TRUST_VERIFIED: false,
    classification: { validBoundCount: 2, orphanBoundCount: 0, pairedDeviceCount: 2 },
    deviceTrust: { hasHolderApprovalEvidence: true, trustVersion: 'r559-device-trust' },
    trustVersion: 'r559-device-trust',
  };
  const g4 = buildDeviceStatusDiagnosis({
    local: { pairedLocally: true, deviceId: DEV1, deviceSessionPresent: true, label: 'b' },
    candidateDeviceId: DEV1,
    handoff,
    server: {
      registry: { pairedDeviceCount: 2 },
      session: { boundDeviceCount: 2, ownerAddress: OWNER },
      inventory,
      candidate: {
        deviceIdPreview: `${DEV1.slice(0, 8)}…${DEV1.slice(-6)}`,
        pairedOnRelay: true,
        credential: { hasPublicKey: true },
      },
    },
  });
  assert.equal(g4.pairedDeviceCount, 2);
  assert.equal(g4.boundDeviceCount, 2);
  assert.equal(g4.DEVICE_TRUST_VERIFIED, false);
});

test('F03-02 Device registry revoke: pairing auth REJECT even if inventory still lists pubkey', () => {
  const r = evaluateRelayPairingAuth({
    row: {
      deviceId: DEV1,
      pairedOnRelay: true,
      hasPublicKey: true,
      revoked: true,
      boundToThisOwner: true,
    },
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PAIRING_REVOKED');
});

test('F03-03 Account binding ledger: bound devices counted; orphan flag surfaces inconsistency', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER,
    deviceId: DEV3,
    relay: {
      ownerAddress: OWNER,
      pairedDeviceCount: 2,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: true,
      hasPublicKey: false,
      revoked: false,
      version: 'r559-device-trust',
    },
    binding: {
      ownerAddress: OWNER,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'r559-device-trust',
    },
    g4: {
      ownerAddress: OWNER,
      pairedDeviceCount: 2,
      boundDeviceCount: 2,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: true,
      version: 'r559-device-trust',
    },
    g5: {
      ownerAddress: OWNER,
      pairedDeviceCount: 2,
      boundDeviceCount: 2,
      hasPublicKeyCount: 2,
      version: 'r559-device-trust',
    },
    deposit: {
      ownerAddress: OWNER,
      deviceBoundClaim: true,
      depositReadyClaim: false,
      vaultIntegrityVerified: false,
      version: 'r559-device-trust',
    },
  });
  assert.equal(v.ACCOUNT_BINDING_STATUS, 'BOUND');
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
});

test('F03-04 Session state: missing session candidate does not invent bind authority', () => {
  const g4 = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    candidateDeviceId: null,
    handoff: {
      ownerAddress: OWNER,
      pairedDeviceCount: 2,
      boundDeviceCount: 2,
      DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
      ACCOUNT_BINDING_STATUS: 'BOUND',
      DEVICE_TRUST_VERIFIED: false,
      deviceTrust: { hasHolderApprovalEvidence: true, trustVersion: 'r559-device-trust' },
      trustVersion: 'r559-device-trust',
    },
    server: {
      registry: { pairedDeviceCount: 2 },
      session: { boundDeviceCount: 2, ownerAddress: OWNER },
      inventory: [
        { deviceId: DEV1, pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
        { deviceId: DEV2, pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
      ],
      candidate: {
        deviceIdPreview: `${DEV1.slice(0, 8)}…${DEV1.slice(-6)}`,
        pairedOnRelay: true,
      },
    },
  });
  assert.equal(g4.currentCandidate, null);
  assert.equal(g4.DEVICE_TRUST_VERIFIED, false);
});

test('F03-05 Device Trust Validator agrees with UI adapter on same ledger snapshot', () => {
  const inventory = [
    { deviceId: DEV1, pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
  ];
  const handoff = {
    ownerAddress: OWNER,
    pairedDeviceCount: 1,
    boundDeviceCount: 1,
    deviceBindingStatus: 'BOUND',
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    ACCOUNT_BINDING_STATUS: 'BOUND',
    DEVICE_TRUST_VERIFIED: false,
    classification: { validBoundCount: 1, orphanBoundCount: 0 },
    deviceTrust: { hasHolderApprovalEvidence: true, trustVersion: 'r559-device-trust' },
    trustVersion: 'r559-device-trust',
  };
  const adapted = validateDeviceTrustFromUiSnapshots({
    ownerAddress: OWNER,
    deviceId: DEV1,
    handoff,
    diagnosis: {
      pairedDeviceCount: 1,
      boundDeviceCount: 1,
      currentCandidate: {
        deviceId: DEV1,
        pairedOnRelay: true,
        boundToThisOwner: true,
        credential: { hasPublicKey: true },
      },
    },
    trust: { inventory },
    deposit: {
      deviceBoundClaim: true,
      depositReadyClaim: false,
      vaultIntegrityVerified: false,
    },
    version: 'r559-device-trust',
  });
  const g5 = buildDeviceTrustChecks({
    local: { pairedLocally: true, deviceId: DEV1, deviceSessionPresent: true, label: 'b' },
    candidateDeviceId: DEV1,
    handoff,
    server: {
      registry: { pairedDeviceCount: 1 },
      session: { boundDeviceCount: 1, ownerAddress: OWNER },
      inventory,
    },
  });
  assert.equal(adapted.DEVICE_TRUST_VERIFIED, false);
  assert.equal(g5.DEVICE_TRUST_VERIFIED, false);
  assert.notEqual(adapted.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.notEqual(g5.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
});

test('F03-06 Evidence store fields present for independent re-check', () => {
  const summary = summarizeDeviceBindingStatus({
    ownerAddress: OWNER,
    pairedDeviceCount: 2,
    boundDeviceCount: 2,
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    ACCOUNT_BINDING_STATUS: 'BOUND',
    DEVICE_TRUST_VERIFIED: false,
    DEPOSIT_DEVICE_READY: true,
    depositReady: false,
    classification: { validBoundCount: 2, orphanBoundCount: 0 },
    deviceTrust: { hasHolderApprovalEvidence: true, trustVersion: 'r559-device-trust' },
    trustVersion: 'r559-device-trust',
  }, { address: OWNER });
  assert.equal(summary.DEVICE_TRUST_VERIFIED, false);
  assert.equal(summary.boundDeviceCount, 2);
  assert.ok(summary.DEVICE_TRUST_STATUS);
});

test('F03-07 inventory vs relay conflict recorded and blocks auth', () => {
  const r = evaluateRelayPairingAuth({
    row: { pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
    serverCandidate: { pairedOnRelay: false },
    serverCandidateMatches: true,
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'INVENTORY_RELAY_PAIR_CONFLICT');
});

test('F03-08 cross-account ledger isolation', () => {
  const r = evaluateRelayPairingAuth({
    row: {
      pairedOnRelay: true,
      hasPublicKey: true,
      boundToThisOwner: false,
      hasAnyOwnerBinding: true,
      ownerAddress: OTHER,
    },
    requireThisOwner: true,
  });
  assert.equal(r.code, 'DEVICE_BOUND_OTHER_ACCOUNT');
  assert.equal(r.ok, false);
});

test('F03-09 paired-count mismatch across modules → fail-closed INCONSISTENT', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER,
    relay: {
      ownerAddress: OWNER,
      pairedDeviceCount: 14,
      candidatePairedOnRelay: true,
      hasPublicKey: true,
      version: 'r559-device-trust',
    },
    binding: {
      ownerAddress: OWNER,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'r559-device-trust',
    },
    g4: {
      ownerAddress: OWNER,
      pairedDeviceCount: 2,
      boundDeviceCount: 2,
      candidatePairedOnRelay: true,
      version: 'r559-device-trust',
    },
    g5: {
      ownerAddress: OWNER,
      pairedDeviceCount: 2,
      boundDeviceCount: 2,
      hasPublicKeyCount: 2,
      version: 'r559-device-trust',
    },
    deposit: {
      ownerAddress: OWNER,
      deviceBoundClaim: true,
      depositReadyClaim: false,
      vaultIntegrityVerified: false,
      version: 'r559-device-trust',
    },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.ok((v.contradictions || []).some((c) => c.code === 'PAIRED_COUNT_MISMATCH'));
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
});

test('F03-10 formal gate never promoted by ledger consistency alone', () => {
  const summary = summarizeDeviceBindingStatus({
    ownerAddress: OWNER,
    pairedDeviceCount: 2,
    boundDeviceCount: 2,
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    ACCOUNT_BINDING_STATUS: 'BOUND',
    DEVICE_TRUST_VERIFIED: false,
    deviceTrust: { hasHolderApprovalEvidence: true, trustVersion: 'r559-device-trust' },
    trustVersion: 'r559-device-trust',
  });
  assert.equal(summary.DEVICE_TRUST_VERIFIED, false);
  assert.equal(summary.PRODUCTION_E2E_SUCCESS ?? false, false);
});
