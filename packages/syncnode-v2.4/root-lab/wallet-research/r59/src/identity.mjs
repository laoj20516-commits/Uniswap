// R5.9 real address check. Success is only deriveAddress(P) == wallet A.
// It does not initialize a KeyVault and does not broadcast.
import { WALLET_A, assessAuthorizedOwner, resolveAuthorizedSource } from '../../r56/src/owner-migration.mjs';

export function verifyOwnerIdentity({ acl, repoRoot, env = process.env } = {}) {
  const source = resolveAuthorizedSource(env);
  const identity = assessAuthorizedOwner({ file: source.file, passwordFile: source.passwordFile, acl, repoRoot });
  const addressMatch = identity.decrypted === true && identity.derivedAddress === WALLET_A;
  const executionStatus = identity.backupPresent !== true ? 'NOT_STARTED' : addressMatch ? 'ADDRESS_MATCHED' : 'STOPPED';
  return {
    mode: 'R59_OWNER_IDENTITY',
    source: source.source,
    executionStatus,
    blocker: addressMatch ? null : identity.code ?? 'KEY_SOURCE_NOT_CONFIGURED',
    walletA: WALLET_A,
    backupPresent: identity.backupPresent === true,
    decrypted: identity.decrypted === true,
    derivedAddress: identity.decrypted === true ? identity.derivedAddress ?? null : null,
    addressMatch,
    addressVerified: addressMatch,
    ownerChallengeVerified: addressMatch && identity.ownerChallengeVerified === true,
    configured: false,
    ownerKeyVaultInitialized: false,
    nileExecuted: false,
    nileBroadcasts: 0,
    simulatedPasses: 0,
    workflowStateCount: 12,
    externalWalletRead: false,
    note: addressMatch
      ? 'Derived address matches wallet A. Phone approval, Passkey PRF, KeyVault, and Nile were not executed.'
      : 'Wallet A is not verified. KeyVault and Nile stay uninitialized.',
  };
}
