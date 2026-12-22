// Node implementation (node:crypto) of the encrypted key vault for A's private key. A random 32-byte DEK encrypts the
// private key (AES-256-GCM); the DEK is wrapped twice, under a KEK derived from the passkey PRF output and under a KEK
// derived from an offline recovery key (both HKDF-SHA-256). Format, contexts and validation live in
// local-wallet-vault-format.mjs and are shared byte-for-byte with the browser implementation
// (local-wallet-vault-browser.mjs, crypto.subtle).
//
// SyncNode V2.5 Server-Side Unified Signer intentionally receives the passkey PRF output on the server so this module
// can seal and later unlock Owner KeyVault envelopes. That is not a browser-only custody model: PRF, and briefly KEK
// and DEK, exist in server memory during createVault / unlockWithPasskey. Do not document this as "server never receives
// PRF". KEK and DEK are not persisted; only the sealed envelope is written.
//
// No persistent side effects beyond the caller's envelope write, but it DOES handle the private key, PRF output and DEK
// in memory at runtime. Secret Buffers it controls are zeroed on every exit path, including GCM authentication failures
// (best effort: JavaScript string copies such as the returned privateKeyHex, and runtime-internal copies, cannot be
// wiped). Tests use only synthetic secrets. The trusted binding and the expected owner A come from account config, never
// from the envelope. Nothing here is logged.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import {
  VaultError, PURPOSE_PASSKEY, PURPOSE_RECOVERY, PRF_BYTES, RECOVERY_KEY_BYTES, IV_BYTES, KEY_BYTES, SALT_BYTES, BOX_LABELS,
  wipe, requireBytes, strip0x, isHexPrivateKey, trustedBindingOf, hkdfInfo, gcmAad, decodeEnvelope, assertEnvelopeStructure,
  envelopePrfInput, assertEnvelopeMatchesTrusted, ownerContextOf, checkDerivedOwner, buildEnvelope,
} from './local-wallet-vault-format.mjs';

export * from './local-wallet-vault-format.mjs';

function deriveKek(ikm, salt, purpose, binding) {
  return Buffer.from(hkdfSync('sha256', ikm, salt, hkdfInfo(purpose, binding), KEY_BYTES));
}

function gcmEncrypt(key, plaintext, aad) {
  const iv = randomBytes(IV_BYTES);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return { iv, ct, tag: c.getAuthTag() };
}

/**
 * Run a GCM decipher and return the plaintext only after authentication succeeds. `update()` can hand back
 * unauthenticated plaintext before `final()` rejects the tag; every intermediate chunk is zeroed on success and failure.
 */
export function drainAuthenticatedDecipher(decipher, ct) {
  let head = null; let tail = null;
  try {
    head = decipher.update(ct);
    try { tail = decipher.final(); } catch { throw new VaultError('DECRYPT_FAILED', 'authentication failed (wrong key or tampered data)'); }
    const out = Buffer.alloc(head.length + tail.length);
    head.copy(out, 0);
    tail.copy(out, head.length);
    return out;
  } finally {
    wipe(head, tail);
  }
}

function gcmDecrypt(key, box, aad) {
  const d = createDecipheriv('aes-256-gcm', key, box.iv);
  d.setAAD(aad);
  d.setAuthTag(box.tag);
  return drainAuthenticatedDecipher(d, box.ct);
}

/**
 * Create a vault envelope. `prfInput` is the exact 32-byte PRF eval input the caller already used to obtain
 * `prfOutput`; it is stored verbatim (never regenerated here). `recoveryKey` is 32 bytes and not stored. The owner
 * derived from the key must equal `expectedOwner` (mandatory). If `evaluatePrf(prfInputBytes) -> prfOutput` is given,
 * the passkey self-check re-evaluates PRF on the input read back from the envelope instead of reusing `prfOutput`.
 */
