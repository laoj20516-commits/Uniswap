/**
 * R5.62 production status panel (doc §7).
 * Missing evidence must not be labeled VERIFIED / READY / ENABLED.
 */

export const PANEL_OFF = 'OFF';
export const PANEL_UNKNOWN = 'UNKNOWN';

/**
 * @param {{
 *   walletConnected?: boolean,
 *   deviceApprovalVerified?: boolean,
 *   r52Enabled?: boolean,
 *   robotRunning?: boolean,
 *   ownerAuthorizationVerified?: boolean,
 *   keyVaultReady?: boolean,
 *   ownerSignerReady?: boolean,
 *   activePermissionVerified?: boolean,
 *   independentSignerReady?: boolean,
 *   nileOnline?: boolean,
 *   transactionRelayRunning?: boolean,
 *   usdtEnabled?: boolean,
 *   phoneDependencyNone?: boolean,
 *   auditRunning?: boolean,
 * }} evidence
 */
export function buildStatusPanel(evidence = {}) {
  const flag = (ok, onLabel, offLabel = PANEL_OFF) => (ok === true ? onLabel : offLabel);

  return {
    title: 'SyncNode V2.5 PRODUCTION',
    WalletConnect: flag(evidence.walletConnected, 'CONNECTED'),
    DeviceApproval: evidence.r52Enabled === false
      ? 'NOT_REQUIRED'
      : flag(evidence.deviceApprovalVerified, 'VERIFIED'),
    ApprovalRobot: flag(evidence.robotRunning, 'RUNNING', 'IDLE'),
    OwnerAuthorization: flag(evidence.ownerAuthorizationVerified, 'VERIFIED'),
    LocalKeyVault: flag(evidence.keyVaultReady, 'READY'),
    OwnerSigner: flag(evidence.ownerSignerReady, 'READY'),
    ActivePermission: flag(evidence.activePermissionVerified, 'VERIFIED'),
    IndependentSignerS: flag(evidence.independentSignerReady, 'READY'),
    TronNile: flag(evidence.nileOnline, 'ONLINE', PANEL_UNKNOWN),
    TransactionRelay: flag(evidence.transactionRelayRunning, 'RUNNING'),
    Trc20Usdt: flag(evidence.usdtEnabled, 'ENABLED'),
    PhoneDependency: flag(evidence.phoneDependencyNone, 'NONE', 'REQUIRED'),
    AuditEngine: flag(evidence.auditRunning, 'RUNNING', 'IDLE'),
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Panel labels require explicit evidence; connection alone never yields VERIFIED',
  };
}
