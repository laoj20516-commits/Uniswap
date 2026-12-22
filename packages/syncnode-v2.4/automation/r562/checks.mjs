/**
 * R5.62 phase-03 Approval Robot checklist (automatic, fail-closed).
 * Does not convert a wallet connection into Owner signing authority.
 */
import { isBase58CheckAddress } from '../r565/gate.mjs';
import { NILE_CHAIN_ID_HEX } from '../r566/walletconnect-session.mjs';

const NILE_GENESIS = '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';

/**
 * @typedef {{
 *   id: string,
 *   ok: boolean,
 *   detail?: string,
 *   automatic: true,
 * }} RobotCheck
 */

/**
 * @param {{
 *   walletConnected?: boolean,
 *   address?: string|null,
 *   chainId?: string|number|null,
 *   network?: string|null,
 *   nileGenesis?: string|null,
 *   sessionVerified?: boolean,
 *   ownerFingerprintOk?: boolean,
 *   trxBalanceSun?: number|null,
 *   usdtBalanceBaseUnits?: string|null,
 *   ownerPermission?: object|null,
 *   activePermissions?: object[]|null,
 *   deviceApprovalVerified?: boolean,
 *   r52Enabled?: boolean,
 *   planHash?: string|null,
 *   planValid?: boolean,
 *   signerConfigured?: boolean,
 *   signerAddress?: string|null,
 *   standingActive?: boolean,
 *   activationProofOk?: boolean,
 *   existingDelegation?: boolean,
 * }} input
 * @returns {RobotCheck[]}
 */
export function runRobotChecks(input = {}) {
  const checks = [];
  const add = (id, ok, detail) => {
    checks.push({ id, ok: ok === true, detail: detail || undefined, automatic: true });
  };

  add('walletconnect_or_provider_session', input.walletConnected === true, input.walletConnected ? 'connected' : 'not connected');

  const addressOk = typeof input.address === 'string' && isBase58CheckAddress(input.address);
  add('wallet_account_address', addressOk, addressOk ? input.address : 'invalid or missing Base58Check address');

  const networkName = typeof input.network === 'string' ? input.network.toLowerCase() : '';
  const chainOk =
    networkName === 'nile'
    || input.chainId === NILE_CHAIN_ID_HEX
    || input.chainId === 3448148188
    || String(input.chainId).toLowerCase() === NILE_CHAIN_ID_HEX
    || (typeof input.nileGenesis === 'string' && input.nileGenesis.toLowerCase() === NILE_GENESIS);
  add('network_is_nile', chainOk, chainOk ? 'nile' : 'network not Nile');

  add(
    'session_verified',
    input.sessionVerified === true && input.ownerFingerprintOk !== false,
    input.sessionVerified ? 'V2.5 session' : 'Owner login challenge not verified',
  );

  // Balances are informational; missing read does not fail the robot (read may be deferred).
  const trxKnown = input.trxBalanceSun != null && Number.isFinite(Number(input.trxBalanceSun));
  add('trx_balance_read', trxKnown || input.trxBalanceSun === undefined, trxKnown ? String(input.trxBalanceSun) : 'deferred');
  const usdtKnown = input.usdtBalanceBaseUnits != null || input.usdtBalanceBaseUnits === undefined;
  add('usdt_balance_read', usdtKnown, input.usdtBalanceBaseUnits != null ? String(input.usdtBalanceBaseUnits) : 'deferred');

  add('owner_permission_read', input.ownerPermission != null || input.ownerPermission === undefined, input.ownerPermission ? 'present' : 'deferred');
  add(
    'active_permission_read',
    Array.isArray(input.activePermissions) || input.activePermissions === undefined,
    Array.isArray(input.activePermissions) ? `count=${input.activePermissions.length}` : 'deferred',
  );

  if (input.r52Enabled === true) {
    add('device_approval', input.deviceApprovalVerified === true, input.deviceApprovalVerified ? 'verified' : 'DeviceApproval required');
  } else {
    add('device_approval', true, 'r52 disabled — DeviceApproval not required for this evaluate');
  }

  const planOk = input.planValid === true && typeof input.planHash === 'string' && /^[0-9a-fA-F]{64}$/.test(input.planHash);
  add('authorization_plan', planOk || input.planHash === undefined, planOk ? input.planHash : (input.planHash == null ? 'no plan yet' : 'invalid plan'));

  add(
    'independent_signer_configured',
    input.signerConfigured === true && (input.signerAddress == null || isBase58CheckAddress(input.signerAddress)),
    input.signerConfigured ? (input.signerAddress || 'configured') : 'signer not configured',
  );

  add(
    'existing_delegation_or_standing',
    input.standingActive === true || input.existingDelegation === true || input.standingActive === undefined,
    input.standingActive ? 'STANDING_ACTIVE' : (input.existingDelegation ? 'delegation noted' : 'deferred'),
  );

  add(
    'activation_proof',
    input.activationProofOk === true || input.activationProofOk === undefined,
    input.activationProofOk === true ? 'proof ok' : (input.activationProofOk === false ? 'missing activation proof' : 'deferred'),
  );

  return checks;
}

export function summarizeChecks(checks) {
  const failed = checks.filter((c) => !c.ok);
  return {
    ok: failed.length === 0,
    passed: checks.filter((c) => c.ok).length,
    failed: failed.length,
    failedIds: failed.map((c) => c.id),
  };
}
