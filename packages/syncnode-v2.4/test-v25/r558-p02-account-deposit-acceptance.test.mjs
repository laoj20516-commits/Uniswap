/**
 * R5.58 P02 lab acceptance — experimental Owner B only (not TZGYY / not production claim).
 * ECDH account-vault handoff → InitializeOnly → integrity → isolation.
 * PRODUCTION_E2E_SUCCESS stays false; LAB_P02_DEPOSIT_ACCEPTANCE evidence only.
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
import {verifyOwnerKeyVaultCryptographic} from '../server/vault-integrity.mjs';
import {harness, A, B, KEY_A, KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {
  createDeviceApprovalGate,
  createV24DeviceRegistry,
  DEVICE_OWNER_BINDING_PURPOSE,
} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {createOwnerBackupDeposit} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-deposit.mjs';
import {createOwnerMigration} from '../../sync-node-tron/scripts/unified-workflow/owner-migration.mjs';
import {encryptDepositPayload} from '../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {createWindowsDpapi} from '../../sync-node-tron/scripts/unified-workflow/windows-dpapi.mjs';
import {digest, hexAddress, canonical} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {DEFAULT_ACTIVE_OPERATIONS} from '../../sync-node-tron/scripts/native-account-core.mjs';
import {ethers, Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

const PASS_B = 'r558-p02-lab-B-' + randomBytes(8).toString('hex');
const PASS_WRONG = 'r558-p02-wrong-' + randomBytes(8).toString('hex');

test('R558 P02 lab: experimental V3 ECDH deposit → InitializeOnly → integrity + isolation', {timeout: 180_000}, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r558-p02-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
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
  // Real CurrentUser DPAPI — migration.issue unseals via createWindowsDpapi() (no inject hook).
  const dpapi = createWindowsDpapi();

  const accountVaults = createAccountKeyVaults({
    root: path.join(dir, 'accounts'),
    serverKey,
    origin,
    rpId: 'localhost',
    legacy: {vault: legacyVault},
    acl,
    repoRoot: null,
    counterStore: h.store.counterStore,
    createDeposit: ({owner, vault, backupSource}) => createOwnerBackupDeposit({
      backupFile: backupSource.file,
      passwordFile: backupSource.passwordFile,
      expectedOwner: owner,
      deviceRegistry: registry,
      deviceOwners,
      acl,
      repoRoot: null,
      dpapi,
      now: () => h.clock.now,
      vaultConfigured: () => vault.status().configured === true,
    }),
    createMigration: ({owner, vault, backupSource}) => createOwnerMigration({
      vault,
      engine: h.engine,
      services: h.services,
      store: h.store,
      deviceGate,
      origin,
      expectedOwner: owner,
      backupSource,
      acl,
      repoRoot: null,
      now: () => h.clock.now,
      ttlMs: 900_000,
    }),
  });
  t.after(() => {
    legacyVault.unlockSessions?.close();
    for (const o of [A, B]) accountVaults.peek(o)?.vault.unlockSessions?.close();
    for (const o of [A, B]) accountVaults.peek(o)?.deposit?.close?.();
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
      active_permission: [{
        type: 2, id: 2, permission_name: 'active', threshold: 1,
        operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{address: A, weight: 1}],
      }],
    });
    const c = (await api('POST', '/api/session/challenge', {owner})).body;
    const r = await api('POST', '/api/session', {id: c.id, signatures: [await Trx.signMessageV2(c.message, key)]});
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.token;
  };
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

  // --- bind experimental Owner B ---
  const tokenB = await login(B, KEY_B);
  const bindOpts = await api('POST', '/api/device-binding/options', {deviceId: device.deviceId}, tokenB);
  assert.equal(bindOpts.status, 200, JSON.stringify(bindOpts.body));
  const bindRow = await poll();
  assert.equal(bindRow.plan.purpose, DEVICE_OWNER_BINDING_PURPOSE);
  await phoneApproves(bindRow);
  const bound = await api('POST', `/api/device-binding/${bindOpts.body.bindingId}/commit`, {
    deviceRequestId: bindRow.id,
  }, tokenB);
  assert.equal(bound.status, 200, JSON.stringify(bound.body));

  let handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, tokenB)).body;
  assert.equal(handoff.deviceBindingStatus, 'BOUND');
  assert.equal(handoff.depositReady, false);
  assert.equal(handoff.turn, 'ACCOUNT_KEYVAULT_REQUIRED');

  // --- wrong-owner V3 must fail closed ---
  const wrongKs = ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x' + KEY_A), PASS_WRONG, {scrypt: {N: 1024, r: 8, p: 1}});
  const wrongHash = createHash('sha256').update(wrongKs).digest('hex');
  const badSession = await api('POST', '/api/account-vault/handoff/session', signed(envelope('/api/owner-backup/deposit/session')), tokenB);
  assert.equal(badSession.status, 200, JSON.stringify(badSession.body));
  const badUpload = encryptDepositPayload(badSession.body.session.serverPublicKey, badSession.body.session, {
    keystore: wrongKs, password: PASS_WRONG,
  });
  const badCommit = await api('POST', '/api/account-vault/handoff/commit', signed(envelope('/api/owner-backup/deposit/commit', {
    depositId: badSession.body.session.id,
    backupHash: wrongHash,
    upload: badUpload,
  })), tokenB);
  assert.notEqual(badCommit.status, 200);
  assert.match(JSON.stringify(badCommit.body), /BACKUP_ADDRESS_MISMATCH|mismatch|Owner|address/i);

  // --- matching experimental V3 ECDH deposit ---
  const keystore = ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x' + KEY_B), PASS_B, {scrypt: {N: 1024, r: 8, p: 1}});
  const backupHash = createHash('sha256').update(keystore).digest('hex');
  const sessionRes = await api('POST', '/api/account-vault/handoff/session', signed(envelope('/api/owner-backup/deposit/session')), tokenB);
  assert.equal(sessionRes.status, 200, JSON.stringify(sessionRes.body));
  assert.equal(hexAddress(sessionRes.body.session.ownerAddress), B);
  const upload = encryptDepositPayload(sessionRes.body.session.serverPublicKey, sessionRes.body.session, {
    keystore, password: PASS_B,
  });
  const deposited = await api('POST', '/api/account-vault/handoff/commit', signed(envelope('/api/owner-backup/deposit/commit', {
    depositId: sessionRes.body.session.id,
    backupHash,
    upload,
  })), tokenB);
  assert.equal(deposited.status, 200, JSON.stringify(deposited.body));
  assert.equal(deposited.body.deposited, true);
  assert.equal(deposited.body.backupHash, backupHash);
  assert.equal(hexAddress(deposited.body.ownerAddress), B);

  handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, tokenB)).body;
  assert.equal(handoff.depositReady, true);
  assert.equal(handoff.backupHash, backupHash);
  assert.equal(handoff.vaultConfigured, false);

  // --- InitializeOnly via account-vault migration ---
  const statusBeforeInit = await api('GET', '/api/account-vault/status', undefined, tokenB);
  assert.equal(statusBeforeInit.status, 200, JSON.stringify(statusBeforeInit.body));
  assert.equal(statusBeforeInit.body.backupReady, true, JSON.stringify(statusBeforeInit.body));
  assert.equal(statusBeforeInit.body.backupHash, backupHash);
  assert.ok(deviceOwners[device.deviceId]?.some((o) => {
    try { return hexAddress(o) === B; } catch { return false; }
  }), JSON.stringify(deviceOwners[device.deviceId]));
  const bundleB = accountVaults.get(B);
  assert.ok(bundleB.migration, 'createMigration must attach migration service');
  assert.ok(bundleB.deposit, 'createDeposit must attach deposit service');
  const live = bundleB.vault.acquisitionStatus();
  assert.equal(live.supported, true, JSON.stringify(live));
  assert.equal(live.sha256, backupHash);
  const issued = await api('POST', '/api/account-vault/migration/options', {
    deviceId: device.deviceId, backupHash,
  }, tokenB);
  assert.equal(issued.status, 200, JSON.stringify({issued: issued.body, live, owners: deviceOwners[device.deviceId]}));
  await phoneApproves(await poll());
  const consent = {
    migrationId: issued.body.migration.id,
    intentHash: digest(issued.body.migration),
    consentToServerCustody: true,
    scope: 'INITIALIZE_ONLY_NO_TRANSACTION',
  };
  const committed = await api('POST', `/api/account-vault/migration/${issued.body.migration.id}/commit`, {
    consent, deviceRequestId: issued.body.deviceRequestId,
  }, tokenB);
  assert.equal(committed.status, 200, JSON.stringify(committed.body));

  const vaultB = accountVaults.get(B).vault;
  assert.equal(vaultB.status().configured, true);
  assert.equal(hexAddress(vaultB.status().owner), B);

  handoff = (await api('GET', '/api/owner-migration/handoff-status', undefined, tokenB)).body;
  assert.equal(handoff.vaultConfigured, true);
  assert.equal(handoff.vaultOwnerMatchesSession, true);
  assert.equal(handoff.vaultScope, 'account');

  // --- integrity (lab once; production gate stays false) ---
  const unlocked = await vaultB.unlockPassword(PASS_B);
  const crypto = await verifyOwnerKeyVaultCryptographic(vaultB, B, {
    unlockToken: unlocked.unlockToken, origin, now: () => h.clock.now,
  });
  assert.equal(crypto.cryptographicVerified, true);
  const httpCrypto = await api('POST', '/api/account-vault/integrity/verify', {
    unlockToken: unlocked.unlockToken,
  }, tokenB);
  assert.equal(httpCrypto.status, 200);
  assert.equal(httpCrypto.body.cryptographicVerified, true);
  assert.equal(httpCrypto.body.keyvaultCryptographicVerified, false);
  assert.equal(httpCrypto.body.productionE2eSuccess, false);

  // --- isolation: Owner A session cannot read B account vault ---
  const tokenA = await login(A, KEY_A);
  const cross = await api('GET', '/api/account-vault/status', undefined, tokenA);
  // A may get legacy or empty account vault — must not report B configured as matching A session owner
  if (cross.status === 200) {
    assert.notEqual(hexAddress(cross.body.owner || ''), B);
  }

  const evidence = {
    phase: 'R558_P02_ACCOUNT_DEPOSIT_ACCEPTANCE',
    LAB_P02_DEPOSIT_ACCEPTANCE: true,
    LAB_E2E_SUCCESS: false,
    PRODUCTION_E2E_SUCCESS: false,
    FINAL_RELEASE: 'BLOCKED',
    KEYVAULT_CRYPTOGRAPHIC_VERIFIED: false,
    lab: {
      experimentalOwner: base58FromHex41(B),
      ecdhDeposit: true,
      wrongOwnerRejected: true,
      initializeOnly: true,
      cryptographicVerifiedOnce: true,
      broadcastSent: false,
      notProductionWalletClaim: true,
      notTzgyyFieldClaim: true,
    },
  };
  evidence.sha256 = createHash('sha256').update(JSON.stringify({...evidence, sha256: null})).digest('hex');
  fs.writeFileSync(path.join(dir, 'LAB_P02_DEPOSIT_ACCEPTANCE.json'), JSON.stringify(evidence, null, 2) + '\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'LAB_P02_DEPOSIT_ACCEPTANCE.json'), 'utf8')).PRODUCTION_E2E_SUCCESS, false);
});
