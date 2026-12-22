// Crash-recovery helpers for V3.3 Nile deployers. A pending deploy is durable only after
// writeJsonAtomic (temp → fsync → rename) of { txID, expiration, unsignedTx, buildHeadBlock, … }. On restart the
// script must look up that txID first. Lock release, a missing manifest, or a chain-query failure must never start a
// new create. "NOT_FOUND after expiration" alone is not proof the tx never executed (index lag, missing data): a
// rebuild needs absence evidence — solidified time past expiration, a complete solidified block scan of every block
// that could include the tx, and four clean, agreeing NOT_FOUND lookups. Anything less is WAIT or MANUAL_REVIEW.
import { archiveState, resumeDecision, writeJsonAtomic } from './account-v11-create-core.mjs';

export { archiveState, resumeDecision, writeJsonAtomic };

const HEX32 = /^[0-9a-f]{64}$/;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const MAX_SCAN_BLOCKS = 2000;
const SCAN_BATCH = 50;

/** Rejects a state that cannot be resumed or audited (no raw create body). */
export function assertPendingDeployState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw Error('deploy state must be an object');
  if (typeof state.txID !== 'string' || !/^[0-9a-f]{64}$/i.test(state.txID)) throw Error('deploy state.txID must be 32-byte hex');
  if (!Number.isFinite(Number(state.expiration))) throw Error('deploy state.expiration missing');
  const tx = state.unsignedTx;
  if (!tx || typeof tx !== 'object' || Array.isArray(tx)) throw Error('deploy state.unsignedTx missing; refuse to rebuild — inspect the chain for state.txID');
  if (tx.txID !== state.txID) throw Error(`unsignedTx.txID ${tx.txID} ≠ state.txID ${state.txID}`);
  if (typeof tx.raw_data_hex !== 'string' || !tx.raw_data_hex) throw Error('deploy state.unsignedTx.raw_data_hex missing');
  if (!tx.raw_data || typeof tx.raw_data !== 'object') throw Error('deploy state.unsignedTx.raw_data missing');
  if (Number(tx.raw_data.expiration) !== Number(state.expiration)) {
    throw Error('unsignedTx.raw_data.expiration ≠ state.expiration');
  }
  return state;
}

/**
 * First-pass decision from one status lookup. Query failures are "wait", never NOT_FOUND. An expired NOT_FOUND is
 * only `verify_absence`: the caller must collect absence evidence and pass it to `rebuildVerdict` before any rebuild.
 * @returns {{ action: 'resolved' | 'failed' | 'wait' | 'verify_absence', reason: string }}
 */
export function decideDeployResume({ state, status, queryError = null, nowMs = Date.now() }) {
  assertPendingDeployState(state);
  if (queryError) {
    return {
      action: 'wait',
      reason:
        `could not query deployment ${state.txID} (${queryError}); keep the state file, check the chain later, do not resend ` +
        '(lock release / missing manifest / query timeout must not rebuild)',
    };
  }
  const d = resumeDecision({ state, status, nowMs });
  if (d.action === 'rebuild') {
    return {
      action: 'verify_absence',
      reason: `${d.reason} per one lookup; that is not proof — absence evidence (solid time, block scan, agreeing lookups) is required`,
    };
  }
  if (d.action === 'wait') return { action: 'wait', reason: `${d.reason}; do not resend` };
  return d;
}

/**
 * Ref block of the recorded tx: the unique height ≤ buildHeadBlock (within 65536) whose low 16 bits equal
 * raw_data.ref_block_bytes. Its block id must still be checked against ref_block_hash. null when not derivable.
 */
export function refBlockCandidate(state) {
  const rd = state?.unsignedTx?.raw_data ?? {};
  const bytes = strip0x(rd.ref_block_bytes);
  const head = state?.buildHeadBlock;
  if (!/^[0-9a-f]{4}$/.test(bytes) || !Number.isSafeInteger(head) || head < 1) return null;
  const low = parseInt(bytes, 16);
  const n = head - ((head - low) & 0xffff);
  return n >= 1 ? n : null;
}

const MANUAL = (reason) => ({ action: 'manual_review', reason: `MANUAL_REVIEW: ${reason}; do not redeploy automatically` });
const WAIT = (reason) => ({ action: 'wait', reason: `WAIT: ${reason}; keep the state file, do not resend` });

/**
 * Pure verdict over collected absence evidence. `rebuild` only when ALL hold:
 *  - no query errors;
 *  - full-node and solidity tx / receipt lookups all NOT_FOUND (any hit = conflict);
 *  - solidified head time > expiration;
 *  - the ref block is verified (number and ref_block_hash);
 *  - solidified blocks ref+1 … end were all scanned contiguously, where `end` is the first block whose parent's
 *    timestamp ≥ expiration (TRON validates expiration against the parent head time), and none contains the txID.
 * @returns {{ action: 'rebuild' | 'wait' | 'manual_review', reason: string, scannedRange?: [number, number] }}
 */
