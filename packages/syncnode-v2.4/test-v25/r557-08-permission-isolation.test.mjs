/**
 * R557-08: Permission Engine must select the plan Owner's KeyVault, refuse foreign vaults,
 * and only accept signatures produced under that vault + DeviceApproval (not a vault swap alone).
 * Gates remain unverified: DEVICE_APPROVAL_VERIFIED / PRODUCTION_E2E_SUCCESS stay false outside this lab.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {harness,A,B,KEY_A,KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createUnifiedAuthorization,APPROVED_ACTIONS} from '../../sync-node-tron/scripts/unified-workflow/unified-authorization.mjs';
import {digest,hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {accountPermissionSnapshot} from '../../sync-node-tron/scripts/native-permission-core.mjs';
import {DEFAULT_ACTIVE_OPERATIONS} from '../../sync-node-tron/scripts/native-account-core.mjs';
import {resolveAccountVaultForPlan} from '../server/resolve-account-vault.mjs';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

const PASS_A = 'r557-lab-password-A';
const PASS_B = 'r557-lab-password-B';

async function initializeVault(vault, key, password, origin) {
  const owner = deriveVaultOwner(key).hex41;
  const context = {
    id: 'migration-' + randomUUID(),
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
  await vault.initializeMigrationWithPassword(password, context, challenge, async () => {}, async (p) =>
    createVault({
      privateKeyHex: key,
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

test('R557-08 resolveVault isolates KeyVaults and refuses foreign vault for plan Owner', {timeout: 120_000}, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r557-08-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const origin = 'https://localhost:8785';
  const acl = fakeAcl();
  const serverKey = randomBytes(32);
  const deviceDir = path.join(dir, 'device');
  fs.mkdirSync(deviceDir);
  const device = pairedDevice(deviceDir);
  let h;
  const deviceOwners = {[device.deviceId]: [base58FromHex41(A), base58FromHex41(B)]};
  const deviceGate = createDeviceApprovalGate({
    registry: createV24DeviceRegistry({stateFile: device.stateFile}),
    deviceOwners,
    requireBinding: true,
    now: () => h.clock.now,
  });
  h = harness({deviceGate, allowBroadcast: false});
  t.after(() => h.store.close());

  // Chain account for B (harness defaults to A only).
  const accountB = {
    address: B,
    owner_permission: {type: 0, id: 0, permission_name: 'owner', threshold: 1, keys: [{address: B, weight: 1}]},
    active_permission: [{
      type: 2, id: 2, permission_name: 'active', threshold: 1,
      operations: DEFAULT_ACTIVE_OPERATIONS,
      keys: [{address: B, weight: 1}],
    }],
  };
  const origGetAccount = h.chain.getAccount.bind(h.chain);
  h.chain.getAccount = async (owner) => {
    const hex = hexAddress(owner);
    if (hex === B) return structuredClone(accountB);
    return origGetAccount(owner);
  };

  const legacyVault = createOwnerKeyVault({
    dir: path.join(dir, 'legacy'), serverKey, origin, rpId: 'localhost', acl, repoRoot: null, explicitMigration: true,
  });
  const accountVaults = createAccountKeyVaults({
    root: path.join(dir, 'accounts'), serverKey, origin, rpId: 'localhost',
    legacy: {vault: legacyVault}, acl, repoRoot: null,
  });
  t.after(() => {
    legacyVault.unlockSessions?.close();
    for (const o of [A, B]) accountVaults.get(o).vault.unlockSessions?.close();
  });

  await initializeVault(legacyVault, KEY_A, PASS_A, origin);
  await initializeVault(accountVaults.get(B).vault, KEY_B, PASS_B, origin);

  const resolveVault = (plan) => resolveAccountVaultForPlan(plan, accountVaults, legacyVault);
  assert.equal(resolveVault({walletAddress: A}), legacyVault);
  assert.equal(resolveVault({walletAddress: B}), accountVaults.get(B).vault);
  assert.notEqual(resolveVault({walletAddress: B}), legacyVault);

  const unified = createUnifiedAuthorization({
    store: h.store, engine: h.engine, services: h.services,
    vault: legacyVault, deviceGate, origin, now: () => h.clock.now, resolveVault,
  });
  assert.equal(unified.usesAccountVaultResolver, true);

  // A path still uses legacy vault (same Owner).
  const viewA = await h.engine.prepareActivation(h.request, h.session);
  const optsA = await unified.options(viewA.id, h.session);
  assert.equal(optsA.context.ownerAddress, A);
  assert.equal(optsA.unlockRequired, true);

  // B path: independent session + plan; must not borrow A's vault.
  const sessionB = {
    id: 'fixture-session-b',
    owner: B,
    ownerFingerprint: digest(accountPermissionSnapshot(accountB, B).owner),
    expiresAt: h.clock.now + 3_600_000,
  };
  const requestB = {...h.request, walletAddress: B};
  const viewB = await h.engine.prepareActivation(requestB, sessionB);
  assert.equal(viewB.plan.walletAddress, B);
  const optsB = await unified.options(viewB.id, sessionB);
  assert.equal(optsB.context.ownerAddress, B);
  assert.equal(optsB.context.permissionId, 3);

  // Wrong resolveVault (always returns A's vault) must fail for B.
  const hostile = createUnifiedAuthorization({
    store: h.store, engine: h.engine, services: h.services,
    vault: legacyVault, deviceGate, origin, now: () => h.clock.now,
    resolveVault: () => legacyVault,
  });
  await assert.rejects(
    () => hostile.options(viewB.id, sessionB),
    (e) => e.code === 'OWNER_VAULT_OWNER_MISMATCH' || /Owner mismatch/i.test(e.message),
  );

  // Foreign credentials: wrong password on B; A's unlockToken is not valid for B's vault.
  const unlockWrong = await accountVaults.get(B).vault.unlockPassword(PASS_A).catch(() => null);
  assert.equal(unlockWrong?.unlockToken, undefined);
  const unlockA = await legacyVault.unlockPassword(PASS_A);
  assert.throws(
    () => accountVaults.get(B).vault.requireUnlock(unlockA.unlockToken, {owner: B}),
    /expired|missing|UNLOCK/i,
  );

  const unlocked = await accountVaults.get(B).vault.unlockPassword(PASS_B);
  assert.ok(unlocked.unlockToken);
  const ctx = optsB.context;
  const deviceApproval = device.approve(
    {plan: viewB.plan, planHash: viewB.planHash},
    {workflowId: viewB.id, nonce: ctx.nonce, expiresAt: ctx.expiresAt},
  );
  const ready = await unified.authorize(
    ctx.id,
    {
      unlockToken: unlocked.unlockToken,
      deviceApproval,
      approvedActions: [...APPROVED_ACTIONS],
      planHash: ctx.planHash,
    },
    sessionB,
  );
  assert.equal(ready.status, 'READY_FOR_BROADCAST');
  assert.equal(ready.ownerAddress, B);
  assert.equal(ready.signatureEvidence?.sessionVerified, true);
  assert.equal(ready.signatureEvidence?.approvalVerified, true);
  assert.equal(ready.signatureEvidence?.transactionVerified, true);
  assert.ok(ready.signatureEvidence?.transactionId);
  assert.equal(h.sent.length, 0, 'lab: no broadcast');
});

test('R557-08 handoff reports unifiedUsesAccountVault when resolver is wired', async (t) => {
  const {createV25App} = await import('../server/v25-workflow.mjs');
  const https = await import('node:https');
  const selfsigned = (await import('selfsigned')).default;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r557-08-handoff-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const cert = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {keySize: 2048, algorithm: 'sha256'});
  const server = https.createServer({key: cert.private, cert: cert.cert});
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const origin = 'https://localhost:' + server.address().port;
  const device = pairedDevice(dir);
  let h;
  const deviceGate = createDeviceApprovalGate({
    registry: createV24DeviceRegistry({stateFile: device.stateFile}),
    deviceOwners: {[device.deviceId]: [A]},
    requireBinding: true,
    now: () => h.clock.now,
  });
  h = harness({deviceGate});
  t.after(() => h.store.close());
  const vault = {
    status: () => ({configured: true, owner: A, authMode: 'PASSWORD_V1', vaultId: 'v-a'}),
  };
  const unified = createUnifiedAuthorization({
    store: h.store, engine: h.engine, services: h.services, vault, deviceGate, origin,
    resolveVault: (plan) => {
      if (hexAddress(plan.walletAddress) !== A) throw Object.assign(new Error('foreign'), {code: 'OWNER_VAULT_OWNER_MISMATCH'});
      return vault;
    },
  });
  server.on('request', createV25App({
    engine: h.engine, services: h.services, origin, ownerVault: vault, unified,
    deviceOwners: {[device.deviceId]: [A]}, now: () => h.clock.now,
  }));
  const {Trx} = await import('../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs');
  const call = (method, url, body, token) => new Promise((resolve, reject) => {
    const u = new URL(url, origin);
    const q = https.request({
      hostname: '127.0.0.1', servername: 'localhost', port: u.port, path: u.pathname,
      method, rejectUnauthorized: false,
      headers: {origin, 'content-type': 'application/json', ...(token ? {authorization: 'Bearer ' + token} : {})},
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => resolve({status: r.statusCode, body: text ? JSON.parse(text) : null}));
    });
    q.on('error', reject);
    q.end(body ? JSON.stringify(body) : undefined);
  });
  const challenge = (await call('POST', '/api/session/challenge', {owner: A})).body;
  const login = await call('POST', '/api/session', {
    id: challenge.id,
    signatures: [await Trx.signMessageV2(challenge.message, KEY_A)],
  });
  assert.equal(login.status, 200);
  const handoff = await call('GET', '/api/owner-migration/handoff-status', undefined, login.body.token);
  assert.equal(handoff.status, 200, JSON.stringify(handoff.body));
  assert.equal(handoff.body.unifiedUsesAccountVault, true);
  assert.equal(handoff.body.vaultCryptographicIntegrityVerified, false);
});
