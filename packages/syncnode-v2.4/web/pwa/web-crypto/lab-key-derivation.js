/**
 * W06 — Key Derivation Research (HKDF-SHA256). Lab only.
 */
import { getCrypto } from './runtime.js';
import { bytesToBase64 } from '../canonical.js';

export async function labHkdfSha256(ikm, opts = {}) {
  const crypto = getCrypto();
  const salt = opts.salt ?? new Uint8Array(32);
  const info = typeof opts.info === 'string'
    ? new TextEncoder().encode(opts.info)
    : (opts.info ?? new TextEncoder().encode('SyncNode-Lab-HKDF-v1'));
  const length = opts.length ?? 32;
  const baseKey = await crypto.subtle.importKey(
    'raw',
    ikm instanceof Uint8Array ? ikm : new Uint8Array(ikm),
    'HKDF',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    baseKey,
    length * 8,
  );
  const bytes = new Uint8Array(bits);
  return {
    module: 'W06',
    keyBase64: bytesToBase64(bytes),
    keyHex: [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''),
    byteLength: bytes.length,
  };
}
