/**
 * Local HTTP probe for the bound + account-vault-missing state.
 * Lab keys only. Does not flip production cryptographic flags.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes, randomUUID, sign} from 'node:crypto';
import selfsigned from 'selfsigned';
import {createApp} from '../server/app.mjs';
import {createV25App} from '../server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../server/v24-approval-client.mjs';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {persistDeviceOwners} from '../server/v24-device-owner-autobind.mjs';
import {harness, A, B, KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {
  createDeviceApprovalGate,
  createV24DeviceRegistry,
  DEVICE_OWNER_BINDING_PURPOSE,
} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {canonical, hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {DEFAULT_ACTIVE_OPERATIONS} from '../../sync-node-tron/scripts/native-account-core.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';

isolateWorkflowArtifacts();

const PASS_B = 'vault-probe-lab-' + randomBytes(8).toString('hex');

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

test('password integrity probe reports NOT_CONFIGURED, then verifies and relocks a lab vault', {timeout: 120_000}, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-password-probe-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const device = pairedDevice(dir);
  const adminToken = randomBytes(32).toString('base64url');
  const cert = selfsigned.generate([{name: 'commonName', value: 'localhost'}], {
    keySize: 2048,
    algorithm: 'sha256',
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
  h.chain.getAccount = async (owner) => (hexAddress(owner) === B ? structuredClone(accountB) : origGet(owner));

  const acl = fakeAcl();
  const serverKey = randomBytes(32);
  const legacyVault = createOwnerKeyVault({
    dir: path.join(dir, 'legacy'), serverKey, origin, rpId: 'localhost', acl, repoRoot: null, explicitMigration: true,
  });
  const accountVaults = createAccountKeyVaults({
    root: path.join(dir, 'accounts'),
    serverKey,
    origin,
    rpId: 'localhost',
    legacy: {vault: legacyVault},
    acl,
    repoRoot: null,
    counterStore: h.store.counterStore,
  });
  t.after(() => {
    legacyVault.unlockSessions?.close();
    accountVaults.peek(B)?.vault.unlockSessions?.close();
  });

  web.on('request', createV25App({
    engine: h.engine, services: h.services, origin,
    ownerVault: legacyVault, accountVaults,
    approvalRelay: createV24ApprovalClient({origin: relayOrigin, ca: cert.cert, adminToken}),
    deviceOwners, unboundDevices: [], deviceRegistry: registry, deviceGate,
    deviceBindingAuditFile: path.join(dir, 'device-owner-binding.jsonl'),
    broadcastEnabled: false, signerReady: false,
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
      r.on('data', (b) => { text += b; });
      r.on('end', () => resolve({status: r.statusCode, body: text ? JSON.parse(text) : null}));
    });
    q.on('error', reject);
    q.end(body ? JSON.stringify(body) : undefined);
  });
  const api = (method, url, body, token) => call(origin, method, url, body, token);

  Object.assign(h.account, structuredClone(accountB));
  const challenge = (await api('POST', '/api/session/challenge', {owner: B})).body;
  const login = await api('POST', '/api/session', {
    id: challenge.id,
    signatures: [await Trx.signMessageV2(challenge.message, KEY_B)],
  });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const token = login.body.token;

  const bindOpts = await api('POST', '/api/device-binding/options', {deviceId: device.deviceId}, token);
  assert.equal(bindOpts.status, 200, JSON.stringify(bindOpts.body));
  const signed = (payload) => {
    const data = Buffer.from(canonical({deviceId: device.deviceId, ...payload}));
    return {
      deviceId: device.deviceId,
      payload: data.toString('base64'),
      signature: sign('sha256', data, device.privateKey).toString('base64'),
    };
  };
  const envelope = (action, extra = {}) => ({
    action, timestamp: h.clock.now, nonce: randomUUID().replace(/-/g, '') + 'aa', ...extra,
  });
  const poll = await call(relayOrigin, 'POST', '/device/approval/poll', signed(envelope('/device/approval/poll')));
  const row = poll.body.approval;
  assert.equal(row.plan.purpose, DEVICE_OWNER_BINDING_PURPOSE);
  const approval = device.approve({plan: row.plan, planHash: row.planHash}, {
    workflowId: row.workflowId, nonce: row.nonce, expiresAt: row.expiresAt,
  });
  const approved = await call(relayOrigin, 'POST', '/device/approval/result', signed({
    ...envelope('/device/approval/result'), approvalId: row.id, approval,
  }));
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const bound = await api('POST', `/api/device-binding/${bindOpts.body.bindingId}/commit`, {
    deviceRequestId: row.id,
  }, token);
  assert.equal(bound.status, 200, JSON.stringify(bound.body));

  const handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, token)).body;
  assert.equal(handoff.deviceBindingStatus, 'BOUND');
  assert.equal(handoff.turn, 'ACCOUNT_KEYVAULT_REQUIRED');
  assert.equal(handoff.vaultConfigured, false);

  const missing = await api('POST', '/api/account-vault/integrity/verify', {password: PASS_B}, token);
  assert.equal(missing.status, 409, JSON.stringify(missing.body));
  assert.equal(missing.body.code, 'NOT_CONFIGURED');
  assert.equal(missing.body.cryptographicVerified, false);
  assert.equal(missing.body.keyvaultCryptographicVerified, false);
  assert.equal(missing.body.productionE2eSuccess, false);

  const vaultB = accountVaults.get(B).vault;
  await initializeVault(vaultB, KEY_B, PASS_B, origin);
  assert.equal(vaultB.status().configured, true);

  const wrong = await api('POST', '/api/account-vault/integrity/verify', {password: PASS_B + '-wrong'}, token);
  assert.equal(wrong.status, 401, JSON.stringify(wrong.body));
  assert.equal(typeof wrong.body.code, 'string');
  assert.notEqual(wrong.body.code, 'HTTP_409');
  assert.equal(wrong.body.cryptographicVerified, false);
  assert.equal(vaultB.unlockStatus(B).unlocked, false);

  const ok = await api('POST', '/api/account-vault/integrity/verify', {password: PASS_B}, token);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.cryptographicVerified, true);
  assert.equal(ok.body.reason, 'CRYPTO_OK');
  assert.equal(ok.body.code, 'CRYPTO_OK');
  assert.equal(ok.body.keyvaultCryptographicVerified, false);
  assert.equal(ok.body.productionE2eSuccess, false);
  assert.equal(vaultB.unlockStatus(B).unlocked, false);

  const tokenPath = await api('POST', '/api/account-vault/integrity/verify', {unlockToken: 'not-a-token'}, token);
  assert.equal(tokenPath.status, 200, JSON.stringify(tokenPath.body));
  assert.equal(tokenPath.body.cryptographicVerified, false);
  assert.equal(tokenPath.body.reason, 'UNLOCK_TOKEN_REJECTED');
});
