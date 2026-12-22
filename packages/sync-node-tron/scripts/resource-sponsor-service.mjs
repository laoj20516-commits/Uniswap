// R → A resource sponsorship for A's own wallet-signed transactions (USDT.approve(S, …); on the native-permission
// route A's AccountPermissionUpdate and K's USDT transfer under A's business permission), backed by resource-sponsor-store.mjs.
// For fixed chain fees delegation cannot pay, R funds only A's TRX gap (FUND_TRX), ledgered like every R transaction.
// R stakes once (nile-resource-sponsor-init.mjs); per task this module estimates A's gap, reserves R's
// delegatable share under a cross-process allocation lock, delegates, verifies on chain, tracks A's
// approve, then reclaims exactly the shares the task delegated. Every transaction R signs is stored
// (signed tx + txID + expiration, state BROADCASTING) before it is sent; an unknown outcome is resolved
// from that txID and never answered with a new delegate/undelegate.
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import {
  APPROVAL_ABANDONABLE,
  APPROVAL_FINAL,
  BANDWIDTH_MODES,
  DEFAULT_SPONSOR_HOLD_MS,
  DELEGATE_TYPE,
  MIN_DELEGATE_SUN,
  NATIVE_TASK_MODES,
  OWNER_OPERATION_KINDS,
  RESOURCE_BANDWIDTH,
  RESOURCE_ENERGY,
  canDelegateMaxFromResponse,
  ceilToWholeTrxSun,
  classifyTronBroadcast,
  deriveResourceState,
  estimateBandwidthPointsFromTxSize,
  pointsWithMargin,
  resourceGaps,
  resourcesSufficient,
  stakeSunForResourcePoints,
  isTronAccountPresent,
  unresolvedProviderOperations,
  withNetworkResourceTotals,
} from './resource-sponsor-core.mjs';
import {
  approveCoverage,
  bandwidthSourceFromSnapshots,
  delegatedBalanceOf,
  receiptFees,
  resourceSnapshot,
  verifyActivateAccountTransaction,
  verifyDelegateTransaction,
  verifyFundTransaction,
  verifyOwnerApproveTransaction,
  verifyUndelegateTransaction,
} from './resource-sponsor-evidence.mjs';

const require = createRequire(import.meta.url);
const { utils: tronUtils } = require('tronweb');

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const asBig = (v) => BigInt(v ?? 0);
const SENT = ['BROADCASTING', 'SUBMITTED', 'UNKNOWN'];

function safeSunNumber(balanceSun, label) {
  const n = Number(balanceSun);
  if (!Number.isSafeInteger(n) || n <= 0) throw Error(`invalid ${label} sun ${balanceSun}`);
  return n;
}

const sumOf = (rows, pick) => rows.reduce((s, r) => s + asBig(pick(r)), 0n).toString();

/** R's shares for the task: occupied (delegated), reclaimed, and the TRX R's delegate / undelegate txs burned. */
function delegationLedger(operations, reservations) {
  const delegated = (res) => reservations.filter((r) => r.resource === res && asBig(r.delegatedSun) > 0n);
  const undelegates = operations.filter((o) => o.kind === 'UNDELEGATE' && o.chainState === 'SUCCESS');
  return {
    occupied: {
      energyStakeSun: sumOf(delegated(RESOURCE_ENERGY), (r) => r.delegatedSun),
      bandwidthStakeSun: sumOf(delegated(RESOURCE_BANDWIDTH), (r) => r.delegatedSun),
    },
    reclaimed: {
      energyStakeSun: sumOf(undelegates.filter((o) => o.resource === RESOURCE_ENERGY), (o) => o.expected?.balanceSun),
      bandwidthStakeSun: sumOf(undelegates.filter((o) => o.resource === RESOURCE_BANDWIDTH), (o) => o.expected?.balanceSun),
    },
    delegateFeeSun: sumOf(operations.filter((o) => o.kind === 'DELEGATE'), (o) => o.fees?.feeSun),
    reclaimFeeSun: sumOf(operations.filter((o) => o.kind === 'UNDELEGATE'), (o) => o.fees?.feeSun),
  };
}

/**
 * The fixed TRX the chain takes from A for the task's business tx, by component. A setup pays
 * getUpdateAccountPermissionFee; either kind adds getMultiSignFee only when the tx actually carries > 1 signature.
 * Expected amounts come from the chain parameters recorded when the tx was built; `chargedSun` is the landed fee
 * beyond energy / bandwidth burn.
 */
function fixedFeeLedger({ task, operations, landed }) {
  const kind = { NATIVE_PERMISSION_SETUP: 'PERMISSION_UPDATE', WALLET_USDT_TRANSFER: 'WALLET_TRANSFER', SERVER_OWNER_USDT_TRANSFER: 'SERVER_TRANSFER' }[task.mode] ?? 'NATIVE_TRANSFER';
  const ofKind = operations.filter((o) => o.kind === kind);
  const op = (landed?.kind === kind ? landed : null)
    ?? ofKind.find((o) => o.operationId === task.currentOperationId)
    ?? ofKind.at(-1)
    ?? null;
  if (!op) return { kind, txID: null, signatureCount: null, signatureCountSource: null, updateAccountPermissionFeeSun: null, multiSignFeeSun: null, expectedSun: null, chargedSun: null, matchesExpected: null };
  const e = op.expected ?? {};
  const signed = Array.isArray(op.signedTx?.signature) ? op.signedTx.signature.length : null;
  const signatureCount = signed ?? Number(e.signatureCount ?? 1);
  const updateFee = kind === 'PERMISSION_UPDATE' ? (e.updateFeeSun ?? null) : null;
  const multiFee = signatureCount > 1 ? (e.multiSignFeeSun ?? null) : '0';
  const expectedSun = (kind === 'PERMISSION_UPDATE' && updateFee == null) || multiFee == null
    ? null
    : (asBig(updateFee) + asBig(multiFee)).toString();
  const chargedSun = op.chainState === 'SUCCESS' || op.chainState === 'FAILED' ? (op.fees?.otherFeeSun ?? null) : null;
  return {
    kind,
    txID: op.txID ?? null,
    signatureCount,
    signatureCountSource: signed == null ? 'expected' : 'signed',
    updateAccountPermissionFeeSun: updateFee,
    multiSignFeeSun: multiFee,
    expectedSun,
    chargedSun,
    matchesExpected: chargedSun == null || expectedSun == null ? null : chargedSun === expectedSun,
  };
}

/**
 * Native-permission task ledger, each part on its own: business result (setup or transfer), R's TRX funding of the
 * fixed fee, the fixed fee the chain took from A, A's resource use / burn, the free-bandwidth verdict, and R's
 * delegation / reclaim. A reclaim still running never changes the business result.
 */
export function buildNativeSettlement({ task, operations, reservations }) {
  const funds = operations.filter((o) => o.kind === 'FUND_TRX');
  const business = operations.filter((o) => OWNER_OPERATION_KINDS.includes(o.kind) && (o.chainState === 'SUCCESS' || o.chainState === 'FAILED'));
  const main = business.filter((o) => o.chainState === 'SUCCESS').at(-1) ?? business.at(-1) ?? null;
  const f = main?.fees ?? null;
  const source = main?.chainState === 'SUCCESS' ? bandwidthSourceFromSnapshots({ before: main.resourceBefore, after: main.resourceAfter, fees: f }) : null;
  return {
    mode: task.mode,
    business: {
      state: task.approvalState,
      kind: main?.kind ?? null,
      txID: main?.txID ?? null,
      chainState: main?.chainState ?? null,
      blockNumber: main?.blockNumber ?? null,
      evidence: main?.evidence ?? null,
    },
    funding: {
      totalSun: sumOf(funds.filter((o) => o.chainState === 'SUCCESS'), (o) => o.expected?.amountSun),
      providerFeeSun: sumOf(funds, (o) => o.fees?.feeSun),
      operations: funds.map((o) => ({ txID: o.txID, amountSun: o.expected?.amountSun ?? null, phase: o.expected?.phase ?? null, broadcastState: o.broadcastState, chainState: o.chainState })),
    },
    fixedFee: fixedFeeLedger({ task, operations, landed: main }),
    resources: f ? {
      energyPoints: f.energyUsageTotal,
      callerStakeEnergyPoints: f.energyFromStake,
      originEnergyPoints: f.originEnergyUsage,
      bandwidthPoints: f.netUsage,
      energyBurnSun: f.energyFeeSun,
      netBurnSun: f.netFeeSun,
      fullCoverage: asBig(f.energyFeeSun) + asBig(f.netFeeSun) === 0n,
    } : null,
    bandwidthMode: task.bandwidthMode ?? null,
    freeBandwidthUnused: source?.freeBandwidthUnused ?? null,
    bandwidthSource: source,
    delegation: delegationLedger(operations, reservations),
  };
}

