/**
 * R5.59 Device Trust Validator — independent lab (S04–S07).
 * Fail-closed; never auto-repairs trust; PRODUCTION_E2E_SUCCESS stays false.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  validateDeviceTrust,
  validateDeviceTrustFromUiSnapshots,
  DEVICE_TRUST_STATUS,
  ACCOUNT_BINDING_STATUS,
} from '../../../web/pwa/device-trust-validator.js';
import {
  buildDeviceStatusDiagnosis,
  summarizeDeviceBindingStatus,
} from '../../../web/pwa/device-binding-ui.js';

const OWNER_A = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';
const OWNER_B = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
const DEVICE_OK = 'aa'.repeat(32);

test('T01–T07: TRUST_VERIFIED status when conditions pass; formal VERIFIED stays false by default', () => {
  const base = {
    ownerAddress: OWNER_A,
    deviceId: DEVICE_OK,
    relay: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      candidatePairedOnRelay: true,
      hasPublicKey: true,
      revoked: false,
      version: 'v1',
    },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 1,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'v1',
    },
    g4: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      boundDeviceCount: 1,
      candidatePairedOnRelay: true,
      version: 'v1',
    },
    g5: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      boundDeviceCount: 1,
      hasPublicKeyCount: 1,
      version: 'v1',
    },
    deposit: {
      ownerAddress: OWNER_A,
      deviceBoundClaim: true,
      depositReadyClaim: true,
      vaultIntegrityVerified: true,
      version: 'v1',
    },
  };
  const v = validateDeviceTrust(base);
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.TRUST_VERIFIED);
  // Evidence enum ≠ formal flag — eliminates false "DEVICE_TRUST_VERIFIED=true" summaries
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
  assert.match(v.summaryZh, /DEVICE_TRUST_VERIFIED=false/);
  assert.doesNotMatch(v.summaryZh, /DEVICE_TRUST_VERIFIED=true/);
  assert.equal(v.DEPOSIT_READY, true);
  assert.equal(v.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(v.BROADCAST_ENABLED, false);
  assert.ok(v.checks.every((c) => c.pass === true));

  const formal = validateDeviceTrust({...base, formalVerified: true});
  assert.equal(formal.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.TRUST_VERIFIED);
  assert.equal(formal.DEVICE_TRUST_VERIFIED, true);
  assert.match(formal.summaryZh, /DEVICE_TRUST_VERIFIED=true/);
});

test('S05: bound-count mismatch → INCONSISTENT (K02), no auto-repair', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    relay: { ownerAddress: OWNER_A, pairedDeviceCount: 14, version: 'v1' },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: false,
      version: 'v1',
    },
    g4: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 0,
      version: 'v1',
    },
    g5: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 0,
      hasPublicKeyCount: 14,
      version: 'v1',
    },
  });
  assert.equal(v.ACCOUNT_BINDING_STATUS, ACCOUNT_BINDING_STATUS.BOUND);
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
  assert.equal(v.DEPOSIT_READY, false);
  assert.equal(v.DEVICE_APPROVAL_REQUIRED, true);
  assert.ok(v.contradictions.some((c) => c.code === 'BOUND_COUNT_MISMATCH'));
});

test('S05: orphan candidate (bound on ledger, unpaired on Relay) → INCONSISTENT (K01)', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    deviceId: DEVICE_OK,
    relay: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: true,
      hasPublicKey: false,
      version: 'v1',
    },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: false,
      version: 'v1',
    },
    g4: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 2,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: true,
      version: 'v1',
    },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.ok(v.contradictions.some((c) => c.code === 'BOUND_BUT_CANDIDATE_UNPAIRED'));
});

test('R02: stale browser candidate (unpaired, not ledger-bound) does not invent INCONSISTENT', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    deviceId: DEVICE_OK,
    relay: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: false,
      hasPublicKey: true,
      revoked: false,
      version: 'v1',
    },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'v1',
    },
    g4: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 2,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: false,
      version: 'v1',
    },
    g5: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 2,
      hasPublicKeyCount: 14,
      version: 'v1',
    },
    deposit: {
      ownerAddress: OWNER_A,
      deviceBoundClaim: true,
      depositReadyClaim: false,
      vaultIntegrityVerified: false,
      version: 'v1',
    },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.TRUST_VERIFIED);
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
  assert.equal(v.contradictions.length, 0);
  assert.ok(v.softFindings.some((c) => c.code === 'STALE_BROWSER_CANDIDATE'));
});

test('S05: Deposit ready claim without integrity → DEPOSIT_READY false (K04)', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    relay: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      candidatePairedOnRelay: true,
      hasPublicKey: true,
      revoked: false,
      version: 'v1',
    },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 1,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'v1',
    },
    g4: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      boundDeviceCount: 1,
      candidatePairedOnRelay: true,
      version: 'v1',
    },
    g5: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      boundDeviceCount: 1,
      hasPublicKeyCount: 1,
      version: 'v1',
    },
    deposit: {
      ownerAddress: OWNER_A,
      deviceBoundClaim: true,
      depositReadyClaim: true,
      vaultIntegrityVerified: false,
      version: 'v1',
    },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(v.DEPOSIT_READY, false);
  assert.ok(v.contradictions.some((c) => c.code === 'DEPOSIT_READY_WITHOUT_INTEGRITY'));
});

test('S05b: K04 integrity applies only once a vault exists (pre-InitializeOnly is not a contradiction)', () => {
  const at = (vaultConfigured) => validateDeviceTrust({
    ownerAddress: OWNER_A,
    relay: { ownerAddress: OWNER_A, pairedDeviceCount: 1, candidatePairedOnRelay: true, hasPublicKey: true, revoked: false, version: 'v1' },
    binding: { ownerAddress: OWNER_A, boundDeviceCount: 1, deviceBindingStatus: 'BOUND', hasHolderApprovalEvidence: true, version: 'v1' },
    g4: { ownerAddress: OWNER_A, pairedDeviceCount: 1, boundDeviceCount: 1, candidatePairedOnRelay: true, version: 'v1' },
    g5: { ownerAddress: OWNER_A, pairedDeviceCount: 1, boundDeviceCount: 1, hasPublicKeyCount: 1, version: 'v1' },
    deposit: {
      ownerAddress: OWNER_A, deviceBoundClaim: true, depositReadyClaim: true,
      vaultIntegrityVerified: false, vaultConfigured, version: 'v1',
    },
  });
  const k04 = (v) => v.contradictions.some((c) => c.code === 'DEPOSIT_READY_WITHOUT_INTEGRITY');

  const preInit = at(false);
  assert.equal(k04(preInit), false);
  assert.notEqual(preInit.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(preInit.DEPOSIT_READY, false);

  for (const unknownOrConfigured of [true, null, undefined]) {
    const v = at(unknownOrConfigured);
    assert.equal(k04(v), true, `vaultConfigured=${unknownOrConfigured}`);
    assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  }
});

test('S06: cross-account owner mismatch → INCONSISTENT', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    relay: { ownerAddress: OWNER_A, pairedDeviceCount: 14, version: 'v1' },
    binding: {
      ownerAddress: OWNER_B,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      version: 'v1',
    },
    g4: { ownerAddress: OWNER_A, pairedDeviceCount: 14, boundDeviceCount: 0, version: 'v1' },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.ok(v.contradictions.some((c) => c.code === 'OWNER_SCOPE_MISMATCH'));
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
});

test('S07: revoked device → REVOKED', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    deviceId: DEVICE_OK,
    relay: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 1,
      candidatePairedOnRelay: true,
      hasPublicKey: true,
      revoked: true,
      version: 'v1',
    },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 1,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'v1',
    },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.REVOKED);
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
  assert.equal(v.DEPOSIT_READY, false);
});

test('S07: snapshot version mismatch → INCONSISTENT (T07)', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    relay: { ownerAddress: OWNER_A, pairedDeviceCount: 1, version: 'relay-a' },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 0,
      deviceBindingStatus: 'DEVICE_BINDING_REQUIRED',
      version: 'binding-b',
    },
    g4: { ownerAddress: OWNER_A, pairedDeviceCount: 1, boundDeviceCount: 0, version: 'relay-a' },
  });
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.ok(v.checks.find((c) => c.id === 'T07').pass === false);
});

test('FIELD TUR-like: paired=14 bound=0 consistent → PAIRED, not TRUST_VERIFIED', () => {
  const v = validateDeviceTrust({
    ownerAddress: OWNER_A,
    relay: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      candidatePairedOnRelay: null,
      hasPublicKey: true,
      revoked: false,
      version: 'r558-run10',
    },
    binding: {
      ownerAddress: OWNER_A,
      boundDeviceCount: 0,
      deviceBindingStatus: 'DEVICE_BINDING_REQUIRED',
      hasHolderApprovalEvidence: false,
      version: 'r558-run10',
    },
    g4: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 0,
      candidatePairedOnRelay: null,
      version: 'r558-run10',
    },
    g5: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 0,
      hasPublicKeyCount: 14,
      version: 'r558-run10',
    },
    deposit: {
      ownerAddress: OWNER_A,
      deviceBoundClaim: false,
      depositReadyClaim: false,
      vaultIntegrityVerified: false,
      version: 'r558-run10',
    },
  });
  assert.equal(v.ACCOUNT_BINDING_STATUS, ACCOUNT_BINDING_STATUS.UNBOUND);
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.PAIRED);
  assert.equal(v.DEVICE_TRUST_VERIFIED, false);
  assert.equal(v.DEPOSIT_READY, false);
  assert.equal(v.contradictions.length, 0);
});

test('G4 diagnosis attaches shared DEVICE_TRUST_STATUS', () => {
  const d = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    handoff: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 0,
      depositReady: false,
    },
    server: {
      registry: { pairedDeviceCount: 14 },
      session: { boundDeviceCount: 0, ownerAddress: OWNER_A },
      distinctions: { serverPairedButNotBoundToSession: true },
      candidate: null,
    },
  });
  assert.equal(d.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.PAIRED);
  assert.equal(d.DEVICE_TRUST_VERIFIED, false);
  assert.match(d.summaryZh, /DEVICE_TRUST_STATUS=PAIRED/);
});

test('UI adapter: TZGYY BOUND=2 vs G4/G5 bound=0 → INCONSISTENT', () => {
  const v = validateDeviceTrustFromUiSnapshots({
    ownerAddress: OWNER_A,
    handoff: {
      ownerAddress: OWNER_A,
      pairedDeviceCount: 14,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      depositReady: true,
      vaultIntegrityVerified: false,
    },
    diagnosis: {
      pairedDeviceCount: 14,
      boundDeviceCount: 0,
      currentCandidate: null,
    },
    trust: {
      inventory: Array.from({ length: 14 }, (_, i) => ({
        deviceId: `${i.toString(16).padStart(2, '0')}`.repeat(32).slice(0, 64),
        boundToThisOwner: false,
        hasPublicKey: true,
      })),
    },
    deposit: {
      deviceBoundClaim: true,
      depositReadyClaim: true,
      vaultIntegrityVerified: false,
    },
    version: 'lab-inconsistent',
  });
  assert.equal(v.ACCOUNT_BINDING_STATUS, ACCOUNT_BINDING_STATUS.BOUND);
  assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(v.DEPOSIT_READY, false);
});

test('summarizeDeviceBindingStatus marks INCONSISTENT when extras disagree on bound count', () => {
  const s = summarizeDeviceBindingStatus({
    turn: 'PHONE_APPROVE',
    boundDeviceCount: 2,
    deviceBindingStatus: 'BOUND',
    pairedDeviceCount: 14,
    depositReady: true,
    vaultIntegrityVerified: false,
  }, {
    address: OWNER_A,
    deviceTrust: validateDeviceTrust({
      ownerAddress: OWNER_A,
      binding: {
        ownerAddress: OWNER_A,
        boundDeviceCount: 2,
        deviceBindingStatus: 'BOUND',
        version: 'v1',
      },
      g4: { ownerAddress: OWNER_A, pairedDeviceCount: 14, boundDeviceCount: 0, version: 'v1' },
      g5: { ownerAddress: OWNER_A, pairedDeviceCount: 14, boundDeviceCount: 0, version: 'v1' },
    }),
  });
  assert.equal(s.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(s.layers.deviceBound, false);
  assert.equal(s.depositReady, false);
});
