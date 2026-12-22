// Key-provenance audit chain for /local-wallet (synthetic keys and ids): run → unlock → CLAIMED → SIGNED (saved with
// the signed copy) → first broadcast only while that unlock is still open. Local audit records, not on-chain proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { buildTxProvenanceReport, formatTxProvenanceLines } from '../scripts/local-wallet-provenance.mjs';
import { provenanceLines } from '../scripts/local-wallet-page-core.mjs';
import { B, OUTSIDER, harness, usdtContractReply } from './helpers/native-harness.mjs';
import { bootLocalWallet, confirmAndRun, owner, unlockAgain } from './helpers/local-wallet-boot.mjs';

const newHarness = (opts = {}) => {
  const h = harness({ contractReply: usdtContractReply(), originRes: { EnergyLimit: 3_400_000, EnergyUsed: 0 }, bandwidthMode: 'FREE_OR_STAKED', ...opts });
  h.res.freeNetLimit = 1500;
  return h;
};
const body = (requestId) => ({ requestId, recipient: B, amount: '1.25' });
const transfers = (h) => h.sent('TriggerSmartContract');
const count = (h, table) => Number(h.store.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n);
const operationRow = (h, operationId) => h.store.db.prepare('SELECT broadcast_state, signed_tx FROM sponsor_operations WHERE operation_id = ?').get(operationId);

async function click(ctx, requestId) {
  const out = await confirmAndRun(ctx, body(requestId));
  const plan = ctx.lwStore.getPlan(out.planId);
  return { out, plan, text: [out.message, plan?.error].filter(Boolean).join(' | ') };
}

/** Click, but stop the run at the signer call: authorized and built, nothing claimed or signed. */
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
  return { planId: out.planId, operationId, sign: (signer = ctx.signer) => signer.signApprovedPlan(out.planId, { operationId }) };
}

/** Run `after(signed)` right after the signer returns, before the copy is saved. */
function afterSign(ctx, after) {
  const real = ctx.signer.signApprovedPlan;
  ctx.signer.signApprovedPlan = async (...args) => {
    const signed = await real(...args);
    await after(signed, args[1].operationId);
    return signed;
  };
}

test('should link a signed transfer to its run, unlock, ciphertext and config version, and report it complete', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  const { plan } = await click(ctx, 'lw-prov-ok-01');
  assert.equal(plan.state, 'SUCCESS');
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];

  const attempts = ctx.lwStore.listSignAttempts({ planId: plan.planId });
  assert.equal(attempts.length, 1);
  const [a] = attempts;
  assert.equal(a.state, 'SIGNED');
  assert.equal(a.operationId, op.operationId);
  assert.equal(a.txID, op.txID);
  assert.equal(a.runId, ctx.provenance.runId);
  assert.equal(a.unlockId, ctx.provenance.unlockId);
  assert.equal(a.keySource, 'TRONLINK');
  assert.equal(a.sourceVersion, ctx.provenance.sourceVersion);
  assert.equal(a.signatureCount, 1);
  assert.ok(a.signedAt && a.broadcastReleasedAt, 'saved, then released for its first broadcast');
  assert.equal(a.broadcastRunId, ctx.provenance.runId);

  const claim = ctx.lwStore.getSigningClaim(op.operationId);
  assert.equal(claim.unlockId, ctx.provenance.unlockId);
  assert.equal(claim.runId, ctx.provenance.runId);
  assert.equal(claim.keySource, 'TRONLINK');
  assert.equal(claim.sourceVersion, ctx.provenance.sourceVersion);

  const view = (await ctx.service.taskStatus(ctx.session, { planId: plan.planId })).plan;
  assert.deepEqual(
    { keySource: view.keyProvenance.keySource, unlockId: view.keyProvenance.unlockId, owner: view.keyProvenance.owner, status: view.keyProvenance.status, complete: view.keyProvenance.complete },
    { keySource: 'TRONLINK', unlockId: ctx.provenance.unlockId, owner: owner.base58, status: 'SIGNED', complete: true },
  );
  const lines = provenanceLines(view);
  assert.ok(lines.includes('密钥来源：TronLink 密文'));
  assert.ok(lines.includes('解锁方式：原钱包密码'));
  assert.ok(lines.includes(`目标账户：A ${owner.base58}`));
  assert.ok(lines.includes('签名来源关联：完整'));

  const report = buildTxProvenanceReport(h.store.db, op.txID, { instanceId: 'default' });
  assert.equal(report.verdict, 'COMPLETE', report.problems.join());
  const text = formatTxProvenanceLines(report).join('\n');
  assert.match(text, /结论：记录一致（本机审计记录，不是链上提供的密钥来源证明）/);
  assert.equal(buildTxProvenanceReport(h.store.db, op.txID, { instanceId: 'tronlink-a' }).verdict, 'INCOMPLETE', 'another instance does not own these records');
  h.store.close();
});

