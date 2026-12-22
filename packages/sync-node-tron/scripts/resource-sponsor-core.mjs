// Pure helpers for Stake 2.0 resource sponsorship of A's first USDT.approve(S, …).
// Units: Energy/Bandwidth are resource *points*; getcandelegatedmaxsize / delegateResource `balance`
// are stake *shares* in SUN (not energy points). Callers pass numbers/bigints; no network I/O.

export const MIN_DELEGATE_SUN = 1_000_000n; // 1 TRX
export const RESOURCE_ENERGY = 'ENERGY';
export const RESOURCE_BANDWIDTH = 'BANDWIDTH';
export const DELEGATE_TYPE = Object.freeze({ BANDWIDTH: 0, ENERGY: 1 });

/**
 * Which bandwidth pool may count as "A has enough" for the sponsored approve.
 * STAKED_POOL_ONLY: only A's staked/delegated pool (NetLimit − NetUsed); free bandwidth never makes A ready, R tops
 * the staked pool up instead. The chain charges staked bandwidth before free bandwidth, so a covered staked pool
 * leaves free bandwidth untouched. It cannot tell A's own stake from R's delegation — both are one pool.
 * FREE_OR_STAKED: legacy rule (either pool alone covering the tx is enough); tasks created before the mode existed.
 */
export const BANDWIDTH_MODES = Object.freeze({ STAKED_POOL_ONLY: 'STAKED_POOL_ONLY', FREE_OR_STAKED: 'FREE_OR_STAKED' });

/** Exact mode string or null (never coerced). */
export function normalizeBandwidthMode(mode) {
  return typeof mode === 'string' && Object.values(BANDWIDTH_MODES).includes(mode) ? mode : null;
}

/** A's approve, per task. EXPIRED is not final (A may re-sign); STEP_DONE = zero step confirmed, max still to do. */
export const APPROVAL_STATES = Object.freeze([
  'PREPARING', 'WAITING_SIGNATURE', 'PENDING', 'STEP_DONE', 'SUCCESS', 'FAILED', 'UNKNOWN', 'EXPIRED', 'CANCELLED',
]);
export const APPROVAL_FINAL = Object.freeze(['SUCCESS', 'FAILED', 'CANCELLED']);
/** Business types of a task: A's approve to S (grant/revoke), the native-permission route, or A's own wallet transfer. */
export const TASK_MODES = Object.freeze(['grant', 'revoke', 'NATIVE_PERMISSION_SETUP', 'NATIVE_USDT_TRANSFER', 'WALLET_USDT_TRANSFER', 'SERVER_OWNER_USDT_TRANSFER']);
/** Transactions R signs (ledgered before broadcast; an unknown outcome is resolved by txID). */
export const PROVIDER_OPERATION_KINDS = Object.freeze(['ACTIVATE_ACCOUNT', 'FUND_TRX', 'DELEGATE', 'UNDELEGATE']);
/**
 * Transactions signed in A's wallet (by A's owner, or by K under A's business permission); R never adds a signature.
 * WALLET_TRANSFER: A's own key under the owner permission. SERVER_TRANSFER: the same, signed by the local service.
 */
export const OWNER_OPERATION_KINDS = Object.freeze(['APPROVE', 'PERMISSION_UPDATE', 'NATIVE_TRANSFER', 'WALLET_TRANSFER', 'SERVER_TRANSFER']);
export const OPERATION_KINDS = Object.freeze(['FREEZE', ...PROVIDER_OPERATION_KINDS, ...OWNER_OPERATION_KINDS]);
export const NATIVE_TASK_MODES = Object.freeze(['NATIVE_PERMISSION_SETUP', 'NATIVE_USDT_TRANSFER', 'WALLET_USDT_TRANSFER', 'SERVER_OWNER_USDT_TRANSFER']);
/** No approve in flight: recovery cancels (and reclaims) such a task once it sits idle beyond the hold window. */
export const APPROVAL_ABANDONABLE = Object.freeze(['EXPIRED', 'PREPARING', 'STEP_DONE']);
export const DEFAULT_SPONSOR_HOLD_MS = 30 * 60 * 1000;
/**
 * R → A shares for the task; NONE = sponsorship off for this task. CHECKING = A's resources not yet confirmed
 * sufficient; WAITING_CAPACITY = A is short and R cannot delegate enough; READY only after a sufficient check.
 */
