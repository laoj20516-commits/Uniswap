/**
 * W03 — Lab Device Identity (ephemeral ECDSA P-256).
 * Lab-only: extractable keys for Node cross-verify. Production device keys stay in device-p256.js IndexedDB.
 */
import { getCrypto } from './runtime.js';
import { spkiFromRawPublicKey } from '../device-p256.js';
import { bytesToBase64, sha256Hex } from '../canonical.js';

export async function generateLabDeviceIdentity() {
  const crypto = getCrypto();
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const spki = spkiFromRawPublicKey(raw);
  const publicKeySpkiBase64 = bytesToBase64(spki);
  const deviceId = await sha256Hex(spki);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return {
    module: 'W03',
    kind: 'LAB_EPHEMERAL_ECDSA_P256',
    deviceId,
    publicKeySpkiBase64,
    privateKeyPkcs8Base64: bytesToBase64(pkcs8),
    privateKey: pair.privateKey,
    publicKey: pair.publicKey,
    note: 'Lab identity only — not production IndexedDB device-p256 binding',
    PRODUCTION_E2E_SUCCESS: false,
  };
}
