import {randomUUID} from 'node:crypto';
import {hexAddress,walletSessionMessage} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';

/**
 * R557-05 structural integrity probe for Owner / account KeyVaults.
 * Does NOT decrypt the private key and does NOT claim cryptographic integrity.
 *
 * @param {{ status?: Function }|null} vault
 * @param {string} expectedOwnerHex41
 */
export function probeOwnerKeyVaultIntegrity(vault, expectedOwnerHex41) {
  const base = {
    structuralOk: false,
    cryptographicVerified: false,
    vaultIntegrityVerified: false,
    reason: 'NOT_PROBED',
    authMode: null,
    vaultId: null,
  };
  if (!vault || typeof vault.status !== 'function') {
    return { ...base, reason: 'VAULT_UNAVAILABLE' };
  }
  let status;
  try {
    status = vault.status();
  } catch (error) {
    return { ...base, reason: 'STATUS_THROW:' + (error?.code || error?.message || 'unknown') };
  }
  if (status?.configured !== true) {
    return { ...base, reason: 'NOT_CONFIGURED' };
  }
  let owner = null;
  try {
    owner = status.owner ? hexAddress(status.owner) : null;
  } catch {
    return { ...base, reason: 'OWNER_UNPARSEABLE' };
  }
  let expected = null;
  try {
    expected = hexAddress(expectedOwnerHex41);
  } catch {
    return { ...base, reason: 'EXPECTED_OWNER_INVALID' };
  }
  if (!owner || owner !== expected) {
    return { ...base, reason: 'OWNER_MISMATCH', authMode: status.authMode ?? null, vaultId: status.vaultId ?? null };
  }
  if (!status.vaultId || typeof status.vaultId !== 'string') {
    return { ...base, reason: 'VAULT_ID_MISSING', authMode: status.authMode ?? null };
  }
  if (!status.authMode || typeof status.authMode !== 'string') {
    return { ...base, reason: 'AUTH_MODE_MISSING', vaultId: status.vaultId };
  }
  // Structural pass only — password unlock / sign round-trip remains cryptographicVerified=false.
  return {
    structuralOk: true,
    cryptographicVerified: false,
    vaultIntegrityVerified: true,
    reason: 'STRUCTURAL_OK_CRYPTO_PENDING',
    authMode: status.authMode,
    vaultId: status.vaultId,
  };
}

/**
 * R557-05b: unlock-token + session-message sign/verify round-trip.
 * Wrong token / foreign vault / tampered vaultId → cryptographicVerified false.
 * A single lab success does NOT set production KEYVAULT_CRYPTOGRAPHIC_VERIFIED.
 *
 * @param {{ status?: Function, requireUnlock?: Function, signIntegrityChallenge?: Function }|null} vault
 * @param {string} expectedOwnerHex41
 * @param {{ unlockToken: string, origin: string, now?: () => number }} opts
 */
export async function verifyOwnerKeyVaultCryptographic(vault, expectedOwnerHex41, opts) {
  const structural = probeOwnerKeyVaultIntegrity(vault, expectedOwnerHex41);
  const fail = (reason) => ({
    ...structural,
    structuralOk: structural.structuralOk,
    vaultIntegrityVerified: structural.vaultIntegrityVerified,
    cryptographicVerified: false,
    reason,
  });
  if (!structural.structuralOk) return fail(structural.reason);
  if (!opts || typeof opts.unlockToken !== 'string' || !opts.unlockToken) {
    return fail('UNLOCK_TOKEN_REQUIRED');
  }
  if (typeof opts.origin !== 'string' || !opts.origin.startsWith('https://')) {
    return fail('ORIGIN_REQUIRED');
  }
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  let expected;
  try {
    expected = hexAddress(expectedOwnerHex41);
  } catch {
    return fail('EXPECTED_OWNER_INVALID');
  }
  if (typeof vault.requireUnlock !== 'function') return fail('CRYPTO_API_UNAVAILABLE');
  let session;
  try {
    session = vault.requireUnlock(opts.unlockToken, {owner: expected});
  } catch {
    return fail('UNLOCK_TOKEN_REJECTED');
  }
  if (session?.owner && hexAddress(session.owner) !== expected) return fail('UNLOCK_OWNER_MISMATCH');
  if (session?.vaultId && structural.vaultId && session.vaultId !== structural.vaultId) {
    return fail('VAULT_ID_TAMPER');
  }
  if (typeof vault.signIntegrityChallenge !== 'function') return fail('SIGN_API_UNAVAILABLE');
  const challengeExpiresAt = now() + 60_000;
  const message = walletSessionMessage({
    origin: opts.origin,
    owner: expected,
    nonce: randomUUID(),
    expiresAt: challengeExpiresAt,
  });
  let signature;
  try {
    signature = await vault.signIntegrityChallenge(opts.unlockToken, message);
  } catch (error) {
    return fail('SIGN_FAILED:' + (error?.code || error?.message || 'unknown'));
  }
  let recovered;
  try {
    recovered = hexAddress(await Trx.verifyMessageV2(message, signature));
  } catch {
    return fail('SIGNATURE_UNVERIFIABLE');
  }
  if (recovered !== expected) return fail('SIGNATURE_OWNER_MISMATCH');
  return {
    ...structural,
    cryptographicVerified: true,
    vaultIntegrityVerified: true,
    reason: 'CRYPTO_OK',
    challengeExpiresAt,
  };
}
