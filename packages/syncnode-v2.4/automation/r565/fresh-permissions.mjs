import { createHash, timingSafeEqual } from 'node:crypto';
import { GateError, canonical } from './gate.mjs';
import { verifyPlan, R565_ACTIVE_ID } from './plan.mjs';

const digest = (value) => createHash('sha256').update(canonical(value)).digest('hex');
const same = (a, b) =>
  typeof a === 'string'
  && typeof b === 'string'
  && a.length === b.length
  && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Reject a stale plan before asking for an Owner signature. */
export function assertFreshPermissions(plan, account, opts = {}) {
  verifyPlan(plan, opts);
  if (!account?.owner_permission || !Array.isArray(account.active_permission)) {
    throw new GateError('ACCOUNT_PERMISSIONS_UNAVAILABLE');
  }
  if (!same(digest(plan.owner), digest(account.owner_permission))) {
    throw new GateError('OWNER_PERMISSION_STALE');
  }
  const old = plan.actives.filter((p) => p.id !== R565_ACTIVE_ID);
  if (!same(digest(old), digest(account.active_permission))) {
    throw new GateError('ACTIVE_PERMISSIONS_STALE');
  }
  if (digest(plan.witness ?? null) !== digest(account.witness_permission ?? null)) {
    throw new GateError('WITNESS_PERMISSION_STALE');
  }
  return true;
}
