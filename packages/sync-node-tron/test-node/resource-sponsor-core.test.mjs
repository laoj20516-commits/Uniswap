import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BANDWIDTH_MODES,
  MIN_DELEGATE_SUN,
  bandwidthTopUpPoints,
  callerEnergyShare,
  canDelegateMaxFromResponse,
  contractEnergyTerms,
  originEnergyAvailable,
  ceilToWholeTrxSun,
  classifyTronBroadcast,
  clampDelegateSun,
  deriveResourceState,
  energyGap,
  energyRequiredWithMargin,
  estimateBandwidthPointsFromTxSize,
  parseAccountResource,
  planResourceSponsorship,
  resourceBurnProblem,
  resourceGaps,
  stakedPoolTopUpPoints,
  stakeSunForResourcePoints,
  isTronAccountPresent,
  unresolvedProviderOperations,
  withNetworkResourceTotals,
} from '../scripts/resource-sponsor-core.mjs';
import { bandwidthSourceFromSnapshots, resourceSnapshot } from '../scripts/resource-sponsor-evidence.mjs';

const USDT_HEX41 = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const ORIGIN_HEX41 = '4165fa68800fff5a10346d1a3aa1fb2ce92f2e2971';
const CALLER_HEX41 = '41ec6169fc3f3b66246eb695372928cbc9ea922cc1';
const NILE_USDT_CONTRACT = { origin_address: ORIGIN_HEX41, contract_address: USDT_HEX41, name: 'TetherToken', origin_energy_limit: 1_000_000_000 };

test('should read contract energy terms with protobuf-omitted zeros and reject a reply for another contract', () => {
  assert.deepEqual(contractEnergyTerms(NILE_USDT_CONTRACT, USDT_HEX41), { originHex41: ORIGIN_HEX41, userPercent: 0, originEnergyLimit: 1_000_000_000n });
  assert.deepEqual(contractEnergyTerms({ origin_address: ORIGIN_HEX41, contract_address: USDT_HEX41 }, USDT_HEX41), { originHex41: ORIGIN_HEX41, userPercent: 0, originEnergyLimit: 0n });
  assert.equal(contractEnergyTerms({ ...NILE_USDT_CONTRACT, consume_user_resource_percent: 40 }, USDT_HEX41).userPercent, 40);
  assert.equal(contractEnergyTerms({}, USDT_HEX41), null);
  assert.equal(contractEnergyTerms(null, USDT_HEX41), null);
  assert.equal(contractEnergyTerms({ ...NILE_USDT_CONTRACT, contract_address: ORIGIN_HEX41 }, USDT_HEX41), null);
  assert.equal(contractEnergyTerms({ ...NILE_USDT_CONTRACT, origin_address: 'Tnot-hex' }, USDT_HEX41), null);
  for (const bad of [101, -1, 1.5, '40']) assert.equal(contractEnergyTerms({ ...NILE_USDT_CONTRACT, consume_user_resource_percent: bad }, USDT_HEX41), null, String(bad));
  assert.equal(contractEnergyTerms({ ...NILE_USDT_CONTRACT, origin_energy_limit: -5 }, USDT_HEX41), null);
});

test('should read the origin energy left, treating omitted fields as 0 and error replies as unknown', () => {
  assert.equal(originEnergyAvailable({ EnergyLimit: 77_478_399, EnergyUsed: 74_066_232 }), 3_412_167n);
  assert.equal(originEnergyAvailable({ EnergyLimit: 100, EnergyUsed: 250 }), 0n);
  assert.equal(originEnergyAvailable({}), 0n);
  assert.equal(originEnergyAvailable({ Error: 'class org.tron.core.exception.BadItemException' }), null);
  assert.equal(originEnergyAvailable(null), null);
});

