// Signing boundary for /local-wallet: the server key signs only the stored transaction of a session-authorized plan,
// and only when its protobuf bytes are exactly A → USDT.transfer(B, amount) with nothing attached. A click inside a
// live session is the authorization; the signer still re-checks every condition at claim time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { planTransactionProblems } from '../scripts/local-wallet-tx.mjs';
import { usdtTransferCalldata } from '../scripts/native-permission-core.mjs';
import { A, B, FEE_LIMIT, OUTSIDER, USDT, WINDOW, harness, protobufHex, usdtContractReply } from './helpers/native-harness.mjs';
import { HOLDER, LEASE_TTL, advanceClock, bootLocalWallet, confirmAndRun } from './helpers/local-wallet-boot.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const AMOUNT = 1_250_000n;
const newHarness = (opts = {}) => {
  const h = harness({ contractReply: usdtContractReply(), originRes: { EnergyLimit: 3_400_000, EnergyUsed: 0 }, bandwidthMode: 'FREE_OR_STAKED', ...opts });
  h.res.freeNetLimit = 1500;
  return h;
};
const body = (requestId) => ({ requestId, recipient: B, amount: '1.25' });
const transfers = (h) => h.sent('TriggerSmartContract');
const claims = (h) => Number(h.store.db.prepare('SELECT COUNT(*) AS n FROM lw_sign_claims').get().n);

/** One "确认转账" click run to the end; the plan as stored afterwards. */
async function click(ctx, requestId) {
  const out = await confirmAndRun(ctx, body(requestId));
  const plan = ctx.lwStore.getPlan(out.planId);
  return { out, plan, text: [out.message, plan?.error].filter(Boolean).join(' | ') };
}

/** Run `before()` right before the native pre-sign step of the next run (resources are already in place then). */
function beforePreSign(h, before) {
  const real = h.native.serverTransferExecute;
  h.native.serverTransferExecute = async (...args) => {
    h.native.serverTransferExecute = real;
    await before();
    return real(...args);
  };
}

/** Click, but stop the run at the signer call: the plan is authorized, its operation built, nothing signed. */
async function stoppedAtSign(ctx, requestId) {
  const realSign = ctx.signer.signApprovedPlan;
  let operationId = null;
  ctx.signer.signApprovedPlan = async (_planId, opts) => {
    operationId = opts.operationId;
    throw Error('stop before signing (test)');
  };
  const out = await confirmAndRun(ctx, body(requestId));
  ctx.signer.signApprovedPlan = realSign;
  assert.ok(operationId, 'the run reached the signer');
  return { planId: out.planId, operationId, sign: () => realSign(out.planId, { operationId }) };
}

const withTxID = (tx) => ({ ...tx, txID: ethers.sha256('0x' + tx.raw_data_hex).slice(2) });
const reencoded = (tx) => withTxID({ ...tx, raw_data_hex: protobufHex(tx.raw_data) });

/** Rewrite the stored unsigned transaction right before the signer reads it (txID column kept consistent unless asked). */
function tamperBeforeSign(h, ctx, mutate, { keepStoredTxID = false } = {}) {
  const realSign = ctx.signer.signApprovedPlan;
  const seen = { refused: null };
  ctx.signer.signApprovedPlan = async (planId, opts) => {
    const row = h.store.db.prepare('SELECT unsigned_tx FROM sponsor_operations WHERE operation_id = ?').get(opts.operationId);
    const next = mutate(structuredClone(JSON.parse(row.unsigned_tx)));
    h.store.db.prepare('UPDATE sponsor_operations SET unsigned_tx = ?' + (keepStoredTxID ? '' : ', tx_id = ?') + ' WHERE operation_id = ?')
      .run(...[JSON.stringify(next), ...(keepStoredTxID ? [] : [next.txID]), opts.operationId]);
    try {
      return await realSign(planId, opts);
    } catch (e) {
      seen.refused = e.message;
      throw e;
    }
  };
  return seen;
}

const value = (tx) => tx.raw_data.contract[0].parameter.value;

