import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash } from 'node:crypto';
import { LAB_ORIGIN } from './guard.mjs';

/**
 * Experimental lab KeyVault. Seals only synthetic lab material (never real keys) with
 * AES-256-GCM under a scrypt-derived key. Scrypt cost is intentionally reduced for lab speed
 * and is NOT the production PASSWORD_V1 profile.
 */
const SCRYPT = { N: 1 << 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const ALG = 'aes-256-gcm';

export class VaultError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function deriveKey(password, salt) {
  if (typeof password !== 'string' || password.length < 8) throw new VaultError('PASSWORD_TOO_SHORT');
  return scryptSync(password, salt, 32, SCRYPT);
}

/** Synthetic material is random bytes tagged as lab-only; it is never a usable chain key. */
export function createSyntheticMaterial() {
  return { origin: LAB_ORIGIN, mock: true, material: randomBytes(32).toString('hex') };
}

export function sealVault(material, password) {
  if (!material || material.origin !== LAB_ORIGIN || material.mock !== true) {
    throw new VaultError('LAB_MATERIAL_REQUIRED');
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALG, deriveKey(password, salt), iv);
  const plaintext = Buffer.from(JSON.stringify(material), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    origin: LAB_ORIGIN,
    mock: true,
    version: 'LAB_VAULT_V1',
    kdf: { name: 'scrypt', ...SCRYPT, salt: salt.toString('hex') },
    iv: iv.toString('hex'),
    tag: cipher.getAuthTag().toString('hex'),
    ciphertext: ciphertext.toString('hex'),
    fingerprint: createHash('sha256').update(ciphertext).digest('hex').slice(0, 16),
  };
}

export function openVault(envelope, password) {
  if (!envelope || envelope.origin !== LAB_ORIGIN || envelope.version !== 'LAB_VAULT_V1') {
    throw new VaultError('VAULT_FORMAT_INVALID');
  }
  const ciphertext = Buffer.from(envelope.ciphertext, 'hex');
  const fp = createHash('sha256').update(ciphertext).digest('hex').slice(0, 16);
  if (fp !== envelope.fingerprint) throw new VaultError('VAULT_INTEGRITY_FAILED');
  const key = deriveKey(password, Buffer.from(envelope.kdf.salt, 'hex'));
  const decipher = createDecipheriv(ALG, key, Buffer.from(envelope.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'hex'));
  try {
    return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'));
  } catch {
    throw new VaultError('VAULT_UNLOCK_FAILED');
  }
}

/** Status view safe to expose: no ciphertext, salt or key material. */
export function vaultStatus(envelope) {
  if (!envelope) return { vaultConfigured: false };
  return { vaultConfigured: true, version: envelope.version, fingerprint: envelope.fingerprint };
}
