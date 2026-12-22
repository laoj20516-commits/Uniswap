import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateBoundDeviceGate } from '../server/device-trust-snapshot.mjs';

// P5-R06 — lock the rejection mechanisms that the P5 fixture/static repairs must never weaken.
// Pure unit tests: no HTTP, no wallet, no credentials. The fake registry only models Relay credentials.

const OWNER = '41' + '11'.repeat(20);
const OTHER_OWNER = '41' + '22'.repeat(20);
const D1 = 'a1'.repeat(32);
const D2 = 'b2'.repeat(32);
const D3 = 'c3'.repeat(32);

const registryWith = (ids) => ({
  listDevices: () => ids.map((deviceId) => ({ deviceId, deviceType: 'p256', hasPublicKey: true })),
  publicKeyOf: (id) => (ids.includes(String(id).toLowerCase()) ? 'MFkw-test-public-key' : null),
  webauthnRecordOf: () => null,
});

const gate = (input) => evaluateBoundDeviceGate({ owner: OWNER, ...input });

test('should reject an orphan binding when the device has no Relay credential', () => {
  // Arrange: ledger says bound, registry is missing (legacy fixture shape) or empty
  for (const deviceRegistry of [null, registryWith([])]) {
    // Act
    const { gate: result, snapshot } = gate({ deviceId: D1, deviceRegistry, deviceOwners: { [D1]: [OWNER] } });
    // Assert
    assert.equal(result.ok, false);
    assert.equal(result.status, 409);
    assert.equal(result.code, 'DEVICE_TRUST_INCONSISTENT');
    assert.equal(snapshot.classification.orphanBoundCount, 1);
    assert.equal(snapshot.DEVICE_TRUST_VERIFIED, false);
  }
});

test('should accept a device that is both paired on the Relay and bound to the Owner', () => {
  const { gate: result, snapshot } = gate({ deviceId: D1, deviceRegistry: registryWith([D1]), deviceOwners: { [D1]: [OWNER] } });
  assert.equal(result.ok, true);
  assert.equal(snapshot.classification.validBoundCount, 1);
  assert.equal(snapshot.DEVICE_TRUST_VERIFIED, false, 'gate pass never claims verified trust');
});

test('should reject a revoked binding as DEVICE_TRUST_REVOKED', () => {
  const { gate: result } = gate({ deviceId: D1, deviceRegistry: registryWith([D1]), deviceOwners: {}, unboundDevices: [D1] });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'DEVICE_TRUST_REVOKED');
});

test('should reject a paired device that is only bound to another Owner (cross-account)', () => {
  const { gate: result } = gate({ deviceId: D1, deviceRegistry: registryWith([D1]), deviceOwners: { [D1]: [OTHER_OWNER] } });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'DEVICE_NOT_BOUND');
});

test('should reject a paired but unbound device and an unknown device deterministically', () => {
  const paired = gate({ deviceId: D1, deviceRegistry: registryWith([D1]), deviceOwners: {} }).gate;
  assert.equal(paired.code, 'DEVICE_NOT_BOUND');
  const unknown = gate({ deviceId: D2, deviceRegistry: registryWith([D1]), deviceOwners: {} }).gate;
  assert.equal(unknown.status, 404);
  assert.equal(unknown.code, 'DEVICE_NOT_PAIRED');
});

test('should block a valid device while another binding of the same Owner is an orphan', () => {
  const { gate: result, snapshot } = gate({
    deviceId: D1,
    deviceRegistry: registryWith([D1]),
    deviceOwners: { [D1]: [OWNER], [D3]: [OWNER] }, // D3: ledger-only orphan
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.code, 'DEVICE_TRUST_INCONSISTENT');
  assert.equal(snapshot.DEPOSIT_DEVICE_READY, false);
});

test('should return DEVICE_ID_INVALID for malformed ids and treat hex case variants identically', () => {
  const base = { deviceRegistry: registryWith([D1]), deviceOwners: { [D1]: [OWNER] } };
  for (const bad of [undefined, null, '', '   ', 7, 'zz'.repeat(32), D1.slice(2)]) {
    const result = gate({ ...base, deviceId: bad }).gate;
    assert.equal(result.ok, false, String(bad));
    assert.equal(result.status, 400, String(bad));
    assert.equal(result.code, 'DEVICE_ID_INVALID', String(bad));
  }
  assert.equal(gate({ ...base, deviceId: D1.toUpperCase() }).gate.ok, true);
});
