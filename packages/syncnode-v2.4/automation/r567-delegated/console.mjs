/**
 * Production console: current vs acceptance target.
 * Never copies target PRODUCTION_E2E_SUCCESS into current.
 */

const TARGET = Object.freeze({
  safariPwa: 'READY',
  passkey: 'VERIFIED',
  deviceApproval: 'VERIFIED',
  v24Relay: 'CONNECTED',
  v25Workflow: 'RUNNING',
  walletConnect: 'CONNECTED',
  sessionSync: 'SUCCESS',
  localKeyVault: 'READY',
  independentSigner: 'READY',
  trc20Authorization: 'VERIFIED',
  policyEngine: 'ENABLED',
  tronNile: 'ONLINE',
  transactionRelay: 'SUCCESS',
  auditEngine: 'RUNNING',
  phoneDependency: 'NOT_REQUIRED',
  PRODUCTION_E2E_SUCCESS: true,
});

function cell(current, target) {
  return { current, target, met: current === target };
}

/**
 * @param {{
 *   pwaReady?: boolean,
 *   unified?: object,
 *   passkeyVerified?: boolean,
 *   deviceBound?: boolean,
 *   signerReady?: boolean,
 *   keyVaultConfigured?: boolean,
 *   allowanceVerified?: boolean,
 *   policyReady?: boolean,
 *   nileOnline?: boolean,
 *   broadcastOk?: boolean,
 *   auditRunning?: boolean,
 * }} snap
 */
export function buildDelegatedConsole(snap = {}) {
  const u = snap.unified || {};
  const wc = u.connectionStatus === 'CONNECTED' ? 'CONNECTED' : (u.connectionStatus === 'PAIRING' ? 'PAIRING' : 'DISCONNECTED');
  const modules = {
    safariPwa: cell(snap.pwaReady === true ? 'READY' : 'WAITING', TARGET.safariPwa),
    passkey: cell(snap.passkeyVerified === true ? 'VERIFIED' : (u.passkeyDeclared ? 'DECLARED' : 'UNVERIFIED'), TARGET.passkey),
    deviceApproval: cell(snap.deviceBound === true ? 'VERIFIED' : 'UNVERIFIED', TARGET.deviceApproval),
    v24Relay: cell(u.v24Relay || 'IDLE', TARGET.v24Relay),
    v25Workflow: cell(u.v25Workflow === 'CONNECTED' ? 'RUNNING' : (u.v25Workflow || 'IDLE'), TARGET.v25Workflow),
    walletConnect: cell(wc, TARGET.walletConnect),
    sessionSync: cell(u.sessionSync === true ? 'SUCCESS' : 'WAITING', TARGET.sessionSync),
    localKeyVault: cell(snap.keyVaultConfigured === true ? 'READY' : 'SIGNER_ONLY_OR_EMPTY', TARGET.localKeyVault),
    independentSigner: cell(snap.signerReady === true ? 'READY' : 'UNCONFIGURED', TARGET.independentSigner),
    trc20Authorization: cell(snap.allowanceVerified === true ? 'VERIFIED' : 'UNVERIFIED', TARGET.trc20Authorization),
    policyEngine: cell(snap.policyReady === true ? 'ENABLED' : 'IDLE', TARGET.policyEngine),
    tronNile: cell(snap.nileOnline === false ? 'OFFLINE' : 'ONLINE', TARGET.tronNile),
    transactionRelay: cell(snap.broadcastOk === true ? 'SUCCESS' : 'DRY_RUN_DEFAULT', TARGET.transactionRelay),
    auditEngine: cell(snap.auditRunning === false ? 'STOPPED' : 'RUNNING', TARGET.auditEngine),
    phoneDependency: cell(
      snap.allowanceVerified === true && snap.signerReady === true ? 'NOT_REQUIRED' : 'REQUIRED_FOR_FIRST_APPROVE',
      TARGET.phoneDependency,
    ),
    PRODUCTION_E2E_SUCCESS: cell(false, TARGET.PRODUCTION_E2E_SUCCESS),
  };
  return {
    note: '表中 target 是最终验收目标，不是当前生产结果',
    modules,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
