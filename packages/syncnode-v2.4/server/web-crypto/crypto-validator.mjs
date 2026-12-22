/**
 * Server-side ECDSA P-256 / SHA-256 verification (Node.js crypto).
 * Mirrors relay `check()` in app.mjs — used by GWC04 / DeviceApproval validators.
 */
import { createPublicKey, verify, createHash, randomBytes } from 'node:crypto';

export function verifyEcdsaP256Sha256({ publicKeySpkiBase64, payloadBase64, signatureDerBase64 }) {
  if (typeof publicKeySpkiBase64 !== 'string' || !publicKeySpkiBase64) {
    return { ok: false, code: 'MISSING_PUBLIC_KEY' };
  }
  if (typeof payloadBase64 !== 'string' || !payloadBase64) {
    return { ok: false, code: 'MISSING_PAYLOAD' };
  }
  if (typeof signatureDerBase64 !== 'string' || !signatureDerBase64) {
    return { ok: false, code: 'MISSING_SIGNATURE' };
  }
  try {
    const key = createPublicKey({
      key: Buffer.from(publicKeySpkiBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails.namedCurve !== 'prime256v1') {
      return { ok: false, code: 'P256_REQUIRED' };
    }
    const ok = verify(
      'sha256',
      Buffer.from(payloadBase64, 'base64'),
      key,
      Buffer.from(signatureDerBase64, 'base64'),
    );
    return { ok: ok === true, code: ok ? 'SIGNATURE_OK' : 'INVALID_SIGNATURE', module: 'W04' };
  } catch {
    return { ok: false, code: 'VERIFY_EXCEPTION' };
  }
}

export function sha256Hex(value) {
  return createHash('sha256').update(typeof value === 'string' ? value : Buffer.from(value)).digest('hex');
}

export function secureRandomBytes(n = 32) {
  return randomBytes(n);
}
