import { execute } from '../r562-readiness/src/lab-workflow.mjs';
import { SERVER_MANAGED_MODE } from './modes.mjs';

function asBigIntAmount(value) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'string' && /^\d{1,7}$/.test(value)) return BigInt(value);
  throw Error('PLAN_REJECTED');
}

/**
 * Windows-owned Nile test wallet loop (R5.61 lab shape).
 * recipient must equal owner (self-transfer). Broadcast stays closed.
 */
export function assertServerManagedPlan(plan = {}) {
  const amount = asBigIntAmount(plan.amount ?? plan.amountBaseUnits);
  if (plan.network !== 'nile') throw Error('PLAN_REJECTED');
  if (plan.mode !== SERVER_MANAGED_MODE && plan.mode !== 'SIMULATION') throw Error('PLAN_REJECTED');
  if (!plan.owner || !plan.spender || plan.owner === plan.spender) throw Error('PLAN_REJECTED');
  if (plan.recipient !== plan.owner) throw Error('PLAN_REJECTED');
  if (amount < 1n || amount > 1_000_000n) throw Error('PLAN_REJECTED');
  return {
    network: 'nile',
    mode: plan.mode,
    owner: plan.owner,
    spender: plan.spender,
    recipient: plan.recipient,
    token: plan.token,
    amount,
  };
}

export function createDryRunChainApi() {
  let allowance = 0n;
  let approvedFor = 0n;
  return {
    async validate() {},
    async allowance() {
      return allowance;
    },
    async approve(plan) {
      approvedFor = plan.amount;
      allowance = plan.amount;
      return 'DRY_APPROVE';
    },
    async confirm() {},
    async transfer() {
      if (allowance !== approvedFor) throw Error('ALLOWANCE_MISMATCH');
      allowance = 0n;
      return 'DRY_TRANSFER';
    },
  };
}

export async function runServerManagedLoop({
  plan,
  api,
  audit = () => {},
} = {}) {
  const normalized = assertServerManagedPlan(plan);
  const chain = api || createDryRunChainApi();
  const result = await execute(chain, normalized, audit);
  return {
    ...result,
    realTransaction: false,
    broadcastEnabled: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Dry-run loop only; live path is POST /api/r563/managed/run with V25_ALLOW_BROADCAST + confirm token',
  };
}
