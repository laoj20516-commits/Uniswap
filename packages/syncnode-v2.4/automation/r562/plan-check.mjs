/**
 * R5.62 plan preflight — absorbs R566 ReadOnly Starter validatePlan semantics.
 * Uses Base58Check (not format-only regex). Never grants broadcast authority.
 */
import { isBase58CheckAddress } from '../r565/gate.mjs';

export class PlanCheckError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

const DEFAULT_MAX_TTL_MS = 300_000;

/**
 * @param {{
 *   network?: string,
 *   mode?: string,
 *   account?: string,
 *   recipient?: string,
 *   token?: string,
 *   amountBaseUnits?: string,
 *   amount?: string,
 *   expiresAt?: number,
 *   maxAmountBaseUnits?: string|bigint,
 *   standingAuthorized?: boolean,
 * }} plan
 * @param {{ now?: number, maxTtlMs?: number }} [opts]
 */
export function validatePlanCheck(plan, { now = Date.now(), maxTtlMs = DEFAULT_MAX_TTL_MS } = {}) {
  if (!plan || typeof plan !== 'object') throw new PlanCheckError('PLAN_REQUIRED');
  if (plan.network !== 'Nile' && plan.network !== 'nile') throw new PlanCheckError('NILE_ONLY');
  const mode = plan.mode || 'dry-run';
  if (mode !== 'dry-run') throw new PlanCheckError('NILE_DRY_RUN_ONLY');

  for (const key of ['account', 'recipient', 'token']) {
    const v = plan[key];
    if (typeof v !== 'string' || !isBase58CheckAddress(v)) {
      throw new PlanCheckError('ADDRESS_INVALID', `${key} must be Base58Check TRON address`);
    }
  }

  const amount = plan.amountBaseUnits ?? plan.amount;
  if (typeof amount !== 'string' || !/^[1-9][0-9]*$/.test(amount)) {
    throw new PlanCheckError('AMOUNT_INVALID');
  }
  const max = plan.maxAmountBaseUnits != null ? BigInt(plan.maxAmountBaseUnits) : null;
  if (max != null && BigInt(amount) > max) throw new PlanCheckError('AMOUNT_LIMIT');

  if (!Number.isSafeInteger(plan.expiresAt) || plan.expiresAt <= now) {
    throw new PlanCheckError('EXPIRY');
  }
  if (plan.expiresAt > now + maxTtlMs) throw new PlanCheckError('EXPIRY_WINDOW');

  // Standing authorization evidence may mark authorized for scheduling — never broadcast here.
  const authorized = plan.standingAuthorized === true;
  return {
    valid: true,
    mode: 'dry-run',
    network: 'Nile',
    authorized,
    broadcast: false,
    amountBaseUnits: amount,
    account: plan.account,
    recipient: plan.recipient,
    token: plan.token,
    expiresAt: plan.expiresAt,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
