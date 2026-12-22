/**
 * Independent KeyVault Lab marker — experimental keys only; never accepts wallet private keys.
 */
import { createHash, randomBytes } from 'node:crypto';
import { rejectWalletCredentialPayload } from './wallet-credential-guard.mjs';

export function createIndependentLabKeyVaultMeta(opts = {}) {
  const labId = opts.labId ?? createHash('sha256').update(randomBytes(32)).digest('hex').slice(0, 16);
  return {
    module: 'W07/P02',
    kind: 'INDEPENDENT_LAB_KEYVAULT',
    labId,
    createdAt: Date.now(),
    acceptsWalletPrivateKeys: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Lab metadata only — production Owner vault remains wallet-authorized',
  };
}

/** Initialize lab vault record from encrypted lab blob (AES-GCM envelope from PWA). */
export function initializeLabKeyVaultFromEnvelope(payload) {
  const guard = rejectWalletCredentialPayload(payload);
  if (guard.rejected) return guard;
  const { labId, ciphertextBase64, ivBase64, ownerHint } = payload ?? {};
  if (typeof ciphertextBase64 !== 'string' || typeof ivBase64 !== 'string') {
    return { ok: false, rejected: true, reason: 'ENVELOPE_REQUIRED' };
  }
  const digest = createHash('sha256')
    .update(String(labId))
    .update('|')
    .update(ciphertextBase64)
    .update('|')
    .update(ivBase64)
    .digest('hex');
  return {
    ok: true,
    rejected: false,
    labId,
    integrityDigest: digest,
    ownerHint: ownerHint ?? null,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
