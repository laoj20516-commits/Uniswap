/**
 * W07 — Lab Encryption (AES-256-GCM). Independent lab payloads only — not wallet secrets.
 */
import { getCrypto } from './runtime.js';
import { randomBytes } from './secure-random.js';
import { bytesToBase64, base64ToBytes } from '../canonical.js';

export async function importLabAesKey(rawKey32) {
  const crypto = getCrypto();
  return crypto.subtle.importKey(
    'raw',
    rawKey32 instanceof Uint8Array ? rawKey32 : new Uint8Array(rawKey32),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function labEncryptAesGcm(key, plaintext, opts = {}) {
  const crypto = getCrypto();
  const iv = opts.iv ?? randomBytes(12);
  const aad = opts.aad
    ? (typeof opts.aad === 'string' ? new TextEncoder().encode(opts.aad) : opts.aad)
    : undefined;
  const pt = typeof plaintext === 'string' ? new TextEncoder().encode(plaintext) : plaintext;
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key,
      pt,
    ),
  );
  return {
    module: 'W07',
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(ct),
    aad: opts.aad ?? null,
  };
}

export async function labDecryptAesGcm(key, envelope) {
  const crypto = getCrypto();
  const iv = base64ToBytes(envelope.ivBase64);
  const ct = base64ToBytes(envelope.ciphertextBase64);
  const aad = envelope.aad
    ? (typeof envelope.aad === 'string' ? new TextEncoder().encode(envelope.aad) : envelope.aad)
    : undefined;
  const pt = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key,
      ct,
    ),
  );
  return { module: 'W07', plaintext: new TextDecoder().decode(pt), plaintextBytes: pt };
}

export async function labEncryptDecryptRoundtrip(plaintext, aad) {
  const rawKey = randomBytes(32);
  const key = await importLabAesKey(rawKey);
  const env = await labEncryptAesGcm(key, plaintext, { aad });
  const dec = await labDecryptAesGcm(key, env);
  return {
    module: 'W07',
    ok: dec.plaintext === plaintext,
    envelope: env,
  };
}
