// Shared, platform-neutral definition of the vault envelope (format v1): constants, strict canonical Base64, HKDF info
// and GCM AAD byte strings, structure/length validation, trusted-binding and owner checks. It uses only Web-standard
// globals (Uint8Array, TextEncoder, atob/btoa) so the Node implementation (local-wallet-vault.mjs, node:crypto) and the
// browser implementation (local-wallet-vault-browser.mjs, crypto.subtle) derive byte-identical contexts from one source.
// It performs no cryptography and holds no secrets itself.

export const VAULT_PROJECT = 'sync-node-tron';
export const VAULT_FORMAT_VERSION = 1;
export const VAULT_ALG = Object.freeze({ aead: 'AES-256-GCM', kdf: 'HKDF-SHA-256' });
export const PURPOSE_PASSKEY = 'wrap-master-key';
export const PURPOSE_RECOVERY = 'recover-wrap-master-key';
export const PRF_BYTES = 32;
export const RECOVERY_KEY_BYTES = 32;
export const MAX_ENVELOPE_BYTES = 16 * 1024;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
export const KEY_BYTES = 32;
export const SALT_BYTES = 32;
export const BOX_LABELS = Object.freeze({ privkey: 'privkey', passkey: 'dek-passkey', recovery: 'dek-recovery' });

const SEP = '\x1f';
const HEX_KEY = /^[0-9a-f]{64}$/;
const HEX41 = /^41[0-9a-f]{40}$/;
const B64_CANONICAL = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const utf8 = new TextEncoder();

export class VaultError extends Error {
  constructor(code, message) { super(message); this.name = 'VaultError'; this.code = code; }
}

export const strip0x = (hex) => (typeof hex === 'string' ? hex.replace(/^0x/i, '').toLowerCase() : '');
export const isHexPrivateKey = (hex) => HEX_KEY.test(strip0x(hex));
export const isHex41 = (hex) => HEX41.test(strip0x(hex));

/** Zero Uint8Arrays (incl. Buffers) in place. Best effort: runtime-internal and string copies cannot be wiped. */
export function wipe(...arrays) { for (const a of arrays) { if (a instanceof Uint8Array) a.fill(0); } }

export function requireBytes(value, len, label, code = 'BAD_INPUT') {
  if (!(value instanceof Uint8Array) || value.length !== len) throw new VaultError(code, `${label} must be exactly ${len} bytes`);
  return value;
}

export function b64encode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Decode canonical, padded standard Base64. Returns null for illegal characters, bad padding or non-zero pad bits. */
export function b64decodeStrict(s) {
  if (typeof s !== 'string' || !B64_CANONICAL.test(s)) return null;
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (b64encode(out) !== s) return null;
  return out;
}

function envelopeBytes(value, len, label) {
  const bytes = b64decodeStrict(value);
  if (!bytes) throw new VaultError('BAD_ENVELOPE', `${label} is not canonical base64`);
  if (bytes.length !== len) throw new VaultError('BAD_ENVELOPE', `${label} must be ${len} bytes`);
  return bytes;
}

export function trustedBindingOf(trusted) {
  const pick = (v) => (typeof v === 'string' ? v : '');
  const t = { vaultId: pick(trusted?.vaultId), rpId: pick(trusted?.rpId), credentialId: pick(trusted?.credentialId) };
  if (!t.vaultId || !t.rpId || !t.credentialId) throw new VaultError('BAD_INPUT', 'trusted binding (vaultId, rpId, credentialId) is required');
  return t;
}

export function hkdfInfo(purpose, binding) {
  return utf8.encode([VAULT_PROJECT, VAULT_FORMAT_VERSION, purpose, binding.vaultId, binding.rpId, binding.credentialId].join(SEP));
}

export function gcmAad(label, binding) {
  return utf8.encode(JSON.stringify({
    p: VAULT_PROJECT, v: VAULT_FORMAT_VERSION, alg: VAULT_ALG.aead, label,
    vaultId: binding.vaultId, rpId: binding.rpId, credentialId: binding.credentialId,
  }));
}

function decodeBox(box, label) {
  if (!box || typeof box !== 'object') throw new VaultError('BAD_ENVELOPE', `${label} is missing or malformed`);
  return {
    iv: envelopeBytes(box.iv, IV_BYTES, `${label}.iv`),
    tag: envelopeBytes(box.tag, TAG_BYTES, `${label}.tag`),
    ct: envelopeBytes(box.ct, KEY_BYTES, `${label}.ct`),
  };
}

