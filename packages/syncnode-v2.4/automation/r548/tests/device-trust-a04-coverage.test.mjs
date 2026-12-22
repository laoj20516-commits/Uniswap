/**
 * A04 — server trust gate coverage (KeyVault + workflow helpers).
 * Lab-only; does not claim FIELD PASS or DeviceApproval skip.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import {
  evaluateBoundDeviceGate,
  assertValidBoundDevice,
  buildDeviceTrustSnapshot,
} from '../../../server/device-trust-snapshot.mjs';
import {mountAccountKeyVaultRoutes} from '../../../server/account-key-vault-routes.mjs';
import {A, B} from '../../../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {base58FromHex41} from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const OWNER_HEX = A;
const OWNER_B58 = base58FromHex41(A);
const OTHER_B58 = base58FromHex41(B);
const VALID = 'aa'.repeat(32);
const ORPHAN = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
const REVOKED = 'cc'.repeat(32);
const FOREIGN = 'dd'.repeat(32);

function fakeRegistry(pairedIds) {
  const set = new Set(pairedIds);
  return {
    listDevices: () => [...set].map((deviceId) => ({
      deviceId,
      deviceType: 'p256',
      hasPublicKey: true,
    })),
    publicKeyOf: (id) => (set.has(id) ? {kty: 'EC'} : null),
    webauthnRecordOf: () => null,
  };
}

test('A04-01/05: orphan / revoked / cross-account rejected by evaluateBoundDeviceGate', () => {
  const registry = fakeRegistry([VALID, REVOKED]);
  const deviceOwners = {
    [VALID]: [OWNER_B58],
    [ORPHAN]: [OWNER_B58],
    [FOREIGN]: [OTHER_B58],
  };
  const unboundDevices = [REVOKED];

  const orphan = evaluateBoundDeviceGate({
    owner: OWNER_HEX, deviceId: ORPHAN, deviceRegistry: registry, deviceOwners, unboundDevices,
  });
  assert.equal(orphan.gate.ok, false);
  assert.equal(orphan.gate.code, 'DEVICE_TRUST_INCONSISTENT');

  const revoked = evaluateBoundDeviceGate({
    owner: OWNER_HEX, deviceId: REVOKED, deviceRegistry: registry, deviceOwners, unboundDevices,
  });
  assert.equal(revoked.gate.ok, false);
  assert.equal(revoked.gate.code, 'DEVICE_TRUST_REVOKED');

  const cross = evaluateBoundDeviceGate({
    owner: OWNER_HEX, deviceId: FOREIGN, deviceRegistry: registry, deviceOwners: {
      ...deviceOwners,
      [FOREIGN]: [OTHER_B58],
    }, unboundDevices: [],
  });
  assert.equal(cross.gate.ok, false);
  assert.ok(['DEVICE_NOT_BOUND', 'DEVICE_NOT_PAIRED'].includes(cross.gate.code));

  const dirtyAccount = evaluateBoundDeviceGate({
    owner: OWNER_HEX, deviceId: VALID, deviceRegistry: registry, deviceOwners, unboundDevices: [],
  });
  assert.equal(dirtyAccount.gate.ok, false);
  assert.equal(dirtyAccount.gate.code, 'DEVICE_TRUST_INCONSISTENT');

  const clean = evaluateBoundDeviceGate({
    owner: OWNER_HEX,
    deviceId: VALID,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: {[VALID]: [OWNER_B58]},
    unboundDevices: [],
  });
  assert.equal(clean.gate.ok, true);
  assert.equal(clean.snapshot.DEVICE_TRUST_VERIFIED, false);
});

test('A04-04: VALID_BOUND gate never flips DEVICE_TRUST_VERIFIED (approval remains separate)', () => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_HEX,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: {[VALID]: [OWNER_B58]},
  });
  const gate = assertValidBoundDevice({snapshot: snap, deviceId: VALID});
  assert.equal(gate.ok, true);
  // Status may be TRUST_VERIFIED for evidence integrity; formal flag stays false until FIELD.
  assert.equal(snap.DEVICE_TRUST_VERIFIED, false);
  assert.equal(snap.PRODUCTION_E2E_SUCCESS, false);
});

test('A04-02: POST /api/account-vault/migration/options rejects orphan ledger without Relay', async (t) => {
  const app = express();
  app.use(express.json());
  let issued = 0;
  const accounts = {
    get(owner) {
      return {
        owner,
        legacy: false,
        vault: {
          status: () => ({configured: false}),
          acquisitionStatus: () => ({supported: true, sha256: 'ab'.repeat(32)}),
        },
        migration: {
          issue: async () => {
            issued += 1;
            return {
              plan: {id: 'm1'},
              planHash: 'ph',
              migration: {id: 'mig1', nonce: 'n1', expiresAt: Date.now() + 60_000},
            };
          },
          cancel: () => {},
        },
      };
    },
  };
  const auth = (req, _res, next) => {
    req.walletSession = {owner: OWNER_HEX, id: 'sess'};
    next();
  };
  mountAccountKeyVaultRoutes(app, {
    accounts,
    auth,
    approvalRelay: {request: async () => ({id: 'req1'})},
    deviceOwners: {[ORPHAN]: [OWNER_B58]},
    deviceRegistry: fakeRegistry([]),
    unboundDevices: [],
  });
  app.use((error, _req, res, _next) => res.status(400).json({error: error.message}));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const res = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: ORPHAN, backupHash: 'ab'.repeat(32)}),
  });
  const body = await res.json();
  assert.equal(res.status, 409, JSON.stringify(body));
  assert.equal(body.code, 'DEVICE_TRUST_INCONSISTENT');
  assert.equal(body.SERVER_ENFORCEMENT, true);
  assert.equal(body.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(issued, 0);
});

test('A04-02: clean VALID_BOUND still requires approvalRelay.request (does not auto-approve)', async (t) => {
  const app = express();
  app.use(express.json());
  let relayCalls = 0;
  const accounts = {
    get(owner) {
      return {
        owner,
        legacy: false,
        vault: {
          status: () => ({configured: false}),
          acquisitionStatus: () => ({supported: true, sha256: 'ab'.repeat(32)}),
        },
        migration: {
          issue: async () => ({
            plan: {id: 'm1'},
            planHash: 'ph',
            migration: {id: 'mig1', nonce: 'n1', expiresAt: Date.now() + 60_000},
          }),
          cancel: () => {},
        },
      };
    },
  };
  const auth = (req, _res, next) => {
    req.walletSession = {owner: OWNER_HEX, id: 'sess'};
    next();
  };
  mountAccountKeyVaultRoutes(app, {
    accounts,
    auth,
    approvalRelay: {
      request: async () => {
        relayCalls += 1;
        return {id: 'req-clean'};
      },
    },
    deviceOwners: {[VALID]: [OWNER_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    unboundDevices: [],
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const res = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: VALID, backupHash: 'ab'.repeat(32)}),
  });
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.deviceRequestId, 'req-clean');
  assert.equal(relayCalls, 1);
  assert.ok(body.DEVICE_TRUST_STATUS);
});
