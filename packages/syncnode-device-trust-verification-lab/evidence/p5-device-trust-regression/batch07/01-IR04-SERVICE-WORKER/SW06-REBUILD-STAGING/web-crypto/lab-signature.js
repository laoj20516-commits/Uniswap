/**
 * W04 — Signature (ECDSA P-256 + SHA-256). WebCrypto sign; DER for Node/relay verify.
 */
import { getCrypto } from './runtime.js';
import { rawEcdsaToDer } from './ecdsa-der.js';
import { bytesToBase64, base64ToBytes } from '../canonical.js';

export async function labSignBytesDer(privateKey, data) {
  const crypto = getCrypto();
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const raw = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes),
  );
  return bytesToBase64(rawEcdsaToDer(raw));
}

/** Same-realm sign/verify with IEEE P1363 raw r||s (WebCrypto native). */
export async function labSignAndVerifyRoundtrip(privateKey, publicKey, data) {
  const crypto = getCrypto();
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, bytes);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, sig, bytes);
  return {
    ok: ok === true,
    signatureRaw: new Uint8Array(sig),
    signatureDerBase64: bytesToBase64(rawEcdsaToDer(new Uint8Array(sig))),
    module: 'W04',
  };
}

export async function labImportSpkiPublicKey(spkiBase64) {
  const crypto = getCrypto();
  return crypto.subtle.importKey(
    'spki',
    base64ToBytes(spkiBase64),
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['verify'],
  );
}
