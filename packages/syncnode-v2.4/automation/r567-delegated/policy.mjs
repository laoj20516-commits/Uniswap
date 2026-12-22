import { DelegatedPlanError } from './plan.mjs';

/**
 * Server-side policy for transferFrom after approve. Not a smart-contract guarantee.
 */
export function evaluateDelegatedPolicy(plan, transfer = {}, { now = Date.now } = {}) {
  if (!plan?.holderConfirmed) throw new DelegatedPlanError('HOLDER_CONFIRM_REQUIRED');
  if (plan.policy.expiresAt <= now()) throw new DelegatedPlanError('POLICY_EXPIRED');
  if (transfer.recipient !== plan.recipient) throw new DelegatedPlanError('RECIPIENT_NOT_ALLOWED');
  const amount = typeof transfer.amountBaseUnits === 'string' ? transfer.amountBaseUnits : '';
  if (!/^[1-9][0-9]*$/.test(amount)) throw new DelegatedPlanError('AMOUNT_INVALID');
  const value = BigInt(amount);
  if (value > BigInt(plan.policy.maxPerTransactionBaseUnits)) throw new DelegatedPlanError('AMOUNT_LIMIT');
  const spent = BigInt(plan.spentBaseUnits || '0');
  if (spent + value > BigInt(plan.policy.maxTotalBaseUnits)) throw new DelegatedPlanError('TOTAL_LIMIT');
  const runs = Number(plan.executionCount || 0);
  if (runs >= plan.policy.maxExecutions) throw new DelegatedPlanError('EXECUTION_LIMIT');
  return {
    ok: true,
    amountBaseUnits: amount,
    remainingBaseUnits: (BigInt(plan.policy.maxTotalBaseUnits) - spent - value).toString(),
    constraint: 'SERVER_SIDE_ONLY',
    PRODUCTION_E2E_SUCCESS: false,
  };
}

export function evaluateAllowanceForSpend(allowanceBaseUnits, amountBaseUnits) {
  let allowance;
  try {
    allowance = BigInt(allowanceBaseUnits ?? '0');
  } catch {
    throw new DelegatedPlanError('ALLOWANCE_INVALID');
  }
  const amount = BigInt(amountBaseUnits);
  if (allowance < amount) throw new DelegatedPlanError('ALLOWANCE_INSUFFICIENT');
  return { ok: true, allowanceBaseUnits: allowance.toString(), amountBaseUnits };
}
