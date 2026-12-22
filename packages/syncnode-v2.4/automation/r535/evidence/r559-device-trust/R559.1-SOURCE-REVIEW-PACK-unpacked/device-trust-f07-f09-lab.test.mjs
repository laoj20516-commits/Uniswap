/**
 * R5.59.1 F07—F09 — mock KeyVault / DeviceApproval / E2E lab acceptance.
 * Experimental accounts + keys only. Does NOT claim FIELD PASS or PRODUCTION_E2E_SUCCESS.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {
  evaluateBoundDeviceGate,
  buildDeviceTrustSnapshot,
} from '../../../server/device-trust-snapshot.mjs';
import {mountAccountKeyVaultRoutes} from '../../../server/account-key-vault-routes.mjs';
import {probeOwnerKeyVaultIntegrity} from '../../../server/vault-integrity.mjs';
import {createAccountKeyVaults} from '../../../server/account-key-vaults.mjs';
import {validateDeviceApprovalEnvelope} from '../../../server/web-crypto/device-approval-validator.mjs';
import {fakeAcl} from '../../../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createVault} from '../../../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {deriveVaultOwner} from '../../../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {A, B} from '../../../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {base58FromHex41} from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const OWNER_A = A;
const OWNER_B = B;
const OWNER_A_B58 = base58FromHex41(A);
const VALID = 'aa'.repeat(32);
const ORPHAN = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
const REVOKED = 'cc'.repeat(32);
const KEY_A = '11'.repeat(32);
const KEY_B = '22'.repeat(32);

function fakeRegistry(pairedIds) {
  const set = new Set(pairedIds);
  return {
    listDevices: () => [...set].map((deviceId) => ({deviceId, deviceType: 'p256', hasPublicKey: true})),
    publicKeyOf: (id) => (set.has(id) ? {kty: 'EC'} : null),
    webauthnRecordOf: () => null,
  };
}

async function initVault(bundle, privateKeyHex, password, origin) {
  const owner = bundle.owner;
  const context = {
    id: 'migration-' + randomBytes(4).toString('hex'),
    expiresAt: Date.now() + 60_000,
    ownerAddress: owner,
    authorizationPlanHash: 'ab'.repeat(32),
    backupHash: 'cd'.repeat(32),
  };
  const challenge = {
    purpose: 'SyncNode.V25.OwnerKeyMigration.InitializeOnly',
    ownerAddress: owner,
    migrationId: context.id,
    origin,
    expiresAt: context.expiresAt,
  };
  await bundle.vault.initializeMigrationWithPassword(password, context, challenge, async () => {}, async (p) =>
    createVault({
      privateKeyHex,
      prfInput: Buffer.from(p.prfInput, 'base64url'),
      prfOutput: Buffer.from(p.prfKey, 'base64url'),
      recoveryKey: Buffer.from(p.recoveryKey, 'base64url'),
      vaultId: p.vaultId,
      rpId: p.rpId,
      credentialId: p.credentialId,
      deriveOwner: deriveVaultOwner,
      expectedOwner: {hex41: owner},
    }),
  );
}

// ─── F07 Mock KeyVault ───────────────────────────────────────────────

test('F07-01: mock KeyVault rejects cross-account unlock token', {timeout: 90_000}, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'r559-f07-iso-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const origin = 'https://localhost';
  const options = {root, serverKey: randomBytes(32), origin, rpId: 'localhost', acl: fakeAcl(), repoRoot: null};
  const registry = createAccountKeyVaults(options);
  const a = registry.get(deriveVaultOwner(KEY_A).hex41);
  const b = registry.get(deriveVaultOwner(KEY_B).hex41);
  await initVault(a, KEY_A, 'pass-a', origin);
  await initVault(b, KEY_B, 'pass-b', origin);
  const unlockedA = await a.vault.unlockPassword('pass-a');
  assert.throws(() => b.vault.requireUnlock(unlockedA.unlockToken));
  await assert.rejects(() => b.vault.unlockPassword('pass-a'));
  a.vault.unlockSessions.close();
  b.vault.unlockSessions.close();
});

test('F07-02: corrupted / mismatched vault integrity is rejected', () => {
  const owner = OWNER_A;
  const badOwner = probeOwnerKeyVaultIntegrity({
    status: () => ({configured: true, owner: OWNER_B, authMode: 'PASSWORD_V1', vaultId: 'v1'}),
  }, owner);
  assert.equal(badOwner.structuralOk, false);
  assert.equal(badOwner.reason, 'OWNER_MISMATCH');

  const missing = probeOwnerKeyVaultIntegrity({
    status: () => ({configured: true, owner, authMode: 'PASSWORD_V1'}),
  }, owner);
  assert.equal(missing.structuralOk, false);
  assert.equal(missing.reason, 'VAULT_ID_MISSING');

  const notConfigured = probeOwnerKeyVaultIntegrity({
    status: () => ({configured: false}),
  }, owner);
  assert.equal(notConfigured.structuralOk, false);
});

test('F07-03: device trust gate rejects orphan and revoked before KeyVault mutation', () => {
  const orphan = evaluateBoundDeviceGate({
    owner: OWNER_A,
    deviceId: ORPHAN,
    deviceRegistry: fakeRegistry([]),
    deviceOwners: {[ORPHAN]: [OWNER_A_B58]},
  });
  assert.equal(orphan.gate.ok, false);
  assert.equal(orphan.gate.code, 'DEVICE_TRUST_INCONSISTENT');

  const revoked = evaluateBoundDeviceGate({
    owner: OWNER_A,
    deviceId: REVOKED,
    deviceRegistry: fakeRegistry([REVOKED]),
    deviceOwners: {},
    unboundDevices: [REVOKED],
  });
  assert.equal(revoked.gate.ok, false);
  assert.equal(revoked.gate.code, 'DEVICE_TRUST_REVOKED');
});

test('F07-04: after restart, isolation and structural integrity remain consistent', {timeout: 90_000}, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'r559-f07-persist-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const origin = 'https://localhost';
  const options = {root, serverKey: randomBytes(32), origin, rpId: 'localhost', acl: fakeAcl(), repoRoot: null};
  const first = createAccountKeyVaults(options);
  const a0 = first.get(deriveVaultOwner(KEY_A).hex41);
  const b0 = first.get(deriveVaultOwner(KEY_B).hex41);
  await initVault(a0, KEY_A, 'pass-a', origin);
  await initVault(b0, KEY_B, 'pass-b', origin);
  a0.vault.unlockSessions.close();
  b0.vault.unlockSessions.close();

  const restarted = createAccountKeyVaults(options);
  const a1 = restarted.get(deriveVaultOwner(KEY_A).hex41);
  const b1 = restarted.get(deriveVaultOwner(KEY_B).hex41);
  assert.equal(a1.vault.status().configured, true);
  assert.equal(b1.vault.status().configured, true);
  assert.equal(probeOwnerKeyVaultIntegrity(a1.vault, a1.owner).structuralOk, true);
  assert.equal(probeOwnerKeyVaultIntegrity(b1.vault, a1.owner).structuralOk, false);
  const unlockedA = await a1.vault.unlockPassword('pass-a');
  assert.throws(() => b1.vault.requireUnlock(unlockedA.unlockToken));
  a1.vault.unlockSessions.close();
  b1.vault.unlockSessions.close();
});

// ─── F08 DeviceApproval ──────────────────────────────────────────────

function mountMigrationLab({deviceOwners, deviceRegistry, unboundDevices = [], approvalRelay}) {
  const app = express();
  app.use(express.json());
  let committed = 0;
  let cancelled = 0;
  const migrationState = {id: 'mig-lab', planHash: 'ph', nonce: 'n1', cancelled: false};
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
            plan: {id: 'plan-lab'},
            planHash: migrationState.planHash,
            migration: {
              id: migrationState.id,
              nonce: migrationState.nonce,
              expiresAt: Date.now() + 60_000,
            },
          }),
          get: (id) => {
            if (id !== migrationState.id || migrationState.cancelled) throw Error('unknown migration');
            return {
              id: migrationState.id,
              planHash: migrationState.planHash,
              nonce: migrationState.nonce,
            };
          },
          commit: async () => {
            committed += 1;
            return {committed: true, PRODUCTION_E2E_SUCCESS: false};
          },
          cancel: () => {
            cancelled += 1;
            migrationState.cancelled = true;
            return {id: migrationState.id, status: 'cancelled'};
          },
        },
      };
    },
  };
  const auth = (req, _res, next) => {
    req.walletSession = {owner: OWNER_A, id: 'sess-a'};
    next();
  };
  mountAccountKeyVaultRoutes(app, {
    accounts,
    auth,
    approvalRelay,
    deviceOwners,
    deviceRegistry,
    unboundDevices,
  });
  app.use((error, _req, res, _next) => res.status(400).json({error: error.message}));
  return {app, counters: () => ({committed, cancelled})};
}

test('F08-01/02: commit without explicit approved DeviceApproval is blocked', async (t) => {
  const {app, counters} = mountMigrationLab({
    deviceOwners: {[VALID]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    approvalRelay: {
      request: async () => ({id: 'req-1'}),
      read: async () => ({status: 'pending', approval: null, expiresAt: Date.now() + 60_000, workflowId: 'mig-lab', planHash: 'ph', nonce: 'n1'}),
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const issued = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: VALID, backupHash: 'ab'.repeat(32)}),
  });
  assert.equal(issued.status, 200);
  const body = await issued.json();
  const commit = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${body.migration.id}/commit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({consent: {ok: true}, deviceRequestId: body.deviceRequestId}),
  });
  assert.equal(commit.status, 400);
  assert.equal(counters().committed, 0);
});

test('F08-02: invalid / mismatched DeviceApproval is rejected', async (t) => {
  const {app, counters} = mountMigrationLab({
    deviceOwners: {[VALID]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    approvalRelay: {
      request: async () => ({id: 'req-bad'}),
      read: async () => ({
        status: 'approved',
        approval: {deviceId: VALID},
        expiresAt: Date.now() + 60_000,
        workflowId: 'wrong-mig',
        planHash: 'ph',
        nonce: 'n1',
      }),
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const issued = await (await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: VALID, backupHash: 'ab'.repeat(32)}),
  })).json();
  const commit = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${issued.migration.id}/commit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({consent: {ok: true}, deviceRequestId: issued.deviceRequestId}),
  });
  assert.equal(commit.status, 400);
  assert.equal(counters().committed, 0);
});

test('F08-03: DeviceApproval envelope replay nonce is rejected', async () => {
  const {generateLabDeviceIdentity, labSignBytesDer} = await import('../../../web/pwa/web-crypto/index.js');
  const id = await generateLabDeviceIdentity();
  const seenNonces = new Set();
  const action = 'InitializeOnly';
  const envelope = {
    deviceId: id.deviceId,
    action,
    timestamp: Date.now(),
    nonce: randomBytes(16).toString('hex'),
  };
  const payloadBytes = Buffer.from(JSON.stringify(envelope), 'utf8');
  const payloadBase64 = payloadBytes.toString('base64');
  const signatureDerBase64 = await labSignBytesDer(id.privateKey, payloadBytes);
  const first = validateDeviceApprovalEnvelope({
    publicKeySpkiBase64: id.publicKeySpkiBase64,
    payloadBase64,
    signatureDerBase64,
    deviceId: id.deviceId,
    expectedAction: action,
    seenNonces,
  });
  assert.equal(first.ok, true, first.reason);
  const replay = validateDeviceApprovalEnvelope({
    publicKeySpkiBase64: id.publicKeySpkiBase64,
    payloadBase64,
    signatureDerBase64,
    deviceId: id.deviceId,
    expectedAction: action,
    seenNonces,
  });
  assert.equal(replay.rejected, true);
  assert.equal(replay.reason, 'REPLAY');
  assert.equal(replay.code, 'GWC08');
});

test('F08-03b: second consume of same approval request does not commit twice', async (t) => {
  let reads = 0;
  const {app, counters} = mountMigrationLab({
    deviceOwners: {[VALID]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    approvalRelay: {
      request: async () => ({id: 'req-once'}),
      read: async () => {
        reads += 1;
        if (reads === 1) {
          return {
            status: 'approved',
            approval: {deviceId: VALID},
            expiresAt: Date.now() + 60_000,
            workflowId: 'mig-lab',
            planHash: 'ph',
            nonce: 'n1',
          };
        }
        return {status: 'consumed', approval: null, expiresAt: Date.now() - 1, workflowId: 'mig-lab', planHash: 'ph', nonce: 'n1'};
      },
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const issued = await (await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: VALID, backupHash: 'ab'.repeat(32)}),
  })).json();
  const first = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${issued.migration.id}/commit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({consent: {ok: true}, deviceRequestId: issued.deviceRequestId}),
  });
  assert.equal(first.status, 200);
  assert.equal(counters().committed, 1);
  const second = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${issued.migration.id}/commit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({consent: {ok: true}, deviceRequestId: issued.deviceRequestId}),
  });
  assert.equal(second.status, 400);
  assert.equal(counters().committed, 1);
});

test('F08-04: orphan ledger cannot start approval (cross-account / inconsistent blocked)', async (t) => {
  let relayCalls = 0;
  const {app} = mountMigrationLab({
    deviceOwners: {[ORPHAN]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([]),
    approvalRelay: {
      request: async () => {
        relayCalls += 1;
        return {id: 'should-not'};
      },
      read: async () => null,
    },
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
    body: JSON.stringify({deviceId: ORPHAN, backupHash: 'ab'.repeat(32)}),
  });
  const body = await res.json();
  assert.equal(res.status, 409);
  assert.equal(body.code, 'DEVICE_TRUST_INCONSISTENT');
  assert.equal(relayCalls, 0);
});

// ─── F09 Mock E2E ────────────────────────────────────────────────────

test('F09-01: normal mock path issue → approve → commit (lab only)', async (t) => {
  const {app, counters} = mountMigrationLab({
    deviceOwners: {[VALID]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    approvalRelay: {
      request: async () => ({id: 'req-ok'}),
      read: async () => ({
        status: 'approved',
        approval: {deviceId: VALID, purpose: 'InitializeOnly'},
        expiresAt: Date.now() + 60_000,
        workflowId: 'mig-lab',
        planHash: 'ph',
        nonce: 'n1',
      }),
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const issuedRes = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: VALID, backupHash: 'ab'.repeat(32)}),
  });
  const issued = await issuedRes.json();
  assert.equal(issuedRes.status, 200);
  assert.equal(issued.deviceRequestId, 'req-ok');
  assert.ok(issued.DEVICE_TRUST_STATUS);
  const commit = await (await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${issued.migration.id}/commit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({consent: {ok: true}, deviceRequestId: issued.deviceRequestId}),
  })).json();
  assert.equal(commit.committed, true);
  assert.equal(commit.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(counters().committed, 1);
});

test('F09-02: abnormal mock E2E — trust inconsistent blocks authorization start', async (t) => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_A,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: {[VALID]: [OWNER_A_B58], [ORPHAN]: [OWNER_A_B58]},
  });
  assert.equal(snap.DEVICE_TRUST_STATUS, 'INCONSISTENT');
  assert.equal(snap.DEPOSIT_DEVICE_READY, false);

  let relayCalls = 0;
  const {app} = mountMigrationLab({
    deviceOwners: {[VALID]: [OWNER_A_B58], [ORPHAN]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    approvalRelay: {
      request: async () => {
        relayCalls += 1;
        return {id: 'x'};
      },
    },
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
  assert.equal(res.status, 409);
  assert.equal(relayCalls, 0);
});

test('F09-03: fault recovery — cancel mid-flight leaves zero commits', async (t) => {
  const {app, counters} = mountMigrationLab({
    deviceOwners: {[VALID]: [OWNER_A_B58]},
    deviceRegistry: fakeRegistry([VALID]),
    approvalRelay: {
      request: async () => ({id: 'req-cancel'}),
      read: async () => ({status: 'pending', approval: null, expiresAt: Date.now() + 60_000, workflowId: 'mig-lab', planHash: 'ph', nonce: 'n1'}),
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const port = server.address().port;
  const issued = await (await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/options`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({deviceId: VALID, backupHash: 'ab'.repeat(32)}),
  })).json();
  const cancel = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${issued.migration.id}`, {
    method: 'DELETE',
    headers: {'content-type': 'application/json'},
    body: '{}',
  });
  assert.equal(cancel.status, 200);
  const commit = await fetch(`http://127.0.0.1:${port}/api/account-vault/migration/${issued.migration.id}/commit`, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({consent: {ok: true}, deviceRequestId: issued.deviceRequestId}),
  });
  assert.equal(commit.status, 400);
  assert.equal(counters().committed, 0);
  assert.equal(counters().cancelled, 1);
});

test('F09-04 marker: lab suite does not claim FIELD or flip production flags', () => {
  const snap = buildDeviceTrustSnapshot({
    owner: OWNER_A,
    deviceRegistry: fakeRegistry([VALID]),
    deviceOwners: {[VALID]: [OWNER_A_B58]},
  });
  assert.equal(snap.DEVICE_TRUST_VERIFIED, false);
  assert.equal(snap.PRODUCTION_E2E_SUCCESS, false);
});
