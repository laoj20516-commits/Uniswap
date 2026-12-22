#!/usr/bin/env node
/**
 * R558 DeviceApproval crypto lab — patterned after webauthn-lab.mjs.
 * Software P-256 lab device (per-run synthetic key). Positive assertion must
 * verify; each negative case mutates exactly one field and must fail.
 * Not a real phone Keystore; not a DeviceApproval skip.
 */
import {createHash, generateKeyPairSync, randomBytes, sign, verify, createPublicKey} from 'node:crypto';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pathToFileURL} from 'node:url';

const syncTron = join(
  dirname(fileURLToPath(import.meta.url)),
  '..', '..', 'sync-node-tron', 'scripts', 'unified-workflow', 'device-approval.mjs',
);
const {deviceApprovalPayload} = await import(pathToFileURL(syncTron).href);

function labDevice() {
  const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const der = publicKey.export({type: 'spki', format: 'der'});
  return {
    privateKey,
    publicKeyDer: der,
    deviceId: createHash('sha256').update(der).digest('hex'),
  };
}

function approval(device, overrides = {}) {
  const fields = {
    deviceId: device.deviceId,
    ownerAddress: '41' + '11'.repeat(20),
    workflowId: 'device-owner-binding:' + randomBytes(8).toString('hex'),
    planHash: randomBytes(32).toString('hex'),
    nonce: randomBytes(16).toString('base64url'),
    expiresAt: Date.now() + 300_000,
    ...overrides,
  };
  const signature = sign(
    'sha256',
    Buffer.from(deviceApprovalPayload(fields), 'utf8'),
    device.privateKey,
  ).toString('base64');
  return {...fields, signature};
}

function checkApproval(device, row) {
  try {
    const key = createPublicKey({key: device.publicKeyDer, format: 'der', type: 'spki'});
    const {signature, ...fields} = row;
    const ok = verify(
      'sha256',
      Buffer.from(deviceApprovalPayload(fields), 'utf8'),
      key,
      Buffer.from(signature, 'base64'),
    );
    return {verified: ok === true};
  } catch (error) {
    return {verified: false, error: String(error?.message || error).slice(0, 160)};
  }
}

const device = labDevice();
const other = labDevice();
const cases = [];

function check(name, expectVerified, run) {
  const result = run();
  cases.push({name, expectVerified, ...result, pass: result.verified === expectVerified});
  return result;
}

check('valid_device_approval', true, () => checkApproval(device, approval(device)));

check('wrong_plan_hash', false, () => {
  const row = approval(device);
  row.planHash = randomBytes(32).toString('hex');
  return checkApproval(device, row);
});

check('wrong_device_id', false, () => {
  // Mutate after sign — same as webauthn-lab wrong_credential_id.
  // Signing with a foreign deviceId still verifies crypto; binding layer
  // compares deviceId to the enrolled key separately (see lab-host enroll).
  const row = approval(device);
  row.deviceId = other.deviceId;
  return checkApproval(device, row);
});

check('tampered_signature', false, () => {
  const row = approval(device);
  const sig = Buffer.from(row.signature, 'base64');
  sig[sig.length - 1] ^= 0x01;
  row.signature = sig.toString('base64');
  return checkApproval(device, row);
});

check('signed_by_other_key', false, () => {
  const row = approval(other, {deviceId: device.deviceId});
  return checkApproval(device, row);
});

check('expired_window_fields_intact_but_caller_must_check_ttl', true, () => {
  // Crypto still verifies; TTL is enforced by relay/V2.5 — documented separation.
  const row = approval(device, {expiresAt: Date.now() - 1});
  return checkApproval(device, row);
});

const ok = cases.every((c) => c.pass);
process.stdout.write(JSON.stringify({
  ok,
  engine: 'deviceApprovalPayload + P-256 verify',
  authenticator: 'software P-256 lab device (per-run, synthetic)',
  cases,
  PRODUCTION_E2E_SUCCESS: false,
}));
process.exit(ok ? 0 : 1);
