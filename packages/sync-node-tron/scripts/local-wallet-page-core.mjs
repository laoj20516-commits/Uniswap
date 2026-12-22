// Browser-safe helpers for the /local-wallet page (no DOM, no node: imports). The page keeps one requestId per
// business request (B + amount) as the idempotency key of POST /local-wallet/transfers; these decide when that key
// still applies, and run the "确认转账" click without any WebAuthn call (the passkey is only for login).

/** Plans the server will never move again (mirrors PLAN_FINAL in local-wallet-core.mjs; EXPIRED stays open until cancelled). */
export const PLAN_FINAL_STATES = Object.freeze(['SUCCESS', 'FAILED', 'CANCELLED']);
/** Final without moving funds: the requestId is retired; only the user's next click starts a new request. */
export const RETRYABLE_FINAL_STATES = Object.freeze(['FAILED', 'CANCELLED']);
export const TRANSFER_ROUTE = '/local-wallet/transfers';

export const isFinalPlan = (plan) => PLAN_FINAL_STATES.includes(plan?.state);

/** The business request as the form submits it. */
export const requestInputs = (recipient, amount) => ({
  recipient: String(recipient ?? '').trim(),
  amount: String(amount ?? '').trim(),
});

/**
 * The stored requestId when `inputs` repeat the stored request (a retry), else null so the page mints a fresh one.
 * A stored request without inputs (e.g. a plan surfaced by a conflict) or a retired one is never reused.
 */
export function reusableRequestId(stored, inputs) {
  if (!stored?.requestId || !stored.inputs || stored.ended) return null;
  return stored.inputs.recipient === inputs.recipient && stored.inputs.amount === inputs.amount ? stored.requestId : null;
}

/** The stored request once its own plan ended without moving funds: retired, so the next click mints a new id. */
export function retireIfEnded(stored, plan) {
  if (!stored?.planId || stored.planId !== plan?.planId || !RETRYABLE_FINAL_STATES.includes(plan.state)) return stored;
  return { ...stored, ended: true };
}

/** What the page shows when a click only reached an ended request; the button is enabled for a new click. */
export function reconfirmNotice(out) {
  if (out?.reconfirm === 'AUTHORIZATION_EXPIRED') {
    return '本次授权已过期，请重新确认：原转账未签名、未广播，已取消并回收资源；再次点击「确认转账」会创建新的请求';
  }
  const reason = out?.message ?? out?.plan?.error ?? out?.plan?.progress?.label ?? '该笔已结束';
  return `${reason}；该笔未转出资金。再次点击「确认转账」会创建新的请求`;
}

/** Plan states reached only after a signed copy was stored. */
const SIGNED_PLAN_STATES = Object.freeze(['SIGNED', 'SUBMITTED', 'UNKNOWN', 'SUCCESS']);

/**
 * The plan's signing record as the server stored it (local audit, not on-chain proof). Missing or inconsistent
 * records are shown as such; nothing is filled in from the current configuration.
 */
export function provenanceLines(plan) {
  if (!plan) return [];
  const k = plan.keyProvenance;
  if (!k) return SIGNED_PLAN_STATES.includes(plan.state) ? ['签名来源关联：来源记录不完整（该笔没有签名来源记录）'] : ['签名来源关联：尚未签名'];
  const tronlink = k.keySource === 'TRONLINK';
  return [
    `密钥来源：${tronlink ? 'TronLink 密文' : (k.keySource ?? '未知')}`,
    `解锁方式：${tronlink ? '原钱包密码' : '未知'}`,
    `目标账户：${k.ownerIsA ? `A ${k.owner}` : '不是 A'}`,
    k.complete ? '签名来源关联：完整' : `签名来源关联：来源记录不完整（${(k.problems ?? []).join('；') || '原因未知'}）`,
    `签名记录：${k.status ?? '—'}；解锁 ${k.unlockId ?? '—'}；服务进程 ${k.runId ?? '—'}`,
  ];
}

/** Keep polling while the server is working on the plan or still reclaiming; an interrupted plan waits for a click. */
export function keepPolling(plan) {
  if (!plan) return false;
  if (isFinalPlan(plan)) return !!plan.progress?.reclaiming;
  if (['SIGNED', 'SUBMITTED', 'UNKNOWN'].includes(plan.state)) return true;
  return !!plan.running;
}

/**
 * One "确认转账" click sends exactly one request: {requestId, recipient, amount}. The requestId is saved before
 * sending, so a network retry with the same inputs reuses it. A fresh id is minted only for new inputs, after an
 * explicit "开始下一笔" (the caller clears the stored request), or on the click after this request's plan ended
 * without moving funds. When the click only reaches such an ended plan (e.g. its authorization expired), the
 * result carries `reconfirm` and nothing else is sent: a new authorization always takes another user click.
 * A finished SUCCESS is shown as the original result and is never re-sent under a new id.
 */
export async function confirmTransfer({ inputs, stored, api, mintRequestId, save }) {
  const requestId = reusableRequestId(stored, inputs) ?? await mintRequestId();
  save({ requestId, planId: null, inputs });
  const out = await api(TRANSFER_ROUTE, { requestId, recipient: inputs.recipient, amount: inputs.amount });
  if (out.resumed && RETRYABLE_FINAL_STATES.includes(out.plan?.state)) {
    save({ requestId: out.requestId, planId: out.planId, inputs: { recipient: out.plan.to ?? inputs.recipient, amount: inputs.amount }, ended: true });
    return { ...out, reconfirm: out.reconfirm ?? 'PLAN_ENDED' };
  }
  if (out.conflict) {
    save({ requestId: out.conflict.requestId, planId: out.conflict.planId, inputs: null });
    return out;
  }
  if (out.conflictTask) {
    save(null);
    return out;
  }
  // The field is rewritten to the plan's base58 B, so the stored inputs must match what the next click submits.
  save({ requestId: out.requestId, planId: out.planId, inputs: { recipient: out.plan?.to ?? inputs.recipient, amount: inputs.amount } });
  return out;
}