for (const [name, mutate, pattern, opts] of [
  ['the amount', (tx) => { value(tx).data = usdtTransferCalldata({ toHex41: B, amount: AMOUNT + 1n }).slice(2); return reencoded(tx); }, /调用数据不是 transfer/],
  ['the recipient', (tx) => { value(tx).data = usdtTransferCalldata({ toHex41: OUTSIDER, amount: AMOUNT }).slice(2); return reencoded(tx); }, /调用数据不是 transfer/],
  ['the token contract', (tx) => { value(tx).contract_address = OUTSIDER; return reencoded(tx); }, /contract_address 不是配置的 USDT/],
  ['fee_limit above the budget', (tx) => { tx.raw_data.fee_limit = FEE_LIMIT + 1; return reencoded(tx); }, /fee_limit .* 超出服务预算/],
  ['attached TRX (call_value)', (tx) => { value(tx).call_value = 1; return reencoded(tx); }, /附带 TRX/],
  ['attached TRC-10', (tx) => { value(tx).call_token_value = 5; value(tx).token_id = 1000001; return reencoded(tx); }, /附带 TRC-10/],
  ['a second contract call', (tx) => { tx.raw_data.contract.push(structuredClone(tx.raw_data.contract[0])); return reencoded(tx); }, /2 个合约调用/],
  ['a non-owner permission id', (tx) => { tx.raw_data.contract[0].Permission_id = 2; return reencoded(tx); }, /Permission_id/],
  ['a memo', (tx) => { tx.raw_data.data = '68656c6c6f'; return reencoded(tx); }, /备注/],
  ['an expiration beyond the signing window', (tx) => { tx.raw_data.expiration += WINDOW + 120_000; return reencoded(tx); }, /有效期超出/],
  ['raw_data that differs from raw_data_hex', (tx) => { tx.raw_data.fee_limit = 1; return tx; }, /不是同一笔交易/],
  ['raw_data_hex with a txID that does not match it', (tx) => ({ ...tx, raw_data_hex: protobufHex({ ...tx.raw_data, fee_limit: 1 }) }), /txID 不是 sha256/],
  ['a transaction that is not the recorded one', (tx) => { tx.raw_data.timestamp += 1; return reencoded(tx); }, /txID 与记录的交易不一致/, { keepStoredTxID: true }],
]) {
  test(`should refuse to sign and broadcast when the stored transaction changes ${name}`, async () => {
    const h = newHarness();
    const ctx = await bootLocalWallet(h);
    const seen = tamperBeforeSign(h, ctx, mutate, opts);
    const { text } = await click(ctx, `lw-tamper-${name.length.toString().padStart(4, '0')}`);
    assert.match(seen.refused ?? '', /^拒绝签名：/, `signer must refuse (got: ${text})`);
    assert.match(seen.refused, pattern);
    assert.equal(transfers(h).length, 0);
    assert.equal(h.tokens[B] ?? 0n, 0n);
    h.store.close();
  });
}