export function createVault({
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

  const priv = Buffer.from(hex, 'hex');
  const dek = randomBytes(KEY_BYTES);
  let kekPasskey = null; let kekRecovery = null; let reevaluated = null;
  try {
    const owner = checkDerivedOwner(deriveOwner(hex), ctx.expected);
    const saltPasskey = randomBytes(SALT_BYTES);
    const saltRecovery = randomBytes(SALT_BYTES);
    const privkeyBox = gcmEncrypt(dek, priv, gcmAad(BOX_LABELS.privkey, binding));
    kekPasskey = deriveKek(prfOutput, saltPasskey, PURPOSE_PASSKEY, binding);
    const passkeyBox = gcmEncrypt(kekPasskey, dek, gcmAad(BOX_LABELS.passkey, binding));
    kekRecovery = deriveKek(recoveryKey, saltRecovery, PURPOSE_RECOVERY, binding);
    const recoveryBox = gcmEncrypt(kekRecovery, dek, gcmAad(BOX_LABELS.recovery, binding));

    const envelope = buildEnvelope({
      binding, allowedCredentialIds, prfInput, saltPasskey, saltRecovery, privkeyBox, passkeyBox, recoveryBox, owner,
    });
    assertEnvelopeStructure(envelope);

    let passkeyIkm = prfOutput;
    if (evaluatePrf) { reevaluated = evaluatePrf(envelopePrfInput(envelope)); passkeyIkm = reevaluated; }
    const opts = { trusted: binding, deriveOwner, expectedOwner };
    const viaPasskey = unlockWithPasskey(envelope, passkeyIkm, opts);
    const viaRecovery = unlockWithRecovery(envelope, recoveryKey, opts);
    if (viaPasskey.privateKeyHex !== hex || viaRecovery.privateKeyHex !== hex) {
      throw new VaultError('SELF_CHECK_FAILED', 'vault self-check: a path did not reproduce the private key');
    }
    return envelope;
  } finally {
    wipe(priv, dek, kekPasskey, kekRecovery, reevaluated);
  }
}

function unlock(envelope, ikm, path, { trusted, deriveOwner, expectedOwner } = {}) {
  const fields = decodeEnvelope(envelope);
  const binding = trustedBindingOf(trusted);
  assertEnvelopeMatchesTrusted(envelope, binding);
  const ctx = ownerContextOf({ deriveOwner, expectedOwner });
  const isPasskey = path === 'passkey';
  let kek = null; let dek = null; let priv = null;
  try {
    kek = deriveKek(ikm, isPasskey ? fields.saltPasskey : fields.saltRecovery, isPasskey ? PURPOSE_PASSKEY : PURPOSE_RECOVERY, binding);
    dek = gcmDecrypt(kek, isPasskey ? fields.passkey : fields.recovery, gcmAad(isPasskey ? BOX_LABELS.passkey : BOX_LABELS.recovery, binding));
    priv = gcmDecrypt(dek, fields.privkey, gcmAad(BOX_LABELS.privkey, binding));
    const privateKeyHex = priv.toString('hex');
    const owner = checkDerivedOwner(ctx.deriveOwner(privateKeyHex), ctx.expected, envelope.owner);
    return { privateKeyHex, owner };
  } finally {
    wipe(kek, dek, priv);
  }
}

/**
 * Unlock with the passkey PRF output (exactly 32 bytes, evaluated on `envelopePrfInput(envelope)`). `trusted`,
 * `deriveOwner` and `expectedOwner` are mandatory and come from account config. Returns { privateKeyHex, owner }.
 */
export function unlockWithPasskey(envelope, prfOutput, opts = {}) {
  requireBytes(prfOutput, PRF_BYTES, 'PRF output');
  return unlock(envelope, prfOutput, 'passkey', opts);
}

/** Unlock with the offline recovery key (exactly 32 bytes). Same mandatory options as unlockWithPasskey. */
export function unlockWithRecovery(envelope, recoveryKey, opts = {}) {
  requireBytes(recoveryKey, RECOVERY_KEY_BYTES, 'recovery key');
  return unlock(envelope, recoveryKey, 'recovery', opts);
}

/**
 * Report which path reproduces the expected A: `true` verified, `false` attempted and failed, `null` not attempted.
 * The trusted binding and owner context are validated up front (bad config throws rather than reporting false).
 */
export function verifyVault(envelope, { trusted, expectedOwner, deriveOwner, prfOutput = null, recoveryKey = null }) {
  ownerContextOf({ deriveOwner, expectedOwner });
  trustedBindingOf(trusted);
  const opts = { trusted, deriveOwner, expectedOwner };
  const attempt = (fn, secret) => { try { fn(envelope, secret, opts); return true; } catch { return false; } };
  return {
    passkey: prfOutput ? attempt(unlockWithPasskey, prfOutput) : null,
    recovery: recoveryKey ? attempt(unlockWithRecovery, recoveryKey) : null,
  };
}

export const newRecoveryKey = () => randomBytes(RECOVERY_KEY_BYTES);
