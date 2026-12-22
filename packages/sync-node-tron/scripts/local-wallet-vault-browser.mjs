// Browser implementation (WebCrypto crypto.subtle, no node:* and no Buffer) of the encrypted key vault. Loadable as a
// native ES module next to local-wallet-vault-format.mjs; byte-compatible with the Node implementation
// (local-wallet-vault.mjs), which is enforced by the shared format module and the interop tests.
//
// This is where the PRF output is consumed: the setup page creates the envelope here and the login page unlocks it
// here, so PRF output, KEK and DEK never leave the browser. Only the decrypted A private key is handed to the local
// signing service (POST /local-wallet/unlock). KEKs are derived directly as non-extractable CryptoKeys. The DEK does
// exist briefly as raw bytes (it is generated, wrapped and, on unlock, decrypted as a Uint8Array) before it is imported
// as a non-extractable CryptoKey; those raw buffers and the decrypted private-key bytes are zeroed on every exit path
// (best effort: string copies such as the returned privateKeyHex, and engine-internal copies, cannot be wiped).
// AES-GCM decrypt in WebCrypto never releases unauthenticated plaintext. No persistent side effects; nothing logged.
// Tests use only synthetic secrets.
import {
  VaultError, PURPOSE_PASSKEY, PURPOSE_RECOVERY, PRF_BYTES, RECOVERY_KEY_BYTES, IV_BYTES, TAG_BYTES, KEY_BYTES, SALT_BYTES,
  BOX_LABELS, wipe, requireBytes, strip0x, isHexPrivateKey, trustedBindingOf, hkdfInfo, gcmAad, decodeEnvelope,
  assertEnvelopeStructure, envelopePrfInput, assertEnvelopeMatchesTrusted, ownerContextOf, checkDerivedOwner, buildEnvelope,
  bytesToHex, hexToBytes,
} from './local-wallet-vault-format.mjs';

export * from './local-wallet-vault-format.mjs';

function subtle() {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new VaultError('UNSUPPORTED', 'WebCrypto crypto.subtle is unavailable (a secure context is required)');
  return s;
}

const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function deriveKek(ikm, salt, purpose, binding, usages) {
  const base = await subtle().importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: hkdfInfo(purpose, binding) },
    base, { name: 'AES-GCM', length: 256 }, false, usages,
  );
}

const importAesKey = (raw, usages) => subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, usages);

async function gcmEncrypt(key, plaintext, aad) {
  const iv = randomBytes(IV_BYTES);
  const sealed = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: TAG_BYTES * 8 }, key, plaintext));
  return { iv, ct: sealed.slice(0, sealed.length - TAG_BYTES), tag: sealed.slice(sealed.length - TAG_BYTES) };
}

async function gcmDecrypt(key, box, aad) {
  const sealed = new Uint8Array(box.ct.length + TAG_BYTES);
  sealed.set(box.ct, 0);
  sealed.set(box.tag, box.ct.length);
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: aad, tagLength: TAG_BYTES * 8 }, key, sealed));
  } catch {
    throw new VaultError('DECRYPT_FAILED', 'authentication failed (wrong key or tampered data)');
  }
}

/**
 * Create a vault envelope (async). Same contract as the Node createVault: `prfInput` is the exact input used to obtain
 * `prfOutput` and is stored verbatim; `expectedOwner` and `deriveOwner` are mandatory. If `evaluatePrf(prfInputBytes)`
 * is given (e.g. a second navigator.credentials.get() on the stored input), the passkey self-check uses its result.
 */