export const RESOURCE_STATES = Object.freeze([
  'NONE', 'CHECKING', 'WAITING_CAPACITY', 'RESERVED', 'DELEGATING', 'READY', 'RECLAIM_PENDING', 'RECLAIMING', 'RECLAIMED',
]);
/** Reservations not (yet) confirmed on chain: still deducted from R's chain capacity. */
export const RESERVATION_UNCONFIRMED = Object.freeze(['RESERVED', 'DELEGATING']);

const asBig = (v) => BigInt(v ?? 0);

/** Normalize wallet/getaccountresource into available pools. Missing fields mean 0 (no stake / no free). */
export function parseAccountResource(res) {
  const energyLimit = asBig(res?.EnergyLimit);
  const energyUsed = asBig(res?.EnergyUsed);
  const netLimit = asBig(res?.NetLimit);
  const netUsed = asBig(res?.NetUsed);
  const freeNetLimit = asBig(res?.freeNetLimit);
  const freeNetUsed = asBig(res?.freeNetUsed);
  return {
    energyAvailable: energyLimit > energyUsed ? energyLimit - energyUsed : 0n,
    energyLimit,
    energyUsed,
    stakedBandwidthAvailable: netLimit > netUsed ? netLimit - netUsed : 0n,
    freeBandwidthAvailable: freeNetLimit > freeNetUsed ? freeNetLimit - freeNetUsed : 0n,
    totalEnergyLimit: asBig(res?.TotalEnergyLimit),
    totalEnergyWeight: asBig(res?.TotalEnergyWeight),
    totalNetLimit: asBig(res?.TotalNetLimit),
    totalNetWeight: asBig(res?.TotalNetWeight),
  };
}

/** Resource points after applying a margin in basis points (e.g. 2000 = +20%), rounded up. */
export function pointsWithMargin(estimatePoints, marginBps) {
  const base = asBig(estimatePoints);
  const bps = BigInt(marginBps);
  if (base < 0n || bps < 0n) throw Error('resource estimate / margin must be non-negative');
  return (base * (10_000n + bps) + 9_999n) / 10_000n;
}

export const energyRequiredWithMargin = pointsWithMargin;

const HEX41_RE = /^41[0-9a-f]{40}$/;
const lowerHex = (v) => String(v ?? '').toLowerCase().replace(/^0x/, '');

/**
 * wallet/getcontract → the contract's energy-sharing terms, or null when the reply is not that contract or a term is
 * malformed. Protobuf JSON omits zero values: a missing consume_user_resource_percent / origin_energy_limit is 0.
 */
export function contractEnergyTerms(reply, contractHex41) {
  if (!reply || typeof reply !== 'object' || lowerHex(reply.contract_address) !== lowerHex(contractHex41)) return null;
  const originHex41 = lowerHex(reply.origin_address);
  if (!HEX41_RE.test(originHex41)) return null;
  const userPercent = reply.consume_user_resource_percent ?? 0;
  const limit = reply.origin_energy_limit ?? 0;
  if (!Number.isInteger(userPercent) || userPercent < 0 || userPercent > 100) return null;
  if (!Number.isSafeInteger(limit) || limit < 0) return null;
  return { originHex41, userPercent, originEnergyLimit: BigInt(limit) };
}

/** Energy the origin can still spend now (wallet/getaccountresource, zero fields omitted), or null for an error reply. */
export function originEnergyAvailable(reply) {
  if (!reply || typeof reply !== 'object' || reply.Error !== undefined || reply.error !== undefined) return null;
  const limit = asBig(reply.EnergyLimit);
  const used = asBig(reply.EnergyUsed);
  return limit > used ? limit - used : 0n;
}

/**
 * The caller's share of a contract call's energy as java-tron bills it: the origin pays
 * floor(total × (100 − consume_user_resource_percent) / 100), capped by origin_energy_limit and by the origin's energy
 * left when the call runs; the caller pays the rest. Other callers draw on the same origin energy before this call
 * executes, so only originAvailable / (1 + originMarginBps) counts. Unknown terms or origin energy → the caller pays all.
 */