test('should refuse source fields sent by the browser and never let a request choose the key source', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  for (const forged of [{ keySource: 'FILE' }, { unlockId: randomBytes(12).toString('hex') }, { runId: 'x' }, { owner: OUTSIDER }, { sourceVersion: '00'.repeat(32) }]) {
    await assert.rejects(ctx.service.submitTransfer(ctx.session, { ...body('lw-prov-forge1'), ...forged }), /不接受的字段/);
  }
  assert.equal(count(h, 'lw_plans'), 0);
  assert.equal(count(h, 'lw_sign_attempts'), 0);
  h.store.close();
});

for (const [name, forged, pattern] of [
  ['a FILE key source', { keySource: 'FILE' }, /来源类型 FILE 不允许/],
  ['an owner other than the key', { ownerHex41: B }, /来源 A 与签名私钥推导出的地址不一致/],
  ['a missing unlockId', { unlockId: undefined }, /来源缺少有效的 unlockId/],
  ['a missing runId', { runId: '' }, /来源缺少有效的 runId/],
  ['a malformed ciphertext version', { sourceVersion: 'zz' }, /来源缺少有效的密文版本/],
  ['a stale config version', { configVersion: 7 }, /来源配置版本 7 与当前实例 1 不一致/],
]) {
  test(`should refuse to build a signer whose provenance has ${name}`, async () => {
    const h = newHarness();
    await assert.rejects(bootLocalWallet(h, { provenance: forged }), (e) => {
      assert.match(e.message, /^签名器来源上下文无效：/);
      assert.match(e.message, pattern);
      return true;
    });
    h.store.close();
  });
}

// Each case starts from an authorized, built, unsigned plan with a valid unlock; only the named record differs.
for (const [name, change, pattern, forged] of [
  ['the signer names an unlock that was never recorded', null, /找不到本次解锁的审计记录/, { unlockId: 'ab'.repeat(12) }],
  ['the signer names another service run', null, /找不到本服务进程的启动记录|解锁记录不属于当前服务进程/, { runId: 'cd'.repeat(12) }],
  ['the unlock was locked', (h, ctx) => ctx.lwStore.closeUnlock(ctx.provenance.unlockId, 'USER'), /本次解锁已结束/],
  ['the unlock expired', (h, ctx) => {
    h.store.db.prepare('UPDATE lw_unlock_events SET expires_at_ms = ? WHERE unlock_id = ?').run(h.clock.now, ctx.provenance.unlockId);
  }, /本次解锁已到期/],
  ['the service run ended', (h, ctx) => ctx.lwStore.endServiceRun(ctx.provenance.runId), /服务进程记录已结束/],
  ['another process started on the same database', (h, ctx) => {
    ctx.lwStore.beginServiceRun({ ...ctx.provenance, runId: randomBytes(12).toString('hex'), instanceId: 'default', broadcastEnabled: true });
  }, /服务进程记录已结束.*本次解锁已结束/],
  ['the unlock record names another A', (h, ctx) => {
    h.store.db.prepare('UPDATE lw_unlock_events SET owner_hex41 = ? WHERE unlock_id = ?').run(B, ctx.provenance.unlockId);
  }, /A 与计划、任务、签名器或解锁记录不一致/],
  ['the unlock record names another ciphertext version', (h, ctx) => {
    h.store.db.prepare('UPDATE lw_unlock_events SET source_version = ? WHERE unlock_id = ?').run('cd'.repeat(32), ctx.provenance.unlockId);
  }, /密文版本与解锁记录不一致/],
  ['the unlock record names another key source', (h, ctx) => {
    h.store.db.prepare("UPDATE lw_unlock_events SET key_source = 'FILE' WHERE unlock_id = ?").run(ctx.provenance.unlockId);
  }, /密钥来源类型与解锁记录不一致/],
  ['the account configuration version changed', (h, ctx) => ctx.lwStore.setFlag('OWNER_CONFIG_VERSION', '2'), /配置版本与解锁记录不一致/],
]) {
  test(`should refuse to claim a signature when ${name}`, async () => {
    const h = newHarness();
    const ctx = await bootLocalWallet(h, { provenance: forged ?? true });
    const { sign } = await stoppedAtSign(ctx, `lw-prov-claim-${name.length.toString().padStart(4, '0')}`);
    change?.(h, ctx);
    await assert.rejects(sign(), (e) => {
      assert.match(e.message, /^拒绝签名：/);
      assert.match(e.message, pattern);
      return true;
    });
    assert.equal(count(h, 'lw_sign_claims'), 0, 'no claim recorded');
    assert.equal(count(h, 'lw_sign_attempts'), 0, 'no attempt recorded');
    assert.equal(transfers(h).length, 0);
    h.store.close();
  });
}

