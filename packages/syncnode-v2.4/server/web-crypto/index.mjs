/**
 * SyncNode R5.48 + V2.5 — server Web Crypto Integration (Node.js).
 */
export { verifyEcdsaP256Sha256, sha256Hex, secureRandomBytes } from './crypto-validator.mjs';
export { validateDeviceApprovalEnvelope } from './device-approval-validator.mjs';
export { assertAccountIsolation, assertAuthorizedOperation } from './account-isolation.mjs';
export {
  createIndependentLabKeyVaultMeta,
  initializeLabKeyVaultFromEnvelope,
} from './independent-lab-keyvault.mjs';
export { rejectWalletCredentialPayload } from './wallet-credential-guard.mjs';
export {
  computeAuditIntegrityDigest,
  verifyAuditIntegrity,
  auditTamperDetected,
} from './audit-integrity.mjs';

export const WEBCRYPTO_SERVER = {
  version: '1.0.0',
  PRODUCTION_E2E_SUCCESS: false,
};