export function callerEnergyShare({ totalPoints, callerHex41, terms, originAvailablePoints, originMarginBps }) {
  const total = asBig(totalPoints);
  const all = (reason, conservative) => ({ callerPoints: total, originPoints: 0n, conservative, reason });
  if (!terms) return all('contract energy terms unknown', true);
  if (terms.originHex41 === lowerHex(callerHex41)) return all('caller is the contract origin', false);
  if (originAvailablePoints === null || originAvailablePoints === undefined) return all('origin energy unknown', true);
  const share = (total * BigInt(100 - terms.userPercent)) / 100n;
  const usable = (asBig(originAvailablePoints) * 10_000n) / (10_000n + BigInt(originMarginBps));
  let origin = share;
  if (usable < origin) origin = usable;
  if (terms.originEnergyLimit < origin) origin = terms.originEnergyLimit;
  return { callerPoints: total - origin, originPoints: origin, conservative: false, reason: null };
}

export function energyGap(availablePoints, requiredPoints) {
  const need = asBig(requiredPoints);
  const have = asBig(availablePoints);
  return need > have ? need - have : 0n;
}

/**
 * Bandwidth rule (official): one pool must fully cover the tx — free OR staked/delegated.
 * They must not be added together. Returns how many staked/delegated bandwidth *points* to add
 * so the staked pool alone covers `requiredPoints` (0 when either pool already covers).
 */
export function bandwidthTopUpPoints({ freeAvailable, stakedAvailable }, requiredPoints) {
  const need = asBig(requiredPoints);
  const free = asBig(freeAvailable);
  const staked = asBig(stakedAvailable);
  if (need <= 0n) return 0n;
  if (free >= need || staked >= need) return 0n;
  return need - staked;
}

/** STAKED_POOL_ONLY: points to add so the staked/delegated pool alone covers the tx; free bandwidth is ignored. */
export function stakedPoolTopUpPoints(stakedAvailable, requiredPoints) {
  const need = asBig(requiredPoints);
  const staked = asBig(stakedAvailable);
  return need > staked ? need - staked : 0n;
}

const SUN_PER_TRX = 1_000_000n;

/**
 * Convert resource points → stake share in SUN using network totals (ceil).
 * Total*Weight is denominated in whole TRX, so points ≈ (sun / 1e6) * limit / weight
 * ⇒ sun = ceil(points * weight * 1e6 / limit).
 */
export function stakeSunForResourcePoints(points, totalLimit, totalWeight) {
  const p = asBig(points);
  const limit = asBig(totalLimit);
  const weight = asBig(totalWeight);
  if (p <= 0n) return 0n;
  if (limit <= 0n || weight <= 0n) throw Error('network Total*Limit / Total*Weight missing; cannot price resources');
  return (p * weight * SUN_PER_TRX + limit - 1n) / limit;
}

/**
 * The chain floors an account's whole frozen+acquired balance to TRX before converting it to points, so a
 * delegation's fractional TRX buys nothing; round each delegated share up to whole TRX.
 */
export function ceilToWholeTrxSun(sun) {
  const s = asBig(sun);
  if (s <= 0n) return 0n;
  return ((s + SUN_PER_TRX - 1n) / SUN_PER_TRX) * SUN_PER_TRX;
}

/** Clamp a needed share to [MIN_DELEGATE_SUN, maxSun] and ensure R can cover it. */
export function clampDelegateSun(neededSun, { canDelegateMaxSun, maxSponsorSun = null } = {}) {
  let n = asBig(neededSun);
  if (n <= 0n) return 0n;
  if (n < MIN_DELEGATE_SUN) n = MIN_DELEGATE_SUN;
  if (maxSponsorSun != null) {
    const cap = asBig(maxSponsorSun);
    if (n > cap) throw Error(`required delegate ${n} sun exceeds sponsor cap ${cap}`);
  }
  const can = asBig(canDelegateMaxSun ?? 0);
  if (n > can) throw Error(`provider can delegate at most ${can} sun, need ${n}; stake more TRX for ENERGY/BANDWIDTH first`);
  return n;
}

/**
 * Build a sponsorship plan from A's resources, R's capacity and the estimated approve cost.
 * Returns which resources to delegate (sun shares) — empty when A already has enough.
 */
