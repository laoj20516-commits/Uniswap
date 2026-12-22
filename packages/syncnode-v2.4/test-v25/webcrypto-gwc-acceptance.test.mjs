/**
 * W10 / GWC01–GWC12 — Web Crypto Integration regression (real algorithms, no mock PASS).
 * PRODUCTION_E2E_SUCCESS stays false.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pwaCrypto = pathToFileURL(path.join(root, 'web/pwa/web-crypto/index.js')).href;
const serverCrypto = pathToFileURL(path.join(root, 'server/web-crypto/index.mjs')).href;

const {
  probeCryptoRuntime,
  randomBytes,
  generateLabDeviceIdentity,
  labSignAndVerifyRoundtrip,
  labSignBytesDer,
  labEcdhAgreementRoundtrip,
  labHkdfSha256,
  labEncryptDecryptRoundtrip,
  labEncryptAesGcm,
  labDecryptAesGcm,
  importLabAesKey,
  detectTamper,
  digestSha256ViaSubtle,
  probeWebAuthn,
  WEBCRYPTO_INTEGRATION,
} = await import(pwaCrypto);

const {
  verifyEcdsaP256Sha256,
  validateDeviceApprovalEnvelope,
  assertAccountIsolation,
  assertAuthorizedOperation,
  rejectWalletCredentialPayload,
  createIndependentLabKeyVaultMeta,
  initializeLabKeyVaultFromEnvelope,
  computeAuditIntegrityDigest,
  verifyAuditIntegrity,
  auditTamperDetected,
} = await import(serverCrypto);

test('GWC01 browser crypto interface detection PASS', () => {
  const r = probeCryptoRuntime();
  assert.equal(r.hasGetRandomValues, true);
  assert.equal(r.hasSubtle, true);
  assert.equal(r.ok, true);
});

test('GWC02 HTTPS / secure context PASS (Node host or https)', () => {
  const secure = probeCryptoRuntime({ isSecureContext: true, protocol: 'https:' });
  assert.equal(secure.ok, true);
  const insecure = probeCryptoRuntime({ isSecureContext: false, protocol: 'http:' });
  assert.equal(insecure.ok, false);
  assert.equal(insecure.isSecureContext, false);
});

test('GWC03 independent lab key generation PASS', async () => {
  const id = await generateLabDeviceIdentity();
  assert.equal(id.kind, 'LAB_EPHEMERAL_ECDSA_P256');
  assert.match(id.deviceId, /^[0-9a-f]{64}$/);
  assert.ok(id.publicKeySpkiBase64.length > 40);
  assert.equal(id.PRODUCTION_E2E_SUCCESS, false);
  const meta = createIndependentLabKeyVaultMeta({ labId: id.deviceId.slice(0, 16) });
  assert.equal(meta.acceptsWalletPrivateKeys, false);
});

test('GWC04 sign and verify PASS (WebCrypto + Node)', async () => {
  const id = await generateLabDeviceIdentity();
  const msg = 'SyncNode-GWC04-' + Date.now();
  const round = await labSignAndVerifyRoundtrip(id.privateKey, id.publicKey, msg);
  assert.equal(round.ok, true);
  const payloadBase64 = Buffer.from(msg, 'utf8').toString('base64');
  const der = await labSignBytesDer(id.privateKey, msg);
  const node = verifyEcdsaP256Sha256({
    publicKeySpkiBase64: id.publicKeySpkiBase64,
    payloadBase64,
    signatureDerBase64: der,
  });
  assert.equal(node.ok, true, node.code);
});

test('GWC05 key agreement consistency PASS', async () => {
  const ag = await labEcdhAgreementRoundtrip();
  assert.equal(ag.ok, true);
  assert.equal(ag.aliceSharedHex, ag.bobSharedHex);
  const bits = Buffer.from(ag.aliceSharedHex, 'hex');
  const hkdf = await labHkdfSha256(bits, { info: 'GWC05-lab' });
  assert.equal(hkdf.byteLength, 32);
});

test('GWC06 lab encrypt/decrypt PASS', async () => {
  const r = await labEncryptDecryptRoundtrip('lab-payload-gwc06', 'aad-gwc06');
  assert.equal(r.ok, true);
  const key = await importLabAesKey(randomBytes(32));
  const env = await labEncryptAesGcm(key, 'secret-lab', { aad: 'bound' });
  const dec = await labDecryptAesGcm(key, env);
  assert.equal(dec.plaintext, 'secret-lab');
  await assert.rejects(() => labDecryptAesGcm(key, { ...env, aad: 'tampered' }));
});

test('GWC07 tamper detection PASS', async () => {
  const t = await detectTamper('audit-line-1', 'audit-line-1x');
  assert.equal(t.tamperDetected, true);
  assert.equal(t.ok, true);
  const same = await detectTamper('same', 'same');
  assert.equal(same.tamperDetected, false);
});

test('GWC08 replay request REJECT', async () => {
  const id = await generateLabDeviceIdentity();
  const seen = new Set();
  const action = '/device/approval/poll';
  const envelope = {
    deviceId: id.deviceId,
    action,
    timestamp: Date.now(),
    nonce: Buffer.from(randomBytes(16)).toString('hex'),
  };
  // Match app.mjs: verify(sha256, Buffer.from(payload,'base64'), …)
  const payloadBytes = Buffer.from(JSON.stringify(envelope), 'utf8');
  const payloadB64 = payloadBytes.toString('base64');
  const sig = await labSignBytesDer(id.privateKey, payloadBytes);
  const first = validateDeviceApprovalEnvelope({
    publicKeySpkiBase64: id.publicKeySpkiBase64,
    payloadBase64: payloadB64,
    signatureDerBase64: sig,
    deviceId: id.deviceId,
    expectedAction: action,
    seenNonces: seen,
  });
  assert.equal(first.ok, true, first.reason);
  const replay = validateDeviceApprovalEnvelope({
    publicKeySpkiBase64: id.publicKeySpkiBase64,
    payloadBase64: payloadB64,
    signatureDerBase64: sig,
    deviceId: id.deviceId,
    expectedAction: action,
    seenNonces: seen,
  });
  assert.equal(replay.rejected, true);
  assert.equal(replay.reason, 'REPLAY');
  assert.equal(replay.code, 'GWC08');
});

test('GWC09 cross-account access REJECT', () => {
  const cross = assertAccountIsolation({
    requestOwner: 'TOwnerAaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    vaultOwner: 'TOwnerBbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    operation: 'unlock',
  });
  assert.equal(cross.rejected, true);
  assert.equal(cross.code, 'GWC09');
  const same = assertAccountIsolation({
    requestOwner: 'TOwnerAaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    vaultOwner: 'TOwnerAaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  });
  assert.equal(same.ok, true);
});

test('GWC10 unauthorized operation REJECT', () => {
  const denied = assertAuthorizedOperation({ authorized: false, operation: 'DeviceApproval' });
  assert.equal(denied.rejected, true);
  assert.equal(denied.code, 'GWC10');
  const allowed = assertAuthorizedOperation({ authorized: true, operation: 'DeviceApproval' });
  assert.equal(allowed.ok, true);
});

test('GWC11 real wallet credential receive REJECT', () => {
  const bad = rejectWalletCredentialPayload({
    labId: 'x',
    privateKey: '0xdeadbeef',
  });
  assert.equal(bad.rejected, true);
  assert.equal(bad.code, 'GWC11');
  const nested = rejectWalletCredentialPayload({ wrap: { mnemonic: 'abandon abandon ...' } });
  assert.equal(nested.rejected, true);
  const lab = initializeLabKeyVaultFromEnvelope({
    labId: 'lab1',
    ciphertextBase64: Buffer.from('ct').toString('base64'),
    ivBase64: Buffer.from(randomBytes(12)).toString('base64'),
    privateKey: 'should-reject',
  });
  assert.equal(lab.rejected, true);
  const okEnv = initializeLabKeyVaultFromEnvelope({
    labId: 'lab1',
    ciphertextBase64: Buffer.from('ct').toString('base64'),
    ivBase64: Buffer.from(randomBytes(12)).toString('base64'),
  });
  assert.equal(okEnv.ok, true);
});

test('GWC12 audit integrity PASS', async () => {
  const events = [
    { id: '1', event: 'lab_crypto_init', at: 1 },
    { id: '2', event: 'lab_sign', at: 2 },
  ];
  const digest = computeAuditIntegrityDigest(events);
  assert.match(digest, /^[0-9a-f]{64}$/);
  const v = verifyAuditIntegrity(events, digest);
  assert.equal(v.ok, true);
  const tamper = auditTamperDetected(events, 0);
  assert.equal(tamper.tamperDetected, true);
  const broken = verifyAuditIntegrity(events, createHash('sha256').update('wrong').digest('hex'));
  assert.equal(broken.ok, false);
  const subtle = await digestSha256ViaSubtle(JSON.stringify(events));
  assert.match(subtle, /^[0-9a-f]{64}$/);
});

test('W09 WebAuthn probe (availability; Node may lack credentials API)', () => {
  const p = probeWebAuthn({ isSecureContext: true });
  assert.equal(p.module, 'W09');
  assert.equal(p.ok, true);
  assert.equal(WEBCRYPTO_INTEGRATION.PRODUCTION_E2E_SUCCESS, false);
});
