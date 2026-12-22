import { isBase58CheckAddress } from '../r565/gate.mjs';
import { HARD_LIMITS, NILE_USDT_HEX41, NILE_NETWORK } from './authority.mjs';

export class DelegatedPlanError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

function requireAddress(value, label) {
  if (typeof value !== 'string' || !isBase58CheckAddress(value)) {
    throw new DelegatedPlanError('ADDRESS_INVALID', `${label} must be Base58Check`);
  }
  return value;
}

function requireAmount(value, label) {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value)) {
    throw new DelegatedPlanError('AMOUNT_INVALID', `${label} must be base units`);
  }
  return value;
}

/**
 * Holder-facing approve + policy plan. Policy limits are server-side, not TRC20-enforced.
 */
export function createDelegatedPlan(input = {}, { now = Date.now, tokenHex41 = NILE_USDT_HEX41 } = {}) {
  if (input.skipHolderConfirm === true || input.firstApproveWithoutHolder === true) {
    throw new DelegatedPlanError('HOLDER_CONFIRM_REQUIRED');
  }
  const owner = requireAddress(input.owner, 'owner');
  const spender = requireAddress(input.spender, 'spender');
  const recipient = requireAddress(input.recipient, 'recipient');
  if (owner === spender) throw new DelegatedPlanError('SPENDER_EQUALS_OWNER');
  const approveAmount = requireAmount(input.approveAmountBaseUnits, 'approveAmountBaseUnits');
  const maxPerTx = requireAmount(input.maxPerTransactionBaseUnits || input.approveAmountBaseUnits, 'maxPerTransactionBaseUnits');
  if (BigInt(maxPerTx) > BigInt(approveAmount)) throw new DelegatedPlanError('POLICY_EXCEEDS_APPROVE');
  const maxTotal = requireAmount(input.maxTotalBaseUnits || approveAmount, 'maxTotalBaseUnits');
  if (BigInt(maxTotal) > BigInt(approveAmount)) throw new DelegatedPlanError('POLICY_EXCEEDS_APPROVE');
  const maxExecutions = Number(input.maxExecutions ?? 1);
  if (!Number.isInteger(maxExecutions) || maxExecutions < 1 || maxExecutions > 10_000) {
    throw new DelegatedPlanError('EXECUTIONS_INVALID');
  }
  const expiresAt = Number(input.expiresAt);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now()) {
    throw new DelegatedPlanError('EXPIRY');
  }
  return {
    branch: 'TRON_DELEGATED_EXECUTION',
    network: NILE_NETWORK,
    tokenHex41,
    owner,
    spender,
    recipient,
    approveAmountBaseUnits: approveAmount,
    policy: {
      maxPerTransactionBaseUnits: maxPerTx,
      maxTotalBaseUnits: maxTotal,
      maxExecutions,
      expiresAt,
      constraint: 'SERVER_SIDE_ONLY',
      note: 'TRC20 approve 不强制收款地址、次数或有效期；策略引擎仅服务端约束',
    },
    holderConfirmed: false,
    approveTxid: null,
    allowanceVerified: false,
    requiresHolderConfirm: true,
    ownerMigrationRequired: false,
    HARD_LIMITS,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

export function confirmDelegatedPlan(plan, { owner, confirmedAt = Date.now() } = {}) {
  if (!plan || plan.branch !== 'TRON_DELEGATED_EXECUTION') {
    throw new DelegatedPlanError('PLAN_REQUIRED');
  }
  if (owner !== plan.owner) throw new DelegatedPlanError('OWNER_MISMATCH');
  if (plan.policy.expiresAt <= confirmedAt) throw new DelegatedPlanError('EXPIRY');
  return {
    ...plan,
    holderConfirmed: true,
    confirmedAt,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