test('should bill the caller the energy the origin cannot cover, after the origin margin and caps', () => {
  const terms = contractEnergyTerms(NILE_USDT_CONTRACT, USDT_HEX41);
  const share = (patch) => callerEnergyShare({ totalPoints: 16_800n, callerHex41: CALLER_HEX41, terms, originAvailablePoints: 3_412_167n, originMarginBps: 10_000, ...patch });
  assert.deepEqual(share({}), { callerPoints: 0n, originPoints: 16_800n, conservative: false, reason: null });
  const pct40 = { ...terms, userPercent: 40 };
  assert.equal(share({ terms: pct40 }).callerPoints, 16_800n - 10_080n);
  assert.equal(share({ terms: { ...terms, userPercent: 33 } }).callerPoints, 16_800n - (16_800n * 67n) / 100n);
  assert.equal(share({ terms: { ...terms, originEnergyLimit: 5_000n } }).callerPoints, 11_800n);
  assert.equal(share({ originAvailablePoints: 20_000n }).callerPoints, 16_800n - 10_000n);
  assert.equal(share({ originAvailablePoints: 0n }).callerPoints, 16_800n);
  assert.equal(share({ terms: { ...terms, userPercent: 100 } }).callerPoints, 16_800n);
  assert.deepEqual(share({ callerHex41: ORIGIN_HEX41 }), { callerPoints: 16_800n, originPoints: 0n, conservative: false, reason: 'caller is the contract origin' });
  assert.equal(share({ terms: null }).conservative, true);
  assert.equal(share({ terms: null }).callerPoints, 16_800n);
  assert.equal(share({ originAvailablePoints: null }).callerPoints, 16_800n);
  assert.equal(share({ originAvailablePoints: undefined }).conservative, true);
});

test('should parse available energy and keep free vs staked bandwidth pools separate', () => {
  const p = parseAccountResource({
    EnergyLimit: 1000, EnergyUsed: 200,
    NetLimit: 500, NetUsed: 100,
    freeNetLimit: 600, freeNetUsed: 50,
    TotalEnergyLimit: 180_000_000_000, TotalEnergyWeight: 2_000_000_000,
    TotalNetLimit: 43_200_000_000, TotalNetWeight: 60_000_000_000,
  });
  assert.equal(p.energyAvailable, 800n);
  assert.equal(p.stakedBandwidthAvailable, 400n);
  assert.equal(p.freeBandwidthAvailable, 550n);
  assert.equal(parseAccountResource({}).energyAvailable, 0n);
});

test('should apply energy margin and report only the missing points', () => {
  assert.equal(energyRequiredWithMargin(10_000, 2000), 12_000n);
  assert.equal(energyRequiredWithMargin(1, 2000), 2n); // ceil
  assert.equal(energyGap(500n, 1200n), 700n);
  assert.equal(energyGap(2000n, 1200n), 0n);
});

test('should require a full staked-bandwidth cover when neither pool alone is enough', () => {
  assert.equal(bandwidthTopUpPoints({ freeAvailable: 600, stakedAvailable: 0 }, 250), 0n);
  assert.equal(bandwidthTopUpPoints({ freeAvailable: 100, stakedAvailable: 300 }, 250), 0n);
  // free 100 + staked 100 = 200 numerically, but pools cannot be combined → still need top-up to 250.
  assert.equal(bandwidthTopUpPoints({ freeAvailable: 100, stakedAvailable: 100 }, 250), 150n);
});

test('should convert points to stake SUN with ceil and enforce the 1 TRX minimum / R capacity', () => {
  // Weight is in TRX: 18452 energy ≈ 251.09 TRX of stake → ceil in SUN.
  const sun = stakeSunForResourcePoints(18_452n, 180_000_000_000n, 2_449_303_476n);
  assert.equal(sun, (18_452n * 2_449_303_476n * 1_000_000n + 180_000_000_000n - 1n) / 180_000_000_000n);
  assert.ok(sun > 251_000_000n && sun < 252_000_000n);
  // Tiny gaps still respect the 1 TRX minimum.
  assert.equal(clampDelegateSun(stakeSunForResourcePoints(10n, 180_000_000_000n, 2_449_303_476n), { canDelegateMaxSun: 10_000_000n }), MIN_DELEGATE_SUN);
  assert.throws(() => clampDelegateSun(2_000_000n, { canDelegateMaxSun: 1_000_000n }), /at most/);
  assert.throws(() => clampDelegateSun(5_000_000n, { canDelegateMaxSun: 10_000_000n, maxSponsorSun: 3_000_000n }), /cap/);
  assert.equal(canDelegateMaxFromResponse({}), 0n);
  assert.equal(canDelegateMaxFromResponse({ max_size: '5000000000' }), 5_000_000_000n);
});

