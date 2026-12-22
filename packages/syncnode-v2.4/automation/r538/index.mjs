/**
 * SyncNode R5.38 — Windows Native One-Confirmation Wallet Migration
 * @see ../r535/docs/R5.38-ONE-CONFIRMATION-BASELINE.zh.md
 */
export {
 R538_STATES,
 R538_TERMINAL,
 IMPORT_MODE,
 createMigrationContext,
 applyMigrationEvent,
 assertNotExpired,
 publicMigrationView,
} from './migration-state-machine.mjs';

export {
 PLAN_LOCK_FIELDS,
 digestMigrationPlan,
 lockMigrationPlan,
 assertPlanLockIntact,
 assertOperationAllowed,
 normalizeOwner,
} from './migration-plan-lock.mjs';

export {createSingleApprovalGate} from './single-approval-gate.mjs';
export {
 createPrivateKeyAdapter,
 ingestPrivateKeyMaterial,
 verifyPrivateKeyOwner,
} from './private-key-adapter.mjs';
export {
 createV3KeystoreAdapter,
 inspectV3Keystore,
 ingestV3Keystore,
 verifyV3Owner,
} from './v3-keystore-adapter.mjs';
export {createEcdhDepositAdapter,sealEcdhDeposit,generateAutoBackupPassword} from './ecdh-deposit-adapter.mjs';
export {createOwnerVerification,verifyOwnerIdentity} from './owner-verification.mjs';
export {createOwnerKeyVaultInitializer} from './owner-keyvault-initializer.mjs';
export {createDeviceNavigationAdapter} from './device-navigation-adapter.mjs';
export {createTronlinkExportHandoff} from './tronlink-export-handoff.mjs';
export {createMigrationRecovery} from './migration-recovery.mjs';
export {
 createMigrationAudit,
 buildMigrationAuditReport,
 writeMigrationAuditReport,
} from './migration-audit.mjs';
export {createUnifiedMigrationController} from './unified-migration-controller.mjs';