/** Fee ledger for one task: occupied shares, resource points used, and TRX actually paid, kept apart. */
export function buildSettlement({ task, operations, reservations }) {
  if (NATIVE_TASK_MODES.includes(task.mode)) return buildNativeSettlement({ task, operations, reservations });
  const sum = sumOf;
  const delegated = (res) => reservations.filter((r) => r.resource === res && asBig(r.delegatedSun) > 0n);
  const ok = (o) => o.chainState === 'SUCCESS';
  const delegates = operations.filter((o) => o.kind === 'DELEGATE');
  const undelegates = operations.filter((o) => o.kind === 'UNDELEGATE');
  const approves = operations.filter((o) => o.kind === 'APPROVE' && (o.chainState === 'SUCCESS' || o.chainState === 'FAILED'));
  const approveFees = approves.map((o) => o.fees ?? {});
  const landedOk = approves.filter(ok);
  const sources = new Map(landedOk.map((o) => [o.operationId, bandwidthSourceFromSnapshots({ before: o.resourceBefore, after: o.resourceAfter, fees: o.fees })]));
  return {
    business: task.approvalState,
    fullCoverage: landedOk.length === 0 ? null : landedOk.every((o) => asBig(o.fees?.feeSun) === 0n),
    bandwidthMode: task.bandwidthMode ?? null,
    // true = every landed approve showed staked-pool use; false = at least one used free/burned;
    // null = none landed, or any snapshot was UNKNOWN/INCONCLUSIVE (do not force true).
    freeBandwidthUnused: (() => {
      if (landedOk.length === 0) return null;
      const flags = landedOk.map((o) => sources.get(o.operationId)?.freeBandwidthUnused);
      if (flags.some((f) => f === false)) return false;
      if (flags.some((f) => f == null)) return null;
      return true;
    })(),
    occupied: {
      energyStakeSun: sum(delegated(RESOURCE_ENERGY), (r) => r.delegatedSun),
      bandwidthStakeSun: sum(delegated(RESOURCE_BANDWIDTH), (r) => r.delegatedSun),
    },
    reclaimed: {
      energyStakeSun: sum(undelegates.filter((o) => ok(o) && o.resource === RESOURCE_ENERGY), (o) => o.expected?.balanceSun),
      bandwidthStakeSun: sum(undelegates.filter((o) => ok(o) && o.resource === RESOURCE_BANDWIDTH), (o) => o.expected?.balanceSun),
    },
    used: {
      energyPoints: sum(approveFees, (f) => f.energyUsageTotal),
      callerStakeEnergyPoints: sum(approveFees, (f) => f.energyFromStake),
      originEnergyPoints: sum(approveFees, (f) => f.originEnergyUsage),
      bandwidthPoints: sum(approveFees, (f) => f.netUsage),
    },
    fees: {
      delegateFeeSun: sum(delegates, (o) => o.fees?.feeSun),
      approveEnergyFeeSun: sum(approveFees, (f) => f.energyFeeSun),
      approveNetFeeSun: sum(approveFees, (f) => f.netFeeSun),
      approveOtherFeeSun: sum(approveFees, (f) => f.otherFeeSun),
      approveFeeSun: sum(approveFees, (f) => f.feeSun),
      reclaimFeeSun: sum(undelegates, (o) => o.fees?.feeSun),
    },
    approves: approves.map((o) => ({
      operationId: o.operationId,
      step: o.expected?.step,
      txID: o.txID,
      chainState: o.chainState,
      coverage: approveCoverage(o.fees),
      bandwidthSource: sources.get(o.operationId) ?? null,
    })),
  };
}

/** Page stage for a task (the UI shows only these; reclaiming is an extra flag on COMPLETED). */
export function pageStage(task, operations = []) {
  if (!task) return 'NONE';
  if (task.approvalState === 'SUCCESS') return 'COMPLETED';
  if (task.approvalState === 'FAILED' || task.approvalState === 'CANCELLED') return task.approvalState;
  if (task.approvalState === 'PENDING' || task.approvalState === 'UNKNOWN') return 'APPROVE_PENDING';
  if (task.resourceState === 'WAITING_CAPACITY') return 'WAITING_CAPACITY';
  if (task.approvalState === 'WAITING_SIGNATURE') return 'WAITING_OWNER_SIGNATURE';
  if (task.approvalState === 'EXPIRED') return 'EXPIRED';
  if (task.approvalState === 'STEP_DONE') return 'STEP_DONE';
  const unresolved = unresolvedProviderOperations(operations);
  if (unresolved.some((o) => o.kind === 'ACTIVATE_ACCOUNT')) return 'ACTIVATING';
  if (unresolved.some((o) => o.kind === 'FUND_TRX')) return 'FUNDING';
  if (task.resourceState === 'RESERVED' || task.resourceState === 'DELEGATING'
    || unresolved.some((o) => o.kind === 'DELEGATE')) return 'DELEGATING';
  if (task.approvalState === 'PREPARING') {
    const hadActivate = (operations ?? []).some((o) => o.kind === 'ACTIVATE_ACCOUNT');
    if (!hadActivate) return 'CHECKING_ACCOUNT';
    return 'CHECKING';
  }
  return 'CHECKING';
}

/**
 * @param {object} opts
 * @param {ReturnType<import('./chain.mjs').createChain>} opts.chain
 * @param {import('tronweb').TronWeb | null} opts.signer  R's key; null → tasks are not sponsored
 * @param {{ hex41: string, base58: string }} opts.provider  R
 * @param {ReturnType<import('./resource-sponsor-store.mjs').openSponsorStore>} opts.store
 * @param {(ownerHex41: string, spenderHex41: string, tokenHex41: string) => Promise<bigint>} opts.readAllowance
 * @param {Record<string, (op: object, tx: object, info: object) => Promise<string | null | { mismatch: string | null }>>} [opts.ownerEvidence]
 *   on-chain checks for wallet-signed kinds other than APPROVE (PERMISSION_UPDATE, NATIVE_TRANSFER, WALLET_TRANSFER); an object reply is
 *   stored with the operation's evidence (e.g. the permission id the chain assigned)
 */
