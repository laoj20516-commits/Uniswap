import test from 'node:test';
import assert from 'node:assert/strict';
import { planDigest } from '../scripts/local-wallet-core.mjs';
import { SESSION_AUTHORIZED_MESSAGE } from '../scripts/local-wallet-service.mjs';
import { A, B, NILE_CHAIN_ID, OUTSIDER, R, USDT, harness, usdtContractReply } from './helpers/native-harness.mjs';
import { advanceClock, bootLocalWallet as boot, confirmAndRun, login } from './helpers/local-wallet-boot.mjs';

const virtualTo = (virtualHex41, receiverHex41) => [{
  chainId: NILE_CHAIN_ID,
  network: 'nile',
  virtual: { base58: 'T' + virtualHex41.slice(2), hex41: virtualHex41 },
  receiver: { base58: 'T' + receiverHex41.slice(2), hex41: receiverHex41 },
}];

const ready = (opts = {}, { freeNet = 1500 } = {}) => {
  const h = harness({ contractReply: usdtContractReply(), originRes: { EnergyLimit: 3_400_000, EnergyUsed: 0 }, bandwidthMode: 'FREE_OR_STAKED', ...opts });
  h.res.freeNetLimit = freeNet;
  return h;
};
const count = (h, table) => Number(h.store.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
const transfers = (h) => h.sent('TriggerSmartContract');
const body = (requestId, extra = {}) => ({ requestId, recipient: B, amount: '1.25', ...extra });

/** Run `before()` right before the native pre-sign step of the next run (resources are already in place then). */
function beforePreSign(h, before) {
  const real = h.native.serverTransferExecute;
  h.native.serverTransferExecute = async (...args) => {
    h.native.serverTransferExecute = real;
    await before();
    return real(...args);
  };
}

test('should resolve a virtual deposit address on B-mode confirm and pay the mapped receiver', async () => {
  const h = ready({ serviceDeps: { virtualAddresses: virtualTo(OUTSIDER, B) } });
  const ctx = await boot(h);
  const est = await ctx.service.estimate(ctx.session, { recipient: OUTSIDER, amount: '1.25' });
  assert.deepEqual([est.to, est.virtualTo], ['T' + B.slice(2), 'T' + OUTSIDER.slice(2)]);

  const out = await confirmAndRun(ctx, body('lw-virtual-01', { recipient: OUTSIDER }));
  const plan = ctx.lwStore.getPlan(out.planId);
  assert.equal(plan.state, 'SUCCESS');
  assert.equal(plan.recipientHex41, B);
  assert.equal(plan.virtualRecipientBase58, 'T' + OUTSIDER.slice(2));
  assert.deepEqual([out.plan.to, out.plan.virtualTo], ['T' + B.slice(2), 'T' + OUTSIDER.slice(2)]);
  assert.equal(h.tokens[B], 1_250_000n);
  assert.equal(h.tokens[OUTSIDER], undefined);
  assert.equal(h.store.getTask(plan.sponsorId).details.virtualRecipientBase58, 'T' + OUTSIDER.slice(2));
  h.store.close();
});

test('should transfer once from a session click without any WebAuthn assertion', async () => {
  const h = ready();
  const ctx = await boot(h);
  const challengesBefore = count(h, 'lw_challenges');
  ctx.soft.authenticate = async () => { throw Error('a transfer must not prompt for a passkey'); };

  const out = await ctx.service.submitTransfer(ctx.session, body('lw-ok-0001'));
  assert.equal(out.status, 'PREPARING');
  assert.equal(out.requestId, 'lw-ok-0001');
  await ctx.service.whenIdle();

  const plan = ctx.lwStore.getPlan(out.planId);
  assert.equal(plan.state, 'SUCCESS');
  assert.equal(plan.authorizationMethod, 'SESSION');
  assert.equal(plan.authorizedUserId, ctx.session.userId);
  assert.equal(plan.authorizedSessionId, ctx.session.sessionId);
  assert.equal(plan.authorizedPlanHash, plan.digestHex);
  assert.equal(plan.digestHex, planDigest(plan));
  assert.ok(plan.authorizationExpiresAtMs > Date.parse(plan.authorizedAt));
  assert.equal(plan.approvedByCredential, null, 'no fake passkey approval record');
  const row = JSON.stringify(h.store.db.prepare('SELECT * FROM lw_plans WHERE plan_id = ?').get(out.planId));
  assert.ok(!row.includes(ctx.session.tokenHash) && !row.includes(ctx.session.csrfToken), 'no cookie material on the plan');
  assert.equal(count(h, 'lw_challenges'), challengesBefore, 'no per-transfer challenge');
  assert.equal(ctx.webauthnCalls.authenticationVerified, 0, 'no assertion verified');
  assert.equal(SESSION_AUTHORIZED_MESSAGE, '用户通过已登录会话确认了本次转账');
  assert.ok(ctx.logs.some((e) => e.event === 'local-wallet-session-authorized' && e.planId === out.planId && e.message === SESSION_AUTHORIZED_MESSAGE));
  assert.equal(h.tokens[A], 8_750_000n);
  assert.equal(h.tokens[B], 1_250_000n);
  assert.equal(transfers(h).length, 1);
  assert.equal(count(h, 'lw_sign_claims'), 1);
  h.store.close();
});

test('should size the bandwidth need from the exact transfer bytes plus a 3-point allowance, not a percentage', async () => {
  const probe = ready();
  const p = await boot(probe);
  const first = await confirmAndRun(p, body('lw-bw-probe1'));
  const op = probe.ops(p.lwStore.getPlan(first.planId).sponsorId, 'SERVER_TRANSFER')[0];
  const exact = BigInt(op.expected.bandwidthEstimatePoints);
  assert.equal(probe.sponsor.bandwidthPointsForTx(op.signedTx, { signed: true }), exact, 'the unsigned probe sizes the signed transfer exactly');
  assert.equal(op.expected.bandwidthNeedPoints, String(exact + 3n));
  const est = await p.service.estimate(p.session, { recipient: B, amount: '1.25' });
  assert.equal(est.estimate.bandwidthNeedPoints, String(exact + 3n), 'the read-only estimate shows the same need');
  probe.store.close();

  for (const [freeNet, delegatesBandwidth] of [[exact + 3n, false], [exact + 2n, true]]) {
    const h = ready({}, { freeNet: Number(freeNet) });
    const ctx = await boot(h);
    const out = await confirmAndRun(ctx, body(`lw-bw-free-${freeNet}`));
    const plan = ctx.lwStore.getPlan(out.planId);
    assert.equal(plan.state, 'SUCCESS', `free bandwidth ${freeNet}`);
    const bandwidthDelegations = h.ops(plan.sponsorId, 'DELEGATE').filter((o) => o.resource === 'BANDWIDTH');
    assert.equal(bandwidthDelegations.length > 0, delegatesBandwidth, `free bandwidth ${freeNet} (exact ${exact})`);
    h.store.close();
  }
});

test('should refuse a transfer when not logged in, logged out or the session expired, creating nothing', async () => {
  const h = ready();
  const ctx = await boot(h);
  await assert.rejects(ctx.service.submitTransfer(null, body('lw-nosess-01')), /需要通行密钥登录/);
  const other = await login(ctx);
  ctx.auth.logout(other);
  await assert.rejects(ctx.service.submitTransfer(other, body('lw-nosess-02')), /登录会话已失效/);
  h.clock.now += ctx.auth.sessionTtlMs + 1;
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-nosess-03')), /登录会话已失效/);
  await ctx.service.whenIdle();
  assert.equal(count(h, 'lw_plans'), 0);
  assert.equal(count(h, 'sponsor_tasks'), 0);
  assert.equal(h.broadcasts.length, 0);
  h.store.close();
});

test('should accept only requestId, recipient and amount from the client', async () => {
  const h = ready();
  const ctx = await boot(h);
  for (const extra of [{ owner: R }, { privateKey: 'ab'.repeat(32) }, { token: R }, { permissionId: 2 }, { data: '0xa9059cbb' }, { authorizationMethod: 'NONE' }, { state: 'APPROVED' }]) {
    await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-fields-01', extra)), /不接受的字段/);
  }
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-fields-02', { amount: '1.0000001' })), /最多 6 位小数/);
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-fields-03', { recipient: A })), /不能是 A 自己/);
  assert.equal(count(h, 'lw_plans'), 0);
  h.store.close();
});

// Mirrors the service without --enable-broadcast: no R key (no sponsor signer) and the native service refuses to send.
test('should refuse before any resource step, signing claim or broadcast when broadcast is disabled', async () => {
  const h = ready({ sponsorEnabled: false, broadcastEnabled: false });
  const ctx = await boot(h);
  assert.ok(ctx.session, 'passkey registration works without broadcast');
  const est = await ctx.service.estimate(ctx.session, { recipient: B, amount: '1.25' });
  assert.equal(est.estimate.enoughBalance, true, 'read-only estimate keeps working');

  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-nobc-001')), /未启用广播/);
  await ctx.service.whenIdle();
  assert.equal(count(h, 'lw_plans'), 0, 'no plan or authorization recorded');
  assert.equal(count(h, 'sponsor_tasks'), 0);
  assert.equal(count(h, 'sponsor_operations'), 0, 'no unsigned or signed transaction is stored');
  assert.equal(count(h, 'lw_sign_claims'), 0, "A's key signed nothing");
  assert.equal(h.broadcasts.length, 0, 'no delegation, transfer or any other chain write');
  assert.equal(h.tokens[A], 10_000_000n);
  assert.ok(await login(ctx), 'login keeps working');
  h.store.close();
});

test('should execute a duplicated request once and answer later repeats with the original success', async () => {
  const h = ready();
  const ctx = await boot(h);
  const [x, y] = await Promise.all([
    ctx.service.submitTransfer(ctx.session, body('lw-dup-0001')),
    ctx.service.submitTransfer(ctx.session, body('lw-dup-0001')),
  ]);
  assert.equal(x.planId, y.planId);
  await ctx.service.whenIdle();
  const again = await confirmAndRun(ctx, body('lw-dup-0001'));
  assert.equal(again.planId, x.planId);
  assert.equal(again.resumed, true);
  assert.equal(again.status, 'SUCCESS');
  assert.equal(count(h, 'lw_plans'), 1);
  assert.equal(count(h, 'lw_sign_claims'), 1);
  assert.equal(transfers(h).length, 1);
  assert.equal(h.tokens[B], 1_250_000n);
  h.store.close();
});

test('should reject the same requestId with a tampered amount or recipient as a request conflict', async () => {
  const h = ready();
  const ctx = await boot(h);
  const first = await confirmAndRun(ctx, body('lw-tamper-01'));
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-tamper-01', { amount: '2' })), /请求冲突/);
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-tamper-01', { recipient: R })), /请求冲突/);
  await ctx.service.whenIdle();
  const plan = ctx.lwStore.getPlan(first.planId);
  assert.equal(plan.amount, '1250000');
  assert.equal(plan.recipientHex41, B);
  assert.equal(count(h, 'lw_plans'), 1);
  assert.equal(transfers(h).length, 1);
  h.store.close();
});

test('should refuse a new transfer while signing is paused and stop an authorized one from signing', async () => {
  const h = ready();
  const ctx = await boot(h);
  ctx.lwStore.setFlag('SIGNING_PAUSED', '1');
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-pause-001')), /暂停/);
  assert.equal(count(h, 'lw_plans'), 0);
  ctx.lwStore.setFlag('SIGNING_PAUSED', '0');

  beforePreSign(h, () => ctx.lwStore.setFlag('SIGNING_PAUSED', '1'));
  const out = await confirmAndRun(ctx, body('lw-pause-002'));
  const plan = ctx.lwStore.getPlan(out.planId);
  assert.equal(plan.state, 'APPROVED');
  assert.match(plan.error ?? '', /暂停/);
  assert.equal(count(h, 'lw_sign_claims'), 0);
  assert.equal(transfers(h).length, 0);
  h.store.close();
});

test("should stop signing when A's owner permission is no longer a plain single key", async () => {
  const h = ready();
  const ctx = await boot(h);
  const multi = { permission_name: 'owner', threshold: 2, keys: [{ address: A, weight: 1 }, { address: R, weight: 1 }] };

  beforePreSign(h, () => { h.accounts[A].owner_permission = multi; });
  const out = await confirmAndRun(ctx, body('lw-owner-001'));
  const plan = ctx.lwStore.getPlan(out.planId);
  assert.equal(plan.state, 'FAILED');
  assert.match(plan.error ?? '', /变化|不是普通单签|owner/);
  assert.equal(count(h, 'lw_sign_claims'), 0);
  assert.equal(transfers(h).length, 0);

  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-owner-002')), /不是普通单签|owner/);
  h.store.close();
});

test('should not sign when the authorization expires while waiting for resources, and reclaim the delegation', async () => {
  const h = ready({}, { freeNet: 100 });
  const ctx = await boot(h, { authorizationTtlMs: 60_000 });
  beforePreSign(h, () => advanceClock(h, ctx.lwStore, 61_000));
  const out = await confirmAndRun(ctx, body('lw-exp-00001'));
  const plan = ctx.lwStore.getPlan(out.planId);
  assert.equal(plan.state, 'CANCELLED');
  assert.match(plan.error ?? '', /授权已过期/);
  assert.doesNotMatch(plan.error ?? '', /租约|暂停/, 'stopped by the authorization alone');
  assert.equal(count(h, 'lw_sign_claims'), 0);
  assert.equal(transfers(h).length, 0);
  assert.ok(h.sent('DelegateResourceContract').length > 0, 'resources were delegated before the pre-sign check');
  assert.equal(h.sent('UnDelegateResourceContract').length, h.sent('DelegateResourceContract').length, 'and reclaimed');
  h.store.close();
});

test('should cancel a WAITING_CAPACITY plan whose authorization expired, and treat the next click as a new authorization', async () => {
  const h = ready({ canB: 0n }, { freeNet: 100 });
  const ctx = await boot(h, { authorizationTtlMs: 60_000 });
  const waiting = await confirmAndRun(ctx, body('lw-capexp-01'));
  assert.equal(ctx.lwStore.getPlan(waiting.planId).state, 'WAITING_CAPACITY');
  const progress = (await ctx.service.taskStatus(ctx.session, { planId: waiting.planId })).plan.progress;
  assert.equal(progress.code, 'WAITING_CAPACITY');

  advanceClock(h, ctx.lwStore, 61_000);
  const again = await confirmAndRun(ctx, body('lw-capexp-01'));
  assert.equal(again.resumed, true);
  assert.equal(again.plan.state, 'CANCELLED');
  assert.equal(again.reconfirm, 'AUTHORIZATION_EXPIRED');
  assert.match(again.message, /^本次授权已过期，请重新确认/);
  assert.equal(again.planId, waiting.planId, 'the old request is answered, no new plan is created');
  assert.equal(count(h, 'lw_plans'), 1);
  assert.equal(count(h, 'lw_sign_claims'), 0);
  assert.equal(transfers(h).length, 0);

  // The click after that carries a fresh requestId (page) and is a new, independent authorization.
  h.res.freeNetLimit = 1500;
  const next = await confirmAndRun(ctx, body('lw-capexp-02'));
  assert.notEqual(next.planId, waiting.planId);
  assert.equal(ctx.lwStore.getPlan(next.planId).state, 'SUCCESS');
  assert.equal(transfers(h).length, 1);
  h.store.close();
});

test('should stop an unsigned plan after logout and on cancel, reclaiming without signing', async () => {
  const h = ready({ canB: 0n }, { freeNet: 100 });
  const ctx = await boot(h);
  const first = await confirmAndRun(ctx, body('lw-logout-01'));
  assert.equal(ctx.lwStore.getPlan(first.planId).state, 'WAITING_CAPACITY');
  ctx.auth.logout(ctx.session);
  assert.deepEqual(ctx.service.afterLogout(ctx.session).stopping, [first.planId]);
  await ctx.service.whenIdle();
  assert.equal(ctx.lwStore.getPlan(first.planId).state, 'CANCELLED');
  assert.match(ctx.lwStore.getPlan(first.planId).error ?? '', /会话已退出/);

  const session = await login(ctx);
  const second = await confirmAndRun({ ...ctx, session }, body('lw-cancel-01'));
  assert.equal(ctx.lwStore.getPlan(second.planId).state, 'WAITING_CAPACITY');
  const cancelled = await ctx.service.cancel(session, { planId: second.planId });
  assert.equal(cancelled.plan.state, 'CANCELLED');
  assert.ok(ctx.lwStore.getPlan(second.planId).authorizationRevokedAt);
  assert.equal(count(h, 'lw_sign_claims'), 0);
  assert.equal(transfers(h).length, 0);
  h.store.close();
});

test('should keep a signed copy unsent when the authorization is revoked before its first broadcast', async () => {
  const h = ready();
  const ctx = await boot(h);
  const realSign = ctx.signer.signApprovedPlan;
  ctx.signer.signApprovedPlan = async (planId, opts) => {
    const signed = await realSign(planId, opts);
    ctx.lwStore.revokePlanAuthorization(planId);
    return signed;
  };
  const out = await confirmAndRun(ctx, body('lw-revoke-01'));
  const plan = ctx.lwStore.getPlan(out.planId);
  assert.equal(plan.state, 'SIGNED', 'the signed copy is kept on record');
  assert.match(plan.error ?? '', /授权已撤销/);
  assert.equal(transfers(h).length, 0, 'never broadcast');
  assert.equal(count(h, 'lw_sign_claims'), 1);
  // Only this service ever held the unsent copy, so it cannot land: cancel is allowed and nothing is sent later.
  const cancelled = await ctx.service.cancel(ctx.session, { planId: out.planId });
  assert.equal(cancelled.plan.state, 'CANCELLED');
  await confirmAndRun(ctx, body('lw-revoke-01'));
  await ctx.service.taskStatus(ctx.session, { planId: out.planId });
  assert.equal(transfers(h).length, 0);
  assert.equal(count(h, 'lw_sign_claims'), 1);
  h.store.close();
});

test('should only query the original txID after a lost broadcast response, never sign again', async () => {
  let lose = true;
  const h = ready({ broadcastHook: (_signed, type) => (type === 'TriggerSmartContract' && lose ? { response: {} } : null) });
  const ctx = await boot(h);
  const out = await confirmAndRun(ctx, body('lw-lost-0001'));
  assert.ok(['UNKNOWN', 'SUBMITTED'].includes(ctx.lwStore.getPlan(out.planId).state));
  const txIDs = () => new Set(transfers(h).map((t) => t.txID));
  assert.equal(txIDs().size, 1);

  const again = await confirmAndRun(ctx, body('lw-lost-0001'));
  assert.equal(again.planId, out.planId);
  const substitute = await ctx.service.submitTransfer(ctx.session, body('lw-lost-0002', { amount: '1' }));
  assert.ok(substitute.conflict, 'no substitute transfer while the original is unresolved');
  await ctx.service.whenIdle();
  assert.equal(count(h, 'lw_sign_claims'), 1, 'one signature for this business');

  lose = false;
  await ctx.service.taskStatus(ctx.session, { planId: out.planId });
  const settled = await ctx.service.taskStatus(ctx.session, { planId: out.planId });
  assert.equal(settled.plan.state, 'SUCCESS');
  assert.equal(txIDs().size, 1, 'only the original bytes were ever sent');
  assert.equal(h.tokens[B], 1_250_000n);
  assert.equal(count(h, 'lw_plans'), 1);
  h.store.close();
});

test('should keep SUCCESS and never transfer again when reclaim fails after success', async () => {
  const h = ready({
    broadcastHook: (_signed, type) => (type === 'UnDelegateResourceContract'
      ? { response: { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'reclaim refused (test)' } }
      : null),
  }, { freeNet: 100 });
  const ctx = await boot(h);
  const out = await confirmAndRun(ctx, body('lw-reclaim-1'));
  assert.equal(ctx.lwStore.getPlan(out.planId).state, 'SUCCESS');
  assert.ok(h.sent('DelegateResourceContract').length > 0);
  assert.ok(h.sent('UnDelegateResourceContract').length > 0, 'reclaim was attempted');

  const again = await confirmAndRun(ctx, body('lw-reclaim-1'));
  assert.equal(again.status, 'SUCCESS');
  const status = await ctx.service.taskStatus(ctx.session, { planId: out.planId });
  assert.equal(status.plan.state, 'SUCCESS');
  assert.equal(transfers(h).length, 1);
  assert.equal(count(h, 'lw_sign_claims'), 1);
  assert.equal(h.tokens[B], 1_250_000n);
  h.store.close();
});

test('should not broadcast when persisting the signature fails', async () => {
  const h = ready();
  const ctx = await boot(h);
  const realSign = ctx.signer.signApprovedPlan;
  ctx.signer.signApprovedPlan = async (planId, opts) => {
    const signed = await realSign(planId, opts);
    // Corrupt the signature so recover / getsignweight fails → recordCheckedSignature throws before store + broadcast.
    return { ...signed, signature: ['00'.repeat(65)] };
  };
  const out = await confirmAndRun(ctx, body('lw-nosave01'));
  assert.match(ctx.lwStore.getPlan(out.planId).error ?? '', /签名来自|getsignweight|未保存/);
  assert.equal(transfers(h).length, 0);
  h.store.close();
});

test('should free the open-plan slot after an auto-cancelled WAITING_CAPACITY task so a new transfer can start', async () => {
  const h = ready({ canB: 0n }, { freeNet: 100 });
  const ctx = await boot(h);
  const waiting = await confirmAndRun(ctx, body('lw-wait-0001'));
  const plan = ctx.lwStore.getPlan(waiting.planId);
  assert.equal(plan.state, 'WAITING_CAPACITY');
  assert.ok(plan.sponsorId);

  await h.sponsor.cancelTask(plan.sponsorId, 'task stayed PREPARING beyond the hold window');
  assert.equal(ctx.lwStore.getPlan(waiting.planId).state, 'WAITING_CAPACITY', 'plan stays open until sync');

  const next = await ctx.service.submitTransfer(ctx.session, body('lw-wait-0002', { amount: '1' }));
  assert.equal(next.conflict, undefined);
  assert.equal(next.status, 'PREPARING');
  await ctx.service.whenIdle();
  assert.equal(ctx.lwStore.getPlan(waiting.planId).state, 'CANCELLED');
  assert.match(ctx.lwStore.getPlan(waiting.planId).error ?? '', /hold window|PREPARING/);
  h.store.close();
});

test('should keep an UNKNOWN plan blocking new transfers even after its resource task is cancelled', async () => {
  const h = ready({ canB: 0n }, { freeNet: 100 });
  const ctx = await boot(h);
  const waiting = await confirmAndRun(ctx, body('lw-unk-0001'));
  const plan = ctx.lwStore.getPlan(waiting.planId);
  await h.sponsor.cancelTask(plan.sponsorId, 'task stayed PREPARING beyond the hold window');
  assert.equal(ctx.lwStore.updatePlan(waiting.planId, { state: 'UNKNOWN', error: 'broadcast outcome unknown' }, { fromStates: ['WAITING_CAPACITY'] }), true);

  const blocked = await ctx.service.submitTransfer(ctx.session, body('lw-unk-0002', { amount: '1' }));
  assert.ok(blocked.conflict);
  assert.equal(blocked.conflict.planId, waiting.planId);
  assert.equal(ctx.lwStore.getPlan(waiting.planId).state, 'UNKNOWN');
  assert.equal(count(h, 'lw_plans'), 1);
  h.store.close();
});

test('should keep digest stable for the stored plan fields and change when amount changes', () => {
  const terms = {
    version: 1, network: 'Nile', chainId: NILE_CHAIN_ID, ownerHex41: A, tokenHex41: USDT.hex41,
    recipientHex41: B, amount: '1250000', planId: 'x', requestId: 'y', userId: 'z', expiresAtMs: 1,
  };
  assert.equal(planDigest(terms), planDigest({ ...terms }));
  assert.notEqual(planDigest(terms), planDigest({ ...terms, amount: '1250001' }));
});
