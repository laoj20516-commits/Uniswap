// Pure helpers for the direct-allowance page orchestration (no DOM, no network).
// Keeps “开通长期授权 / 确认转账” decision logic testable without the browser.

export const DIRECT_APPROVE_FINAL = Object.freeze(['SUCCESS', 'FAILED', 'REFUSED', 'EXPIRED']);
export const DIRECT_TRANSFER_ACTION = 'DIRECT_ALLOWANCE_TRANSFER';

/** After approve-confirm: continue the grant loop only when the server says needNext (cleared, not yet max). */
export function interpretDirectApproveConfirm(confirmed) {
  if (confirmed?.done) return { continueLoop: false, opened: confirmed.mode !== 'revoke', revoked: confirmed.mode === 'revoke' };
  if (confirmed?.needNext) return { continueLoop: true, opened: false };
  if (confirmed?.needResign) return { continueLoop: true, opened: false, resign: true };
  const status = confirmed?.last?.status;
  if (status && !DIRECT_APPROVE_FINAL.includes(status)) {
    return { continueLoop: false, unresolved: true, txID: confirmed.last.txID, status };
  }
  return { continueLoop: false, failed: true, message: confirmed?.message ?? 'approve confirm did not finish' };
}

/**
 * Whether an /assertion response is enough to auto-relay. Having a passkey signature alone is not enough:
 * the server must have simulated and stored a submitable plan.
 */
export function assertionReadyToRelay(out, prep) {
  const planId = out?.planId ?? prep?.planId ?? null;
  const action = out?.action ?? prep?.action ?? null;
  if (!planId) return { readyToRelay: false, planId: null, action, reason: 'missing planId' };
  if (out?.simulated === false) return { readyToRelay: false, planId, action, reason: 'simulation not marked ok' };
  if (out?.signatureWeight != null && out?.threshold != null && BigInt(out.signatureWeight) < BigInt(out.threshold)) {
    return { readyToRelay: false, planId, action, reason: 'signatureWeight below threshold' };
  }
  return { readyToRelay: true, planId, action, reason: null };
}

export function formatDirectTransferSuccess({ amountText, owner, recipient, txID }) {
  return { 已转出: amountText, 来源: owner, 收款人: recipient, 交易: txID };
}

/** Page-load recovery tip for an unresolved A→approve(S) record. */
export function unresolvedDirectApproveTip(last, confirmButton = '查询交易状态') {
  if (!last?.txID || DIRECT_APPROVE_FINAL.includes(last.status)) return null;
  return `直接授权交易结果尚未确认。txID ${last.txID}：请按 txID 在 Nile 浏览器查链，出块后点「${confirmButton}」；结果确认前不要重新构建或再次发送（当前状态 ${last.status}）`;
}

const STAGE_TEXT = Object.freeze({
  NONE: '检查账户',
  CHECKING_ACCOUNT: '检查账户',
  ACTIVATING: '服务方激活',
  CHECKING: '检查资源',
  WAITING_CAPACITY: '等待服务方补充资源',
  DELEGATING: '补充资源',
  WAITING_OWNER_SIGNATURE: '等待钱包签名',
  APPROVE_PENDING: '授权确认中',
  STEP_DONE: '清零已确认，继续设为 max',
  EXPIRED: '签名已过期，需要重新签名（复用已有资源）',
  FAILED: '未完成',
  CANCELLED: '已取消',
});

/** Page text for a sponsor task view; 「资源回收中」 is a separate flag on COMPLETED. */
export function sponsorStageText(view) {
  if (!view) return STAGE_TEXT.NONE;
  const stage = view.activating || (view.pending ?? []).some((p) => p.kind === 'ACTIVATE_ACCOUNT')
    ? 'ACTIVATING'
    : view.pending
      ? 'DELEGATING'
      : view.stage ?? 'NONE';
  const base = stage === 'COMPLETED' ? (view.mode === 'revoke' ? '已撤销' : '已开通') : STAGE_TEXT[stage] ?? stage;
  return view.reclaiming ? `${base}（资源回收中）` : base;
}

/**
 * What the page does next with an approve-prepare / sponsor-status view:
 * done | conflict | new-request | waiting-capacity | wait (activate / delegate / approve) | sign | reprepare | error.
 * waiting-capacity stops the loop: R must stake more before the same task can continue.
 */
export function nextDirectAction(view) {
  if (!view) return { kind: 'error', message: 'empty response' };
  if (view.conflict) return { kind: 'conflict', conflict: view.conflict, message: view.message };
  if (view.done || view.approvalState === 'SUCCESS') return { kind: 'done' };
  if (view.needNewRequest || view.approvalState === 'FAILED' || view.approvalState === 'CANCELLED') {
    return { kind: 'new-request', message: view.message ?? view.error ?? `task ${view.approvalState}` };
  }
  if (view.waitingCapacity) return { kind: 'waiting-capacity', shortfall: view.shortfall ?? null, message: view.message ?? STAGE_TEXT.WAITING_CAPACITY };
  if (view.pending || view.activating) {
    const activating = view.activating || (view.pending ?? []).some((p) => p.kind === 'ACTIVATE_ACCOUNT');
    return { kind: 'wait', reason: activating ? 'activate' : 'delegate', pending: view.pending };
  }
  if (view.next) return { kind: 'sign', next: view.next, alreadySigned: view.next.signedRecorded === true };
  if (view.approvalState === 'PENDING' || view.approvalState === 'UNKNOWN') return { kind: 'wait', reason: 'approve' };
  if (['PREPARING', 'STEP_DONE', 'EXPIRED'].includes(view.approvalState)) return { kind: 'reprepare' };
  return { kind: 'error', message: view.message ?? view.error ?? `unexpected task state ${view.approvalState}` };
}

/** After approve-broadcast: continue | waiting-capacity | wait-resources | resign | confirm | unresolved | failed. */
export function interpretDirectBroadcast(sent) {
  if (sent?.needResign) return { kind: 'resign', message: sent.message };
  if (sent?.waitingCapacity) return { kind: 'waiting-capacity', message: sent.message };
  if (sent?.waitingResources) return { kind: 'wait-resources', message: sent.message };
  const status = sent?.receipt?.status ?? 'UNKNOWN';
  if (status === 'SUCCESS') return { kind: 'confirm', txID: sent.txID };
  if (status === 'REFUSED' || status === 'EXPIRED') return { kind: 'resign', message: sent.receipt?.message ?? `approve ${status}` };
  if (status === 'FAILED') return { kind: 'failed', txID: sent.txID, message: sent.receipt?.message ?? null };
  return { kind: 'unresolved', txID: sent?.txID ?? null, status, message: sent?.receipt?.message ?? null };
}

/** The owner declined in the wallet (TronLink reports this as a string or an error, wording varies). */
export function isWalletRejection(e) {
  const text = typeof e === 'string' ? e : `${e?.message ?? ''} ${e?.code ?? ''}`;
  return /declined|rejected|denied|cancel|取消|拒绝|4001/i.test(text);
}

/** Page-load recovery tip for an execute whose outcome is not final. */
export function unresolvedDirectTransferTip(execution) {
  if (!execution?.txID || ['SUCCESS', 'FAILED', 'REFUSED'].includes(execution.status)) return null;
  return `划转交易结果尚未确认。planId ${execution.planId}，txID ${execution.txID}（${execution.status}）：请查链，确认前不要重新签名或再次广播`;
}
