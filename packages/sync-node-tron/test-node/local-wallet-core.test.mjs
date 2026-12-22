import test from 'node:test';
import assert from 'node:assert/strict';
import {
  challengeBindingBytes,
  costSummaryFromSettlement,
  nextPlanStateFromTask,
  parseCookieHeader,
  planDigest,
  planProgress,
  safeEqualHex,
  sessionCookieHeader,
  tokenHash,
} from '../scripts/local-wallet-core.mjs';

const base = {
  version: 1,
  network: 'Nile',
  chainId: 3448148188,
  ownerHex41: '41' + '11'.repeat(20),
  tokenHex41: '41' + '22'.repeat(20),
  recipientHex41: '41' + '33'.repeat(20),
  amount: '1250000',
  planId: 'plan1',
  requestId: 'req-abcdef12',
  userId: 'user1',
  expiresAtMs: 1_700_000_000_000,
};

test('should hash a transfer plan from a fixed field order, ignoring any extra object keys', () => {
  const a = planDigest(base);
  const b = planDigest({ ...base, extra: 'nope', amount: '1250000' });
  assert.equal(a, b);
  assert.equal(a.length, 64);
  assert.notEqual(planDigest({ ...base, amount: '1250001' }), a);
  assert.notEqual(planDigest({ ...base, recipientHex41: '41' + '44'.repeat(20) }), a);
  assert.throws(() => planDigest({ ...base, amount: '0' }), /positive integer/);
  assert.throws(() => planDigest({ ...base, amount: '1e6' }), /positive integer/);
});

test('should bind challenges by purpose and refuse an unknown purpose', () => {
  const login = challengeBindingBytes({ purpose: 'LOGIN', userId: 'u1' }).toString('utf8');
  const approve = challengeBindingBytes({ purpose: 'APPROVE_PLAN', planDigestHex: 'ab'.repeat(32), userId: 'u1' }).toString('utf8');
  assert.match(login, /^LOGIN\n\nu1$/);
  assert.match(approve, /^APPROVE_PLAN\n[a-f0-9]{64}\nu1$/);
  assert.throws(() => challengeBindingBytes({ purpose: 'TRANSFER' }), /unknown challenge purpose/);
});

test('should keep business SUCCESS separate from a still-reclaiming resource state', () => {
  const p = planProgress({ state: 'SUCCESS', reclaimStatus: { code: 'PENDING' } });
  assert.equal(p.code, 'SUCCESS');
  assert.equal(p.reclaiming, true);
  assert.match(p.businessLabel, /转账成功，资源回收中/);
  assert.equal(p.label, '转账成功', 'the business label is not replaced by the reclaim label');
  assert.equal(p.reclaimLabel, '资源回收中');
  assert.equal(planProgress({ state: 'WAITING_APPROVAL' }).code, 'WAITING_APPROVAL');
});

test('should keep the business label when there is no reclaim status', () => {
  const waiting = planProgress({ state: 'WAITING_CAPACITY', reclaimStatus: { code: 'NONE' } });
  assert.equal(waiting.label, '等待服务方资源；资源补足后请重新确认转账');
  assert.equal(waiting.businessLabel, waiting.label);
  assert.equal(waiting.reclaimLabel, null);
  assert.equal(planProgress({ state: 'APPROVED', running: true }).label, '正在准备');
});

test('should list caller energy, origin energy and R fees as separate cost lines', () => {
  const c = costSummaryFromSettlement({
    resources: {
      callerStakeEnergyPoints: '0', originEnergyPoints: '14650', energyPoints: '14650',
      bandwidthPoints: '345', energyBurnSun: '0', netBurnSun: '0', fullCoverage: true,
    },
    bandwidthSource: { verdict: 'FREE_POOL_OBSERVED' },
    freeBandwidthUnused: false,
    delegation: {
      occupied: { energyStakeSun: '359000000', bandwidthStakeSun: '0' },
      reclaimed: { energyStakeSun: '359000000', bandwidthStakeSun: '0' },
      delegateFeeSun: '0', reclaimFeeSun: '281000',
    },
  });
  assert.equal(c.callerEnergyPoints, '0');
  assert.equal(c.originEnergyPoints, '14650');
  assert.equal(c.bandwidthSource, 'FREE_POOL_OBSERVED');
  assert.equal(c.rReclaimFeeSun, '281000');
  assert.match(c.note, /R 的委托费用/);
});

test('should terminate an unsigned plan when its resource task is cancelled, but keep SUCCESS and UNKNOWN', () => {
  assert.equal(nextPlanStateFromTask('WAITING_CAPACITY', { approvalState: 'CANCELLED' }), 'CANCELLED');
  assert.equal(nextPlanStateFromTask('APPROVED', { approvalState: 'CANCELLED', waitingCapacity: false }), 'CANCELLED');
  assert.equal(nextPlanStateFromTask('SIGNED', {
    approvalState: 'CANCELLED',
    operations: [{ kind: 'SERVER_TRANSFER', broadcastState: 'SIGNED' }],
  }), 'CANCELLED', 'signed but never broadcast: slot may be freed after cancel');
  assert.equal(nextPlanStateFromTask('UNKNOWN', { approvalState: 'CANCELLED' }), 'UNKNOWN');
  assert.equal(nextPlanStateFromTask('SUBMITTED', { approvalState: 'CANCELLED' }), 'SUBMITTED');
  assert.equal(nextPlanStateFromTask('UNKNOWN', {
    approvalState: 'CANCELLED',
    operations: [{ kind: 'SERVER_TRANSFER', broadcastState: 'SUBMITTED' }],
  }), 'UNKNOWN');
  assert.equal(nextPlanStateFromTask('SUCCESS', {
    approvalState: 'CANCELLED', reclaimStatus: { code: 'RECLAIMED' },
  }), 'SUCCESS');
  assert.equal(nextPlanStateFromTask('SUCCESS', {
    approvalState: 'SUCCESS', transferStatus: { code: 'SUCCESS' },
  }), 'SUCCESS');
  assert.equal(nextPlanStateFromTask('WAITING_CAPACITY', { waitingCapacity: true, approvalState: 'PREPARING' }), 'WAITING_CAPACITY');
  assert.equal(nextPlanStateFromTask('SIGNED', {
    approvalState: 'PENDING', transferStatus: { code: 'SUBMITTED' },
  }), 'SUBMITTED');
});

test('should hash tokens and compare digests in constant time, and parse cookies', () => {
  const h = tokenHash('abc');
  assert.equal(h.length, 64);
  assert.equal(safeEqualHex(h, tokenHash('abc')), true);
  assert.equal(safeEqualHex(h, tokenHash('abd')), false);
  assert.equal(parseCookieHeader('a=1; b=2').b, '2');
  assert.match(sessionCookieHeader('lw', 'tok', { maxAgeSec: 60 }), /HttpOnly; SameSite=Strict/);
  assert.match(sessionCookieHeader('lw', '', { clear: true }), /Max-Age=0/);
});