export function planResourceSponsorship({
  ownerResource,
  energyEstimatePoints,
  bandwidthEstimatePoints,
  energyMarginBps,
  canDelegateEnergySun,
  canDelegateBandwidthSun,
  maxEnergySponsorSun = null,
  maxBandwidthSponsorSun = null,
}) {
  const pools = parseAccountResource(ownerResource);
  const energyNeed = energyRequiredWithMargin(energyEstimatePoints, energyMarginBps);
  const energyGapPoints = energyGap(pools.energyAvailable, energyNeed);
  const bandwidthGapPoints = bandwidthTopUpPoints(
    { freeAvailable: pools.freeBandwidthAvailable, stakedAvailable: pools.stakedBandwidthAvailable },
    bandwidthEstimatePoints,
  );

  const energySun = energyGapPoints === 0n
    ? 0n
    : clampDelegateSun(
      stakeSunForResourcePoints(energyGapPoints, pools.totalEnergyLimit, pools.totalEnergyWeight),
      { canDelegateMaxSun: canDelegateEnergySun, maxSponsorSun: maxEnergySponsorSun },
    );
  const bandwidthSun = bandwidthGapPoints === 0n
    ? 0n
    : clampDelegateSun(
      stakeSunForResourcePoints(bandwidthGapPoints, pools.totalNetLimit, pools.totalNetWeight),
      { canDelegateMaxSun: canDelegateBandwidthSun, maxSponsorSun: maxBandwidthSponsorSun },
    );

  return {
    energyNeedPoints: energyNeed,
    energyGapPoints,
    bandwidthNeedPoints: asBig(bandwidthEstimatePoints),
    bandwidthGapPoints,
    energySun,
    bandwidthSun,
    ownerSnapshot: pools,
    needsDelegation: energySun > 0n || bandwidthSun > 0n,
  };
}

/** Each 65-byte signature is one protobuf field: tag + length byte + 65 bytes. */
const SIGNATURE_FIELD_BYTES = 67n;
/** java-tron adds MAX_RESULT_SIZE_IN_TX (64) to the ret-less transaction size when the VM is on. */
const MAX_RESULT_SIZE_IN_TX = 64n;

/**
 * Bandwidth points the chain charges: serialized transaction without `ret` (raw_data field + signature fields)
 * plus the 64-byte result allowance. `unsignedProtobufBytes` is the Transaction protobuf without signatures.
 */
export function estimateBandwidthPointsFromTxSize(unsignedProtobufBytes, signatureCount = 1) {
  return BigInt(unsignedProtobufBytes) + BigInt(signatureCount) * SIGNATURE_FIELD_BYTES + MAX_RESULT_SIZE_IN_TX;
}

export function canDelegateMaxFromResponse(res) {
  if (res == null || typeof res !== 'object') return 0n;
  if (res.Error) throw Error(String(res.Error));
  return asBig(res.max_size ?? 0);
}

/**
 * Network-wide Total*Limit / Total*Weight for pricing stake shares.
 * A's getaccountresource is often `{}` on a fresh Nile account (no freeNet / no totals); R (or any activated
 * account) still returns the network totals — never price from an empty owner response alone.
 */
export function withNetworkResourceTotals(ownerResource, networkResource) {
  const o = ownerResource && typeof ownerResource === 'object' ? ownerResource : {};
  const n = networkResource && typeof networkResource === 'object' ? networkResource : {};
  const pick = (key) => (o[key] != null && o[key] !== '' ? o[key] : n[key]);
  return {
    ...o,
    TotalEnergyLimit: pick('TotalEnergyLimit'),
    TotalEnergyWeight: pick('TotalEnergyWeight'),
    TotalNetLimit: pick('TotalNetLimit'),
    TotalNetWeight: pick('TotalNetWeight'),
  };
}

/**
 * Gaps only (no capacity clamp): energy may be partly covered; bandwidth needs one pool to cover the whole tx.
 * Under STAKED_POOL_ONLY that pool must be the staked/delegated one — free bandwidth never counts.
 */
export function resourceGaps({ ownerResource, energyNeedPoints, bandwidthNeedPoints, bandwidthMode }) {
  const mode = normalizeBandwidthMode(bandwidthMode);
  if (!mode) throw Error(`unknown bandwidthMode ${bandwidthMode}`);
  const pools = parseAccountResource(ownerResource);
  const need = asBig(bandwidthNeedPoints);
  const stakedOnly = mode === BANDWIDTH_MODES.STAKED_POOL_ONLY;
  return {
    pools,
    bandwidthMode: mode,
    energyGapPoints: energyGap(pools.energyAvailable, energyNeedPoints),
    bandwidthGapPoints: stakedOnly
      ? stakedPoolTopUpPoints(pools.stakedBandwidthAvailable, need)
      : bandwidthTopUpPoints({ freeAvailable: pools.freeBandwidthAvailable, stakedAvailable: pools.stakedBandwidthAvailable }, need),
    energyReady: pools.energyAvailable >= asBig(energyNeedPoints),
    bandwidthReady: stakedOnly
      ? pools.stakedBandwidthAvailable >= need
      : pools.freeBandwidthAvailable >= need || pools.stakedBandwidthAvailable >= need,
  };
}

