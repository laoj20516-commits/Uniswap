// Pure helpers for nile-agent-bind-submit.mjs: parse the /agent-bind page export, find ControllerSet in a
// receipt, decide whether a live Registry binding already matches the reviewed controller (so nothing is
// resent — setController always bumps epoch), and classify first-bind vs historical success.
// Persistence helpers are reused from account-v11-create-core.
//
// Race note: LocalAgentRegistry.setController has no atomic require(controllerOf==0 / epochOf==0). A concurrent
// bind from A can land first. The submitter re-checks binding state immediately before broadcast and requires
// ControllerSet epoch=1 for a first-bind SUCCESS attributed to this script; a lost race surfaces as a non-zero
// binding before send, or as event epoch≠1 after inclusion.
import { AGENT_BIND } from './agent-bind-core.mjs';
import { archiveState, resumeDecision, writeJsonAtomic } from './account-v11-create-core.mjs';

export { archiveState, resumeDecision, writeJsonAtomic };

const TXID = /^[0-9a-f]{64}$/;

/**
 * Accepts either the page download `{ signedTransaction, txID, source, broadcast, grant }` or a bare signed
 * TRON transaction. Never touches keys or the network.
 * @returns {{ signedTransaction: object, txID: string, source: string|null, exportShape: 'page'|'bare' }}
 */
export function parseSignedBindExport(raw, { scope = AGENT_BIND } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('signed bind export must be a JSON object');
  let signed;
  let source = null;
  let exportShape;
  if (raw.signedTransaction && typeof raw.signedTransaction === 'object') {
    exportShape = 'page';
    signed = raw.signedTransaction;
    source = typeof raw.source === 'string' ? raw.source : null;
    if (raw.broadcast === true) throw Error('export claims broadcast:true; this submitter only accepts sign-only exports');
    if (raw.grant === true) throw Error('export claims grant:true; bind submit never carries a grant');
    if (typeof raw.txID === 'string' && raw.txID.toLowerCase() !== String(signed.txID ?? '').toLowerCase()) {
      throw Error('export txID does not match signedTransaction.txID');
    }
  } else if (raw.raw_data && raw.txID && raw.signature) {
    exportShape = 'bare';
    signed = raw;
  } else {
    throw Error('expected page export {signedTransaction,…} or a bare signed TRON transaction');
  }
  const txID = String(signed.txID ?? '').toLowerCase();
  if (!TXID.test(txID)) throw Error('signed transaction txID must be 64 hex characters');
  if (!Array.isArray(signed.signature) || signed.signature.length !== 1) {
    throw Error('signed bind transaction must carry exactly one signature');
  }
  // Shape pin reminder only — full pin checks run through inspectAgentBind in the submitter.
  void scope;
  return { signedTransaction: signed, txID, source, exportShape };
}

/**
 * ControllerSet(owner, controller, epoch) emitted by `registryHex41` for the reviewed owner/controller, or null.
 * @returns {{ epoch: string } | null}
 */
export function findControllerSet({ REG, logs, registryHex41, ownerEvm, controllerEvm }) {
  const event = REG.getEvent('ControllerSet');
  for (const log of logs ?? []) {
    if (('41' + String(log.address ?? '').toLowerCase()) !== registryHex41) continue;
    const topics = (log.topics ?? []).map((t) => '0x' + String(t).toLowerCase().replace(/^0x/, ''));
    if (topics[0] !== event.topicHash) continue;
    const parsed = REG.parseLog({ topics, data: '0x' + String(log.data ?? '').replace(/^0x/, '') });
    if (String(parsed.args.owner).toLowerCase() !== ownerEvm.toLowerCase()) continue;
    if (String(parsed.args.controller).toLowerCase() !== controllerEvm.toLowerCase()) continue;
    return { epoch: String(parsed.args.epoch) };
  }
  return null;
}

/**
 * Whether the Registry already shows the reviewed controller for A. A second setController would bump epoch and
 * invalidate future grants, so the submitter must never broadcast in this case.
 */
export function bindingAlreadyMatches({ controllerEvm, epoch, scope = AGENT_BIND }) {
  const want = ('0x' + scope.controllerHex41.slice(2)).toLowerCase();
  const got = String(controllerEvm ?? '').toLowerCase();
  const ep = typeof epoch === 'bigint' ? epoch : BigInt(epoch ?? 0);
  return got === want && ep >= 1n;
}

/** Refuse any non-zero controller that is not the reviewed one, or a non-zero epoch with controller still zero. */
export function bindingStateAllowsFirstBind({ controllerEvm, epoch }) {
  const zero = '0x' + '0'.repeat(40);
  const got = String(controllerEvm ?? '').toLowerCase();
  const ep = typeof epoch === 'bigint' ? epoch : BigInt(epoch ?? 0);
  return got === zero && ep === 0n;
}

/**
 * What the submitter should do next given an on-disk state file (if any). Signed-export freshness is irrelevant
 * while this returns resume/wait/failed/resolved — only `new-submit` (after rebuild or with no state) may call
 * inspectAgentBind's expiry window.
 *
 * @returns {{ phase: 'resume', decision: ReturnType<typeof resumeDecision> }
 *   | { phase: 'new-submit', decision: null | ReturnType<typeof resumeDecision> }}
 */
export function bindSubmitPhase({ state, status, nowMs }) {
  if (!state) return { phase: 'new-submit', decision: null };
  const decision = resumeDecision({ state, status, nowMs });
  if (decision.action === 'rebuild') return { phase: 'new-submit', decision };
  return { phase: 'resume', decision };
}

/**
 * First bind attributed to this script: receipt ControllerSet epoch must be 1 and live epochOf must be 1.
 * Rejects the offline false-positive of ControllerSet(..., 2) with on-chain epoch 2.
 */
export function assessFirstBindSuccess({ eventEpoch, onChainEpoch, controllerMatches }) {
  if (!controllerMatches) {
    return { ok: false, reason: 'controllerOf(A) is not the reviewed TUXU controller' };
  }
  if (String(eventEpoch) !== '1') {
    return { ok: false, reason: `first-bind ControllerSet epoch must be 1, got ${eventEpoch}` };
  }
  if (BigInt(onChainEpoch) !== 1n) {
    return { ok: false, reason: `first-bind epochOf(A) must be 1, got ${onChainEpoch}` };
  }
  return { ok: true, eventEpoch: '1', epochOf: '1', firstBind: true };
}

/**
 * Re-verify an already-bound Registry: receipt must contain ControllerSet(A, TUXU, …); live controller must still
 * match. eventEpoch (from that receipt) and epochOf (live) are recorded separately — later rebinds may advance
 * epoch without invalidating the historical proof in the recorded tx.
 */
export function assessHistoricalBindSuccess({ eventEpoch, onChainEpoch, controllerMatches }) {
  if (eventEpoch == null || eventEpoch === '') {
    return { ok: false, reason: 'historical bind receipt has no ControllerSet(A, TUXU, …)' };
  }
  if (!controllerMatches) {
    return { ok: false, reason: 'controllerOf(A) is not the reviewed TUXU controller' };
  }
  if (BigInt(onChainEpoch) < 1n) {
    return { ok: false, reason: `historical bind epochOf(A) must be ≥1, got ${onChainEpoch}` };
  }
  return {
    ok: true,
    eventEpoch: String(eventEpoch),
    epochOf: String(onChainEpoch),
    firstBind: false,
  };
}
