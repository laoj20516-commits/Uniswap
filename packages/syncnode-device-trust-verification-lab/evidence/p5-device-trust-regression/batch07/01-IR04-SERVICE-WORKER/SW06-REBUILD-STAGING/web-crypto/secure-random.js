/**
 * W02 — Secure Random (CSPRNG via crypto.getRandomValues).
 */
import { getCrypto } from './runtime.js';

export function randomBytes(length) {
  const n = Number(length);
  if (!Number.isInteger(n) || n < 1 || n > 65536) {
    throw Object.assign(new Error('randomBytes length out of range'), { code: 'RANDOM_LENGTH' });
  }
  const out = new Uint8Array(n);
  getCrypto().getRandomValues(out);
  return out;
}

export function randomNonce(byteLength = 16) {
  const bytes = randomBytes(byteLength);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
