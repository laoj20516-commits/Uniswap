/**
 * L08 — evidence integrity helper (hash + compare).
 * SHA-256 detects tamper only when expected digest is from a trusted independent source.
 * Never grants authorization.
 */
import {sha256} from './digest.mjs';

export async function hashEvidence(payload) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return {
    evidenceHash: await sha256(raw),
    formalVerified: false,
    authorizationGranted: false,
    broadcastEnabled: false,
  };
}

/**
 * @param {string} actualHex
 * @param {string} expectedHex trusted independent digest
 */
export function compareEvidenceHash(actualHex, expectedHex) {
  const a = String(actualHex || '').toLowerCase();
  const e = String(expectedHex || '').toLowerCase();
  const ok = a.length === 64 && e.length === 64 && a === e;
  return {
    status: ok ? 'LAB_EVIDENCE_CONSISTENT' : 'REJECTED',
    reason: ok ? null : 'EVIDENCE_HASH_MISMATCH',
    formalVerified: false,
    authorizationGranted: false,
    broadcastEnabled: false,
    note: 'Hash match ≠ device identity / Owner / DeviceApproval',
  };
}

/** Crypto lab result must never substitute business authorization. */
export function rejectCryptoAsAuthorization(cryptoOk) {
  return {
    status: 'REJECTED',
    reason: 'CRYPTO_RESULT_NOT_AUTHORIZATION',
    cryptoOk: cryptoOk === true,
    formalVerified: false,
    authorizationGranted: false,
    DEVICE_TRUST_VERIFIED: false,
    broadcastEnabled: false,
  };
}
