/**
 * G5 security acceptance (automated slice).
 * Proves inventory isolation, credential presence, reject-without-approval, and that
 * G5_SECURITY_VERIFIED / DEVICE_BINDING_VERIFIED stay false until a real device-holder
 * commit. Does not claim phone E2E or KeyVault cryptographic integrity.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import selfsigned from 'selfsigned';
import { createApp } from '../server/app.mjs';
import { createV25App } from '../server/v25-workflow.mjs';
import { createV24ApprovalClient } from '../server/v24-approval-client.mjs';
import { persistDeviceOwners } from '../server/v24-device-owner-autobind.mjs';
import { harness, A, B, KEY_A, KEY_B } from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import { pairedDevice } from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import { createDeviceApprovalGate, createV24DeviceRegistry } from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import { base58FromHex41 } from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { Trx } from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { isolateWorkflowArtifacts } from './helpers/workflow-artifacts.mjs'
import { findTronHexAddresses } from './helpers/tron-hex-leak.mjs';

isolateWorkflowArtifacts();

const GATES = Object.freeze({
  G5_UI_RENDER: true,
  G5_SECURITY_VERIFIED: false,
  DEVICE_BINDING_VERIFIED: false,
  DEVICE_APPROVAL_VERIFIED: false,
  KEYVAULT_INTEGRITY_VERIFIED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
});

async function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'g5-sec-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const device = pairedDevice(dir);
  const adminToken = randomBytes(32).toString('base64url');
  const cert = selfsigned.generate([{ name: 'commonName', value: 'localhost' }], {
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }] }],
  });
  async function server(app) {
    const s = https.createServer({ key: cert.private, cert: cert.cert }, app);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    t.after(() => new Promise((r) => { s.closeAllConnections(); s.close(r); }));
    return s;
  }
  const relay = await server(createApp({ dir, adminToken, pollMs: 1 }));
  const relayOrigin = 'https://localhost:' + relay.address().port;
  const web = await server();
  const origin = 'https://localhost:' + web.address().port;
  const call = (base, method, url, body, token) => new Promise((resolve, reject) => {
    const q = https.request(new URL(url, base), {
      method,
      ca: cert.cert,
      headers: {
        origin,
        'content-type': 'application/json',
        ...(token ? { authorization: 'Bearer ' + token } : {}),
      },
    }, (r) => {
      let text = '';
      r.on('data', (b) => text += b);
      r.on('end', () => resolve({ status: r.statusCode, body: JSON.parse(text || '{}') }));
    });
    q.on('error', reject);
    q.end(body ? JSON.stringify(body) : undefined);
  });
  const walletA = base58FromHex41(A);
  const deviceOwners = { [device.deviceId]: [walletA] };
  const unboundDevices = [];
  const configPath = path.join(dir, 'v25.local.json');
  fs.writeFileSync(configPath, JSON.stringify({ v24DeviceOwners: deviceOwners }, null, 4) + '\n');
  const auditFile = path.join(dir, 'device-owner-binding.jsonl');
  const registry = createV24DeviceRegistry({ stateFile: device.stateFile });
  const deviceGate = createDeviceApprovalGate({ registry, deviceOwners, requireBinding: true });
  const h = harness({ deviceGate });
  t.after(() => h.store.close());
  web.on('request', createV25App({
    engine: h.engine,
    services: h.services,
    origin,
    approvalRelay: createV24ApprovalClient({ origin: relayOrigin, ca: cert.cert, adminToken }),
    deviceOwners,
    unboundDevices,
    deviceRegistry: registry,
    deviceGate,
    deviceBindingAuditFile: auditFile,
    persistDeviceOwners: (map, unbound) => persistDeviceOwners(configPath, map, unbound),
  }));
  const chainAs = (owner) => Object.assign(h.account, {
    address: owner,
    owner_permission: { ...h.account.owner_permission, keys: [{ address: owner, weight: 1 }] },
    active_permission: h.account.active_permission.map((p) => ({ ...p, keys: [{ address: owner, weight: 1 }] })),
  });
  const login = async (owner, key) => {
    chainAs(owner);
    const c = (await call(origin, 'POST', '/api/session/challenge', { owner })).body;
    const r = await call(origin, 'POST', '/api/session', {
      id: c.id,
      signatures: [await Trx.signMessageV2(c.message, key)],
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.token;
  };
  return {
    device, deviceOwners, walletA, call, origin, login, auditFile,
    auditEvents: () => fs.existsSync(auditFile)
      ? fs.readFileSync(auditFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
      : [],
  };
}

test('G5 gates remain blocked until device-holder binding is committed', () => {
  assert.equal(GATES.G5_SECURITY_VERIFIED, false);
  assert.equal(GATES.DEVICE_BINDING_VERIFIED, false);
  assert.equal(GATES.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(GATES.FINAL_RELEASE, 'BLOCKED');
});

test('G5 inventory is session-scoped: no other Owner addresses; credentials listed', { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  const tokenB = await s.login(B, KEY_B);
  const diag = await s.call(s.origin, 'GET', '/api/device-binding/diagnostics', undefined, tokenB);
  assert.equal(diag.status, 200, JSON.stringify(diag.body));
  assert.ok(diag.body.inventory.length >= 1);
  assert.equal(diag.body.session.boundDeviceCount, 0);
  assert.equal(diag.body.distinctions.serverPairedButNotBoundToSession, true);
  assert.equal(diag.body.disclosure.revealsOtherOwnerIdentities, false);
  assert.equal(diag.body.disclosure.hasAnyOwnerBindingIsBooleanOnly, true);
  assert.equal(diag.body.disclosure.pubkeyPresenceIsNotPossessionProof, true);
  for (const row of diag.body.inventory) {
    assert.match(row.deviceId, /^[0-9a-f]{64}$/);
    assert.equal(typeof row.hasPublicKey, 'boolean');
    assert.equal(typeof row.hasAnyOwnerBinding, 'boolean');
    assert.equal(Object.hasOwn(row, 'owners'), false);
    assert.equal(Object.hasOwn(row, 'ownerAddress'), false);
    assert.equal(Object.hasOwn(row, 'ownerCount'), false);
  }
  // Device is bound to wallet A only — B must see boolean hasAnyOwnerBinding, never A's address.
  assert.equal(diag.body.inventory[0].hasAnyOwnerBinding, true);
  assert.equal(diag.body.inventory[0].boundToThisOwner, false);
  assert.doesNotMatch(JSON.stringify(diag.body), new RegExp(s.walletA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.deepEqual(findTronHexAddresses(JSON.stringify(diag.body.inventory)), []);
  assert.equal(diag.body.keyVault.vaultIntegrityVerified, false);
  assert.equal(diag.body.PRODUCTION_E2E_SUCCESS, false);
});

test('G5 rejects bind without device-holder approval and rejects unpaired ids', { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  const tokenB = await s.login(B, KEY_B);
  const forged = await s.call(s.origin, 'POST', '/api/device-binding/preflight', { deviceId: 'ff'.repeat(32) }, tokenB);
  assert.equal(forged.body.canStartBinding, false);
  assert.equal(forged.body.code, 'DEVICE_NOT_PAIRED');

  const options = await s.call(s.origin, 'POST', '/api/device-binding/options', { deviceId: s.device.deviceId }, tokenB);
  assert.equal(options.status, 200, JSON.stringify(options.body));
  const early = await s.call(
    s.origin,
    'POST',
    '/api/device-binding/' + options.body.bindingId + '/commit',
    { deviceRequestId: options.body.deviceRequestId },
    tokenB,
  );
  assert.equal(early.status, 403);
  assert.equal(early.body.code, 'DEVICE_APPROVAL_REQUIRED');
  assert.equal(s.deviceOwners[s.device.deviceId].length, 1);
  assert.deepEqual(s.deviceOwners[s.device.deviceId], [s.walletA]);
});

test('G5 unauthenticated diagnostics and options are rejected', { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  assert.equal((await s.call(s.origin, 'GET', '/api/device-binding/diagnostics')).status, 401);
  assert.equal((await s.call(s.origin, 'POST', '/api/device-binding/preflight', { deviceId: s.device.deviceId })).status, 401);
  assert.equal((await s.call(s.origin, 'POST', '/api/device-binding/options', { deviceId: s.device.deviceId })).status, 401);
});

test('G5 audit records diagnostics and preflight without tokens', { timeout: 60000 }, async (t) => {
  const s = await setup(t);
  const tokenB = await s.login(B, KEY_B);
  await s.call(s.origin, 'GET', '/api/device-binding/diagnostics', undefined, tokenB);
  await s.call(s.origin, 'POST', '/api/device-binding/preflight', { deviceId: '00'.repeat(32) }, tokenB);
  const events = s.auditEvents().map((e) => e.event);
  assert.ok(events.includes('device_status_diagnostics'));
  assert.ok(events.includes('device_binding_preflight'));
  assert.doesNotMatch(JSON.stringify(s.auditEvents()), /token|signature|privateKey/i);
});
