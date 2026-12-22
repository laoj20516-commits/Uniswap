import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_DELEGATION_SUN,
  TX_BANDWIDTH_OVERHEAD,
  availableResources,
  normalizeAccountResources,
  planSponsorship,
  sunForResource,
  txBandwidth,
  withMargin,
} from '../scripts/resource-sponsorship-core.mjs';
import { assertOwnerResources } from '../scripts/resource-preflight.mjs';

// Roughly mainnet-shaped totals: 180e9 energy shared by 18e9 staked TRX gives 10 energy per TRX.
const totals = normalizeAccountResources({ TotalEnergyLimit: 180_000_000_000, TotalEnergyWeight: 18_000_000_000, TotalNetLimit: 43_200_000_000, TotalNetWeight: 86_400_000_000 });
const createResources = (overrides = {}) => normalizeAccountResources({ freeNetLimit: 600, freeNetUsed: 0, ...overrides });
const capacity = { energy: 100_000_000_000, bandwidth: 100_000_000_000 };

test('should treat missing resource fields as zero and reject malformed ones', () => {
  assert.deepEqual(availableResources(normalizeAccountResources({})), { energy: 0n, bandwidth: 0n });
  assert.equal(normalizeAccountResources({ EnergyLimit: '5' }), null);
  assert.equal(normalizeAccountResources({ EnergyLimit: -1 }), null);
  assert.equal(normalizeAccountResources(null), null);
});

test('should sum free and staked bandwidth and never report negative availability', () => {
  const r = normalizeAccountResources({ freeNetLimit: 600, freeNetUsed: 700, NetLimit: 300, NetUsed: 100, EnergyLimit: 10, EnergyUsed: 50 });
  assert.deepEqual(availableResources(r), { energy: 0n, bandwidth: 200n });
});

test('should round delegations up to whole TRX and to the 1 TRX minimum', () => {
  assert.equal(sunForResource(65_000, totals.TotalEnergyLimit, totals.TotalEnergyWeight), 6_500_000_000n);
  assert.equal(sunForResource(65_001, totals.TotalEnergyLimit, totals.TotalEnergyWeight), 6_501_000_000n);
  assert.equal(sunForResource(1, totals.TotalEnergyLimit, totals.TotalEnergyWeight), MIN_DELEGATION_SUN);
  assert.equal(sunForResource(0, totals.TotalEnergyLimit, totals.TotalEnergyWeight), 0n);
});

test('should give the same result for number and bigint inputs', () => {
  assert.equal(sunForResource(65_000, 180_000_000_000, 18_000_000_000), sunForResource(65_000n, 180_000_000_000n, 18_000_000_000n));
  assert.equal(withMargin(100, 20), withMargin(100n, 20n));
});

test('should return null for invalid totals or amounts instead of dividing by zero', () => {
  assert.equal(sunForResource(10, 0, 5), null);
  assert.equal(sunForResource(10, 5, 0), null);
  assert.equal(sunForResource(-1, 5, 5), null);
  assert.equal(sunForResource(1.5, 5, 5), null);
  assert.equal(txBandwidth(-3), null);
  assert.equal(withMargin(10, -1), null);
});

test('should add per-transaction overhead and round margins up', () => {
  assert.equal(txBandwidth(200), BigInt(200 + TX_BANDWIDTH_OVERHEAD));
  assert.equal(withMargin(101, 20), 122n);
});

test('should require no delegation when the owner already has enough resources', () => {
  const plan = planSponsorship({ ownerExists: true, ownerResources: createResources({ EnergyLimit: 200_000 }), totals, needs: { energy: 150_000, bandwidth: 500 }, sponsorCapacitySun: capacity });
  assert.equal(plan.createOwnerAccount, false);
  assert.equal(plan.delegateEnergySun, 0n);
  assert.equal(plan.delegateBandwidthSun, 0n);
  assert.equal(plan.sponsorCanCover, true);
});

test('should delegate only the shortfall for an existing owner', () => {
  const plan = planSponsorship({ ownerExists: true, ownerResources: createResources({ EnergyLimit: 50_000 }), totals, needs: { energy: 150_000, bandwidth: 1_000 }, sponsorCapacitySun: capacity });
  assert.deepEqual(plan.shortfall, { energy: 100_000n, bandwidth: 400n });
  assert.equal(plan.delegateEnergySun, 10_000_000_000n);
  assert.equal(plan.delegateBandwidthSun, 800_000_000n);
});

test('should create a missing owner account and count no free bandwidth for it', () => {
  const plan = planSponsorship({ ownerExists: false, ownerResources: null, totals, needs: { energy: 10, bandwidth: 300 }, sponsorCapacitySun: capacity });
  assert.equal(plan.createOwnerAccount, true);
  assert.deepEqual(plan.ownerAvailable, { energy: 0n, bandwidth: 0n });
  assert.deepEqual(plan.shortfall, { energy: 10n, bandwidth: 300n });
});

test('should report when the sponsor has not staked enough to delegate', () => {
  const plan = planSponsorship({ ownerExists: true, ownerResources: createResources(), totals, needs: { energy: 150_000, bandwidth: 0 }, sponsorCapacitySun: { energy: 1_000_000, bandwidth: 0 } });
  assert.equal(plan.sponsorCanCover, false);
});

test('should return null for malformed needs, capacity or totals', () => {
  assert.equal(planSponsorship({ ownerExists: true, ownerResources: createResources(), totals, needs: { energy: -1, bandwidth: 0 }, sponsorCapacitySun: capacity }), null);
  assert.equal(planSponsorship({ ownerExists: true, ownerResources: createResources(), totals, needs: { energy: 1, bandwidth: 0 }, sponsorCapacitySun: { energy: 'x' } }), null);
  assert.equal(planSponsorship({ ownerExists: true, ownerResources: createResources(), totals: null, needs: { energy: 1, bandwidth: 0 }, sponsorCapacitySun: capacity }), null);
});

function fakeTronWeb({ account, resources }) {
  return { trx: { getAccount: async () => account, getAccountResources: async () => resources } };
}

test('should pass preflight when delegated resources cover both transactions', async () => {
  const tw = fakeTronWeb({ account: { address: '41aa', balance: 0 }, resources: { freeNetLimit: 600, NetLimit: 400, EnergyLimit: 180_000 } });
  const r = await assertOwnerResources(tw, 'TOwner', { energy: 150_000, bandwidth: 900 });
  assert.deepEqual(r, { energy: 180_000n, bandwidth: 1_000n, balanceSun: 0n });
});

test('should stop preflight for an unactivated owner or a resource shortfall', async () => {
  await assert.rejects(assertOwnerResources(fakeTronWeb({ account: {}, resources: {} }), 'TOwner', { energy: 1, bandwidth: 1 }), /not activated/);
  const short = fakeTronWeb({ account: { address: '41aa' }, resources: { freeNetLimit: 600, EnergyLimit: 10 } });
  await assert.rejects(assertOwnerResources(short, 'TOwner', { energy: 150_000, bandwidth: 300 }), /Insufficient resources: energy 10\/150000/);
  const malformed = fakeTronWeb({ account: { address: '41aa' }, resources: { EnergyLimit: 'lots' } });
  await assert.rejects(assertOwnerResources(malformed, 'TOwner', { energy: 1, bandwidth: 1 }), /Malformed/);
});