test('should claim the same stopped plan when every record matches (control for the refusals above)', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  const { sign, operationId } = await stoppedAtSign(ctx, 'lw-prov-control');
  const signed = await sign();
  assert.equal(signed.signature.length, 1);
  const [a] = ctx.lwStore.listSignAttempts({ operationId });
  assert.equal(a.state, 'CLAIMED', 'claimed and signed in memory, not saved yet');
  assert.equal(a.unlockId, ctx.provenance.unlockId);
  h.store.close();
});

test('should end a claimed attempt as SIGN_FAILED, never SIGNED, when the signer is released before it signs', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  const realClaim = ctx.lwStore.claimSigning;
  ctx.lwStore.claimSigning = (args) => {
    const out = realClaim(args);
    ctx.signer.disable('USER');
    return out;
  };
  const { plan } = await click(ctx, 'lw-prov-signfail');
  ctx.lwStore.claimSigning = realClaim;
  const attempts = ctx.lwStore.listSignAttempts({ planId: plan.planId });
  assert.deepEqual(attempts.map((a) => [a.state, a.reasonCode]), [['SIGN_FAILED', 'SIGN_ERROR']]);
  assert.equal(attempts[0].signedAt, null);
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];
  assert.equal(operationRow(h, op.operationId).broadcast_state, 'PREPARED');
  assert.equal(operationRow(h, op.operationId).signed_tx, null);
  assert.equal(transfers(h).length, 0);
  h.store.close();
});

test('should keep neither the signed copy nor a SIGNED record, and broadcast nothing, when saving the SIGNED record fails', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  const realMark = ctx.lwStore.markSignAttemptSigned;
  ctx.lwStore.markSignAttemptSigned = () => { throw Error('disk full (test)'); };
  const { plan } = await click(ctx, 'lw-prov-savefail');
  ctx.lwStore.markSignAttemptSigned = realMark;
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];
  assert.equal(operationRow(h, op.operationId).broadcast_state, 'PREPARED', 'the signed copy was rolled back with it');
  assert.equal(operationRow(h, op.operationId).signed_tx, null);
  assert.deepEqual(ctx.lwStore.listSignAttempts({ planId: plan.planId }).map((a) => [a.state, a.reasonCode]), [['SIGN_FAILED', 'SIGNATURE_NOT_SAVED']]);
  assert.equal(transfers(h).length, 0);
  assert.equal(h.tokens[B] ?? 0n, 0n);
  h.store.close();
});

test('should not save or broadcast a signature whose CLAIMED record disappeared before saving', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  afterSign(ctx, (_signed, operationId) => {
    h.store.db.prepare('DELETE FROM lw_sign_attempts WHERE operation_id = ?').run(operationId);
  });
  const { plan, text } = await click(ctx, 'lw-prov-missing');
  assert.match(text, /签名来源记录缺失/);
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];
  assert.equal(operationRow(h, op.operationId).signed_tx, null);
  assert.equal(count(h, 'lw_sign_attempts'), 0);
  assert.equal(transfers(h).length, 0);
  h.store.close();
});

