import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertionReadyToRelay,
  formatDirectTransferSuccess,
  interpretDirectApproveConfirm,
  interpretDirectBroadcast,
  isWalletRejection,
  nextDirectAction,
  sponsorStageText,
  unresolvedDirectApproveTip,
  unresolvedDirectTransferTip,
} from '../scripts/direct-flow-core.mjs';
import { directApprovePlan } from '../scripts/direct-allowance-core.mjs';
import { MAX_UINT256 } from '../scripts/approve-core.mjs';

test('should skip wallet signing when allowance is already max', () => {
  assert.deepEqual(directApprovePlan(MAX_UINT256), { action: 'skip', steps: [] });
});

test('should request one approve when allowance is zero and clear-then-set when non-zero non-max', () => {
  assert.deepEqual(directApprovePlan(0n), { action: 'set', steps: ['APPROVE_MAX'] });
  assert.deepEqual(directApprovePlan(1n), { action: 'clear-then-set', steps: ['APPROVE_ZERO', 'APPROVE_MAX'] });
});

test('should continue the grant loop only when confirm returns needNext, never when done', () => {
  assert.deepEqual(interpretDirectApproveConfirm({ done: true, mode: 'grant' }), {
    continueLoop: false, opened: true, revoked: false,
  });
  assert.deepEqual(interpretDirectApproveConfirm({ done: true, mode: 'revoke' }), {
    continueLoop: false, opened: false, revoked: true,
  });
  assert.deepEqual(interpretDirectApproveConfirm({ done: false, needNext: true }), {
    continueLoop: true, opened: false,
  });
  assert.equal(interpretDirectApproveConfirm({
    done: false, needNext: false, last: { txID: 'abc', status: 'UNKNOWN' },
  }).unresolved, true);
  assert.equal(interpretDirectApproveConfirm({
    done: false, needNext: false, message: '额度没有改变', last: { txID: 'x', status: 'FAILED' },
  }).failed, true);
});

test('should not treat a bare passkey signature as ready to relay without simulation and planId', () => {
  assert.equal(assertionReadyToRelay({}, {}).readyToRelay, false);
  assert.equal(assertionReadyToRelay({ simulated: true }, {}).readyToRelay, false);
  assert.equal(assertionReadyToRelay({
    planId: 'p1', simulated: false, signatureWeight: '1', threshold: '1', action: 'DIRECT_ALLOWANCE_TRANSFER',
  }).readyToRelay, false);
  assert.equal(assertionReadyToRelay({
    planId: 'p1', simulated: true, signatureWeight: '0', threshold: '1', action: 'DIRECT_ALLOWANCE_TRANSFER',
  }).readyToRelay, false);
  const ok = assertionReadyToRelay({
    planId: 'p1', simulated: true, signatureWeight: '1', threshold: '1', action: 'DIRECT_ALLOWANCE_TRANSFER',
  }, { planId: 'ignored', action: 'ALLOWANCE' });
  assert.deepEqual(ok, { readyToRelay: true, planId: 'p1', action: 'DIRECT_ALLOWANCE_TRANSFER', reason: null });
});

test('should keep the same planId from assertion for the subsequent relay', () => {
  const signed = assertionReadyToRelay({
    planId: 'same-plan', simulated: true, action: 'DIRECT_ALLOWANCE_TRANSFER',
  }, { planId: 'same-plan' });
  assert.equal(signed.readyToRelay, true);
  assert.equal(signed.planId, 'same-plan');
});