export function createResourceSponsor({
  chain,
  signer,
  provider,
  store,
  readAllowance,
  ownerEvidence = {},
  config = {},
  nowMs = () => Date.now(),
  sleep = defaultSleep,
  log = () => {},
  /** Whether a stored owner-signed copy may be re-sent byte for byte (e.g. false once the local-wallet lease is lost). */
  ownerRebroadcastAllowed = () => true,
}) {
  const energyMarginBps = Number(config.energyMarginBps ?? 2000);
  /** Pre-sign only: the post-sign check uses the signed tx's exact size. */
  const bandwidthMarginBps = Number(config.bandwidthMarginBps ?? 1000);
  const maxEnergySponsorSun = config.maxEnergySponsorSun != null && config.maxEnergySponsorSun !== '' ? BigInt(config.maxEnergySponsorSun) : null;
  const maxBandwidthSponsorSun = config.maxBandwidthSponsorSun != null && config.maxBandwidthSponsorSun !== '' ? BigInt(config.maxBandwidthSponsorSun) : null;
  const enabled = config.enabled !== false && !!signer;
  const feeLimit = Number(config.feeLimit ?? 100_000_000);
  const windowMs = Number(config.windowMs ?? 10 * 60 * 1000);
  const confirmTries = Number(config.confirmTries ?? 40);
  const confirmIntervalMs = Number(config.confirmIntervalMs ?? 3000);
  const lockLeaseMs = Number(config.lockLeaseMs ?? 5 * 60 * 1000);
  const lockWaitMs = Number(config.lockWaitMs ?? 60 * 1000);
  const expiryGraceMs = Number(config.expiryGraceMs ?? 60 * 1000);
  /** Must match the recovery timer's holdMs: idle abandonable tasks are cancelled after this. */
  const holdMs = Number(config.holdMs ?? DEFAULT_SPONSOR_HOLD_MS);

  // ------------------------------------------------------------------ chain reads

  async function getAccountResource(hex41) {
    return chain.http('wallet/getaccountresource', { address: hex41, visible: false });
  }

  /**
   * A's live pools (may be empty `{}`) plus network Total* from R when A omits them.
   * Owner availability stays A's; only pricing denominators are filled from the provider.
   */
  async function getOwnerResourcePriced(ownerHex41) {
    const owner = await getAccountResource(ownerHex41);
    if (owner?.TotalEnergyLimit != null && owner?.TotalEnergyWeight != null
      && owner?.TotalNetLimit != null && owner?.TotalNetWeight != null) {
      return owner;
    }
    return withNetworkResourceTotals(owner, await getAccountResource(provider.hex41));
  }

  async function getCanDelegateMax(type) {
    return canDelegateMaxFromResponse(await chain.http('wallet/getcandelegatedmaxsize', {
      owner_address: provider.hex41, type, visible: false,
    }));
  }

  /** Prefer wallet/estimateenergy; fall back to triggerconstantcontract energy_used. */
  async function estimateApproveEnergy({ ownerHex41, tokenHex41, data }) {
    const body = { owner_address: ownerHex41, contract_address: tokenHex41, data: String(data).replace(/^0x/i, ''), visible: false };
    try {
      const est = await chain.http('wallet/estimateenergy', body);
      if (est?.result?.result === true && est.energy_required != null) return { points: BigInt(est.energy_required), source: 'estimateenergy' };
    } catch {
      /* node may not support estimateenergy */
    }
    const sim = await chain.http('wallet/triggerconstantcontract', body);
    const points = BigInt(sim?.energy_used ?? 0);
    if (points <= 0n) throw Error('could not estimate approve energy (estimateenergy and triggerconstantcontract both empty)');
    return { points, source: 'triggerconstantcontract' };
  }

  function protobufSize(tx) {
    try {
      return tronUtils.transaction.txJsonToPb(tx).serializeBinary().length;
    } catch {
      return Math.floor(String(tx?.raw_data_hex ?? '').length / 2) || 220;
    }
  }

  /** Signed protobuf size → bandwidth points; before signing, assume one 65-byte signature. */
  function bandwidthPointsForTx(tx, { signed = false } = {}) {
    const unsigned = { ...tx };
    delete unsigned.signature;
    const sigs = signed && Array.isArray(tx?.signature) && tx.signature.length > 0 ? tx.signature.length : 1;
    return estimateBandwidthPointsFromTxSize(protobufSize(unsigned), sigs);
  }

  /** Energy and bandwidth (each with its margin) A needs for this approve calldata, estimated against the real call. */
  async function estimateApproveNeeds({ ownerHex41, tokenHex41, data }) {
    const energy = await estimateApproveEnergy({ ownerHex41, tokenHex41, data });
    const probe = await chain.buildTrigger({ ownerHex41, targetHex41: tokenHex41, data, feeLimit, windowMs });
    const bandwidth = bandwidthPointsForTx(probe, { signed: false });
    return {
      energyEstimatePoints: energy.points.toString(),
      energySource: energy.source,
      energyNeedPoints: pointsWithMargin(energy.points, energyMarginBps).toString(),
      bandwidthEstimatePoints: bandwidth.toString(),
      bandwidthNeedPoints: pointsWithMargin(bandwidth, bandwidthMarginBps).toString(),
    };
  }

  /** A's pool counters for before/after evidence; a failed read is recorded, never blocks the approve. */
  async function ownerSnapshot(ownerHex41) {
    const at = new Date(nowMs()).toISOString();
    try {
      return resourceSnapshot(await getAccountResource(ownerHex41), at);
    } catch (e) {
      return { at, error: e?.message ?? String(e) };
    }
  }

  async function waitChainFinal(txID) {
    for (let i = 0; i < confirmTries; i += 1) {
      try {
        const s = await chain.chainStatus(txID);
        if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
      } catch {
        /* node busy */
      }
      if (i + 1 < confirmTries) await sleep(confirmIntervalMs);
    }
    return { status: 'UNKNOWN' };
  }

  // ------------------------------------------------------------------ allocation lock

  async function withAllocationLock(resource, work) {
    const key = `${provider.hex41}|${resource}`;
    const owner = randomBytes(8).toString('hex');
    const deadline = nowMs() + lockWaitMs;
    while (!store.tryAcquireLock(key, owner, lockLeaseMs)) {
      if (nowMs() > deadline) throw Error(`R 的 ${resource} 资源分配正被其他请求占用，请稍后重试`);
      await sleep(250);
    }
    try {
      return await work({ key, owner });
    } finally {
      store.releaseLock(key, owner);
    }
  }

  // ------------------------------------------------------------------ task bookkeeping

  function refreshTask(sponsorId) {
    const task = store.getTask(sponsorId);
    if (!task) return null;
    const resourceState = deriveResourceState({
      sponsored: task.sponsored, approvalState: task.approvalState, reservations: store.listReservations(sponsorId), resourceCheck: task.resourceCheck,
    });
    if (resourceState !== task.resourceState) store.updateTask(sponsorId, { resourceState });
    store.closeTaskIfDone(sponsorId);
    return store.getTask(sponsorId);
  }

  // ------------------------------------------------------------------ operation effects (idempotent)

  function applyEffects(op) {
    if (!op) return;
    const landed = op.chainState === 'SUCCESS';
    const evidenceOk = op.evidence?.ok === true;
    const dead = op.chainState === 'FAILED' || ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(op.broadcastState);
    if (op.kind === 'DELEGATE') {
      if (landed && evidenceOk) store.transitionReservation(op.reservationId, ['DELEGATING'], 'DELEGATED', { delegatedSun: op.expected.balanceSun });
      else if (landed) {
        store.transitionReservation(op.reservationId, ['DELEGATING'], 'MISMATCH');
        store.updateTask(op.sponsorId, { error: `delegate ${op.txID} evidence: ${op.evidence?.mismatch}` });
      } else if (dead) store.transitionReservation(op.reservationId, ['DELEGATING', 'RESERVED'], 'RELEASED');
    } else if (op.kind === 'UNDELEGATE') {
      for (const id of op.expected.reservationIds ?? []) {
        const r = store.getReservation(id);
        if (landed && evidenceOk) store.transitionReservation(id, ['RECLAIMING'], 'RECLAIMED', { reclaimedSun: r?.delegatedSun ?? '0' });
        else if (landed) store.transitionReservation(id, ['RECLAIMING'], 'MISMATCH');
        else if (dead) store.transitionReservation(id, ['RECLAIMING'], 'DELEGATED');
      }
      if (landed && !evidenceOk) store.updateTask(op.sponsorId, { error: `undelegate ${op.txID} evidence: ${op.evidence?.mismatch}` });
    } else if (op.kind === 'FUND_TRX') {
      // A failed / rejected funding transfer never moved TRX; the caller may fund again (capped per task).
      if (landed && !evidenceOk) store.updateTask(op.sponsorId, { error: `fund ${op.txID} evidence: ${op.evidence?.mismatch}` });
      else if (dead) store.updateTask(op.sponsorId, { error: op.error ?? `fund ${op.txID} ${op.broadcastState}/${op.chainState}` });
    } else if (op.kind === 'ACTIVATE_ACCOUNT') {
      if (landed && !evidenceOk) {
        store.updateTask(op.sponsorId, { approvalState: 'FAILED', error: `activate ${op.txID} evidence: ${op.evidence?.mismatch}` },
          { fromApproval: ['PREPARING', 'WAITING_SIGNATURE'] });
      } else if (op.chainState === 'FAILED' || op.broadcastState === 'REJECTED' || op.broadcastState === 'EXPIRED') {
        store.updateTask(op.sponsorId, {
          approvalState: 'FAILED',
          error: op.error ?? `activate ${op.txID} ${op.broadcastState}/${op.chainState}`,
        }, { fromApproval: ['PREPARING', 'WAITING_SIGNATURE'] });
      }
    } else if (OWNER_OPERATION_KINDS.includes(op.kind)) {
      const task = store.getTask(op.sponsorId);
      if (!task) return;
      const live = ['PENDING', 'UNKNOWN'];
      const label = op.kind.toLowerCase();
      if (landed && evidenceOk) {
        const intermediate = op.kind === 'APPROVE' && task.mode === 'grant' && op.expected.step === 'APPROVE_ZERO';
        store.updateTask(op.sponsorId, { approvalState: intermediate ? 'STEP_DONE' : 'SUCCESS', currentOperationId: null }, { fromApproval: live });
      } else if (landed) {
        store.updateTask(op.sponsorId, { approvalState: 'FAILED', error: `${label} ${op.txID} evidence: ${op.evidence?.mismatch}` }, { fromApproval: live });
      } else if (op.chainState === 'FAILED') {
        store.updateTask(op.sponsorId, { approvalState: 'FAILED', error: `${label} ${op.txID} failed on chain` }, { fromApproval: live });
      } else if (op.broadcastState === 'REJECTED' || op.broadcastState === 'EXPIRED') {
        // Never landed: chain state unchanged, the wallet can sign a rebuilt tx; existing delegation is reused.
        store.updateTask(op.sponsorId, { approvalState: 'EXPIRED', currentOperationId: null, error: op.error ?? `${label} ${op.txID} ${op.broadcastState}` },
          { fromApproval: [...live, 'WAITING_SIGNATURE'] });
      }
    }
    if (op.sponsorId) refreshTask(op.sponsorId);
  }

  async function evidenceFor(op, tx, info) {
    const e = op.expected ?? {};
    if (op.kind === 'ACTIVATE_ACCOUNT') return verifyActivateAccountTransaction(tx, { ...e, txID: op.txID });
    if (op.kind === 'FUND_TRX') return verifyFundTransaction(tx, { ...e, txID: op.txID });
    if (op.kind === 'DELEGATE') return verifyDelegateTransaction(tx, { ...e, txID: op.txID });
    if (op.kind === 'UNDELEGATE') return verifyUndelegateTransaction(tx, { ...e, txID: op.txID });
    if (op.kind === 'APPROVE') {
      const allowanceAfter = await readAllowance(e.ownerHex41, e.spenderHex41, e.tokenHex41);
      return verifyOwnerApproveTransaction(tx, info, { ...e, txID: op.txID, allowanceAfter });
    }
    const check = ownerEvidence[op.kind];
    if (!check) return `no evidence check for ${op.kind}`;
    return check(op, tx, info);
  }

  /** Evidence row for a landed tx: { ok, mismatch } plus whatever the kind's check recorded (object replies). */
  function evidenceRecord(result) {
    if (result !== null && typeof result === 'object') {
      const { mismatch = null, ...record } = result;
      return { ...record, ok: mismatch === null, mismatch };
    }
    return { ok: result === null, mismatch: result };
  }

  /**
   * Resolves one recorded transaction from its txID: landed → evidence + fees + effects; still unknown → wait;
   * NOT_FOUND after expiration + grace → EXPIRED (never accepted any more). With `allowRebroadcast`, a not-yet-expired
   * tx that is NOT_FOUND is re-sent byte-for-byte (same txID), never rebuilt.
   */
  async function resolveOperation(operationId, { allowRebroadcast = false } = {}) {
    let op = store.getOperation(operationId);
    if (!op) return null;
    if (op.chainState === 'SUCCESS' || op.chainState === 'FAILED' || ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(op.broadcastState)) {
      applyEffects(op);
      return store.getOperation(operationId);
    }
    if (!SENT.includes(op.broadcastState)) return op;
    const s = await chain.chainStatus(op.txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') {
      const tx = await chain.http('wallet/gettransactionbyid', { value: op.txID });
      const info = await chain.http('wallet/gettransactioninfobyid', { value: op.txID });
      const evidence = s.status === 'SUCCESS' ? evidenceRecord(await evidenceFor(op, tx, info)) : { ok: false, mismatch: s.revert ?? 'failed on chain' };
      store.updateOperation(operationId, {
        chainState: s.status,
        broadcastState: 'SUBMITTED',
        blockNumber: s.blockNumber ?? info?.blockNumber ?? null,
        receipt: info?.receipt ?? null,
        fees: receiptFees(info),
        evidence,
      }, { fromChain: ['NONE', 'PENDING', 'NOT_FOUND'] });
      op = store.getOperation(operationId);
      if (OWNER_OPERATION_KINDS.includes(op.kind) && op.chainState === 'SUCCESS' && op.resourceBefore && !op.resourceAfter) {
        const owner = store.getTask(op.sponsorId)?.ownerHex41;
        if (owner) store.updateOperation(operationId, { resourceAfter: await ownerSnapshot(owner) });
        op = store.getOperation(operationId);
      }
      applyEffects(op);
      log({ event: 'sponsor-op-resolved', operationId, kind: op.kind, txID: op.txID, chainState: op.chainState });
      return op;
    }
    if (s.status === 'PENDING') {
      store.updateOperation(operationId, { chainState: 'PENDING', broadcastState: 'SUBMITTED' });
      return store.getOperation(operationId);
    }
    // NOT_FOUND
    if (op.expirationMs != null && nowMs() > op.expirationMs + expiryGraceMs) {
      store.updateOperation(operationId, { broadcastState: 'EXPIRED', chainState: 'NOT_FOUND' }, { fromBroadcast: SENT });
      op = store.getOperation(operationId);
      applyEffects(op);
      return op;
    }
    if (allowRebroadcast && op.signedTx && (!OWNER_OPERATION_KINDS.includes(op.kind) || ownerRebroadcastAllowed(op))) {
      const c = classifyTronBroadcast(await chain.broadcastOnce(op.signedTx));
      store.updateOperation(operationId, { broadcastState: c.state, chainState: 'NOT_FOUND', error: c.message }, { fromBroadcast: SENT });
      op = store.getOperation(operationId);
      if (c.state === 'REJECTED') applyEffects(op);
      return op;
    }
    store.updateOperation(operationId, { chainState: 'NOT_FOUND' });
    return store.getOperation(operationId);
  }

  /** Sign → store (BROADCASTING, signed tx, txID, expiration) → broadcast once → classify → wait → resolve. */
  async function sendProviderOperation({ insert, unsigned, wait = true, ...fields }) {
    const signed = await signer.trx.sign(unsigned);
    const op = insert({
      ...fields,
      unsignedTx: unsigned,
      signedTx: signed,
      txID: signed.txID,
      expirationMs: Number(signed.raw_data?.expiration ?? 0) || null,
      broadcastState: 'BROADCASTING',
    });
    log({ event: 'sponsor-broadcast', operationId: op.operationId, kind: op.kind, resource: op.resource, txID: op.txID });
    const c = classifyTronBroadcast(await chain.broadcastOnce(signed));
    store.updateOperation(op.operationId, { broadcastState: c.state, error: c.message }, { fromBroadcast: ['BROADCASTING'] });
    if (c.state === 'REJECTED') {
      applyEffects(store.getOperation(op.operationId));
      return store.getOperation(op.operationId);
    }
    if (!wait) return store.getOperation(op.operationId);
    await waitChainFinal(op.txID);
    return resolveOperation(op.operationId);
  }

  // ------------------------------------------------------------------ account activation (before resources)

  /**
   * Ensures A has an on-chain account record before any resource pricing / reservation / delegate.
   * Already present → ready. Missing → R sends AccountCreateContract once (ledger first); UNKNOWN → return
   * pending with the recorded txID (resume resolves by txID, never rebuilds). Failed activate → FAILED, no delegate.
   */
  async function ensureOwnerAccount(task) {
    if (!task.sponsored) return { ready: true, activated: false, skipped: true };
    if (!signer) throw Error('resource sponsorship needs R’s key (start with --enable-broadcast)');
    const sponsorId = task.sponsorId;

    for (const op of unresolvedProviderOperations(store.listOperations(sponsorId)).filter((o) => o.kind === 'ACTIVATE_ACCOUNT')) {
      await resolveOperation(op.operationId, { allowRebroadcast: true });
    }
    let pendingActivate = unresolvedProviderOperations(store.listOperations(sponsorId)).filter((o) => o.kind === 'ACTIVATE_ACCOUNT');
    if (pendingActivate.length) {
      refreshTask(sponsorId);
      return {
        ready: false,
        activating: true,
        pending: pendingActivate.map((o) => ({ kind: o.kind, txID: o.txID, broadcastState: o.broadcastState, chainState: o.chainState })),
      };
    }

    if (isTronAccountPresent(await chain.getAccount(task.ownerHex41))) {
      return { ready: true, activated: false };
    }

    // Activate tx already SUCCESS but getaccount still empty (rare lag): do not send a second CreateAccount.
    const priorOk = store.listOperations(sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT' && o.chainState === 'SUCCESS');
    if (priorOk.length) {
      for (let i = 0; i < 5; i += 1) {
        if (isTronAccountPresent(await chain.getAccount(task.ownerHex41))) return { ready: true, activated: true };
        await sleep(confirmIntervalMs);
      }
      store.updateTask(sponsorId, {
        approvalState: 'FAILED',
        error: `activate ${priorOk.at(-1).txID} succeeded on chain but getaccount(A) is still empty`,
      }, { fromApproval: ['PREPARING', 'WAITING_SIGNATURE'] });
      refreshTask(sponsorId);
      return { ready: false, failed: true, txID: priorOk.at(-1).txID };
    }

    const failed = store.listOperations(sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT'
      && (o.chainState === 'FAILED' || ['REJECTED', 'EXPIRED'].includes(o.broadcastState)));
    if (failed.length) {
      return { ready: false, failed: true, txID: failed.at(-1).txID, error: failed.at(-1).error };
    }

    let unsigned;
    try {
      unsigned = await signer.transactionBuilder.createAccount(task.ownerBase58, provider.base58);
    } catch (e) {
      throw Error(`无法构建激活 A 的 CreateAccount：${e?.message ?? e}`);
    }
    // Persist signed tx + txID before broadcast (same rule as every R transaction).
    const op = await sendProviderOperation({
      insert: (row) => store.insertOperation(row),
      unsigned,
      sponsorId,
      kind: 'ACTIVATE_ACCOUNT',
      expected: { providerHex41: provider.hex41, accountHex41: task.ownerHex41, accountBase58: task.ownerBase58 },
    });
    if (op.chainState === 'SUCCESS' && op.evidence?.ok === true) {
      if (!isTronAccountPresent(await chain.getAccount(task.ownerHex41))) {
        store.updateTask(sponsorId, {
          approvalState: 'FAILED',
          error: `activate ${op.txID} evidence ok but getaccount(A) is still empty`,
        }, { fromApproval: ['PREPARING', 'WAITING_SIGNATURE'] });
        refreshTask(sponsorId);
        return { ready: false, failed: true, txID: op.txID };
      }
      return { ready: true, activated: true, txID: op.txID };
    }
    if (op.chainState === 'FAILED' || op.broadcastState === 'REJECTED' || op.broadcastState === 'EXPIRED') {
      refreshTask(sponsorId);
      return { ready: false, failed: true, txID: op.txID, error: op.error };
    }
    refreshTask(sponsorId);
    return {
      ready: false,
      activating: true,
      pending: [{ kind: 'ACTIVATE_ACCOUNT', txID: op.txID, broadcastState: op.broadcastState, chainState: op.chainState }],
    };
  }

  // ------------------------------------------------------------------ TRX for A's fixed fees

  const balanceOf = async (hex41) => asBig((await chain.getAccount(hex41))?.balance);

  /**
   * Makes A's TRX balance cover `requiredSun` (a fixed chain fee that delegation cannot pay). R sends only the gap,
   * ledgered before broadcast; an unknown transfer is resolved by its txID, never answered with a second transfer.
   * Over the task's life R funds at most `maxTotalSun` (default = requiredSun): if A spends the TRX, the task waits.
   * Unsponsored tasks (A = R, or sponsorship off) only read A's own balance.
   */
  async function ensureOwnerTrx(task, { requiredSun, maxTotalSun = requiredSun, phase }) {
    const required = asBig(requiredSun);
    const sponsorId = task.sponsorId;
    if (!task.sponsored) {
      const balance = await balanceOf(task.ownerHex41);
      return { ready: balance >= required, selfFunded: true, balanceSun: balance.toString(), requiredSun: required.toString() };
    }
    if (!signer) throw Error('resource sponsorship needs R’s key (start with --enable-broadcast)');
    const funds = () => store.listOperations(sponsorId).filter((o) => o.kind === 'FUND_TRX');
    for (const op of unresolvedProviderOperations(funds())) await resolveOperation(op.operationId, { allowRebroadcast: true });
    const pendingFunds = unresolvedProviderOperations(funds());
    if (pendingFunds.length) {
      refreshTask(sponsorId);
      return { ready: false, funding: true, pending: pendingFunds.map((o) => ({ kind: o.kind, txID: o.txID, broadcastState: o.broadcastState, chainState: o.chainState })) };
    }
    const fundedOk = funds().filter((o) => o.chainState === 'SUCCESS');
    const fundedSun = fundedOk.reduce((s, o) => s + asBig(o.expected?.amountSun), 0n);
    let balance = await balanceOf(task.ownerHex41);
    if (balance >= required) {
      return { ready: true, balanceSun: balance.toString(), requiredSun: required.toString(), fundedSun: fundedSun.toString() };
    }
    const gap = required - balance;
    if (fundedSun + gap > asBig(maxTotalSun)) {
      const message = `A 的 TRX 余额 ${balance} sun 低于固定手续费 ${required} sun；本任务已由 R 转入 ${fundedSun} sun，`
        + `再补 ${gap} sun 会超过本任务上限 ${asBig(maxTotalSun)} sun，未再转账（A 可能已花掉这笔 TRX）`;
      store.updateTask(sponsorId, { error: message });
      return { ready: false, fundingCapped: true, balanceSun: balance.toString(), requiredSun: required.toString(), fundedSun: fundedSun.toString(), message };
    }
    let unsigned;
    try {
      unsigned = await signer.transactionBuilder.sendTrx(task.ownerBase58, safeSunNumber(gap, 'fund'), provider.base58);
    } catch (e) {
      throw Error(`无法构建 R → A 的 TRX 转账：${e?.message ?? e}`);
    }
    const op = await sendProviderOperation({
      insert: (row) => store.insertOperation(row),
      unsigned,
      sponsorId,
      kind: 'FUND_TRX',
      expected: { providerHex41: provider.hex41, receiverHex41: task.ownerHex41, amountSun: gap.toString(), requiredSun: required.toString(), balanceBeforeSun: balance.toString(), phase },
    });
    if (op.chainState === 'SUCCESS' && op.evidence?.ok === true) {
      for (let i = 0; i < confirmTries; i += 1) {
        balance = await balanceOf(task.ownerHex41);
        if (balance >= required) break;
        await sleep(confirmIntervalMs);
      }
      if (balance >= required) return { ready: true, funded: { txID: op.txID, amountSun: gap.toString() }, balanceSun: balance.toString(), requiredSun: required.toString() };
      return { ready: false, funding: true, pending: [{ kind: 'FUND_TRX', txID: op.txID, broadcastState: op.broadcastState, chainState: op.chainState }], message: 'R 的转账已上链，A 的余额尚未更新' };
    }
    if (op.chainState === 'FAILED' || op.broadcastState === 'REJECTED' || op.broadcastState === 'EXPIRED' || (op.chainState === 'SUCCESS' && op.evidence?.ok !== true)) {
      return { ready: false, failed: true, txID: op.txID, error: op.error ?? op.evidence?.mismatch ?? `${op.broadcastState}/${op.chainState}` };
    }
    refreshTask(sponsorId);
    return { ready: false, funding: true, pending: [{ kind: 'FUND_TRX', txID: op.txID, broadcastState: op.broadcastState, chainState: op.chainState }] };
  }

  // ------------------------------------------------------------------ resources for A

  function checkRecord(check, { phase, energyNeedPoints, bandwidthNeedPoints }) {
    return {
      phase,
      bandwidthMode: check.bandwidthMode,
      energyReady: check.energyReady,
      bandwidthReady: check.bandwidthReady,
      energyAvailable: check.pools.energyAvailable.toString(),
      freeBandwidthAvailable: check.pools.freeBandwidthAvailable.toString(),
      stakedBandwidthAvailable: check.pools.stakedBandwidthAvailable.toString(),
      energyNeedPoints: String(energyNeedPoints),
      bandwidthNeedPoints: String(bandwidthNeedPoints),
      at: new Date(nowMs()).toISOString(),
    };
  }

  function shortfallMessage({ resource, availableSun, unconfirmedSun, needSun, gapPoints }, { bandwidthMode, freeBandwidth, bandwidthNeedPoints }) {
    let hint = '请先对 R 执行 freezeBalanceV2 ENERGY';
    if (resource === RESOURCE_BANDWIDTH) {
      hint = bandwidthMode === BANDWIDTH_MODES.STAKED_POOL_ONLY
        ? `本任务只用 A 的质押／委托带宽池（A 的免费带宽 ${freeBandwidth} 不计入），需由 R 补 ${gapPoints} 点；R 的可委托带宽 = BANDWIDTH 质押 −（R 自身已用带宽 + 委托交易体积）折算，R 的激活／质押／中继交易会先占用它并在 24 小时内逐步恢复，可等待恢复或给 R 增加 BANDWIDTH 质押（ENERGY 质押不能委托为带宽）`
        : `A 当前免费带宽 ${freeBandwidth}（两池不可相加）；可换免费带宽 ≥ 交易体积的钱包，或给 R 质押足够 BANDWIDTH（约需覆盖全部 ${bandwidthNeedPoints} 点）`;
    }
    const minutes = Math.round(holdMs / 60_000);
    return `等待服务方补充资源：R 可委托 ${resource} 份额不足（可分配 ${availableSun} sun，另有 ${unconfirmedSun} sun 待确认，需要 ${needSun} sun）；${hint}。`
      + `本任务自最近一次检查起保留 ${minutes} 分钟：期间补足后再点同一按钮继续本任务；超时未继续则自动取消并收回已委托的份额，之后再点会新建任务（A 已激活的不会重复激活）`;
  }

  function waitForCapacity(sponsorId, check, shortfall, { phase, energyNeedPoints, bandwidthNeedPoints }, delegated) {
    const resourceCheck = { ...checkRecord(check, { phase, energyNeedPoints, bandwidthNeedPoints }), waitingCapacity: true, shortfall };
    store.updateTask(sponsorId, { resourceCheck });
    refreshTask(sponsorId);
    return {
      ready: false,
      waitingCapacity: true,
      shortfall,
      delegated,
      message: shortfallMessage(shortfall, { bandwidthMode: check.bandwidthMode, freeBandwidth: resourceCheck.freeBandwidthAvailable, bandwidthNeedPoints }),
    };
  }

  /**
   * Makes A's own resources cover `energyNeedPoints` and `bandwidthNeedPoints`, delegating only the remaining gap.
   * The task's bandwidthMode decides which bandwidth pool counts (STAKED_POOL_ONLY: free bandwidth never does).
   * Gaps come from A's live resources (re-read on every call, so each approve step is checked on its own), and
   * shares already delegated for this task are reused, never delegated twice. R's capacity is checked for every
   * missing resource before anything is delegated. Returns ready:false while a delegate result is still unknown,
   * and ready:false + waitingCapacity when R cannot cover a gap (recorded as WAITING_CAPACITY).
   */
  /**
   * A = R: R cannot delegate to itself, so A's own pools must already cover the tx under the task's bandwidth mode.
   * Short → WAITING_CAPACITY-style answer (nothing signed or sent).
   */
  async function checkSelfResources(task, { energyNeedPoints, bandwidthNeedPoints, phase }) {
    const needs = { phase, energyNeedPoints, bandwidthNeedPoints };
    const check = resourceGaps({
      ownerResource: await getOwnerResourcePriced(task.ownerHex41), energyNeedPoints, bandwidthNeedPoints,
      bandwidthMode: task.bandwidthMode ?? BANDWIDTH_MODES.STAKED_POOL_ONLY,
    });
    const ready = check.energyReady && check.bandwidthReady;
    const resourceCheck = { ...checkRecord(check, needs), self: true, waitingCapacity: !ready };
    store.updateTask(task.sponsorId, { resourceCheck });
    refreshTask(task.sponsorId);
    if (ready) return { ready: true, sponsored: false, self: true, resourceCheck };
    const bw = check.bandwidthMode === BANDWIDTH_MODES.STAKED_POOL_ONLY
      ? `质押／委托带宽 ${resourceCheck.stakedBandwidthAvailable}/${bandwidthNeedPoints}（免费带宽不计入）`
      : `免费带宽 ${resourceCheck.freeBandwidthAvailable} / 质押带宽 ${resourceCheck.stakedBandwidthAvailable}，需 ${bandwidthNeedPoints}`;
    return {
      ready: false,
      waitingCapacity: true,
      self: true,
      message: `A 与服务方 R 是同一地址，不能给自己委托资源；A 自身资源不足：能量 ${resourceCheck.energyAvailable}/${energyNeedPoints}，${bw}。`
        + '请给该地址增加对应质押或等待用量恢复后再点同一按钮；未签名、未广播。',
    };
  }

  async function ensureResources(task, { energyNeedPoints, bandwidthNeedPoints, phase }) {
    if (!task.sponsored) {
      if (task.details?.selfSponsored === true) return checkSelfResources(task, { energyNeedPoints, bandwidthNeedPoints, phase });
      return { ready: true, sponsored: false };
    }
    if (!signer) throw Error('resource sponsorship needs R’s key (start with --enable-broadcast)');
    const sponsorId = task.sponsorId;

    const accountGate = await ensureOwnerAccount(task);
    if (!accountGate.ready) return accountGate;

    for (const op of unresolvedProviderOperations(store.listOperations(sponsorId))) {
      await resolveOperation(op.operationId, { allowRebroadcast: true });
    }
    let pending = unresolvedProviderOperations(store.listOperations(sponsorId));
    if (pending.length) {
      refreshTask(sponsorId);
      return { ready: false, pending: pending.map((o) => ({ kind: o.kind, resource: o.resource, txID: o.txID })) };
    }

    const needs = { phase, energyNeedPoints, bandwidthNeedPoints };
    const gapsNow = async () => resourceGaps({
      ownerResource: await getOwnerResourcePriced(task.ownerHex41), energyNeedPoints, bandwidthNeedPoints, bandwidthMode: task.bandwidthMode,
    });
    let check = await gapsNow();
    // BANDWIDTH first: every R transaction (including an ENERGY delegate) consumes R's staked bandwidth and
    // lowers R's delegatable BANDWIDTH, while ENERGY capacity is unaffected by R's bandwidth usage.
    const jobs = [
      [RESOURCE_BANDWIDTH, check.bandwidthGapPoints, check.pools.totalNetLimit, check.pools.totalNetWeight, DELEGATE_TYPE.BANDWIDTH, maxBandwidthSponsorSun],
      [RESOURCE_ENERGY, check.energyGapPoints, check.pools.totalEnergyLimit, check.pools.totalEnergyWeight, DELEGATE_TYPE.ENERGY, maxEnergySponsorSun],
    ].filter(([, gapPoints]) => gapPoints > 0n).map(([resource, gapPoints, totalLimit, totalWeight, type, cap]) => {
      let sun;
      try {
        sun = ceilToWholeTrxSun(stakeSunForResourcePoints(gapPoints, totalLimit, totalWeight));
      } catch (e) {
        throw Error(`无法按网络权重折算 ${resource} 质押份额：${e?.message ?? e}（A 的资源响应可能为空，已尝试用 R 的 Total* 补齐）`);
      }
      if (sun < MIN_DELEGATE_SUN) sun = MIN_DELEGATE_SUN;
      if (cap != null && sun > cap) throw Error(`required ${resource} delegate ${sun} sun exceeds sponsor cap ${cap}`);
      return { resource, gapPoints, type, sun };
    });

    // Advisory pre-check over every gap so R never delegates one resource and then stalls on the other;
    // the reservation below stays the authoritative, locked check.
    for (const job of jobs) {
      const unconfirmed = store.unconfirmedReservedSun(provider.hex41, job.resource);
      const available = (await getCanDelegateMax(job.type)) - unconfirmed;
      if (job.sun > available) {
        return waitForCapacity(sponsorId, check, {
          resource: job.resource,
          availableSun: (available > 0n ? available : 0n).toString(),
          unconfirmedSun: unconfirmed.toString(),
          needSun: job.sun.toString(),
          gapPoints: job.gapPoints.toString(),
        }, needs, []);
      }
    }

    const delegated = [];
    for (const { resource, gapPoints, type, sun } of jobs) {
      const op = await withAllocationLock(resource, async (lock) => {
        const capacity = await getCanDelegateMax(type);
        const res = store.reserve({
          lockKey: lock.key, lockOwner: lock.owner, sponsorId, providerHex41: provider.hex41, ownerHex41: task.ownerHex41,
          resource, phase, sun, chainCapacitySun: capacity,
        });
        if (res.kind === 'LOCK_LOST') throw Error('allocation lock lease expired before the reservation');
        if (res.kind === 'INSUFFICIENT') {
          return {
            shortfall: {
              resource, availableSun: res.availableSun, unconfirmedSun: res.unconfirmedSun, needSun: sun.toString(), gapPoints: gapPoints.toString(),
            },
          };
        }
        const reservation = res.reservation;
        store.updateTask(sponsorId, { resourceState: 'RESERVED' });
        let unsigned;
        try {
          unsigned = await signer.transactionBuilder.delegateResource(safeSunNumber(sun, resource), task.ownerBase58, resource, provider.base58, false);
        } catch (e) {
          store.transitionReservation(reservation.reservationId, ['RESERVED'], 'RELEASED');
          throw e;
        }
        if (!store.holdsLock(lock.key, lock.owner)) {
          store.transitionReservation(reservation.reservationId, ['RESERVED'], 'RELEASED');
          throw Error('allocation lock lease expired before the delegate was sent');
        }
        return sendProviderOperation({
          insert: (row) => store.insertDelegateOperation(row),
          unsigned,
          sponsorId,
          reservationId: reservation.reservationId,
          kind: 'DELEGATE',
          resource,
          expected: {
            providerHex41: provider.hex41, receiverHex41: task.ownerHex41, resource, balanceSun: sun.toString(), lock: false,
            gapPoints: gapPoints.toString(), phase,
          },
        });
      });
      if (op.shortfall) return waitForCapacity(sponsorId, check, op.shortfall, needs, delegated);
      delegated.push({ resource, sun: sun.toString(), txID: op.txID, chainState: op.chainState, broadcastState: op.broadcastState });
      if (op.chainState !== 'SUCCESS') {
        pending = unresolvedProviderOperations([op]);
        refreshTask(sponsorId);
        if (pending.length) return { ready: false, pending: pending.map((o) => ({ kind: o.kind, resource: o.resource, txID: o.txID })), delegated };
        throw Error(`${resource} 委托未成功（${op.broadcastState}/${op.chainState}）txID ${op.txID}${op.error ? `：${op.error}` : ''}`);
      }
      if (op.evidence?.ok !== true) throw Error(`${resource} 委托链上证据不符：${op.evidence?.mismatch}`);
    }
    if (delegated.length) check = await gapsNow();
    const resourceCheck = checkRecord(check, needs);
    store.updateTask(sponsorId, { resourceCheck });
    refreshTask(sponsorId);
    if (!check.energyReady || !check.bandwidthReady) {
      const bw = check.bandwidthMode === BANDWIDTH_MODES.STAKED_POOL_ONLY
        ? `staked/delegated ${resourceCheck.stakedBandwidthAvailable} vs ${bandwidthNeedPoints}（免费带宽不计入）`
        : `free ${resourceCheck.freeBandwidthAvailable} / staked ${resourceCheck.stakedBandwidthAvailable} vs ${bandwidthNeedPoints}`;
      throw Error(`委托后回读 A 的资源仍不足（energy ${resourceCheck.energyAvailable}/${energyNeedPoints}，${bw}）；未请求签名、未广播`);
    }
    return { ready: true, sponsored: true, resourceCheck, delegated };
  }

  // ------------------------------------------------------------------ A's wallet-signed operations

  /** Records an unsigned tx for A's wallet (PREPARED) and points the task at it (WAITING_SIGNATURE). */
  function saveOwnerOperation(task, { kind, step, expected, tx }) {
    if (!OWNER_OPERATION_KINDS.includes(kind)) throw Error(`${kind} is not a wallet-signed operation`);
    const op = store.insertOperation({
      sponsorId: task.sponsorId,
      kind,
      expected: { step, ...expected },
      unsignedTx: tx,
      txID: tx.txID,
      expirationMs: Number(tx.raw_data?.expiration ?? 0) || null,
      broadcastState: 'PREPARED',
    });
    store.updateTask(task.sponsorId, { approvalState: 'WAITING_SIGNATURE', currentStep: step, currentOperationId: op.operationId, error: null },
      { fromApproval: ['PREPARING', 'STEP_DONE', 'EXPIRED', 'WAITING_SIGNATURE'] });
    return op;
  }

  function saveApproveOperation(task, { step, amount, data, tx, needs }) {
    return saveOwnerOperation(task, {
      kind: 'APPROVE',
      step,
      expected: { amount: BigInt(amount).toString(), data, ownerHex41: task.ownerHex41, tokenHex41: task.tokenHex41, spenderHex41: task.accountHex41, ...needs },
      tx,
    });
  }

  /** `within(op)` runs in the same transaction as the store of the signed copy; if it throws, nothing is stored. */
  function recordSignedOwnerOperation(operationId, signed, { within = null } = {}) {
    const op = store.getOperation(operationId);
    if (op.broadcastState === 'SIGNED' && op.signedTx?.txID === signed.txID && JSON.stringify(op.signedTx.signature) === JSON.stringify(signed.signature)) return op;
    const write = () => {
      if (!store.updateOperation(operationId, { signedTx: signed, broadcastState: 'SIGNED' }, { fromBroadcast: ['PREPARED'] })) {
        throw Error(`${op.kind.toLowerCase()} operation ${operationId} is ${op.broadcastState}; it cannot take a new signature`);
      }
      within?.(op);
    };
    if (within) store.tx(write);
    else write();
    return store.getOperation(operationId);
  }

  /** Unsent wallet tx past its expiration: mark EXPIRED, keep the task's delegation for the rebuilt tx. */
  function expireOwnerOperation(operationId, reason) {
    const op = store.getOperation(operationId);
    if (!op || !['PREPARED', 'SIGNED'].includes(op.broadcastState)) return op;
    store.updateOperation(operationId, { broadcastState: 'EXPIRED', error: reason }, { fromBroadcast: ['PREPARED', 'SIGNED'] });
    store.updateTask(op.sponsorId, { approvalState: 'EXPIRED', currentOperationId: null, error: reason }, { fromApproval: ['WAITING_SIGNATURE', 'PREPARING'] });
    refreshTask(op.sponsorId);
    return store.getOperation(operationId);
  }

  /** Broadcasts a recorded signed wallet tx exactly once (BROADCASTING + A's pool snapshot stored first) and resolves it. */
  async function broadcastOwnerOperation(operationId) {
    const op = store.getOperation(operationId);
    const label = String(op?.kind ?? 'owner').toLowerCase();
    if (op?.broadcastState !== 'SIGNED') throw Error(`${label} operation ${operationId} is ${op?.broadcastState}, not SIGNED`);
    const task = store.getTask(op.sponsorId);
    const resourceBefore = task ? await ownerSnapshot(task.ownerHex41) : null;
    if (!store.updateOperation(operationId, { broadcastState: 'BROADCASTING', resourceBefore }, { fromBroadcast: ['SIGNED'] })) {
      throw Error(`${label} operation ${operationId} is ${op.broadcastState}, not SIGNED`);
    }
    store.updateTask(op.sponsorId, { approvalState: 'PENDING' }, { fromApproval: ['WAITING_SIGNATURE'] });
    log({ event: 'sponsor-broadcast', operationId, kind: op.kind, txID: op.txID });
    const c = classifyTronBroadcast(await chain.broadcastOnce(op.signedTx));
    store.updateOperation(operationId, { broadcastState: c.state, error: c.message }, { fromBroadcast: ['BROADCASTING'] });
    if (c.state === 'REJECTED') {
      applyEffects(store.getOperation(operationId));
      return store.getOperation(operationId);
    }
    if (c.state === 'UNKNOWN') store.updateTask(op.sponsorId, { approvalState: 'UNKNOWN' }, { fromApproval: ['PENDING'] });
    await waitChainFinal(op.txID);
    const out = await resolveOperation(operationId);
    if (out && SENT.includes(out.broadcastState) && !['SUCCESS', 'FAILED'].includes(out.chainState)) {
      store.updateTask(op.sponsorId, { approvalState: 'UNKNOWN' }, { fromApproval: ['PENDING'] });
    }
    return store.getOperation(operationId);
  }

  // ------------------------------------------------------------------ reclaim, cancel, settle

  /**
   * Undelegates exactly what this task delegated (per resource), once approval is final. R → A tasks run one at a
   * time (open_slot), so no other task's resources can be swept. The R → A aggregate on chain caps the amount.
   */
  async function reclaimTask(sponsorId, { wait = true } = {}) {
    let task = refreshTask(sponsorId);
    if (!task) return { reclaimed: false, reason: 'unknown sponsorId' };
    if (!task.sponsored) return { reclaimed: true, nothing: true };
    if (!APPROVAL_FINAL.includes(task.approvalState)) return { reclaimed: false, reason: `approval is ${task.approvalState}` };
    if (!signer) return { reclaimed: false, reason: 'no signing key for R' };
    for (const op of unresolvedProviderOperations(store.listOperations(sponsorId))) {
      await resolveOperation(op.operationId, { allowRebroadcast: true });
    }
    if (unresolvedProviderOperations(store.listOperations(sponsorId)).length) {
      return { reclaimed: false, reason: 'a delegate/undelegate result is still unknown', resourceState: refreshTask(sponsorId).resourceState };
    }
    const sent = [];
    for (const resource of [RESOURCE_ENERGY, RESOURCE_BANDWIDTH]) {
      const rows = store.listReservations(sponsorId).filter((r) => r.resource === resource && r.state === 'DELEGATED'
        && asBig(r.delegatedSun) > asBig(r.reclaimedSun));
      if (!rows.length) continue;
      const outstanding = rows.reduce((s, r) => s + asBig(r.delegatedSun) - asBig(r.reclaimedSun), 0n);
      const onChain = delegatedBalanceOf(await chain.http('wallet/getdelegatedresourcev2', {
        fromAddress: provider.hex41, toAddress: task.ownerHex41, visible: false,
      }), resource);
      const amount = outstanding <= onChain ? outstanding : onChain;
      const ids = rows.map((r) => r.reservationId);
      if (amount <= 0n) {
        for (const id of ids) {
          const r = store.getReservation(id);
          store.transitionReservation(id, ['DELEGATED'], 'RECLAIMED', { reclaimedSun: r.delegatedSun });
        }
        store.updateTask(sponsorId, { error: `chain shows no R → A ${resource} delegation left; nothing undelegated` });
        continue;
      }
      const unsigned = await signer.transactionBuilder.undelegateResource(safeSunNumber(amount, resource), task.ownerBase58, resource, provider.base58);
      const op = await sendProviderOperation({
        insert: (row) => store.insertUndelegateOperation(row, ids),
        unsigned,
        wait,
        sponsorId,
        kind: 'UNDELEGATE',
        resource,
        expected: {
          providerHex41: provider.hex41, receiverHex41: task.ownerHex41, resource, balanceSun: amount.toString(), reservationIds: ids,
          outstandingSun: outstanding.toString(), chainAggregateSun: onChain.toString(),
        },
      });
      sent.push({ resource, sun: amount.toString(), txID: op.txID, broadcastState: op.broadcastState, chainState: op.chainState });
    }
    task = refreshTask(sponsorId);
    settleTask(sponsorId);
    return { reclaimed: task.resourceState === 'RECLAIMED', resourceState: task.resourceState, sent };
  }

  /** A declined, closed the page, or let the approve expire: no approve is in flight → CANCELLED, then reclaim. */
  async function cancelTask(sponsorId, reason = 'cancelled by owner') {
    const task = store.getTask(sponsorId);
    if (!task) throw Error('unknown sponsorId');
    if (APPROVAL_FINAL.includes(task.approvalState)) return reclaimTask(sponsorId);
    const ops = store.listOperations(sponsorId).filter((o) => OWNER_OPERATION_KINDS.includes(o.kind));
    if (ops.some((o) => SENT.includes(o.broadcastState) && !['SUCCESS', 'FAILED'].includes(o.chainState))) {
      throw Error('钱包签名的交易已广播，结果确认前不能取消；请先按 txID 查询交易状态');
    }
    for (const o of ops) {
      if (['PREPARED', 'SIGNED'].includes(o.broadcastState)) store.updateOperation(o.operationId, { broadcastState: 'CANCELLED', error: reason }, { fromBroadcast: ['PREPARED', 'SIGNED'] });
    }
    store.updateTask(sponsorId, { approvalState: 'CANCELLED', currentOperationId: null, error: reason },
      { fromApproval: ['PREPARING', 'WAITING_SIGNATURE', 'EXPIRED', 'STEP_DONE'] });
    refreshTask(sponsorId);
    return reclaimTask(sponsorId);
  }

  /** Writes the fee ledger once, after approval is final and the task holds no delegated share any more. */
  function settleTask(sponsorId) {
    const task = refreshTask(sponsorId);
    if (!task || task.settledAt) return task?.settlement ?? null;
    if (!APPROVAL_FINAL.includes(task.approvalState) || !['RECLAIMED', 'NONE'].includes(task.resourceState)) return null;
    const settlement = buildSettlement({ task, operations: store.listOperations(sponsorId), reservations: store.listReservations(sponsorId) });
    store.settleTask(sponsorId, settlement);
    return store.getTask(sponsorId).settlement;
  }

  /** Status for the page / API: two separate states plus resource check, transactions and (provisional) ledger. */
  function taskView(sponsorId) {
    const task = store.getTask(sponsorId);
    if (!task) return null;
    const operations = store.listOperations(sponsorId);
    const reservations = store.listReservations(sponsorId);
    return {
      sponsorId: task.sponsorId,
      requestId: task.requestId,
      mode: task.mode,
      stage: pageStage(task, operations),
      approvalState: task.approvalState,
      resourceState: task.resourceState,
      resourcesSufficient: resourcesSufficient(task),
      bandwidthMode: task.bandwidthMode,
      // When recovery will cancel this task if nothing happens; null while an approve is in flight or once final.
      holdExpiresAt: task.open && APPROVAL_ABANDONABLE.includes(task.approvalState)
        ? new Date(Date.parse(task.updatedAt) + holdMs).toISOString()
        : null,
      reclaiming: task.approvalState === 'SUCCESS' && !['RECLAIMED', 'NONE'].includes(task.resourceState),
      sponsored: task.sponsored,
      provider: provider.base58,
      owner: task.ownerBase58,
      ...(task.details ? { details: task.details } : {}),
      currentStep: task.currentStep,
      currentOperationId: task.currentOperationId,
      open: task.open,
      resourceStatus: task.resourceCheck
        ? { energyReady: task.resourceCheck.energyReady, bandwidthReady: task.resourceCheck.bandwidthReady, ...task.resourceCheck }
        : null,
      reservations: reservations.map((r) => ({
        resource: r.resource, phase: r.phase, state: r.state, reservedSun: r.reservedSun, delegatedSun: r.delegatedSun, reclaimedSun: r.reclaimedSun,
      })),
      operations: operations.map((o) => ({
        operationId: o.operationId, kind: o.kind, resource: o.resource, step: o.expected?.step ?? null, txID: o.txID,
        broadcastState: o.broadcastState, chainState: o.chainState, fees: o.fees, evidence: o.evidence, error: o.error,
        ...(o.kind === 'FUND_TRX' ? { amountSun: o.expected?.amountSun ?? null } : {}),
        ...(OWNER_OPERATION_KINDS.includes(o.kind) ? { resourceBefore: o.resourceBefore, resourceAfter: o.resourceAfter } : {}),
      })),
      settlement: task.settlement ?? buildSettlement({ task, operations, reservations }),
      settled: !!task.settledAt,
      error: task.error,
    };
  }

  return {
    enabled,
    provider,
    estimateApproveNeeds,
    estimateApproveEnergy,
    bandwidthPointsForTx,
    getAccountResource,
    getCanDelegateMax,
    ensureOwnerAccount,
    ensureOwnerTrx,
    ensureResources,
    saveOwnerOperation,
    saveApproveOperation,
    recordSignedOwnerOperation,
    recordSignedApprove: recordSignedOwnerOperation,
    expireOwnerOperation,
    expireApprove: expireOwnerOperation,
    broadcastOwnerOperation,
    broadcastApprove: broadcastOwnerOperation,
    resolveOperation,
    waitChainFinal,
    reclaimTask,
    cancelTask,
    settleTask,
    refreshTask,
    taskView,
  };
}
