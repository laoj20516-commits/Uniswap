/**
 * L08 — SHA-256 digests via Web Crypto SubtleCrypto (U09 path).
 * Evidence integrity only; not device identity or authorization.
 */
import {getLabCrypto} from './capability.mjs';

function toBytes(input) {
  if (typeof input === 'string') return new TextEncoder().encode(input);
  if (input instanceof Uint8Array) return input;
  if (Buffer.isBuffer(input)) return new Uint8Array(input);
  throw new TypeError('sha256 input must be string | Uint8Array | Buffer');
}

/** @returns {Promise<string>} lowercase hex */
export async function sha256(input) {
  const crypto = getLabCrypto();
  const dig = new Uint8Array(await crypto.subtle.digest('SHA-256', toBytes(input)));
  return Buffer.from(dig).toString('hex');
}

/** NIST/common empty-string SHA-256 vector */
export const SHA256_EMPTY_HEX =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const SHA256_ABC_HEX =
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