/**
 * TRON broadcast reply → SUBMITTED | REJECTED | UNKNOWN. A transport error is UNKNOWN (the node may have it);
 * DUP_TRANSACTION_ERROR means the same txID is already known, so it is resolved by txID, never as "never sent".
 */
export function classifyTronBroadcast(sent) {
  if (sent?.result === true) return { state: 'SUBMITTED', message: null };
  if (sent?.result === false) {
    const code = String(sent.code ?? 'REFUSED');
    const message = `${code}: ${sent.message ?? ''}`.trim();
    if (code === 'DUP_TRANSACTION_ERROR') return { state: 'UNKNOWN', duplicate: true, message };
    return { state: 'REJECTED', code, message };
  }
  return { state: 'UNKNOWN', message: sent?.error ? `广播响应丢失：${sent.error}` : 'broadcast reply was empty' };
}

/** Whether the task's last resource check found A covered (null = not checked yet / not sponsored). */
export function resourcesSufficient({ sponsored, resourceCheck }) {
  if (!sponsored || !resourceCheck) return null;
  return resourceCheck.waitingCapacity !== true && resourceCheck.energyReady === true && resourceCheck.bandwidthReady === true;
}

/**
 * Task resource state from its reservations (BigInt strings), approval state and last resource check.
 * Outstanding = delegated − reclaimed on DELEGATED rows; RECLAIMING rows are in flight.
 */
export function deriveResourceState({ sponsored, approvalState, reservations, resourceCheck = null }) {
  if (!sponsored) return 'NONE';
  const rows = reservations ?? [];
  const final = APPROVAL_FINAL.includes(approvalState);
  if (rows.some((r) => r.state === 'RECLAIMING')) return 'RECLAIMING';
  if (rows.some((r) => r.state === 'DELEGATING')) return 'DELEGATING';
  if (rows.some((r) => r.state === 'RESERVED')) return 'RESERVED';
  const outstanding = rows.some((r) => r.state === 'DELEGATED' && asBig(r.delegatedSun) > asBig(r.reclaimedSun));
  if (final) return outstanding ? 'RECLAIM_PENDING' : 'RECLAIMED';
  if (resourceCheck?.waitingCapacity === true) return 'WAITING_CAPACITY';
  return resourcesSufficient({ sponsored, resourceCheck }) ? 'READY' : 'CHECKING';
}

/**
 * Whether wallet/getaccount shows an on-chain account record.
 * TRX balance 0 is still activated when `address` / create_time / asset fields exist; `{}` is not.
 */
export function isTronAccountPresent(account) {
  if (account == null || typeof account !== 'object') return false;
  if (Object.keys(account).length === 0) return false;
  return account.address != null
    || account.create_time != null
    || account.latest_opration_time != null
    || account.balance != null
    || Array.isArray(account.assetV2)
    || Array.isArray(account.asset);
}

/** Provider txs that must finish before another same-kind (or resource) op: activate / fund / delegate / undelegate. */
export function unresolvedProviderOperations(operations) {
  return (operations ?? []).filter((o) => PROVIDER_OPERATION_KINDS.includes(o.kind)
    && ['SIGNED', 'BROADCASTING', 'SUBMITTED', 'UNKNOWN'].includes(o.broadcastState)
    && !['SUCCESS', 'FAILED'].includes(o.chainState));
}

/** Receipt check for “A burned no TRX for energy/bandwidth” (other fee kinds still inspected by caller). */
export function resourceBurnProblem(receipt) {
  const energyFee = BigInt(receipt?.energy_fee ?? receipt?.energyFee ?? 0);
  const netFee = BigInt(receipt?.net_fee ?? receipt?.netFee ?? 0);
  if (energyFee > 0n) return `energy_fee ${energyFee} sun (A burned TRX for energy)`;
  if (netFee > 0n) return `net_fee ${netFee} sun (A burned TRX for bandwidth)`;
  return null;
}
