/**
 * L08 / U09 reuse — Web Crypto capability detection (lab evidence only).
 * Does not authorize Deposit / DeviceApproval / formal DEVICE_TRUST_VERIFIED.
 */
import {webcrypto} from 'node:crypto';

const crypto = globalThis.crypto?.subtle ? globalThis.crypto : webcrypto;

export function detectWebCryptoCapability() {
  const subtle = crypto?.subtle || null;
  const available = Boolean(subtle && typeof subtle.digest === 'function');
  return {
    environment: 'LAB_ONLY',
    WebCryptoAPI: available ? 'AVAILABLE' : 'UNAVAILABLE',
    subtlePresent: available,
    getRandomValues: typeof crypto?.getRandomValues === 'function',
    node: process.version,
    WEBKIT_BROWSER_CRYPTO: 'PENDING',
    formalVerified: false,
    authorizationGranted: false,
    broadcastEnabled: false,
    note: 'Capability ≠ identity proof ≠ authorization',
  };
}

export function getLabCrypto() {
  return crypto;
}