test('should plan ENERGY-only sponsorship when free bandwidth already covers the tx', () => {
  const plan = planResourceSponsorship({
    ownerResource: {
      EnergyLimit: 0, EnergyUsed: 0,
      freeNetLimit: 600, freeNetUsed: 0,
      NetLimit: 0, NetUsed: 0,
      TotalEnergyLimit: 180_000_000_000, TotalEnergyWeight: 2_449_303_476,
      TotalNetLimit: 43_200_000_000, TotalNetWeight: 68_430_134_240,
    },
    energyEstimatePoints: 15_376,
    bandwidthEstimatePoints: 300,
    energyMarginBps: 2000,
    canDelegateEnergySun: 500_000_000n,
    canDelegateBandwidthSun: 500_000_000n,
  });
  assert.equal(plan.bandwidthSun, 0n);
  assert.ok(plan.energySun > 251_000_000n && plan.energySun < 252_000_000n);
  assert.equal(plan.needsDelegation, true);
});

test('should estimate bandwidth from protobuf size plus signature fields and the 64-byte result allowance', () => {
  // java-tron: ret-less bytes + 67 per signature field + MAX_RESULT_SIZE_IN_TX (64). 214+67+64 = 345.
  assert.equal(estimateBandwidthPointsFromTxSize(214, 1), 345n);
  assert.equal(resourceBurnProblem({ energy_fee: 0, net_fee: 0 }), null);
  assert.match(resourceBurnProblem({ energy_fee: 1000 }), /energy_fee/);
  assert.match(resourceBurnProblem({ net_fee: 5 }), /net_fee/);
});

test('should round delegated shares up to whole TRX so fractional sun does not buy points', () => {
  assert.equal(ceilToWholeTrxSun(0n), 0n);
  assert.equal(ceilToWholeTrxSun(1n), 1_000_000n);
  assert.equal(ceilToWholeTrxSun(1_000_000n), 1_000_000n);
  assert.equal(ceilToWholeTrxSun(1_000_001n), 2_000_000n);
});

test('should treat empty getaccount as inactive and TRX=0 with address as active', () => {
  assert.equal(isTronAccountPresent({}), false);
  assert.equal(isTronAccountPresent(null), false);
  assert.equal(isTronAccountPresent({ address: '41aa', balance: 0 }), true);
  assert.equal(isTronAccountPresent({ create_time: 1 }), true);
});

test('should fill network Total* from R when A getaccountresource is empty', () => {
  const merged = withNetworkResourceTotals({}, {
    TotalEnergyLimit: 180_000_000_000,
    TotalEnergyWeight: 2_449_303_476,
    TotalNetLimit: 43_200_000_000,
    TotalNetWeight: 68_430_134_240,
    freeNetLimit: 600,
  });
  assert.equal(merged.TotalEnergyLimit, 180_000_000_000);
  assert.equal(merged.TotalEnergyWeight, 2_449_303_476);
  // Owner availability stays empty — do not invent free bandwidth for A.
  assert.equal(parseAccountResource(merged).freeBandwidthAvailable, 0n);
  const priced = stakeSunForResourcePoints(18_452n, merged.TotalEnergyLimit, merged.TotalEnergyWeight);
  assert.ok(priced > 251_000_000n);
});

