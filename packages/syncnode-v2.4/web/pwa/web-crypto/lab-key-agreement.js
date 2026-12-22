/**
 * W05 — Key Agreement Research (ECDH P-256). Lab session secrets only.
 * Production deposit ECDH remains in deposit-client.js.
 */
import { getCrypto } from './runtime.js';
import { bytesToBase64 } from '../canonical.js';

export async function generateLabEcdhKeyPair() {
  const crypto = getCrypto();
  return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
}

export async function exportLabEcdhPublicRaw(publicKey) {
  const crypto = getCrypto();
  return new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
}

export async function importLabEcdhPublicRaw(raw) {
  const crypto = getCrypto();
  return crypto.subtle.importKey(
    'raw',
    raw instanceof Uint8Array ? raw : new Uint8Array(raw),
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    [],
  );
}

/** Both peers derive 256 bits; returns hex for equality checks (GWC05). */
export async function labEcdhSharedBits(privateKey, peerPublicKey) {
  const crypto = getCrypto();
  const bits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    256,
  );
  const bytes = new Uint8Array(bits);
  return {
    module: 'W05',
    sharedBitsBase64: bytesToBase64(bytes),
    sharedBitsHex: [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''),
    byteLength: bytes.length,
  };
}

export async function labEcdhAgreementRoundtrip() {
  const alice = await generateLabEcdhKeyPair();
  const bob = await generateLabEcdhKeyPair();
  const alicePub = await exportLabEcdhPublicRaw(alice.publicKey);
  const bobPub = await exportLabEcdhPublicRaw(bob.publicKey);
  const aliceView = await labEcdhSharedBits(alice.privateKey, await importLabEcdhPublicRaw(bobPub));
  const bobView = await labEcdhSharedBits(bob.privateKey, await importLabEcdhPublicRaw(alicePub));
  return {
    module: 'W05',
    ok: aliceView.sharedBitsHex === bobView.sharedBitsHex && aliceView.byteLength === 32,
    aliceSharedHex: aliceView.sharedBitsHex,
    bobSharedHex: bobView.sharedBitsHex,
  };
}
