/**
 * P01 negative-path lab simulation (independent of Safari FIELD).
 * Proves G4 + deposit both reject invalid / revoked / expired / cross-account /
 * STALE / inventory-override candidates. Does NOT flip DEVICE_TRUST_VERIFIED.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateRelayPairingAuth,
  buildDeviceStatusDiagnosis,
  ensureBrowserDeviceBoundForDeposit,
  serverCandidateMatchesSession,
} from '../../../web/pwa/device-binding-ui.js';

const ID = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
const PREVIEW = `${ID.slice(0, 8)}…${ID.slice(-6)}`;

function localPairing() {
  return { pairedLocally: true, deviceId: ID, deviceSessionPresent: true, label: 'lab' };
}

function g4WithInventory(row, candidateOverrides = {}) {
  return buildDeviceStatusDiagnosis({
    local: localPairing(),
    candidateDeviceId: ID,
    handoff: {
      boundDeviceCount: 2,
      pairedDeviceCount: 14,
      DEPOSIT_DEVICE_READY: true,
      DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
      ACCOUNT_BINDING_STATUS: 'BOUND',
      deviceTrust: { hasHolderApprovalEvidence: true, trustVersion: 'r559-device-trust' },
      trustVersion: 'r559-device-trust',
    },
    server: {
      registry: { pairedDeviceCount: 14 },
      session: { boundDeviceCount: 2 },
      inventory: [row],
      candidate: {
        deviceId: ID,
        deviceIdPreview: PREVIEW,
        pairedOnRelay: row.pairedOnRelay === true,
        boundToThisOwner: row.boundToThisOwner === true,
        ...candidateOverrides,
      },
    },
  });
}

async function depositAgainst(diagBody) {
  return ensureBrowserDeviceBoundForDeposit({
    token: 'lab-tok',
    loadDevice: async () => ({ deviceId: ID }),
    fetchApi: async (url) => {
      if (String(url).startsWith('/api/device-binding/diagnostics')) {
        return {
          DEPOSIT_DEVICE_READY: true,
          DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
          ACCOUNT_BINDING_STATUS: 'BOUND',
          registry: { pairedDeviceCount: 14 },
          session: { boundDeviceCount: 2 },
          ...diagBody,
        };
      }
      throw new Error('unexpected ' + url);
    },
  });
}

test('N01 STALE: G4 labels STALE and deposit refuses Relay-ok (same inventory unpaired)', async () => {
  const row = {
    deviceId: ID,
    pairedOnRelay: false,
    hasPublicKey: false,
    boundToThisOwner: true,
  };
  const g4 = g4WithInventory(row, { pairedOnRelay: false });
  assert.equal(g4.currentCandidate?.pairedOnRelay, false);
  assert.match(g4.checks.find((c) => c.id === 'G4-05').detail, /STALE_BROWSER_CANDIDATE/);
  await assert.rejects(
    () => depositAgainst({
      inventory: [row],
      candidate: {
        deviceId: ID,
        deviceIdPreview: PREVIEW,
        pairedOnRelay: false,
        boundToThisOwner: true,
      },
    }),
    (err) => err && (
      err.code === 'STALE_BROWSER_CANDIDATE'
      || err.code === 'NOT_PAIRED_ON_RELAY'
      || err.code === 'DEVICE_TRUST_INCONSISTENT'
    ),
  );
});

test('N02 inventory unpaired overrides candidate.paired (G4+deposit fail-closed)', async () => {
  const row = {
    deviceId: ID,
    pairedOnRelay: false,
    hasPublicKey: false,
    boundToThisOwner: true,
  };
  const auth = evaluateRelayPairingAuth({
    row,
    serverCandidate: {
      deviceId: ID,
      deviceIdPreview: PREVIEW,
      pairedOnRelay: true,
      boundToThisOwner: true,
    },
    serverCandidateMatches: true,
  });
  assert.equal(auth.ok, false);
  assert.equal(auth.code, 'INVENTORY_UNPAIRED_OVERRIDES_CANDIDATE');
  const g4 = g4WithInventory(row, { pairedOnRelay: true });
  assert.equal(g4.currentCandidate?.pairedOnRelay, false);
  await assert.rejects(
    () => depositAgainst({
      inventory: [row],
      candidate: {
        deviceId: ID,
        deviceIdPreview: PREVIEW,
        pairedOnRelay: true,
        boundToThisOwner: true,
      },
    }),
    (err) => err && (
      err.code === 'INVENTORY_UNPAIRED_OVERRIDES_CANDIDATE'
      || err.code === 'G4_P02_SAME_SNAPSHOT_DIVERGENCE'
      || err.code === 'STALE_BROWSER_CANDIDATE'
    ),
  );
});

test('N03 revoked credential → auth reject; deposit refuses', async () => {
  const row = {
    deviceId: ID,
    pairedOnRelay: true,
    hasPublicKey: true,
    boundToThisOwner: true,
    revoked: true,
  };
  const auth = evaluateRelayPairingAuth({ row });
  assert.equal(auth.ok, false);
  assert.equal(auth.code, 'PAIRING_REVOKED');
  await assert.rejects(
    () => depositAgainst({
      inventory: [row],
      candidate: {
        deviceId: ID,
        deviceIdPreview: PREVIEW,
        pairedOnRelay: true,
        boundToThisOwner: true,
        revoked: true,
      },
    }),
    (err) => err && (
      err.code === 'PAIRING_REVOKED'
      || err.code === 'DEVICE_TRUST_INCONSISTENT'
      || err.code === 'G4_P02_SAME_SNAPSHOT_DIVERGENCE'
    ),
  );
});

test('N04 expired credential → auth reject; deposit refuses', async () => {
  const now = Date.now();
  const row = {
    deviceId: ID,
    pairedOnRelay: true,
    hasPublicKey: true,
    boundToThisOwner: true,
    expiresAt: now - 60_000,
  };
  const auth = evaluateRelayPairingAuth({ row, nowMs: now });
  assert.equal(auth.ok, false);
  assert.equal(auth.code, 'PAIRING_EXPIRED');
  await assert.rejects(
    () => depositAgainst({
      inventory: [row],
      candidate: {
        deviceId: ID,
        deviceIdPreview: PREVIEW,
        pairedOnRelay: true,
        boundToThisOwner: true,
        expiresAt: now - 60_000,
      },
    }),
    (err) => err && (
      err.code === 'PAIRING_EXPIRED'
      || err.code === 'DEVICE_TRUST_INCONSISTENT'
      || err.code === 'G4_P02_SAME_SNAPSHOT_DIVERGENCE'
    ),
  );
});

test('N05 cross-account device → DEVICE_BOUND_OTHER_ACCOUNT', () => {
  const auth = evaluateRelayPairingAuth({
    row: {
      deviceId: ID,
      pairedOnRelay: true,
      hasPublicKey: true,
      boundToThisOwner: false,
      hasAnyOwnerBinding: true,
    },
    requireThisOwner: true,
  });
  assert.equal(auth.ok, false);
  assert.equal(auth.code, 'DEVICE_BOUND_OTHER_ACCOUNT');
});

test('N06 historical candidate with paired flag grants no session auth', () => {
  const d = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    candidateDeviceId: null,
    server: {
      registry: { pairedDeviceCount: 1 },
      session: { boundDeviceCount: 0 },
      inventory: [],
      candidate: {
        deviceIdPreview: PREVIEW,
        pairedOnRelay: true,
        credential: { hasPublicKey: true },
      },
    },
  });
  assert.equal(d.currentCandidate, null);
  assert.ok(d.historicalCandidate);
  assert.equal(evaluateRelayPairingAuth({ row: null }).ok, false);
});

test('N07 unmatched candidate identity never authorizes deposit', async () => {
  assert.equal(serverCandidateMatchesSession(ID, { pairedOnRelay: true }), false);
  const row = {
    deviceId: ID,
    pairedOnRelay: false,
    hasPublicKey: false,
    boundToThisOwner: true,
  };
  await assert.rejects(
    () => depositAgainst({
      inventory: [row],
      candidate: { pairedOnRelay: true, boundToThisOwner: true },
    }),
    (err) => err && (
      err.code === 'STALE_BROWSER_CANDIDATE'
      || err.code === 'NOT_PAIRED_ON_RELAY'
      || err.code === 'DEVICE_TRUST_INCONSISTENT'
    ),
  );
});

test('N08 pubkey-only ≠ pairing authority (G4+deposit)', async () => {
  const row = {
    deviceId: ID,
    pairedOnRelay: false,
    hasPublicKey: true,
    boundToThisOwner: true,
  };
  const auth = evaluateRelayPairingAuth({ row });
  assert.equal(auth.ok, false);
  assert.equal(auth.code, 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL');
  const g4 = g4WithInventory(row);
  assert.equal(g4.currentCandidate?.pairedOnRelay, false);
  await assert.rejects(
    () => depositAgainst({
      inventory: [row],
      candidate: {
        deviceId: ID,
        deviceIdPreview: PREVIEW,
        pairedOnRelay: false,
        boundToThisOwner: true,
        hasPublicKey: true,
      },
    }),
    (err) => err && (
      err.code === 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL'
      || err.code === 'STALE_BROWSER_CANDIDATE'
      || err.code === 'DEVICE_TRUST_INCONSISTENT'
    ),
  );
});

test('N09 inventory vs candidate conflict → reject (not Relay-ok)', () => {
  const auth = evaluateRelayPairingAuth({
    row: { pairedOnRelay: true, hasPublicKey: true, boundToThisOwner: true },
    serverCandidate: { pairedOnRelay: false },
    serverCandidateMatches: true,
  });
  assert.equal(auth.ok, false);
  assert.equal(auth.code, 'INVENTORY_RELAY_PAIR_CONFLICT');
});

test('N10 positive control still ok when inventory authoritative (not a gate flip)', async () => {
  const row = {
    deviceId: ID,
    pairedOnRelay: true,
    hasPublicKey: true,
    boundToThisOwner: true,
  };
  const g4 = g4WithInventory(row, {
    pairedOnRelay: true,
    credential: { hasPublicKey: true, deviceType: 'p256' },
  });
  assert.equal(g4.currentCandidate?.pairedOnRelay, true);
  const out = await depositAgainst({
    inventory: [row],
    candidate: {
      deviceId: ID,
      deviceIdPreview: PREVIEW,
      pairedOnRelay: true,
      boundToThisOwner: true,
      credential: { hasPublicKey: true, deviceType: 'p256' },
    },
  });
  assert.equal(out.ok, true);
  assert.equal(out.inventoryPaired, true);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});
