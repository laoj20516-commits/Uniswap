import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {createDeviceApprovalGate,createV24DeviceRegistry,createWebAuthnBoundApprovalVerifier,DEVICE_APPROVAL_ACCEPTANCE_PURPOSE} from '../scripts/unified-workflow/device-approval.mjs';
import {digest,hexAddress} from '../scripts/unified-workflow/policy.mjs';
import {MIGRATION_PURPOSE} from '../scripts/unified-workflow/owner-migration.mjs';
import {deviceIdFromCoseBytes} from '../../syncnode-v2.4/server/webauthn-device.mjs';
import {p256Passkey} from './helpers/p256-passkey.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const owner = hexAddress(A);

function ledger(t, {deviceId, credentialId, cosePublicKey, approval, challenge}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-webauthn-gate-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const stateFile = path.join(dir, 'state.json');
  const db = {
    pairings: {},
    devices: {
      [deviceId]: {
        deviceId,
        deviceType: 'webauthn',
        credentialId,
        cosePublicKey,
        signCount: 1,
        registeredAt: Date.now(),
      },
    },
    tasks: {},
    results: {},
    nonces: {},
    approvals: {[approval.id]: approval},
    webauthnChallenges: {
      [challenge.id]: {
        purpose: 'approval',
        approvalId: approval.id,
        deviceId,
        planHash: approval.planHash,
        nonce: approval.nonce,
        expiresAt: approval.expiresAt,
        consumedAt: challenge.consumedAt,
      },
    },
  };
  fs.writeFileSync(stateFile, JSON.stringify(db));
  return {dir, stateFile, db};
}

function fixture(t, {purpose = null, consumedAt = 1000, requireBinding = true} = {}) {
  const pass = p256Passkey({rpId: 'syncnode.tail99c1b6.ts.net', origin: 'https://syncnode.tail99c1b6.ts.net:8443'});
  const deviceId = deviceIdFromCoseBytes(pass.publicKeyCose);
  const credentialId = 'cred-' + deviceId.slice(0, 16);
  const cosePublicKey = Buffer.from(pass.publicKeyCose).toString('base64url');
  const plan = {id: purpose === DEVICE_APPROVAL_ACCEPTANCE_PURPOSE ? 'device-approval-acceptance' : 'wf-migration', walletAddress: owner, expiresAt: 5000, ...(purpose ? {purpose} : {})};
  const approvalRow = {
    id: 'appr-' + randomBytes(4).toString('hex'),
    deviceId,
    workflowId: plan.id,
    planHash: digest(plan),
    ownerAddress: owner,
    nonce: randomBytes(16).toString('base64url'),
    expiresAt: 4000,
    plan,
    status: 'approved',
    protocol: 'webauthn',
    receivedAt: consumedAt,
  };
  const {stateFile} = ledger(t, {
    deviceId,
    credentialId,
    cosePublicKey,
    approval: approvalRow,
    challenge: {id: 'chal-' + randomBytes(4).toString('hex'), consumedAt},
  });
  const registry = createV24DeviceRegistry({stateFile});
  const webauthn = createWebAuthnBoundApprovalVerifier({registry, deviceOwners: {[deviceId]: [A]}, requireBinding, now: () => 1000});
  const gate = createDeviceApprovalGate({registry, deviceOwners: {[deviceId]: [A]}, requireBinding, now: () => 1000, webauthn});
  const evidence = {
    protocol: 'webauthn',
    deviceId,
    ownerAddress: owner,
    workflowId: plan.id,
    planHash: approvalRow.planHash,
    nonce: approvalRow.nonce,
    expiresAt: approvalRow.expiresAt,
    credentialId,
    purpose,
    approvalId: approvalRow.id,
    challengeConsumed: true,
    receivedAt: consumedAt,
  };
  return {plan, evidence, gate, webauthn, registry, deviceId, stateFile, approvalRow};
}

test('should verify a consumed WebAuthn bound approval for a migration plan and reject acceptance reuse', async t => {
  const migration = fixture(t, {purpose: MIGRATION_PURPOSE});
  const verified = await migration.gate.verify(migration.plan, migration.evidence, 1000);
  assert.equal(verified.protocol, 'webauthn');
  assert.equal(verified.deviceId, migration.deviceId);
  assert.equal(verified.approvalId, migration.evidence.approvalId);

  const acceptance = fixture(t, {purpose: DEVICE_APPROVAL_ACCEPTANCE_PURPOSE});
  await assert.rejects(() => acceptance.gate.verify(acceptance.plan, acceptance.evidence, 1000), /cannot authorize Owner KeyVault/);

  const reused = {...migration.evidence, purpose: DEVICE_APPROVAL_ACCEPTANCE_PURPOSE, planHash: digest({...migration.plan, purpose: DEVICE_APPROVAL_ACCEPTANCE_PURPOSE})};
  await assert.rejects(() => migration.gate.verify(migration.plan, reused, 1000), /does not bind this plan|purpose does not match|cannot authorize Owner KeyVault/);
});

test('should reject unconsumed challenges, credential mismatch, expired approvals, and missing verifier', async t => {
  const s = fixture(t, {purpose: MIGRATION_PURPOSE, consumedAt: null});
  await assert.rejects(() => s.gate.verify(s.plan, {...s.evidence, challengeConsumed: true, receivedAt: null}, 1000), /challenge evidence missing or not consumed/);

  const ok = fixture(t, {purpose: MIGRATION_PURPOSE});
  await assert.rejects(() => ok.gate.verify(ok.plan, {...ok.evidence, credentialId: 'other-credential'}, 1000), /credential mismatch/);
  await assert.rejects(() => ok.gate.verify(ok.plan, ok.evidence, 5000), /expired/);
  await assert.rejects(() => ok.gate.verify(ok.plan, {...ok.evidence, challengeConsumed: false}, 1000), /was not consumed/);

  const bare = createDeviceApprovalGate({
    registry: createV24DeviceRegistry({stateFile: ok.stateFile}),
    deviceOwners: {[ok.deviceId]: [A]},
    requireBinding: true,
    now: () => 1000,
  });
  await assert.rejects(() => bare.verify(ok.plan, ok.evidence, 1000), /verifier is not configured/);
});

test('should keep COSE devices out of the P-256 publicKey path', async t => {
  const s = fixture(t, {purpose: MIGRATION_PURPOSE});
  assert.equal(s.registry.publicKeyOf(s.deviceId), null);
  assert.equal(s.registry.webauthnRecordOf(s.deviceId)?.credentialId, s.evidence.credentialId);
  assert.equal(createHash('sha256').update(Buffer.from(s.registry.webauthnRecordOf(s.deviceId).cosePublicKey, 'base64url')).digest('hex'), s.deviceId);
});