export async function createVault({
  privateKeyHex, prfInput, prfOutput, recoveryKey, vaultId, rpId, credentialId,
  allowedCredentialIds = null, deriveOwner, expectedOwner, evaluatePrf = null,
}) {
  if (!isHexPrivateKey(privateKeyHex)) throw new VaultError('BAD_INPUT', 'private key must be 64 hex characters');
  const ctx = ownerContextOf({ deriveOwner, expectedOwner });
  requireBytes(prfInput, PRF_BYTES, 'PRF input');
  requireBytes(prfOutput, PRF_BYTES, 'PRF output');
  requireBytes(recoveryKey, RECOVERY_KEY_BYTES, 'recovery key');
  if (evaluatePrf != null && typeof evaluatePrf !== 'function') throw new VaultError('BAD_INPUT', 'evaluatePrf must be a function');
  const binding = trustedBindingOf({ vaultId, rpId, credentialId });
  const hex = strip0x(privateKeyHex);

  const priv = hexToBytes(hex);
  const dek = randomBytes(KEY_BYTES);
  let reevaluated = null;
  try {
    const owner = checkDerivedOwner(await deriveOwner(hex), ctx.expected);
    const saltPasskey = randomBytes(SALT_BYTES);
    const saltRecovery = randomBytes(SALT_BYTES);
    const dekKey = await importAesKey(dek, ['encrypt']);
    const privkeyBox = await gcmEncrypt(dekKey, priv, gcmAad(BOX_LABELS.privkey, binding));
    const kekPasskey = await deriveKek(prfOutput, saltPasskey, PURPOSE_PASSKEY, binding, ['encrypt']);
    const passkeyBox = await gcmEncrypt(kekPasskey, dek, gcmAad(BOX_LABELS.passkey, binding));
    const kekRecovery = await deriveKek(recoveryKey, saltRecovery, PURPOSE_RECOVERY, binding, ['encrypt']);
    const recoveryBox = await gcmEncrypt(kekRecovery, dek, gcmAad(BOX_LABELS.recovery, binding));

    const envelope = buildEnvelope({
      binding, allowedCredentialIds, prfInput, saltPasskey, saltRecovery, privkeyBox, passkeyBox, recoveryBox, owner,
    });
    assertEnvelopeStructure(envelope);

    let passkeyIkm = prfOutput;
    if (evaluatePrf) { reevaluated = await evaluatePrf(envelopePrfInput(envelope)); passkeyIkm = reevaluated; }
    const opts = { trusted: binding, deriveOwner, expectedOwner };
    const viaPasskey = await unlockWithPasskey(envelope, passkeyIkm, opts);
    const viaRecovery = await unlockWithRecovery(envelope, recoveryKey, opts);
    if (viaPasskey.privateKeyHex !== hex || viaRecovery.privateKeyHex !== hex) {
      throw new VaultError('SELF_CHECK_FAILED', 'vault self-check: a path did not reproduce the private key');
    }
    return envelope;
  } finally {
    wipe(priv, dek, reevaluated);
  }
}

async function unlock(envelope, ikm, path, { trusted, deriveOwner, expectedOwner } = {}) {
  const fields = decodeEnvelope(envelope);
  const binding = trustedBindingOf(trusted);
  assertEnvelopeMatchesTrusted(envelope, binding);
  const ctx = ownerContextOf({ deriveOwner, expectedOwner });
  const isPasskey = path === 'passkey';
  let dek = null; let priv = null;
  try {
    const kek = await deriveKek(ikm, isPasskey ? fields.saltPasskey : fields.saltRecovery, isPasskey ? PURPOSE_PASSKEY : PURPOSE_RECOVERY, binding, ['decrypt']);
    dek = await gcmDecrypt(kek, isPasskey ? fields.passkey : fields.recovery, gcmAad(isPasskey ? BOX_LABELS.passkey : BOX_LABELS.recovery, binding));
    const dekKey = await importAesKey(dek, ['decrypt']);
    wipe(dek);
    priv = await gcmDecrypt(dekKey, fields.privkey, gcmAad(BOX_LABELS.privkey, binding));
    const privateKeyHex = bytesToHex(priv);
    const owner = checkDerivedOwner(await ctx.deriveOwner(privateKeyHex), ctx.expected, envelope.owner);
    return { privateKeyHex, owner };
  } finally {
    wipe(dek, priv);
  }
}

/** Unlock with the passkey PRF output evaluated on `envelopePrfInput(envelope)` (exactly 32 bytes). Async. */
export async function unlockWithPasskey(envelope, prfOutput, opts = {}) {
  requireBytes(prfOutput, PRF_BYTES, 'PRF output');
  return unlock(envelope, prfOutput, 'passkey', opts);
}

/** Unlock with the offline recovery key (exactly 32 bytes). Async. */
export async function unlockWithRecovery(envelope, recoveryKey, opts = {}) {
  requireBytes(recoveryKey, RECOVERY_KEY_BYTES, 'recovery key');
  return unlock(envelope, recoveryKey, 'recovery', opts);
}

/** Async verifyVault: `true` verified, `false` attempted and failed, `null` not attempted. */
export async function verifyVault(envelope, { trusted, expectedOwner, deriveOwner, prfOutput = null, recoveryKey = null }) {
  ownerContextOf({ deriveOwner, expectedOwner });
  trustedBindingOf(trusted);
  const opts = { trusted, deriveOwner, expectedOwner };
  const attempt = async (fn, secret) => { try { await fn(envelope, secret, opts); return true; } catch { return false; } };
  return {
    passkey: prfOutput ? await attempt(unlockWithPasskey, prfOutput) : null,
    recovery: recoveryKey ? await attempt(unlockWithRecovery, recoveryKey) : null,
  };
}

export const newRecoveryKey = () => randomBytes(RECOVERY_KEY_BYTES);