// The click's SESSION authorization, re-checked by the signer inside the claim transaction. Each case starts from
// the same authorized, built, unsigned plan; only the named condition differs from the control.
for (const [name, change, pattern] of [
  ['the authorization method is not SESSION', (h, ctx, planId) => {
    h.store.db.prepare("UPDATE lw_plans SET authorization_method = 'PASSKEY' WHERE plan_id = ?").run(planId);
  }, /授权方式 PASSKEY 不能用于本机签名/],
  ['the plan has no authorization record', (h, ctx, planId) => {
    h.store.db.prepare('UPDATE lw_plans SET authorization_method = NULL, authorized_session_id = NULL WHERE plan_id = ?').run(planId);
  }, /授权方式 无 不能用于本机签名.*计划没有登录会话授权记录/],
  ['the authorized plan hash is not the plan digest', (h, ctx, planId) => {
    h.store.db.prepare("UPDATE lw_plans SET authorized_plan_hash = ? WHERE plan_id = ?").run('00'.repeat(32), planId);
  }, /计划摘要与内容或授权记录不一致/],
  ['the stored amount was changed after authorization', (h, ctx, planId) => {
    h.store.db.prepare("UPDATE lw_plans SET amount = '1250001' WHERE plan_id = ?").run(planId);
  }, /计划摘要与内容不一致/],
  ['the authorizing session logged out', (h, ctx) => { ctx.auth.logout(ctx.session); }, /登录会话已退出/],
  ['the authorizing session expired', (h, ctx) => {
    h.store.db.prepare('UPDATE lw_sessions SET expires_at_ms = ? WHERE session_id = ?').run(h.clock.now - 1, ctx.session.sessionId);
  }, /登录会话已过期/],
  ['the authorization of this transfer expired', (h, ctx) => { advanceClock(h, ctx.lwStore, 11 * 60_000); }, /本次转账的授权已过期/],
  ['the authorization of this transfer was revoked', (h, ctx, planId) => { ctx.lwStore.revokePlanAuthorization(planId); }, /本次转账的授权已撤销/],
  ['the plan is bound to another session', (h, ctx, planId) => {
    h.store.db.prepare("UPDATE lw_plans SET authorized_session_id = 'not-a-session' WHERE plan_id = ?").run(planId);
  }, /授权所在的登录会话不存在/],
  ['signing is paused', (h, ctx) => { ctx.lwStore.setFlag('SIGNING_PAUSED', '1'); }, /签名服务已暂停/],
  ['the account configuration version changed', (h, ctx) => { ctx.lwStore.setFlag('OWNER_CONFIG_VERSION', '2'); }, /账户配置已更新/],
  ['the plan was cancelled', (h, ctx, planId) => {
    h.store.db.prepare("UPDATE lw_plans SET state = 'CANCELLED' WHERE plan_id = ?").run(planId);
  }, /不是已授权/],
]) {
  test(`should refuse to sign when ${name}`, async () => {
    const h = newHarness();
    const ctx = await bootLocalWallet(h);
    const { planId, sign } = await stoppedAtSign(ctx, `lw-auth-${name.length.toString().padStart(4, '0')}`);
    change(h, ctx, planId);
    await assert.rejects(sign(), (e) => {
      assert.match(e.message, /^拒绝签名：/);
      assert.match(e.message, pattern);
      return true;
    });
    assert.equal(claims(h), 0, 'no claim recorded');
    assert.equal(transfers(h).length, 0);
    h.store.close();
  });
}

test('should sign the same stopped plan when nothing changed (control for the refusals above)', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  const { sign } = await stoppedAtSign(ctx, 'lw-auth-control');
  const signed = await sign();
  assert.equal(signed.signature.length, 1);
  assert.equal(claims(h), 1);
  const again = await sign();
  assert.equal(again.txID, signed.txID, 'a re-claim before the copy is stored reproduces the same transaction');
  assert.deepEqual(again.signature, signed.signature, 'deterministic signature: same bytes, not a second transfer');
  assert.equal(claims(h), 1);
  h.store.close();
});

test('should never sign a second copy of an operation that already has a signed transaction', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  const { plan } = await click(ctx, 'lw-replay-0001');
  assert.equal(plan.state, 'SUCCESS');
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];
  await assert.rejects(ctx.signer.signApprovedPlan(plan.planId, { operationId: op.operationId }), /已有签名副本/);
  assert.equal(transfers(h).length, 1);
  h.store.close();
});

test('should refuse an operation id that belongs to another plan', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  const first = await click(ctx, 'lw-cross-0001');
  assert.equal(first.plan.state, 'SUCCESS');
  const second = await stoppedAtSign(ctx, 'lw-cross-0002');
  await assert.rejects(ctx.signer.signApprovedPlan(first.plan.planId, { operationId: second.operationId }), /不属于该计划/);
  assert.equal(transfers(h).length, 1);
  h.store.close();
});

test('should not sign while paused mid-run, and finish the same transfer on the next click after resuming', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  beforePreSign(h, () => ctx.lwStore.setFlag('SIGNING_PAUSED', '1'));
  const paused = await click(ctx, 'lw-paused-001');
  assert.match(paused.text, /暂停/);
  assert.equal(claims(h), 0);
  assert.equal(transfers(h).length, 0);
  ctx.lwStore.setFlag('SIGNING_PAUSED', '0');
  const resumed = await click(ctx, 'lw-paused-001');
  assert.equal(resumed.out.resumed, true);
  assert.equal(resumed.plan.state, 'SUCCESS');
  assert.equal(transfers(h).length, 1);
  h.store.close();
});

