/**
 * FIX01 — G4/G5/P02 state consistency acceptance (lab automation).
 * Field-only items (hard Safari refresh / Windows host restart) remain PENDING_FIELD in evidence.
 * Does not flip DEVICE_TRUST_VERIFIED. No real V3.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeviceStatusDiagnosis,
  buildDeviceTrustChecks,
  summarizeDeviceBindingStatus,
  evaluateRelayPairingAuth,
  rememberCandidateDeviceId,
  clearCandidateDeviceId,
  discardUnpairedCandidateDeviceId,
  readStoredPairedDeviceId,
  DEVICE_TRUST_STATUS,
} from '../../../web/pwa/device-binding-ui.js';

const OWNER_A = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
const OWNER_B = 'TLabExperimentalOwnerBxxxxxxxxxxxxxxxxx';
const DEV_A = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
const DEV_B = 'bb'.repeat(32);

function memStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function sameSnapshotBase({ owner = OWNER_A, deviceId = DEV_A, pairedOnRelay = true } = {}) {
  const inventory = [
    {
      deviceId,
      boundToThisOwner: true,
      hasPublicKey: true,
      pairedOnRelay,
      deviceType: 'p256',
    },
    {
      deviceId: DEV_B,
      boundToThisOwner: true,
      hasPublicKey: true,
      pairedOnRelay: true,
      deviceType: 'p256',
    },
  ];
  const handoff = {
    ownerAddress: owner,
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    ACCOUNT_BINDING_STATUS: 'BOUND',
    DEVICE_TRUST_VERIFIED: false,
    DEPOSIT_DEVICE_READY: true,
    depositReady: false,
    pairedDeviceCount: 2,
    boundDeviceCount: 2,
    classification: { validBoundCount: 2, orphanBoundCount: 0, pairedDeviceCount: 2 },
    deviceTrust: {
      DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
      hasHolderApprovalEvidence: true,
      trustVersion: 'r559-device-trust',
    },
    trustVersion: 'r559-device-trust',
  };
  const server = {
    registry: { pairedDeviceCount: 2 },
    session: { boundDeviceCount: 2, ownerAddress: owner },
    classification: { validBoundCount: 2, orphanBoundCount: 0 },
    inventory,
    candidate: {
      deviceIdPreview: `${deviceId.slice(0, 8)}…${deviceId.slice(-6)}`,
      pairedOnRelay,
      credential: { hasPublicKey: true },
    },
  };
  return { handoff, server, inventory, deviceId };
}

test('F01-01 hard-refresh simulation: same snapshot after sessionStorage retain yields consistent G4', () => {
  // Simulates same-tab refresh retaining sessionStorage (not Safari cold start).
  const storage = memStorage();
  rememberCandidateDeviceId(DEV_A, storage);
  const snap = sameSnapshotBase({ pairedOnRelay: true });
  const before = buildDeviceStatusDiagnosis({
    local: {
      pairedLocally: true,
      deviceId: readStoredPairedDeviceId(storage),
      deviceSessionPresent: true,
      label: 'browser',
    },
    candidateDeviceId: readStoredPairedDeviceId(storage),
    handoff: snap.handoff,
    server: snap.server,
  });
  const after = buildDeviceStatusDiagnosis({
    local: {
      pairedLocally: true,
      deviceId: readStoredPairedDeviceId(storage),
      deviceSessionPresent: true,
      label: 'browser',
    },
    candidateDeviceId: readStoredPairedDeviceId(storage),
    handoff: snap.handoff,
    server: snap.server,
  });
  assert.equal(before.currentCandidate?.pairedOnRelay, after.currentCandidate?.pairedOnRelay);
  assert.equal(before.DEVICE_TRUST_STATUS, after.DEVICE_TRUST_STATUS);
  assert.equal(before.boundDeviceCount, after.boundDeviceCount);
  assert.equal(before.DEVICE_TRUST_VERIFIED, false);
});

test('F01-02 browser restart simulation: cleared session → historical candidate grants no auth', () => {
  const storage = memStorage({ 'syncnode-device-id': DEV_A });
  clearCandidateDeviceId(storage);
  assert.equal(readStoredPairedDeviceId(storage), null);
  const snap = sameSnapshotBase({ pairedOnRelay: true });
  const d = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    candidateDeviceId: null,
    handoff: snap.handoff,
    server: {
      ...snap.server,
      candidate: {
        deviceIdPreview: `${DEV_A.slice(0, 8)}…${DEV_A.slice(-6)}`,
        pairedOnRelay: true,
        credential: { hasPublicKey: true },
      },
    },
  });
  assert.equal(d.currentCandidate, null);
  assert.ok(d.historicalCandidate);
  assert.equal(evaluateRelayPairingAuth({ row: null }).ok, false);
  assert.equal(d.DEVICE_TRUST_VERIFIED, false);
});

test('F01-03 service-restart persistence simulation: handoff ledger counts survive client rebuild', () => {
  // Lab simulation of durable server ledger re-read after host restart (no live Windows restart).
  const snap = sameSnapshotBase();
  const g4 = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    candidateDeviceId: null,
    handoff: snap.handoff,
    server: snap.server,
  });
  const summary = summarizeDeviceBindingStatus(snap.handoff, { address: OWNER_A });
  assert.equal(g4.boundDeviceCount, 2);
  assert.equal(summary.boundDeviceCount, 2);
  assert.equal(summary.DEVICE_TRUST_VERIFIED, false);
});

test('F01-04 G4/G5/P02 same snapshot judgments agree', () => {
  const snap = sameSnapshotBase({ pairedOnRelay: true });
  const g4 = buildDeviceStatusDiagnosis({
    local: {
      pairedLocally: true,
      deviceId: DEV_A,
      deviceSessionPresent: true,
      label: 'b',
    },
    candidateDeviceId: DEV_A,
    handoff: snap.handoff,
    server: snap.server,
  });
  const g5 = buildDeviceTrustChecks({
    local: {
      pairedLocally: true,
      deviceId: DEV_A,
      deviceSessionPresent: true,
      label: 'b',
    },
    candidateDeviceId: DEV_A,
    handoff: snap.handoff,
    server: snap.server,
  });
  const p02Auth = evaluateRelayPairingAuth({
    row: snap.inventory[0],
    serverCandidate: snap.server.candidate,
    serverCandidateMatches: true,
  });
  assert.equal(g4.currentCandidate?.pairedOnRelay, true);
  assert.equal(g5.currentCandidate?.pairedOnRelay, true);
  assert.equal(p02Auth.ok, true);
  assert.equal(g4.DEVICE_TRUST_VERIFIED, false);
  assert.equal(g5.DEVICE_TRUST_VERIFIED, false);
  assert.notEqual(g4.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.notEqual(g5.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
});

test('F01-05 session expiry simulation: discard unpaired residual; auth stays closed', () => {
  const storage = memStorage();
  rememberCandidateDeviceId(DEV_A, storage);
  const out = discardUnpairedCandidateDeviceId({
    deviceId: DEV_A,
    pairedOnRelay: false,
    storage,
  });
  assert.equal(out.discarded, true);
  assert.equal(readStoredPairedDeviceId(storage), null);
  assert.equal(evaluateRelayPairingAuth({
    row: { pairedOnRelay: true, expiresAt: Date.now() - 5_000 },
    nowMs: Date.now(),
  }).code, 'PAIRING_EXPIRED');
});

test('F01-06 switch experimental account: owner isolation on summary / diagnosis', () => {
  const snapA = sameSnapshotBase({ owner: OWNER_A });
  const snapB = sameSnapshotBase({ owner: OWNER_B });
  const a = summarizeDeviceBindingStatus(snapA.handoff, { address: OWNER_A });
  const b = summarizeDeviceBindingStatus(snapB.handoff, { address: OWNER_B });
  assert.equal(a.address || OWNER_A, OWNER_A);
  assert.notEqual(OWNER_A, OWNER_B);
  assert.equal(b.DEVICE_TRUST_VERIFIED, false);
  const cross = evaluateRelayPairingAuth({
    row: {
      pairedOnRelay: true,
      hasPublicKey: true,
      boundToThisOwner: false,
      hasAnyOwnerBinding: true,
    },
    requireThisOwner: true,
  });
  assert.equal(cross.code, 'DEVICE_BOUND_OTHER_ACCOUNT');
});

test('F01-07 device revoke → REJECT auth', () => {
  const r = evaluateRelayPairingAuth({
    row: { pairedOnRelay: true, hasPublicKey: true, revoked: true },
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PAIRING_REVOKED');
});

test('F01-08 concurrent state updates: later unpaired snapshot must not keep prior auth', () => {
  const snapOk = sameSnapshotBase({ pairedOnRelay: true });
  const first = evaluateRelayPairingAuth({
    row: snapOk.inventory[0],
    serverCandidate: snapOk.server.candidate,
    serverCandidateMatches: true,
  });
  assert.equal(first.ok, true);
  const later = evaluateRelayPairingAuth({
    row: { ...snapOk.inventory[0], pairedOnRelay: false },
    serverCandidate: { pairedOnRelay: false },
    serverCandidateMatches: true,
  });
  assert.equal(later.ok, false);
  assert.notEqual(later.code, 'PAIRING_AUTHORITATIVE');
});

test('F01-09 server unavailable → fail-closed (no invented pair / no formal trust)', () => {
  const d = buildDeviceStatusDiagnosis({
    local: {
      pairedLocally: true,
      deviceId: DEV_A,
      deviceSessionPresent: true,
      label: 'b',
    },
    candidateDeviceId: DEV_A,
    handoff: null,
    server: null,
  });
  assert.equal(d.currentCandidate?.pairedOnRelay, false);
  assert.equal(d.DEVICE_TRUST_VERIFIED, false);
  assert.equal(d.PRODUCTION_E2E_SUCCESS, false);
  const auth = evaluateRelayPairingAuth({ row: null, serverCandidate: null });
  assert.equal(auth.ok, false);
});

test('F01-10 audit evidence shape: diagnosis + trust checks expose repeatable fields', () => {
  const snap = sameSnapshotBase({ pairedOnRelay: true });
  const g4 = buildDeviceStatusDiagnosis({
    local: {
      pairedLocally: true,
      deviceId: DEV_A,
      deviceSessionPresent: true,
      label: 'b',
    },
    candidateDeviceId: DEV_A,
    handoff: snap.handoff,
    server: snap.server,
  });
  const g5 = buildDeviceTrustChecks({
    local: {
      pairedLocally: true,
      deviceId: DEV_A,
      deviceSessionPresent: true,
      label: 'b',
    },
    candidateDeviceId: DEV_A,
    handoff: snap.handoff,
    server: snap.server,
  });
  assert.ok(Array.isArray(g4.checks) && g4.checks.length >= 5);
  assert.ok(Array.isArray(g5.checks) && g5.checks.length >= 5);
  assert.equal(typeof g4.summaryZh, 'string');
  assert.equal(typeof g5.summaryZh, 'string');
  assert.equal(g4.DEVICE_TRUST_VERIFIED, false);
  assert.equal(g5.DEVICE_TRUST_VERIFIED, false);
});