test('should report resource gaps from A live pools without clamping to R capacity', () => {
  const g = resourceGaps({
    ownerResource: {
      EnergyLimit: 100, EnergyUsed: 0, freeNetLimit: 50, freeNetUsed: 0, NetLimit: 0, NetUsed: 0,
    },
    energyNeedPoints: 200, bandwidthNeedPoints: 300, bandwidthMode: BANDWIDTH_MODES.FREE_OR_STAKED,
  });
  assert.equal(g.energyGapPoints, 100n);
  assert.equal(g.bandwidthGapPoints, 300n);
  assert.equal(g.energyReady, false);
  assert.equal(g.bandwidthReady, false);
});

test('should ignore free bandwidth under STAKED_POOL_ONLY even when free alone would cover the tx', () => {
  // Example: need 345, free 600, staked 0 → still not ready; R must top up ≥345 staked points.
  assert.equal(stakedPoolTopUpPoints(0, 345), 345n);
  assert.equal(stakedPoolTopUpPoints(100, 345), 245n);
  assert.equal(stakedPoolTopUpPoints(345, 345), 0n);
  const g = resourceGaps({
    ownerResource: {
      EnergyLimit: 50_000, EnergyUsed: 0, freeNetLimit: 600, freeNetUsed: 0, NetLimit: 0, NetUsed: 0,
    },
    energyNeedPoints: 18_452, bandwidthNeedPoints: 345, bandwidthMode: BANDWIDTH_MODES.STAKED_POOL_ONLY,
  });
  assert.equal(g.bandwidthMode, BANDWIDTH_MODES.STAKED_POOL_ONLY);
  assert.equal(g.bandwidthGapPoints, 345n);
  assert.equal(g.bandwidthReady, false);
  assert.equal(g.energyReady, true);
  // Same pools under FREE_OR_STAKED: free 600 covers 345 → ready, no top-up.
  const free = resourceGaps({
    ownerResource: {
      EnergyLimit: 50_000, EnergyUsed: 0, freeNetLimit: 600, freeNetUsed: 0, NetLimit: 0, NetUsed: 0,
    },
    energyNeedPoints: 18_452, bandwidthNeedPoints: 345, bandwidthMode: BANDWIDTH_MODES.FREE_OR_STAKED,
  });
  assert.equal(free.bandwidthGapPoints, 0n);
  assert.equal(free.bandwidthReady, true);
  assert.throws(() => resourceGaps({
    ownerResource: {}, energyNeedPoints: 1, bandwidthNeedPoints: 1, bandwidthMode: 'OTHER',
  }), /unknown bandwidthMode/);
});

test('should judge bandwidth source from before/after snapshots, not from net_fee alone', () => {
  const before = resourceSnapshot({ freeNetLimit: 600, freeNetUsed: 0, NetLimit: 400, NetUsed: 0, EnergyLimit: 1, EnergyUsed: 0 }, 't0');
  const afterStaked = resourceSnapshot({ freeNetLimit: 600, freeNetUsed: 0, NetLimit: 400, NetUsed: 345, EnergyLimit: 1, EnergyUsed: 0 }, 't1');
  const staked = bandwidthSourceFromSnapshots({ before, after: afterStaked, fees: { netUsage: '345', netFeeSun: '0' } });
  assert.equal(staked.verdict, 'STAKED_POOL');
  assert.equal(staked.freeBandwidthUnused, true);
  assert.equal(staked.netUsedDelta, '345');
  assert.equal(staked.freeNetUsedDelta, '0');

  const afterFree = resourceSnapshot({ freeNetLimit: 600, freeNetUsed: 345, NetLimit: 400, NetUsed: 0, EnergyLimit: 1, EnergyUsed: 0 }, 't1');
  const free = bandwidthSourceFromSnapshots({ before, after: afterFree, fees: { netUsage: '345', netFeeSun: '0' } });
  assert.equal(free.verdict, 'FREE_POOL_OBSERVED');
  assert.equal(free.freeBandwidthUnused, false);

  const burned = bandwidthSourceFromSnapshots({ before, after: afterStaked, fees: { netUsage: '0', netFeeSun: '1000' } });
  assert.equal(burned.verdict, 'BURNED_TRX');
  assert.equal(burned.freeBandwidthUnused, false);
  assert.equal(bandwidthSourceFromSnapshots({ before: null, after: afterStaked, fees: {} }).verdict, 'UNKNOWN');
  assert.equal(bandwidthSourceFromSnapshots({ before: null, after: afterStaked, fees: {} }).freeBandwidthUnused, null);
  const flat = bandwidthSourceFromSnapshots({
    before, after: before, fees: { netUsage: '345', netFeeSun: '0' },
  });
  assert.equal(flat.verdict, 'INCONCLUSIVE');
  assert.equal(flat.freeBandwidthUnused, null);
});

