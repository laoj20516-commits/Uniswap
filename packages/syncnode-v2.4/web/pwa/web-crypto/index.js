/**
 * SyncNode R5.48 + V2.5 — Web Crypto Integration facade (W01–W08 browser side).
 * W09 = existing webauthn.js; W10 = regression tests.
 * Production DeviceApproval / deposit ECDH remain in device-p256.js / deposit-client.js.
 */

export { getCrypto, probeCryptoRuntime } from './runtime.js';
export { randomBytes, randomNonce } from './secure-random.js';
export { rawEcdsaToDer } from './ecdsa-der.js';
export { generateLabDeviceIdentity } from './lab-device-identity.js';
export {
  labSignBytesDer,
  labSignAndVerifyRoundtrip,
  labImportSpkiPublicKey,
} from './lab-signature.js';
export {
  generateLabEcdhKeyPair,
  exportLabEcdhPublicRaw,
  importLabEcdhPublicRaw,
  labEcdhSharedBits,
  labEcdhAgreementRoundtrip,
} from './lab-key-agreement.js';
export { labHkdfSha256 } from './lab-key-derivation.js';
export {
  importLabAesKey,
  labEncryptAesGcm,
  labDecryptAesGcm,
  labEncryptDecryptRoundtrip,
} from './lab-encryption.js';
export { digestSha256Hex, digestSha256ViaSubtle, detectTamper } from './integrity.js';
export { probeWebAuthn } from './webauthn-probe.js';

export const WEBCRYPTO_INTEGRATION = {
  version: '1.0.0',
  modules: ['W01', 'W02', 'W03', 'W04', 'W05', 'W06', 'W07', 'W08', 'W09', 'W10'],
  PRODUCTION_E2E_SUCCESS: false,
  note: 'Incremental crypto baseline — does not replace Owner wallet authorization',
};
