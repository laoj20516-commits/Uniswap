import { createHash, randomUUID } from 'node:crypto';
import { GateError, assertAddress, canonical } from './gate.mjs';

export const R565_ACTIVE_ID = 3;
export const R565_ACTIVE_NAME = 'SyncNodeAuto';
export const TRIGGER_SMART_CONTRACT = 31;

const clone = (value) => structuredClone(value);
const hex64 = (s) => createHash('sha256').update(s).digest('hex');

export function permissionsHex(operationIds) {
  if (!Array.isArray(operationIds) || operationIds.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) {
    throw new GateError('INVALID_OPERATIONS');
  }
  const b = Buffer.alloc(32);
  for (const i of operationIds) b[Math.floor(i / 8)] |= 1 << (i % 8);
  return b.toString('hex');
}

/**
 * Build an Active #3 plan. `account` is required — no hardcoded TARGET.
 * Refuses to overwrite an existing Active id=3 in the provided actives snapshot.
 */
export function makePlan({
  account,
  signer,
  owner,
  actives,
  witness,
  operationIds = [TRIGGER_SMART_CONTRACT],
  threshold = 1,
  weight = 1,
  expiryMs = 300000,
  now = Date.now(),
  activeName = R565_ACTIVE_NAME,
  isAddress,
}) {
  if (typeof account !== 'string') throw new GateError('ACCOUNT_REQUIRED');
  assertAddress(account, isAddress);
  assertAddress(signer, isAddress);
  if (!owner || !Array.isArray(actives) || !Array.isArray(owner.keys) || !owner.keys.length) {
    throw new GateError('MISSING_ONCHAIN_PERMISSIONS');
  }
  if (actives.some((a) => a.id === R565_ACTIVE_ID)) throw new GateError('ACTIVE_3_ALREADY_EXISTS');
  if (!Number.isInteger(threshold) || threshold < 1 || !Number.isInteger(weight) || weight < threshold) {
    throw new GateError('INVALID_THRESHOLD');
  }
  if (!Array.isArray(operationIds) || operationIds.length !== 1 || operationIds[0] !== TRIGGER_SMART_CONTRACT) {
    throw new GateError('ONLY_TRIGGER_SMART_CONTRACT_ALLOWED');
  }
  const newActive = {
    type: 2,
    id: R565_ACTIVE_ID,
    permission_name: activeName,
    threshold,
    operations: permissionsHex(operationIds),
    keys: [{ address: signer, weight }],
  };
  const plan = {
    version: 1,
    taskId: randomUUID(),
    network: 'nile',
    account,
    signer,
    createdAt: now,
    expiresAt: now + expiryMs,
    owner: clone(owner),
    witness: witness ? clone(witness) : undefined,
    actives: [...clone(actives), newActive],
    newActive,
  };
  return { ...plan, planHash: hex64(canonical(plan)) };
}

export function verifyPlan(plan, { now = Date.now(), expectedAccount, isAddress } = {}) {
  if (!plan || typeof plan !== 'object') throw new GateError('PLAN_TAMPERED');
  const { planHash, ...rest } = plan;
  if (hex64(canonical(rest)) !== planHash) throw new GateError('PLAN_TAMPERED');
  const account = expectedAccount ?? plan.account;
  if (typeof account !== 'string') throw new GateError('ACCOUNT_REQUIRED');
  assertAddress(account, isAddress);
  if (plan.network !== 'nile' || plan.account !== account) throw new GateError('WRONG_NETWORK_OR_ACCOUNT');
  if (now > plan.expiresAt) throw new GateError('PLAN_EXPIRED');
  if (
    plan.actives.filter((x) => x.id === R565_ACTIVE_ID).length !== 1
    || canonical(plan.actives.at(-1)) !== canonical(plan.newActive)
  ) {
    throw new GateError('INVALID_ACTIVE_3');
  }
  if (plan.newActive.operations !== permissionsHex([TRIGGER_SMART_CONTRACT])) {
    throw new GateError('OPERATIONS_CHANGED');
  }
  return true;
}

export function verifyReadback(plan, account) {
  verifyPlan(plan);
  const owner = account.owner_permission;
  const actives = account.active_permission || [];
  if (canonical(owner) !== canonical(plan.owner)) throw new GateError('OWNER_CHANGED');
  for (const prev of plan.actives.filter((x) => x.id !== R565_ACTIVE_ID)) {
    if (!actives.some((a) => a.id === prev.id && canonical(a) === canonical(prev))) {
      throw new GateError('PREEXISTING_ACTIVE_CHANGED');
    }
  }
  if (!actives.some((a) => a.id === R565_ACTIVE_ID && canonical(a) === canonical(plan.newActive))) {
    throw new GateError('ACTIVE_3_NOT_CONFIRMED');
  }
  return true;
}