test('should classify TRON broadcast replies without treating DUP as rejected', () => {
  assert.equal(classifyTronBroadcast({ result: true }).state, 'SUBMITTED');
  assert.equal(classifyTronBroadcast({ result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'x' }).state, 'REJECTED');
  assert.equal(classifyTronBroadcast({ result: false, code: 'DUP_TRANSACTION_ERROR', message: 'dup' }).state, 'UNKNOWN');
  assert.equal(classifyTronBroadcast({ result: false, code: 'DUP_TRANSACTION_ERROR' }).duplicate, true);
  assert.equal(classifyTronBroadcast(null).state, 'UNKNOWN');
  assert.equal(classifyTronBroadcast({ error: 'timeout' }).state, 'UNKNOWN');
});

test('should derive resource state from reservations and keep reclaim separate from approval', () => {
  const sufficient = { energyReady: true, bandwidthReady: true };
  assert.equal(deriveResourceState({ sponsored: false, approvalState: 'SUCCESS', reservations: [] }), 'NONE');
  assert.equal(deriveResourceState({ sponsored: true, approvalState: 'PREPARING', reservations: [] }), 'CHECKING');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'PREPARING', reservations: [],
    resourceCheck: { energyReady: false, bandwidthReady: true, waitingCapacity: true },
  }), 'WAITING_CAPACITY');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'PREPARING', reservations: [],
    resourceCheck: { energyReady: false, bandwidthReady: true },
  }), 'CHECKING');
  assert.equal(deriveResourceState({ sponsored: true, approvalState: 'PREPARING', reservations: [], resourceCheck: sufficient }), 'READY');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'WAITING_SIGNATURE', resourceCheck: sufficient,
    reservations: [{ state: 'DELEGATED', delegatedSun: '100', reclaimedSun: '0' }],
  }), 'READY');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'CANCELLED', reservations: [],
    resourceCheck: { energyReady: false, bandwidthReady: true, waitingCapacity: true },
  }), 'RECLAIMED');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'SUCCESS',
    reservations: [{ state: 'DELEGATED', delegatedSun: '100', reclaimedSun: '0' }],
  }), 'RECLAIM_PENDING');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'SUCCESS',
    reservations: [{ state: 'RECLAIMING', delegatedSun: '100', reclaimedSun: '0' }],
  }), 'RECLAIMING');
  assert.equal(deriveResourceState({
    sponsored: true, approvalState: 'SUCCESS',
    reservations: [{ state: 'RECLAIMED', delegatedSun: '100', reclaimedSun: '100' }],
  }), 'RECLAIMED');
});

test('should list only unresolved provider ops so a second same-kind op is not opened', () => {
  const ops = [
    { kind: 'DELEGATE', broadcastState: 'SUBMITTED', chainState: 'PENDING' },
    { kind: 'APPROVE', broadcastState: 'SUBMITTED', chainState: 'PENDING' },
    { kind: 'UNDELEGATE', broadcastState: 'REJECTED', chainState: 'NONE' },
  ];
  assert.equal(unresolvedProviderOperations(ops).length, 1);
  assert.equal(unresolvedProviderOperations(ops)[0].kind, 'DELEGATE');
});
