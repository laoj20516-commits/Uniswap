// R5.7 completion ledger. Later stages stay closed until wallet A passes the earlier ones.
// It does not write a KeyVault, does not broadcast, and does not record secrets.
import { STATES } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/policy.mjs';
import { WALLET_A, runOwnerMigrationCheck } from '../../r56/src/owner-migration.mjs';

const STAGE_NAMES = ['BACKUP', 'IDENTITY', 'OWNER_CHALLENGE', 'DEVICE_APPROVAL', 'PASSKEY_PRF', 'KEYVAULT', 'OWNER_SIGNATURE', 'NILE'];
const CREDENTIAL_FAILURES = new Set([
  'KEY_SOURCE_NOT_CONFIGURED',
  'BACKUP_MISSING',
  'BACKUP_LOCATION',
  'BACKUP_ACL',
  'BACKUP_FORMAT',
  'BACKUP_KDF_UNSUPPORTED',
  'BACKUP_PASSWORD_NOT_CONFIGURED',
  'BACKUP_PASSWORD_LOCATION',
  'BACKUP_PASSWORD_ACL',
  'BACKUP_PASSWORD_REJECTED',
  'BACKUP_TARGET_MISMATCH',
]);

function stageList(identity, claim) {
  const credentialAccepted = identity.backupPresent === true && identity.decrypted === true && !CREDENTIAL_FAILURES.has(identity.code);
  const checks = [
    credentialAccepted,
    identity.addressVerified === true,
    identity.addressVerified === true && identity.ownerChallengeVerified === true,
    claim.migrationApproval?.phone === true && claim.migrationApproval?.owner === WALLET_A && claim.migrationApproval?.planBound === true,
    claim.prfVerified === true,
    claim.vaultInitialized === true && claim.vaultEncrypted === true,
    claim.ownerSignatureRecovered === WALLET_A,
    claim.nile?.approved === true && claim.nile?.result === 'SUCCESS' && claim.nile?.permissionReadback === true,
  ];
  let open = true;
  return STAGE_NAMES.map((name, index) => {
    const passed = open && checks[index] === true;
    open = passed;
    return { name, passed };
  });
}

export function buildCompletion(identity, claim = {}) {
  const stages = stageList(identity ?? {}, claim);
  const passed = Object.fromEntries(stages.map((stage) => [stage.name, stage.passed]));
  const blockedAt = stages.find((stage) => !stage.passed)?.name ?? null;
  return {
    mode: 'R57_AUTHORIZED_OWNER_MIGRATION_COMPLETION',
    walletA: WALLET_A,
    code: identity?.code ?? null,
    backupPresent: identity?.backupPresent === true,
    decrypted: identity?.decrypted === true,
    derivedAddress: typeof identity?.derivedAddress === 'string' ? identity.derivedAddress : null,
    addressVerified: passed.IDENTITY === true,
    ownerChallengeVerified: passed.OWNER_CHALLENGE === true,
    ownerKeyVaultInitialized: passed.KEYVAULT === true,
    nileBroadcasts: 0,
    nileAccepted: passed.NILE === true,
    nileClaimIgnored: claim.nile != null && passed.NILE !== true,
    stages,
    blockedAt,
    workflowStateCount: STATES.length,
    statesUnchanged: STATES.length === 12,
    externalWalletRead: false,
  };
}

export async function runCompletionCheck(options) {
  const check = await runOwnerMigrationCheck(options);
  const completion = buildCompletion(check.identity, {});
  return {
    ...completion,
    source: check.source,
    deviceApprovalLab: {
      planBound: check.deviceApproval?.planBound === true,
      statesUnchanged: check.deviceApproval?.statesUnchanged === true,
      phoneMigrationApproval: false,
    },
    note: 'Completion stays blocked until an authorized backup derives wallet A. A lab DeviceApproval is not phone approval of this migration. Nile broadcasts stay at 0.',
  };
}
