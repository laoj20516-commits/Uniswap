/**
 * W08 — Integrity Verification (SHA-256 via subtle.digest).
 */
import { getCrypto } from './runtime.js';
import { sha256Hex } from '../canonical.js';

export async function digestSha256Hex(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return sha256Hex(bytes);
}

export async function digestSha256ViaSubtle(data) {
  const crypto = getCrypto();
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** GWC07 — tamper detection: digest changes when payload is mutated. */
export async function detectTamper(original, mutated) {
  const a = await digestSha256ViaSubtle(original);
  const b = await digestSha256ViaSubtle(mutated);
  return {
    module: 'W08',
    originalDigest: a,
    mutatedDigest: b,
    tamperDetected: a !== b,
    ok: a !== b,
  };
}
