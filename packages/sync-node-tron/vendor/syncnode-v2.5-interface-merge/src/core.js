import { createHash, timingSafeEqual } from 'node:crypto';

export const canonical = (value) => JSON.stringify(sort(value));
function sort(value) {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => [k,sort(v)]));
  return value;
}
export const digest = (value) => createHash('sha256').update(canonical(value)).digest('hex');
export function validatePlan(plan, approval) {
  if (!plan || !approval || !approval.planHash) throw Error('Missing plan/approval');
  if (!plan.owner || !plan.network || !plan.action || !plan.recipient || !Number.isSafeInteger(plan.amount) || plan.amount <= 0) throw Error('Invalid plan');
  if (plan.network !== 'nile') throw Error('Network not permitted in test harness');
  if (Date.now() >= approval.expiresAt || !Number.isFinite(approval.expiresAt)) throw Error('Approval expired');
  if (approval.owner !== plan.owner || approval.network !== plan.network) throw Error('Approval scope mismatch');
  const actual = Buffer.from(digest(plan), 'hex');
  const expected = Buffer.from(approval.planHash, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw Error('Plan differs from approved plan');
  return true;
}
export async function execute({ plan, approval, identity, permissionReader, signer, broadcaster, receiptReader, dryRun = true }) {
  const events = [];
  const record = (stage, data = {}) => events.push({ stage, ...data });
  try {
    validatePlan(plan, approval); record('POLICY_VALIDATED');
    if (await identity() !== plan.owner) throw Error('Session owner mismatch');
    record('IDENTITY_VALIDATED');
    const permissions = await permissionReader(plan.owner);
    if (!permissions?.authorized || permissions.permissionId !== approval.permissionId) throw Error('Signer permission not verified');
    record('PERMISSION_VERIFIED', { permissionId: permissions.permissionId });
    if (dryRun) return { status: 'DRY_RUN', planHash: digest(plan), events };
    // The signer and broadcaster are explicit injected interfaces; never embed or transmit recovery material here.
    const signed = await signer(plan, approval.permissionId);
    if (!signed?.txID || !signed?.signedTransaction) throw Error('Invalid signed transaction');
    record('SIGNED', { txID: signed.txID });
    const broadcast = await broadcaster(signed.signedTransaction);
    if (!broadcast?.result) throw Error('Broadcast rejected');
    record('BROADCAST', { txID: signed.txID });
    const receipt = await receiptReader(signed.txID);
    if (!receipt || receipt.id !== signed.txID || receipt.result !== 'SUCCESS') throw Error('Transaction not confirmed successful');
    record('RECEIPT_VERIFIED', { txID: signed.txID });
    return { status: 'VERIFIED', txID: signed.txID, planHash: digest(plan), events };
  } catch (error) {
    record('FAILED', { reason: error.message });
    return { status: 'FAILED', planHash: plan ? digest(plan) : null, events };
  }
}