test('should not execute an authorization made under an older account configuration version', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  beforePreSign(h, () => ctx.lwStore.setFlag('OWNER_CONFIG_VERSION', '2'));
  const { text } = await click(ctx, 'lw-version-01');
  assert.match(text, /账户配置已更新/);
  assert.equal(claims(h), 0);
  assert.equal(transfers(h).length, 0);
  h.store.close();
});

test('should refuse every plan while no admin user is bound to A', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { register: false });
  const blockers = ctx.auth.signingBlockers({ ownerHex41: A, configVersion: 1, state: 'APPROVED' });
  assert.ok(blockers.includes('管理用户尚未初始化，不能签名'));
  h.store.close();
});

test('should stop signing and broadcasting once another process takes the expired identity lease mid-run', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  beforePreSign(h, () => {
    h.clock.now += LEASE_TTL + 1;
    assert.equal(ctx.lwStore.acquireLease({ holder: 'setup:other', purpose: 'SETUP', pid: 2, ttlMs: 60_000 }).ok, true);
    assert.equal(ctx.lwStore.renewLease({ holder: HOLDER, ttlMs: LEASE_TTL }).ok, false, 'the lost lease cannot be renewed');
  });
  const { plan, text } = await click(ctx, 'lw-lease-0001');
  assert.match(text, /租约/);
  assert.equal(claims(h), 0);
  if (plan.currentOperationId) {
    await assert.rejects(ctx.signer.signApprovedPlan(plan.planId, { operationId: plan.currentOperationId }), /租约/);
  }
  assert.equal(transfers(h).length, 0);
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-lease-0002')), /签名与广播已停止.*租约/);
  h.store.close();
});

test('should not re-send a stored server-signed transfer when the rebroadcast gate is closed', async () => {
  let gateOpen = true;
  let firstSend = true;
  const h = newHarness({
    sponsorDeps: { ownerRebroadcastAllowed: (op) => op.kind !== 'SERVER_TRANSFER' || gateOpen },
    broadcastHook: (_signed, type) => {
      if (type !== 'TriggerSmartContract' || !firstSend) return null;
      firstSend = false;
      return { response: {} };
    },
  });
  const ctx = await bootLocalWallet(h);
  const { plan } = await click(ctx, 'lw-rebroad-01');
  const sentBefore = transfers(h).length;
  assert.equal(sentBefore, 1);
  gateOpen = false;
  await ctx.service.taskStatus(ctx.session, { planId: plan.planId }).catch(() => null);
  await click(ctx, 'lw-rebroad-01');
  assert.equal(transfers(h).length, sentBefore, 'no byte-for-byte re-send without the lease');
  assert.equal(h.tokens[B] ?? 0n, 0n);
  assert.equal(claims(h), 1, 'never signed twice');

  gateOpen = true;
  await ctx.service.taskStatus(ctx.session, { planId: plan.planId }).catch(() => null);
  assert.ok(transfers(h).length > sentBefore, 'the same stored bytes are re-sent once the gate allows it');
  assert.equal(claims(h), 1);
  h.store.close();
});

test('should accept the exact planned transaction built by the node', async () => {
  const h = newHarness();
  const tx = await h.chain.buildTrigger({
    ownerHex41: A, targetHex41: USDT.hex41, data: usdtTransferCalldata({ toHex41: B, amount: AMOUNT }), feeLimit: FEE_LIMIT, windowMs: WINDOW,
  });
  const plan = { ownerHex41: A, tokenHex41: USDT.hex41, recipientHex41: B, amount: AMOUNT.toString() };
  const policy = { tokenHex41: USDT.hex41, maxFeeLimitSun: FEE_LIMIT, maxWindowMs: WINDOW, minRemainingMs: 0, nowMs: h.clock.now, expectedTxID: tx.txID };
  assert.deepEqual(planTransactionProblems(plan, tx, policy), []);
  assert.match(planTransactionProblems(plan, { ...tx, signature: ['ab'] }, policy).join(), /已带签名/);
  assert.match(planTransactionProblems(plan, tx, { ...policy, nowMs: h.clock.now + WINDOW + 1 }).join(), /已过期/);
  h.store.close();
});