/**
 * Strict structure + length check. Returns the decoded binary fields
 * { prfInput, saltPasskey, saltRecovery, privkey, passkey, recovery } (boxes as { iv, tag, ct }). Throws VaultError.
 */
export function decodeEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new VaultError('BAD_ENVELOPE', 'envelope is not an object');
  if (envelope.project !== VAULT_PROJECT) throw new VaultError('BAD_ENVELOPE', 'not a sync-node-tron vault');
  if (envelope.formatVersion !== VAULT_FORMAT_VERSION) throw new VaultError('UNSUPPORTED_VERSION', `unsupported vault format ${envelope.formatVersion}`);
  if (envelope.alg?.aead !== VAULT_ALG.aead || envelope.alg?.kdf !== VAULT_ALG.kdf) throw new VaultError('BAD_ENVELOPE', 'unexpected vault algorithms');
  const { vaultId, binding } = envelope;
  if (typeof vaultId !== 'string' || !vaultId || typeof binding?.rpId !== 'string' || !binding.rpId
    || typeof binding.credentialId !== 'string' || !binding.credentialId) {
    throw new VaultError('BAD_ENVELOPE', 'envelope binding is incomplete');
  }
  if (typeof envelope.owner?.hex41 !== 'string' || !HEX41.test(envelope.owner.hex41)
    || typeof envelope.owner?.base58 !== 'string' || !envelope.owner.base58) {
    throw new VaultError('BAD_ENVELOPE', 'envelope owner is missing or malformed');
  }
  return {
    prfInput: envelopeBytes(envelope.prfInput, PRF_BYTES, 'prfInput'),
    saltPasskey: envelopeBytes(envelope.hkdfSalt?.passkey, SALT_BYTES, 'hkdfSalt.passkey'),
    saltRecovery: envelopeBytes(envelope.hkdfSalt?.recovery, SALT_BYTES, 'hkdfSalt.recovery'),
    privkey: decodeBox(envelope.privateKeyCiphertext, 'privateKeyCiphertext'),
    passkey: decodeBox(envelope.passkeyWrappedDek, 'passkeyWrappedDek'),
    recovery: decodeBox(envelope.recoveryWrappedDek, 'recoveryWrappedDek'),
  };
}

export function assertEnvelopeStructure(envelope) { decodeEnvelope(envelope); return envelope; }

export function isVaultEnvelope(envelope) {
  try { decodeEnvelope(envelope); return true; } catch { return false; }
}

/** The PRF eval input recorded in the envelope; the caller must request PRF on exactly these bytes to unlock. */
export const envelopePrfInput = (envelope) => decodeEnvelope(envelope).prfInput;

export function parseVaultEnvelope(jsonText, { maxBytes = MAX_ENVELOPE_BYTES } = {}) {
  if (typeof jsonText !== 'string') throw new VaultError('BAD_ENVELOPE', 'vault file content must be text');
  if (utf8.encode(jsonText).length > maxBytes) throw new VaultError('ENVELOPE_TOO_LARGE', `vault file exceeds ${maxBytes} bytes`);
  let obj;
  try { obj = JSON.parse(jsonText); } catch { throw new VaultError('BAD_ENVELOPE', 'vault file is not valid JSON'); }
  return assertEnvelopeStructure(obj);
}

export function assertEnvelopeMatchesTrusted(envelope, trusted) {
  if (envelope.vaultId !== trusted.vaultId || envelope.binding.rpId !== trusted.rpId || envelope.binding.credentialId !== trusted.credentialId) {
    throw new VaultError('BINDING_MISMATCH', 'envelope binding does not match the trusted account config');
  }
}

/** Validate the mandatory owner context: deriveOwner function + well-formed expected A (hex41, optional base58). */
export function ownerContextOf({ deriveOwner, expectedOwner }) {
  if (typeof deriveOwner !== 'function') throw new VaultError('BAD_INPUT', 'deriveOwner is required');
  if (!isHex41(expectedOwner?.hex41)) throw new VaultError('BAD_INPUT', 'expectedOwner.hex41 must be 41 + 40 hex');
  if (expectedOwner.base58 != null && (typeof expectedOwner.base58 !== 'string' || !expectedOwner.base58)) {
    throw new VaultError('BAD_INPUT', 'expectedOwner.base58 must be a non-empty string when given');
  }
  return { deriveOwner, expected: { hex41: strip0x(expectedOwner.hex41), base58: expectedOwner.base58 ?? null } };
}

