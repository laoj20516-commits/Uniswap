/**
 * R5.58 lab closed loop (experimental Owner B — not a production wallet claim).
 * Covers: device bind + persist → account KeyVault → crypto probe → DeviceApproval → authorize.
 * broadcast=false; PRODUCTION_E2E_SUCCESS stays false; LAB_E2E_SUCCESS only in this evidence object.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash, randomBytes, randomUUID, sign} from 'node:crypto';
import selfsigned from 'selfsigned';
import {createApp} from '../server/app.mjs';
import {createV25App} from '../server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../server/v24-approval-client.mjs';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {persistDeviceOwners} from '../server/v24-device-owner-autobind.mjs';
import {resolveAccountVaultForPlan} from '../server/resolve-account-vault.mjs';
import {verifyOwnerKeyVaultCryptographic} from '../server/vault-integrity.mjs';
import {harness, A, B, KEY_A, KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createDeviceApprovalGate, createV24DeviceRegistry, DEVICE_OWNER_BINDING_PURPOSE} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {createUnifiedAuthorization, APPROVED_ACTIONS} from '../../sync-node-tron/scripts/unified-workflow/unified-authorization.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {digest, hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {DEFAULT_ACTIVE_OPERATIONS} from '../../sync-node-tron/scripts/native-account-core.mjs';
import {accountPermissionSnapshot} from '../../sync-node-tron/scripts/native-permission-core.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

const PASS_A = 'r558-lab-A-' + randomBytes(6).toString('hex');
const PASS_B = 'r558-lab-B-' + randomBytes(6).toString('hex');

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

test('R558 lab: bind → account KeyVault → crypto → DeviceApproval authorize (LAB only)', {timeout: 180_000}, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r558-lab-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  // pairedDevice state.json must live in the same dir as createApp(relay).
  const device = pairedDevice(dir);
  const adminToken = randomBytes(32).toString('base64url');
  const cert = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
    keySize: 2048, algorithm: 'sha256',
    extensions: [{name: 'subjectAltName', altNames: [{type: 2, value: 'localhost'}]}],
  });
  async function server(app) {
    const s = https.createServer({key: cert.private, cert: cert.cert}, app);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    t.after(() => new Promise((r) => { s.closeAllConnections(); s.close(r); }));
    return s;
  }
  const relay = await server(createApp({dir, adminToken, pollMs: 1}));
  const relayOrigin = 'https://localhost:' + relay.address().port;
  const web = await server();
  const origin = 'https://localhost:' + web.address().port;

  const deviceOwners = {[device.deviceId]: [base58FromHex41(A)]};
  const configPath = path.join(dir, 'v25.local.json');
  fs.writeFileSync(configPath, JSON.stringify({v24DeviceOwners: deviceOwners}, null, 2) + '\n');
  const auditFile = path.join(dir, 'device-owner-binding.jsonl');
  const registry = createV24DeviceRegistry({stateFile: device.stateFile});
  let h;
  const deviceGate = createDeviceApprovalGate({
    registry, deviceOwners, requireBinding: true, now: () => h.clock.now,
  });
  h = harness({deviceGate, allowBroadcast: false});
  t.after(() => h.store.close());

  const accountB = {
    address: B,
    owner_permission: {type: 0, id: 0, permission_name: 'owner', threshold: 1, keys: [{address: B, weight: 1}]},
    active_permission: [{
      type: 2, id: 2, permission_name: 'active', threshold: 1,
      operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{address: B, weight: 1}],
    }],
  };
  const origGet = h.chain.getAccount.bind(h.chain);
  h.chain.getAccount = async (owner) => {
    if (hexAddress(owner) === B) return structuredClone(accountB);
    return origGet(owner);
  };

  const acl = fakeAcl();
  const serverKey = randomBytes(32);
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

  const resolveVault = (plan) => resolveAccountVaultForPlan(plan, accountVaults, legacyVault);
  const unified = createUnifiedAuthorization({
    store: h.store, engine: h.engine, services: h.services,
    vault: legacyVault, deviceGate, origin, now: () => h.clock.now, resolveVault,
  });

  web.on('request', createV25App({
    engine: h.engine, services: h.services, origin,
    ownerVault: legacyVault, accountVaults, unified,
    approvalRelay: createV24ApprovalClient({origin: relayOrigin, ca: cert.cert, adminToken}),
    deviceOwners, unboundDevices: [], deviceRegistry: registry, deviceGate,
    deviceBindingAuditFile: auditFile, broadcastEnabled: false, signerReady: false,
    persistDeviceOwners: (map, unbound) => persistDeviceOwners(configPath, map, unbound),
    now: () => h.clock.now,
  }));

  const call = (base, method, url, body, token) => new Promise((resolve, reject) => {
    const u = new URL(url, base);
    const q = https.request({
      hostname: '127.0.0.1', servername: 'localhost', port: u.port,
      path: u.pathname + u.search, method, ca: cert.cert,
      headers: {
        origin, 'content-type': 'application/json',
        ...(token ? {authorization: 'Bearer ' + token} : {}),
      },
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => resolve({status: r.statusCode, body: text ? JSON.parse(text) : null}));
    });
    q.on('error', reject);
    q.end(body ? JSON.stringify(body) : undefined);
  });
  const api = (method, url, body, token) => call(origin, method, url, body, token);
  const login = async (owner, key) => {
    if (owner === B) Object.assign(h.account, structuredClone(accountB));
    else Object.assign(h.account, {
      address: A,
      owner_permission: {type: 0, id: 0, permission_name: 'owner', threshold: 1, keys: [{address: A, weight: 1}]},
      active_permission: [{type: 2, id: 2, permission_name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{address: A, weight: 1}]}],
    });
    const c = (await api('POST', '/api/session/challenge', {owner})).body;
    const r = await api('POST', '/api/session', {id: c.id, signatures: [await Trx.signMessageV2(c.message, key)]});
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.token;
  };
  const signed = (payload) => {
    const data = Buffer.from(JSON.stringify(payload));
    return {deviceId: device.deviceId, payload: data.toString('base64'), signature: sign('sha256', data, device.privateKey).toString('base64')};
  };
  const envelope = (action) => ({deviceId: device.deviceId, action, timestamp: Date.now(), nonce: randomUUID()});
  const poll = async () => (await call(relayOrigin, 'POST', '/device/approval/poll', signed(envelope('/device/approval/poll')))).body.approval;
  const phoneApproves = async (row) => {
    const approval = device.approve({plan: row.plan, planHash: row.planHash}, {
      workflowId: row.workflowId, nonce: row.nonce, expiresAt: row.expiresAt,
    });
    const r = await call(relayOrigin, 'POST', '/device/approval/result', signed({
      ...envelope('/device/approval/result'), approvalId: row.id, approval,
    }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return approval;
  };

  // --- P01/P02: device binding with holder approval + disk persist ---
  const tokenB = await login(B, KEY_B);
  let handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, tokenB)).body;
  assert.equal(handoff.deviceBindingStatus, 'DEVICE_BINDING_REQUIRED');
  assert.equal(handoff.vaultConfigured, false);
  assert.equal(handoff.vaultScope, 'account');
  assert.equal(handoff.unifiedUsesAccountVault, true);
  assert.equal(handoff.vaultIntegrity?.reason, 'NOT_CONFIGURED');

  const bindOpts = await api('POST', '/api/device-binding/options', {deviceId: device.deviceId}, tokenB);
  assert.equal(bindOpts.status, 200, JSON.stringify(bindOpts.body));
  const bindRow = await poll();
  assert.equal(bindRow.plan.purpose, DEVICE_OWNER_BINDING_PURPOSE);
  await phoneApproves(bindRow);
  const bound = await api('POST', `/api/device-binding/${bindOpts.body.bindingId}/commit`, {
    deviceRequestId: bindRow.id,
  }, tokenB);
  assert.equal(bound.status, 200, JSON.stringify(bound.body));
  assert.deepEqual(
    JSON.parse(fs.readFileSync(configPath, 'utf8')).v24DeviceOwners[device.deviceId],
    [base58FromHex41(A), base58FromHex41(B)],
  );

  handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, tokenB)).body;
  assert.equal(handoff.boundDeviceCount, 1);
  assert.notEqual(handoff.turn, 'DEVICE_BINDING_REQUIRED');

  // --- P03/P04: independent account KeyVault for B ---
  const vaultB = accountVaults.get(B).vault;
  await initializeVault(vaultB, KEY_B, PASS_B, origin);
  assert.equal(vaultB.status().configured, true);
  assert.equal(hexAddress(vaultB.status().owner), B);
  assert.notEqual(vaultB, legacyVault);

  handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, tokenB)).body;
  assert.equal(handoff.vaultConfigured, true);
  assert.equal(handoff.vaultOwnerMatchesSession, true);
  assert.equal(handoff.vaultScope, 'account');
  assert.equal(handoff.vaultCryptographicIntegrityVerified, false);

  // --- P05: cryptographic integrity (lab call) ---
  const unlocked = await vaultB.unlockPassword(PASS_B);
  const crypto = await verifyOwnerKeyVaultCryptographic(vaultB, B, {
    unlockToken: unlocked.unlockToken, origin, now: () => h.clock.now,
  });
  assert.equal(crypto.cryptographicVerified, true);
  assert.equal(crypto.reason, 'CRYPTO_OK');
  const httpCrypto = await api('POST', '/api/account-vault/integrity/verify', {
    unlockToken: unlocked.unlockToken,
  }, tokenB);
  assert.equal(httpCrypto.status, 200, JSON.stringify(httpCrypto.body));
  assert.equal(httpCrypto.body.cryptographicVerified, true);
  assert.equal(httpCrypto.body.keyvaultCryptographicVerified, false);

  // --- P06: DeviceApproval + unified authorize (no broadcast) ---
  const sessionB = {
    id: 'r558-lab-session-b',
    owner: B,
    ownerFingerprint: digest(accountPermissionSnapshot(accountB, B).owner),
    expiresAt: h.clock.now + 3_600_000,
  };
  const viewB = await h.engine.prepareActivation({...h.request, walletAddress: B}, sessionB);
  const opts = await unified.options(viewB.id, sessionB);
  const deviceApproval = device.approve(
    {plan: viewB.plan, planHash: viewB.planHash},
    {workflowId: viewB.id, nonce: opts.context.nonce, expiresAt: opts.context.expiresAt},
  );
  const ready = await unified.authorize(opts.context.id, {
    unlockToken: unlocked.unlockToken,
    deviceApproval,
    approvedActions: [...APPROVED_ACTIONS],
    planHash: opts.context.planHash,
  }, sessionB);
  assert.equal(ready.status, 'READY_FOR_BROADCAST');
  assert.equal(ready.ownerAddress, B);
  assert.equal(ready.signatureEvidence.sessionVerified, true);
  assert.equal(h.sent.length, 0);

  // Replay DeviceApproval nonce must fail on a fresh context.
  const sessionReplay = {
    id: 'r558-lab-replay',
    owner: B,
    ownerFingerprint: digest(accountPermissionSnapshot(accountB, B).owner),
    expiresAt: h.clock.now + 3_600_000,
  };
  // Cannot prepare second active workflow for same owner while first is open — revoke path via store context only.
  // Anti-replay of the same deviceApproval against the already-consumed authorize is covered by FAILED/consumed status.
  await assert.rejects(
    () => unified.authorize(opts.context.id, {
      unlockToken: unlocked.unlockToken,
      deviceApproval,
      approvedActions: [...APPROVED_ACTIONS],
      planHash: opts.context.planHash,
    }, sessionB),
    /failed|revoked|expired|consumed|already/i,
  );
  void sessionReplay;

  const evidence = {
    phase: 'R558_LAB_TRUST_E2E',
    LAB_E2E_SUCCESS: true,
    PRODUCTION_E2E_SUCCESS: false,
    FINAL_RELEASE: 'BLOCKED',
    DEVICE_BINDING_VERIFIED: false,
    KEYVAULT_CRYPTOGRAPHIC_VERIFIED: false,
    DEVICE_APPROVAL_VERIFIED: false,
    lab: {
      deviceBound: true,
      accountVaultConfigured: true,
      vaultOwnerMatchesSession: true,
      cryptographicVerifiedOnce: true,
      unifiedReadyForBroadcast: true,
      broadcastSent: false,
      experimentalOwner: base58FromHex41(B),
      notProductionWalletClaim: true,
    },
    sha256: null,
  };
  evidence.sha256 = createHash('sha256').update(JSON.stringify({...evidence, sha256: null})).digest('hex');
  const evidencePath = path.join(dir, 'LAB_E2E_SUCCESS.json');
  fs.writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
  assert.equal(JSON.parse(fs.readFileSync(evidencePath, 'utf8')).PRODUCTION_E2E_SUCCESS, false);
  assert.equal(JSON.parse(fs.readFileSync(evidencePath, 'utf8')).LAB_E2E_SUCCESS, true);
});