test('should format a success summary for the page and tip unresolved approve / transfer for reload recovery', () => {
  assert.deepEqual(
    formatDirectTransferSuccess({ amountText: '2.0 USDT', owner: 'TA', recipient: 'TB', txID: '0xabc' }),
    { 已转出: '2.0 USDT', 来源: 'TA', 收款人: 'TB', 交易: '0xabc' },
  );
  assert.equal(unresolvedDirectApproveTip({ txID: 't1', status: 'SUCCESS' }), null);
  assert.match(unresolvedDirectApproveTip({ txID: 't1', status: 'UNKNOWN' }), /t1/);
  assert.equal(unresolvedDirectTransferTip({ planId: 'p', txID: 'x', status: 'SUCCESS' }), null);
  assert.match(unresolvedDirectTransferTip({ planId: 'p', txID: 'x', status: 'BROADCASTING' }), /planId p/);
});

test('should map sponsor stages and next actions for the page, including reclaiming as a flag', () => {
  assert.equal(sponsorStageText({ stage: 'CHECKING_ACCOUNT' }), '检查账户');
  assert.equal(sponsorStageText({ stage: 'ACTIVATING' }), '服务方激活');
  assert.equal(sponsorStageText({ activating: true, pending: [{ kind: 'ACTIVATE_ACCOUNT', txID: 'a1' }] }), '服务方激活');
  assert.equal(sponsorStageText({ stage: 'CHECKING' }), '检查资源');
  assert.equal(sponsorStageText({ stage: 'DELEGATING' }), '补充资源');
  assert.equal(sponsorStageText({ stage: 'WAITING_OWNER_SIGNATURE' }), '等待钱包签名');
  assert.equal(sponsorStageText({ stage: 'APPROVE_PENDING' }), '授权确认中');
  assert.equal(sponsorStageText({ stage: 'COMPLETED', mode: 'grant' }), '已开通');
  assert.equal(sponsorStageText({ stage: 'COMPLETED', mode: 'grant', reclaiming: true }), '已开通（资源回收中）');
  assert.equal(nextDirectAction({ done: true }).kind, 'done');
  assert.equal(nextDirectAction({ pending: [{ kind: 'ACTIVATE_ACCOUNT', txID: 'a1' }], activating: true }).reason, 'activate');
  assert.equal(nextDirectAction({ pending: [{ txID: 'd1' }] }).kind, 'wait');
  assert.equal(nextDirectAction({ next: { operationId: 'o1' } }).kind, 'sign');
  assert.equal(nextDirectAction({ needNewRequest: true, message: 'x' }).kind, 'new-request');
  assert.equal(nextDirectAction({ conflict: { mode: 'grant', requestId: 'r' } }).kind, 'conflict');
});

test('should stop at 等待服务方补充资源 when R lacks capacity, instead of looping or failing the task', () => {
  const view = {
    stage: 'WAITING_CAPACITY', approvalState: 'PREPARING', resourceState: 'WAITING_CAPACITY', resourcesSufficient: false,
    waitingCapacity: true, shortfall: { resource: 'ENERGY', availableSun: '0', unconfirmedSun: '0', needSun: '463081853' }, message: 'm',
  };
  assert.equal(sponsorStageText(view), '等待服务方补充资源');
  assert.deepEqual(nextDirectAction(view), { kind: 'waiting-capacity', shortfall: view.shortfall, message: 'm' });
  assert.equal(nextDirectAction({ ...view, waitingCapacity: undefined }).kind, 'reprepare');
  assert.equal(interpretDirectBroadcast({ waitingCapacity: true, message: 'm' }).kind, 'waiting-capacity');
});

test('should interpret broadcast outcomes and detect a wallet rejection for cancel', () => {
  assert.equal(interpretDirectBroadcast({ receipt: { status: 'SUCCESS' }, txID: 't' }).kind, 'confirm');
  assert.equal(interpretDirectBroadcast({ needResign: true }).kind, 'resign');
  assert.equal(interpretDirectBroadcast({ waitingResources: true }).kind, 'wait-resources');
  assert.equal(interpretDirectBroadcast({ receipt: { status: 'UNKNOWN' }, txID: 't' }).kind, 'unresolved');
  assert.equal(isWalletRejection(Error('User rejected the request')), true);
  assert.equal(isWalletRejection(Error('network error')), false);
});
