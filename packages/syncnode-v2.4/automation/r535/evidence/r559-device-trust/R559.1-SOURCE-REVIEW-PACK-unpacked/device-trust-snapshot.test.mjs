/**
 * R5.59.1 F01–F06 — unified snapshot + classification (lab).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDeviceTrustSnapshot,
  assertValidBoundDevice,
} from '../../../server/device-trust-snapshot.mjs';
import { A } from '../../../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import { base58FromHex41 } from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const OWNER_HEX = A;
const OWNER_B58 = base58FromHex41(A);
const VALID = 'aa'.repeat(32);
const ORPHAN = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';

function fakeRegistry(pairedIds) {
  const set = new Set(pairedIds);
  return {
    listDevices: () => [...set].map((deviceId) => ({
      deviceId,
      deviceType: 'p256',
      hasPublicKey: true,
    })),
    publicKeyOf: (id) => (set.has(id) ? { kty: 'EC' } : null),
    webauthnRecordOf: () => null,
  };
}

test('F01/F02: classifies VALID_BOUND vs ORPHAN_BOUND without flipping flags', () => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_HEX,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: {
      [VALID]: [OWNER_B58],
      [ORPHAN]: [OWNER_B58],
    },
    unboundDevices: [],
    candidateDeviceId: ORPHAN,
  });
  assert.equal(snap.classification.validBoundCount, 1);
  assert.equal(snap.classification.orphanBoundCount, 1);
  assert.equal(snap.boundDeviceCount, 1);
  assert.equal(snap.boundDeviceCountLedger, 2);
  assert.equal(snap.candidate.classification, 'ORPHAN_BOUND');
  assert.equal(snap.DEVICE_TRUST_STATUS, 'INCONSISTENT');
  assert.equal(snap.DEPOSIT_DEVICE_READY, false);
  assert.equal(snap.suggestedDeviceId, VALID);
  assert.ok(snap.inventory.find((d) => d.deviceId === ORPHAN)?.classification === 'ORPHAN_BOUND');
});

test('F03: suggestedDeviceId never points at orphan', () => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_HEX,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: { [VALID]: [OWNER_B58], [ORPHAN]: [OWNER_B58] },
  });
  assert.equal(snap.suggestedDeviceId, VALID);
  assert.notEqual(snap.suggestedDeviceId, ORPHAN);
});

test('F04: assertValidBoundDevice rejects orphan and account-level orphans', () => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_HEX,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: { [VALID]: [OWNER_B58], [ORPHAN]: [OWNER_B58] },
    candidateDeviceId: VALID,
  });
  const orphanGate = assertValidBoundDevice({ snapshot: snap, deviceId: ORPHAN });
  assert.equal(orphanGate.ok, false);
  assert.equal(orphanGate.code, 'DEVICE_TRUST_INCONSISTENT');
  const validButAccountDirty = assertValidBoundDevice({ snapshot: snap, deviceId: VALID });
  assert.equal(validButAccountDirty.ok, false);
  assert.equal(validButAccountDirty.code, 'DEVICE_TRUST_INCONSISTENT');
});

test('F04: clean valid-only account passes assertValidBoundDevice', () => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_HEX,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: { [VALID]: [OWNER_B58] },
    candidateDeviceId: VALID,
  });
  assert.notEqual(snap.DEVICE_TRUST_STATUS, 'INCONSISTENT');
  assert.equal(snap.DEPOSIT_DEVICE_READY, true);
  const gate = assertValidBoundDevice({ snapshot: snap, deviceId: VALID });
  assert.equal(gate.ok, true);
});