/**
 * The owner derived from the decrypted key must equal the trusted expected A, and the PUBLIC owner recorded in the
 * envelope (if given) must equal the derived one, so a tampered display address is never accepted.
 */
export function checkDerivedOwner(derived, expected, envelopeOwner = null) {
  if (!isHex41(derived?.hex41) || typeof derived?.base58 !== 'string' || !derived.base58) {
    throw new VaultError('OWNER_DERIVE_FAILED', 'deriveOwner returned no valid address');
  }
  const owner = { hex41: strip0x(derived.hex41), base58: derived.base58 };
  if (owner.hex41 !== expected.hex41 || (expected.base58 && owner.base58 !== expected.base58)) {
    throw new VaultError('OWNER_MISMATCH', `unlocked owner ${owner.base58} does not match expected A ${expected.base58 ?? expected.hex41}`);
  }
  if (envelopeOwner && (strip0x(envelopeOwner.hex41) !== owner.hex41 || envelopeOwner.base58 !== owner.base58)) {
    throw new VaultError('ENVELOPE_OWNER_MISMATCH', 'envelope owner does not match the address derived from the decrypted key');
  }
  return owner;
}

/**
 * `binding.allowedCredentialIds` is descriptive metadata only, never an authorization list: credential ownership comes
 * from the server's account records, and each credential that may unlock needs its own wrapped DEK. Listing an id here
 * grants no decryption ability.
 */
export function buildEnvelope({ binding, allowedCredentialIds, prfInput, saltPasskey, saltRecovery, privkeyBox, passkeyBox, recoveryBox, owner }) {
  const box = ({ iv, ct, tag }) => ({ iv: b64encode(iv), ct: b64encode(ct), tag: b64encode(tag) });
  return {
    project: VAULT_PROJECT,
    formatVersion: VAULT_FORMAT_VERSION,
    alg: { ...VAULT_ALG },
    vaultId: binding.vaultId,
    binding: {
      rpId: binding.rpId,
      credentialId: binding.credentialId,
      allowedCredentialIds: allowedCredentialIds ? [...allowedCredentialIds] : [binding.credentialId],
    },
    prfInput: b64encode(prfInput),
    hkdfSalt: { passkey: b64encode(saltPasskey), recovery: b64encode(saltRecovery) },
    privateKeyCiphertext: box(privkeyBox),
    passkeyWrappedDek: box(passkeyBox),
    recoveryWrappedDek: box(recoveryBox),
    owner: { hex41: owner.hex41, base58: owner.base58 },
  };
}

/**
 * True when `envelope` is a valid v1 envelope with exactly the v1 fields in canonical order and nothing else, so a
 * persisted copy can hold only ciphertext and public metadata (no stray PRF output, recovery key or plaintext field).
 */
export function isCanonicalEnvelope(envelope) {
  let f;
  try { f = decodeEnvelope(envelope); } catch { return false; }
  const ids = envelope.binding.allowedCredentialIds;
  if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string')) return false;
  const rebuilt = buildEnvelope({
    binding: { vaultId: envelope.vaultId, rpId: envelope.binding.rpId, credentialId: envelope.binding.credentialId },
    allowedCredentialIds: ids,
    prfInput: f.prfInput,
    saltPasskey: f.saltPasskey,
    saltRecovery: f.saltRecovery,
    privkeyBox: f.privkey,
    passkeyBox: f.passkey,
    recoveryBox: f.recovery,
    owner: envelope.owner,
  });
  return JSON.stringify(rebuilt) === JSON.stringify(envelope);
}

/** Constant-time compare of two recovery keys; both must be exactly 32 bytes (two empty buffers are NOT equal). */
export function recoveryKeysEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  if (a.length !== RECOVERY_KEY_BYTES || b.length !== RECOVERY_KEY_BYTES) return false;
  let diff = 0;
  for (let i = 0; i < RECOVERY_KEY_BYTES; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function bytesToHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

export function hexToBytes(hex) {
  const h = strip0x(hex);
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}