export function rebuildVerdict({ state, evidence }) {
  try {
    assertPendingDeployState(state);
  } catch (e) {
    return MANUAL(e.message);
  }
  const txID = state.txID.toLowerCase();
  const expiration = Number(state.expiration);
  if (!evidence || typeof evidence !== 'object') return MANUAL('no absence evidence');
  if (Array.isArray(evidence.queryErrors) && evidence.queryErrors.length) return WAIT(`query errors: ${evidence.queryErrors.join('; ')}`);
  if (!Array.isArray(evidence.queryErrors)) return MANUAL('evidence.queryErrors missing');

  const lookups = evidence.lookups ?? {};
  for (const key of ['fullTx', 'fullInfo', 'solidTx', 'solidInfo']) {
    if (typeof lookups[key] !== 'boolean') return MANUAL(`lookup ${key} missing`);
    if (lookups[key]) return MANUAL(`node results conflict: ${key} found ${txID} although status was NOT_FOUND`);
  }

  const head = evidence.solidHead;
  if (!head || !Number.isSafeInteger(head.height) || !Number.isFinite(head.timestampMs)) return MANUAL('solid head evidence missing');
  if (head.timestampMs <= expiration) return WAIT(`solidified head time ${head.timestampMs} has not passed expiration ${expiration}`);

  const ref = evidence.refBlock;
  const candidate = refBlockCandidate(state);
  if (candidate === null) return MANUAL('ref block not derivable (buildHeadBlock / ref_block_bytes missing)');
  if (!ref || ref.number !== candidate || ref.verified !== true) return MANUAL(`ref block #${candidate} not verified against ref_block_hash`);

  const blocks = evidence.scannedBlocks;
  if (!Array.isArray(blocks) || blocks.length === 0) return MANUAL('no scanned blocks');
  let end = null;
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (!b || b.number !== candidate + 1 + i) return MANUAL(`block scan not contiguous at #${candidate + 1 + i}`);
    if (!Number.isFinite(b.timestampMs) || !Array.isArray(b.txIDs)) return MANUAL(`block #${b.number} evidence malformed`);
    if (i > 0 && b.timestampMs < blocks[i - 1].timestampMs) return MANUAL(`block #${b.number} timestamp goes backwards`);
    if (b.number > head.height) return MANUAL(`block #${b.number} is above the solid head #${head.height}`);
    if (b.txIDs.some((t) => strip0x(t) === txID)) return MANUAL(`txID ${txID} is in solidified block #${b.number} but lookups say NOT_FOUND`);
    const parentTs = i === 0 ? ref.timestampMs : blocks[i - 1].timestampMs;
    if (Number.isFinite(parentTs) && parentTs >= expiration) {
      end = b.number;
      break;
    }
  }
  if (end === null) return WAIT('block scan did not reach the first block whose parent time ≥ expiration');
  return {
    action: 'rebuild',
    reason: `absence proven: solid time > expiration, solidified blocks #${candidate + 1}–#${end} scanned without ${txID}, all lookups NOT_FOUND`,
    scannedRange: [candidate + 1, end],
  };
}

function lookupFound(reply, field, label, queryErrors) {
  if (reply === null || typeof reply !== 'object' || Array.isArray(reply)) {
    queryErrors.push(`${label}: non-object reply`);
    return false;
  }
  return typeof reply[field] === 'string' && reply[field].length > 0;
}

/**
 * Collects absence evidence from walletsolidity + the full node. Never throws for query problems: they land in
 * `queryErrors`, which `rebuildVerdict` turns into WAIT.
 */
