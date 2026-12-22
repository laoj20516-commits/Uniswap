// R5.10 records one real identity check. It does not simulate a backup,
// start phone approval, initialize a KeyVault, or broadcast.
import { verifyOwnerIdentity } from '../../r59/src/identity.mjs';

export function checkOwnerIdentity(options) {
  const identity = verifyOwnerIdentity(options);
  return {
    mode: 'R510_OWNER_IDENTITY_CHECK',
    checkedAt: new Date().toISOString(),
    source: identity.source,
    executionStatus: identity.executionStatus,
    blocker: identity.blocker,
    walletA: identity.walletA,
    backupPresent: identity.backupPresent,
    decryptExecuted: identity.decrypted === true,
    derivedAddress: identity.derivedAddress,
    addressMatch: identity.addressMatch === true,
    addressVerified: identity.addressVerified === true,
    ownerChallengeVerified: identity.ownerChallengeVerified === true,
    phoneApprovalStarted: false,
    passkeyPrfStarted: false,
    configured: false,
    ownerKeyVaultInitialized: false,
    nileExecuted: false,
    nileBroadcasts: 0,
    simulatedPasses: 0,
    workflowStateCount: 12,
    externalWalletRead: false,
    note: identity.backupPresent !== true
      ? 'Authorized backup is absent. Decryption was not executed. Phone approval, Passkey PRF, KeyVault, and Nile were not started.'
      : identity.addressMatch === true
        ? 'ADDRESS_MATCHED. Phone approval and Passkey PRF were not started.'
        : 'Derived address is not wallet A. Phone approval, Passkey PRF, KeyVault, and Nile were not started.',
  };
}