test('should hold the first broadcast of a stored signature once its unlock ended, also after a later unlock', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  afterSign(ctx, () => { ctx.lwStore.closeUnlock(ctx.provenance.unlockId, 'USER'); });
  const first = await click(ctx, 'lw-prov-held-01');
  assert.match(first.text, /原签名所属的解锁已结束.*不首次广播/);
  const op = h.ops(first.plan.sponsorId, 'SERVER_TRANSFER')[0];
  assert.equal(operationRow(h, op.operationId).broadcast_state, 'SIGNED', 'the saved signature is kept');
  assert.equal(transfers(h).length, 0);

  await unlockAgain(h, ctx);
  await click(ctx, 'lw-prov-held-01');
  assert.equal(transfers(h).length, 0, 'a new unlock does not authorize the old signature');
  const [a] = ctx.lwStore.listSignAttempts({ operationId: op.operationId });
  assert.equal(a.unlockId, ctx.provenance.unlockId, 'the original unlockId is kept');
  assert.equal(a.broadcastReleasedAt, null);
  h.store.close();
});

test('should keep the earlier attempt with its unlockId when a later unlock re-claims an unsaved signature', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  const { sign, operationId } = await stoppedAtSign(ctx, 'lw-prov-reclaim');
  await sign();
  ctx.lwStore.closeUnlock(ctx.provenance.unlockId, 'USER');
  await assert.rejects(sign(), /本次解锁已结束/, 'the old signer cannot claim again');

  const again = await unlockAgain(h, ctx);
  const signed = await sign(again.signer);
  assert.equal(signed.signature.length, 1);
  const attempts = ctx.lwStore.listSignAttempts({ operationId });
  assert.deepEqual(attempts.map((a) => [a.state, a.unlockId]), [
    ['SUPERSEDED', ctx.provenance.unlockId],
    ['CLAIMED', again.provenance.unlockId],
  ]);
  assert.equal(ctx.lwStore.getSigningClaim(operationId).unlockId, again.provenance.unlockId);
  h.store.close();
});

test('should never sign a second copy of an operation and keep exactly one SIGNED record', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h, { provenance: true });
  const { plan } = await click(ctx, 'lw-prov-replay');
  assert.equal(plan.state, 'SUCCESS');
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];
  await assert.rejects(ctx.signer.signApprovedPlan(plan.planId, { operationId: op.operationId }), /已有签名副本/);
  await click(ctx, 'lw-prov-replay');
  assert.deepEqual(ctx.lwStore.listSignAttempts({ operationId: op.operationId }).map((a) => a.state), ['SIGNED']);
  assert.equal(transfers(h).length, 1);
  h.store.close();
});

test('should create no plan, claim or SIGNED record when the service runs without broadcast', async () => {
  const h = newHarness({ broadcastEnabled: false });
  const ctx = await bootLocalWallet(h, { provenance: true });
  await assert.rejects(ctx.service.submitTransfer(ctx.session, body('lw-prov-nobcast')), /未启用广播/);
  assert.equal(count(h, 'lw_plans'), 0);
  assert.equal(count(h, 'lw_sign_claims'), 0);
  assert.equal(count(h, 'lw_sign_attempts'), 0);
  assert.equal(count(h, 'sponsor_operations'), 0);
  h.store.close();
});

test('should report a transaction signed without provenance records as incomplete, never inferred from the current setup', async () => {
  const h = newHarness();
  const ctx = await bootLocalWallet(h);
  const { plan } = await click(ctx, 'lw-prov-legacy');
  assert.equal(plan.state, 'SUCCESS');
  const op = h.ops(plan.sponsorId, 'SERVER_TRANSFER')[0];
  const report = buildTxProvenanceReport(h.store.db, op.txID);
  assert.equal(report.verdict, 'INCOMPLETE');
  assert.match(formatTxProvenanceLines(report).join('\n'), /结论：来源记录不完整（来源记录不完整：没有签名来源记录）/);
  const view = (await ctx.service.taskStatus(ctx.session, { planId: plan.planId })).plan;
  assert.equal(view.keyProvenance, null);
  assert.deepEqual(provenanceLines(view), ['签名来源关联：来源记录不完整（该笔没有签名来源记录）']);

  assert.equal(buildTxProvenanceReport(h.store.db, 'not-a-txid').verdict, 'INVALID_TXID');
  assert.equal(buildTxProvenanceReport(h.store.db, 'ef'.repeat(32)).verdict, 'NOT_FOUND');
  assert.match(formatTxProvenanceLines(buildTxProvenanceReport(h.store.db, 'ef'.repeat(32))).join(), /来源记录不完整/);
  h.store.close();
});
