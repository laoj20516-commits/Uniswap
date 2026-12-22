// R5.8 real execution record. It does not count a laboratory result as a completed stage.
// Phone approval, Passkey PRF, KeyVault initialization, and Nile stay not-executed in this process.
import { STATES } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/policy.mjs';
import { WALLET_A, assessAuthorizedOwner, resolveAuthorizedSource } from '../../r56/src/owner-migration.mjs';

const STEP_NAMES = ['BACKUP', 'IDENTITY', 'OWNER_CHALLENGE', 'PHONE_APPROVAL', 'PASSKEY_PRF', 'KEYVAULT', 'OWNER_SIGNATURE', 'NILE'];

function stepsFrom(identity) {
  const verified = identity.addressVerified === true && identity.ownerChallengeVerified === true;
  if (identity.backupPresent !== true) return STEP_NAMES.map((name) => ({ name, state: 'not-executed' }));
  const backupRejected = identity.decrypted !== true;
  const states = {
    BACKUP: backupRejected ? 'rejected' : 'executed',
    IDENTITY: verified ? 'executed' : identity.decrypted === true ? 'rejected' : 'not-executed',
    OWNER_CHALLENGE: verified ? 'executed' : 'not-executed',
  };
  return STEP_NAMES.map((name) => ({ name, state: states[name] ?? 'not-executed' }));
}

export function executeRealOwnerMigration({ acl, repoRoot, env = process.env } = {}) {
  const source = resolveAuthorizedSource(env);
  const identity = assessAuthorizedOwner({ file: source.file, passwordFile: source.passwordFile, acl, repoRoot });
  const steps = stepsFrom(identity);
  const identityVerified = identity.addressVerified === true && identity.ownerChallengeVerified === true;
  const execution = identity.backupPresent !== true ? 'NOT_STARTED' : identityVerified ? 'IDENTITY_VERIFIED' : 'STOPPED';
  return {
    mode: 'R58_REAL_OWNER_MIGRATION_EXECUTION',
    source: source.source,
    execution,
    blocker: identityVerified ? null : identity.code ?? 'KEY_SOURCE_NOT_CONFIGURED',
    walletA: WALLET_A,
    backupPresent: identity.backupPresent === true,
    decrypted: identity.decrypted === true,
    derivedAddress: identity.decrypted === true ? identity.derivedAddress ?? null : null,
    addressVerified: identityVerified,
    configured: false,
    ownerKeyVaultInitialized: false,
    simulatedPasses: 0,
    nileBroadcasts: 0,
    nileAccepted: false,
    steps,
    workflowStateCount: STATES.length,
    statesUnchanged: STATES.length === 12,
    externalWalletRead: false,
    vaultFileWritten: false,
    note: 'Real execution has not obtained wallet A. Laboratory approvals are not recorded as completed stages.',
  };
}
