/**
 * DeviceApproval signed-envelope checks (server). Complements Web Crypto device identity.
 * Does not auto-approve — only validates integrity / freshness / binding shape.
 */
import { verifyEcdsaP256Sha256 } from './crypto-validator.mjs';

const SKEW_MS = 60_000;

/**
 * @param {{ publicKeySpkiBase64: string, payloadBase64: string, signatureDerBase64: string, deviceId: string, expectedAction: string, now?: number, seenNonces?: Set<string> }} input
 */
export function validateDeviceApprovalEnvelope(input) {
  const now = input.now ?? Date.now();
  const sig = verifyEcdsaP256Sha256({
    publicKeySpkiBase64: input.publicKeySpkiBase64,
    payloadBase64: input.payloadBase64,
    signatureDerBase64: input.signatureDerBase64,
  });
  if (!sig.ok) {
    return { ok: false, rejected: true, reason: sig.code, gate: 'SIGNATURE' };
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(input.payloadBase64, 'base64').toString('utf8'));
  } catch {
    return { ok: false, rejected: true, reason: 'PAYLOAD_JSON', gate: 'ENVELOPE' };
  }
  if (parsed.deviceId !== input.deviceId) {
    return { ok: false, rejected: true, reason: 'DEVICE_ID_MISMATCH', gate: 'ENVELOPE' };
  }
  if (parsed.action !== input.expectedAction) {
    return { ok: false, rejected: true, reason: 'ACTION_MISMATCH', gate: 'ENVELOPE' };
  }
  if (!Number.isSafeInteger(parsed.timestamp)) {
    return { ok: false, rejected: true, reason: 'TIMESTAMP', gate: 'ENVELOPE' };
  }
  if (Math.abs(now - parsed.timestamp) > SKEW_MS) {
    return { ok: false, rejected: true, reason: 'CLOCK_SKEW', gate: 'ENVELOPE' };
  }
  if (typeof parsed.nonce !== 'string' || parsed.nonce.length < 16 || parsed.nonce.length > 128) {
    return { ok: false, rejected: true, reason: 'NONCE', gate: 'ENVELOPE' };
  }
  const nonceKey = `${input.deviceId}:${parsed.nonce}`;
  if (input.seenNonces?.has(nonceKey)) {
    return { ok: false, rejected: true, reason: 'REPLAY', gate: 'REPLAY', code: 'GWC08' };
  }
  input.seenNonces?.add(nonceKey);
  return { ok: true, rejected: false, payload: parsed, module: 'DeviceApprovalValidator' };
}