export async function collectRebuildEvidence(chain, state, { maxScanBlocks = MAX_SCAN_BLOCKS } = {}) {
  const queryErrors = [];
  const evidence = { collectedAt: new Date().toISOString(), queryErrors, lookups: {}, solidHead: null, refBlock: null, scannedBlocks: [] };
  const txID = state.txID;
  const safe = async (label, fn) => {
    try {
      return await fn();
    } catch (e) {
      queryErrors.push(`${label}: ${e?.message ?? String(e)}`);
      return undefined;
    }
  };

  const fullTx = await safe('wallet/gettransactionbyid', () => chain.http('wallet/gettransactionbyid', { value: txID }));
  const fullInfo = await safe('wallet/gettransactioninfobyid', () => chain.http('wallet/gettransactioninfobyid', { value: txID }));
  const solidTx = await safe('walletsolidity/gettransactionbyid', () => chain.http('walletsolidity/gettransactionbyid', { value: txID }));
  const solidInfo = await safe('walletsolidity/gettransactioninfobyid', () => chain.http('walletsolidity/gettransactioninfobyid', { value: txID }));
  if (fullTx !== undefined) evidence.lookups.fullTx = lookupFound(fullTx, 'txID', 'wallet/gettransactionbyid', queryErrors);
  if (fullInfo !== undefined) evidence.lookups.fullInfo = lookupFound(fullInfo, 'id', 'wallet/gettransactioninfobyid', queryErrors);
  if (solidTx !== undefined) evidence.lookups.solidTx = lookupFound(solidTx, 'txID', 'walletsolidity/gettransactionbyid', queryErrors);
  if (solidInfo !== undefined) evidence.lookups.solidInfo = lookupFound(solidInfo, 'id', 'walletsolidity/gettransactioninfobyid', queryErrors);

  const now = await safe('walletsolidity/getnowblock', () => chain.http('walletsolidity/getnowblock', {}));
  const headHeight = Number(now?.block_header?.raw_data?.number);
  const headTs = Number(now?.block_header?.raw_data?.timestamp);
  if (now !== undefined) {
    if (Number.isSafeInteger(headHeight) && headHeight > 0 && Number.isFinite(headTs)) evidence.solidHead = { height: headHeight, timestampMs: headTs };
    else queryErrors.push('walletsolidity/getnowblock: malformed head');
  }

  const candidate = refBlockCandidate(state);
  if (candidate !== null && evidence.solidHead) {
    const rb = await safe('walletsolidity/getblockbynum(ref)', () => chain.http('walletsolidity/getblockbynum', { num: candidate }));
    if (rb !== undefined) {
      const id = strip0x(rb?.blockID);
      const num = Number(rb?.block_header?.raw_data?.number);
      const ts = Number(rb?.block_header?.raw_data?.timestamp);
      const want = strip0x(state.unsignedTx.raw_data.ref_block_hash);
      evidence.refBlock = {
        number: candidate,
        blockId: HEX32.test(id) ? id : null,
        timestampMs: Number.isFinite(ts) ? ts : null,
        verified: HEX32.test(id) && num === candidate && /^[0-9a-f]{16}$/.test(want) && id.slice(16, 32) === want && Number.isFinite(ts),
      };
    }
    const expiration = Number(state.expiration);
    let next = candidate + 1;
    let parentTs = evidence.refBlock?.timestampMs ?? null;
    const last = Math.min(evidence.solidHead.height, candidate + maxScanBlocks);
    scan: while (next <= last && queryErrors.length === 0) {
      const endNum = Math.min(next + SCAN_BATCH, last + 1);
      const reply = await safe('walletsolidity/getblockbylimitnext', () => chain.http('walletsolidity/getblockbylimitnext', { startNum: next, endNum }));
      if (reply === undefined) break;
      const list = Array.isArray(reply?.block) ? [...reply.block] : null;
      if (!list) {
        queryErrors.push(`walletsolidity/getblockbylimitnext ${next}..${endNum - 1}: no block list`);
        break;
      }
      list.sort((a, b) => Number(a?.block_header?.raw_data?.number) - Number(b?.block_header?.raw_data?.number));
      if (list.length !== endNum - next) {
        queryErrors.push(`walletsolidity/getblockbylimitnext ${next}..${endNum - 1}: got ${list.length} of ${endNum - next} blocks`);
        break;
      }
      for (const b of list) {
        const number = Number(b?.block_header?.raw_data?.number);
        const timestampMs = Number(b?.block_header?.raw_data?.timestamp);
        const txIDs = (Array.isArray(b?.transactions) ? b.transactions : []).map((t) => strip0x(t?.txID));
        evidence.scannedBlocks.push({ number, timestampMs, txIDs });
        if (Number.isFinite(parentTs) && parentTs >= expiration) break scan;
        parentTs = timestampMs;
      }
      next = endNum;
    }
  }
  return evidence;
}

/** Persists the unsigned create before any broadcast. Throws → nothing was sent. */
export function persistPendingDeploy(stateFile, state) {
  assertPendingDeployState(state);
  if (!Number.isSafeInteger(state.buildHeadBlock) || state.buildHeadBlock < 1) throw Error('deploy state.buildHeadBlock is required for absence proofs');
  writeJsonAtomic(stateFile, state);
  return state;
}

/** Archives a resolved or proven-absent pending file; never silently deletes the txID record. */
export function clearPendingDeploy(stateFile, reason) {
  return archiveState(stateFile, reason);
}

/**
 * Shared resume driver for both deployers. Returns the state to continue with (SUCCESS), or null when a new create
 * is allowed (absence proven and the pending record archived together with its evidence). Throws on FAILED / WAIT /
 * MANUAL_REVIEW.
 */
export async function resumePendingDeploy(chain, stateFile, state, { log = console.log } = {}) {
  let status = null;
  let queryError = null;
  try {
    status = (await chain.chainStatus(state.txID)).status;
  } catch (e) {
    queryError = e?.message ?? String(e);
  }
  const first = decideDeployResume({ state, status, queryError });
  log(`note  pending deploy ${state.txID}: ${first.reason}`);
  if (first.action === 'resolved') return state;
  if (first.action === 'failed' || first.action === 'wait') throw Error(first.reason);
  const evidence = await collectRebuildEvidence(chain, state);
  const verdict = rebuildVerdict({ state, evidence });
  writeJsonAtomic(stateFile, { ...state, absenceCheck: { verdict, evidence } });
  log(`note  absence check: ${verdict.reason}`);
  if (verdict.action !== 'rebuild') throw Error(verdict.reason);
  const archived = clearPendingDeploy(stateFile, 'proven-absent');
  log(`note  archived pending deploy (with absence evidence) to ${archived}; a new create may be built`);
  return null;
}
