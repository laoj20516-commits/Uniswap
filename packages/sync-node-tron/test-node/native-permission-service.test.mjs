import test from 'node:test';
import assert from 'node:assert/strict';
import { usdtTransferCalldata } from '../scripts/native-permission-core.mjs';
import {
  A, B, KEY_A, KEY_K, KEY_OUT, K, NILE_CHAIN_ID, OUTSIDER, R, UPDATE_FEE, USDT, USDT_ORIGIN, WINDOW,
  accountOf, business, defaultActive, harness, ownerPermission, signWith, toAddress, usdtContractReply,
} from './helpers/native-harness.mjs';

const setupBody = (requestId, extra = {}) => ({ requestId, owner: A, signer: K, ...extra });
const transferBody = (requestId, extra = {}) => ({ requestId, owner: A, signer: K, recipient: B, amount: '1.5', ...extra });
const withBusiness = (extra = {}) => harness({ ownerAccount: accountOf(A, { actives: [defaultActive, business(3)] }), ...extra });

// ------------------------------------------------------------------ setup

test('should fund the fee gap once, delegate bandwidth, and read the business id from chain after A signs', async () => {
  const h = harness();
  const prepared = await h.native.setupPrepare(setupBody('setup-ok-1'));
  assert.equal(prepared.next.kind, 'PERMISSION_UPDATE');
  assert.equal(prepared.next.permissionId, 0);
  assert.equal(prepared.next.expectedPermissionId, 3);
  assert.equal(h.ops(prepared.sponsorId, 'FUND_TRX').length, 1);
  assert.equal(h.ops(prepared.sponsorId, 'FUND_TRX')[0].expected.amountSun, String(UPDATE_FEE));
  assert.deepEqual(h.ops(prepared.sponsorId, 'DELEGATE').map((o) => o.resource), ['BANDWIDTH']);

  // Wallet closed and reopened: same requestId returns the same unsigned update, nothing is funded or delegated again.
  const again = await h.native.setupPrepare(setupBody('setup-ok-1'));
  assert.equal(again.next.operationId, prepared.next.operationId);
  assert.equal(h.ops(prepared.sponsorId, 'FUND_TRX').length, 1);
  assert.equal(h.ops(prepared.sponsorId, 'DELEGATE').length, 1);

  const out = await h.native.setupBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) });
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.equal(out.permissionId, 3);
  assert.equal(out.receipt.evidence.ok, true);
  assert.deepEqual(h.accounts[A].active_permission.map((p) => [p.id, p.permission_name]), [[2, 'active'], [3, 'business']]);
  assert.deepEqual(h.accounts[A].owner_permission.keys, ownerPermission.keys);
  assert.equal(h.accounts[A].balance, 0);

  const status = await h.native.taskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(status.done, true);
  assert.equal(status.permissionId, 3);
  assert.equal(prepared.settlement.fixedFee.expectedSun, String(UPDATE_FEE));
  assert.equal(prepared.settlement.fixedFee.chargedSun, null);
  assert.deepEqual(
    [status.settlement.fixedFee.updateAccountPermissionFeeSun, status.settlement.fixedFee.multiSignFeeSun, status.settlement.fixedFee.chargedSun],
    [String(UPDATE_FEE), '0', String(UPDATE_FEE)],
  );
  assert.equal(status.settlement.fixedFee.matchesExpected, true);
  const repeat = await h.native.setupBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) });
  assert.equal(repeat.idempotent, true);
  assert.equal(h.sent('AccountPermissionUpdateContract').length, 1);
  assert.equal(h.sent('TransferContract').length, 1);
  h.store.close();
});

test('should resume the open setup task after a network error, even under a new requestId, without funding twice', async () => {
  const h = harness();
  const realChainParameter = h.chain.chainParameter;
  h.chain.chainParameter = async () => {
    h.chain.chainParameter = realChainParameter;
    throw Error('wallet/getchainparameters: network error ECONNRESET talking to https://nile.trongrid.io (after 3 attempts)');
  };
  await assert.rejects(h.native.setupPrepare(setupBody('setup-net-1')), /ECONNRESET/);
  const stalled = h.store.getTaskByRequest('setup-net-1');
  assert.equal(stalled.approvalState, 'PREPARING');
  assert.equal(h.broadcasts.length, 0);

  // Page reloaded: the new requestId lands on the same open A + K setup task instead of a conflict.
  const resumed = await h.native.setupPrepare(setupBody('setup-net-2'));
  assert.equal(resumed.resumedSponsorId, stalled.sponsorId);
  assert.equal(resumed.next.kind, 'PERMISSION_UPDATE');
  assert.equal(h.store.getTaskByRequest('setup-net-2'), null);
  assert.equal(h.ops(stalled.sponsorId, 'FUND_TRX').length, 1);
  assert.equal(h.ops(stalled.sponsorId, 'DELEGATE').length, 1);

  const again = await h.native.setupPrepare(setupBody('setup-net-1'));
  assert.equal(again.next.operationId, resumed.next.operationId);
  assert.equal(h.sent('TransferContract').length, 1);
  assert.equal(h.sent('DelegateResourceContract').length, 1);
  h.store.close();
});

test('should still report a conflict instead of resuming when the open task is a transfer', async () => {
  const h = harness({ ownerAccount: accountOf(A, { balance: 0, actives: [defaultActive, business(3)] }) });
  const transfer = await h.native.transferPrepare(transferBody('transfer-open-1'));
  assert.ok(transfer.sponsorId);
  h.accounts[A].active_permission = [defaultActive];
  const c = await h.native.setupPrepare(setupBody('setup-after-transfer-1'));
  assert.equal(c.conflict.sponsorId, transfer.sponsorId);
  assert.equal(c.resumedSponsorId, undefined);
  h.store.close();
});

test('should reuse an identical business permission and report a same-name different one without building', async () => {
  const reuse = harness({ ownerAccount: accountOf(A, { actives: [defaultActive, business(3)] }) });
  const r = await reuse.native.setupPrepare(setupBody('setup-reuse-1'));
  assert.equal(r.reused, true);
  assert.equal(r.permissionId, 3);
  assert.equal(reuse.broadcasts.length, 0);
  assert.equal(reuse.store.getTaskByRequest('setup-reuse-1'), null);

  const conflict = harness({ ownerAccount: accountOf(A, { actives: [defaultActive, business(3, { threshold: 2, keys: [{ address: K, weight: 2 }] })] }) });
  const c = await conflict.native.setupPrepare(setupBody('setup-conflict-1'));
  assert.equal(c.conflict, true);
  assert.match(c.diff.join(';'), /threshold 2/);
  assert.equal(conflict.broadcasts.length, 0);
  reuse.store.close();
  conflict.store.close();
});

test('should reject a permission update signed by K instead of A\'s owner key without storing it', async () => {
  const h = harness();
  const prepared = await h.native.setupPrepare(setupBody('setup-wrong-1'));
  await assert.rejects(
    h.native.setupBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) }),
    /owner 门槛/,
  );
  assert.equal(h.store.getOperation(prepared.next.operationId).broadcastState, 'PREPARED');
  assert.equal(h.sent('AccountPermissionUpdateContract').length, 0);
  h.store.close();
});

// ------------------------------------------------------------------ transfer

test('should transfer A → B under the live business id with K\'s signature and confirm the Transfer event', async () => {
  const h = withBusiness();
  const prepared = await h.native.transferPrepare(transferBody('xfer-ok-1'));
  assert.equal(prepared.next.kind, 'NATIVE_TRANSFER');
  assert.equal(prepared.next.permissionId, 3);
  assert.match(prepared.next.display, /从 A .* 转出 1\.5 USDT，收款人 B .*使用 business 权限/);
  assert.equal(prepared.next.tx.raw_data.contract[0].Permission_id, 3);
  assert.equal(prepared.next.tx.raw_data.contract[0].parameter.value.data, usdtTransferCalldata({ toHex41: B, amount: 1_500_000n }).slice(2));
  assert.deepEqual(h.ops(prepared.sponsorId, 'DELEGATE').map((o) => o.resource), ['BANDWIDTH', 'ENERGY']);
  assert.equal(h.ops(prepared.sponsorId, 'FUND_TRX').length, 0);

  const out = await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) });
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.equal(out.receipt.evidence.ok, true);
  assert.equal(h.tokens[A], 8_500_000n);
  assert.equal(h.tokens[B], 1_500_000n);
  const landed = h.sent('TriggerSmartContract');
  assert.equal(landed.length, 1);
  assert.equal(h.store.getOperation(prepared.next.operationId).signedTx.signature.length, 1);

  const done = await h.native.taskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(done.done, true);
  assert.equal(done.transfer.permissionId, 3);
  const again = await h.native.transferPrepare(transferBody('xfer-ok-1'));
  assert.equal(again.done, true);
  assert.equal(h.sent('TriggerSmartContract').length, 1);
  assert.equal(h.ops(prepared.sponsorId, 'DELEGATE').length, 2);
  h.store.close();
});

test('should reject signatures from anyone but K, a tampered reply, and a changed permission id', async () => {
  const h = withBusiness();
  const prepared = await h.native.transferPrepare(transferBody('xfer-reject-1'));
  const call = (signed) => h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed });
  await assert.rejects(call(signWith(KEY_A, prepared.next.tx)), /不是 K/);
  await assert.rejects(call(signWith(KEY_OUT, prepared.next.tx)), /不是 K/);
  const tampered = signWith(KEY_K, prepared.next.tx);
  tampered.raw_data_hex = tampered.raw_data_hex.replace(B.slice(2), OUTSIDER.slice(2));
  await assert.rejects(call(tampered), /不一致/);
  const otherTx = { ...signWith(KEY_K, prepared.next.tx), txID: 'ab'.repeat(32) };
  await assert.rejects(call(otherTx), /不一致/);
  assert.equal(h.store.getOperation(prepared.next.operationId).broadcastState, 'PREPARED');

  // Business permission replaced on chain after prepare (same name, now id 4): getsignweight fails under id 3.
  h.accounts[A].active_permission = [defaultActive, { ...defaultActive, id: 3, permission_name: 'ops' }, business(4)];
  await assert.rejects(call(signWith(KEY_K, prepared.next.tx)), /getsignweight/);
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();
});

test('should refuse a node-built transfer whose recipient, amount, owner or token differs from the request', async () => {
  for (const [label, hook] of [
    ['recipient', (t) => ({ ...t, data: usdtTransferCalldata({ toHex41: OUTSIDER, amount: 1_500_000n }) })],
    ['amount', (t) => ({ ...t, data: usdtTransferCalldata({ toHex41: B, amount: 1_500_001n }) })],
    ['owner', (t) => ({ ...t, ownerHex41: OUTSIDER })],
    ['token', (t) => ({ ...t, targetHex41: '41' + 'ab'.repeat(20) })],
  ]) {
    const h = withBusiness({ buildHook: hook });
    await assert.rejects(h.native.transferPrepare(transferBody(`xfer-tamper-${label}`)), /built transfer failed checks/, label);
    const task = h.store.getTaskByRequest(`xfer-tamper-${label}`);
    assert.equal(h.ops(task.sponsorId, 'NATIVE_TRANSFER').length, 0, label);
    h.store.close();
  }
});

test('should wait for staked bandwidth instead of counting A\'s free bandwidth, and build nothing meanwhile', async () => {
  const h = withBusiness({ canB: 0n });
  const out = await h.native.transferPrepare(transferBody('xfer-wait-1'));
  assert.equal(out.waitingCapacity, true);
  assert.equal(out.next, null);
  assert.equal(out.shortfall.resource, 'BANDWIDTH');
  assert.equal(h.ops(out.sponsorId, 'NATIVE_TRANSFER').length, 0);
  assert.equal(h.ops(out.sponsorId, 'DELEGATE').length, 0);
  assert.equal(h.res.freeNetLimit, 600);
  h.store.close();
});

test('should rebuild after an unsigned transfer expires (wallet closed) without delegating again', async () => {
  const h = withBusiness();
  const first = await h.native.transferPrepare(transferBody('xfer-expire-1'));
  h.clock.now += WINDOW + 1_000;
  const second = await h.native.transferPrepare(transferBody('xfer-expire-1'));
  assert.notEqual(second.next.txID ?? second.next.tx.txID, first.next.tx.txID);
  assert.equal(h.store.getOperation(first.next.operationId).broadcastState, 'EXPIRED');
  assert.equal(h.ops(first.sponsorId, 'DELEGATE').length, 2);
  const out = await h.native.transferBroadcast({ sponsorId: second.sponsorId, operationId: second.next.operationId, signed: signWith(KEY_K, second.next.tx) });
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.equal(h.sent('TriggerSmartContract').length, 1);
  h.store.close();
});

test('should not rebuild while a signed copy could still land, and rebuild only once it expired and is not on chain', async () => {
  const h = withBusiness();
  const prepared = await h.native.transferPrepare(transferBody('xfer-signed-1'));
  // Signature recorded, but A's USDT dropped so the broadcast is held.
  h.tokens[A] = 0n;
  const held = await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) });
  assert.equal(held.signatureKept, true);
  assert.equal(h.store.getOperation(prepared.next.operationId).broadcastState, 'SIGNED');
  h.tokens[A] = 10_000_000n;

  h.clock.now += WINDOW; // past the reuse margin, still inside expiration + grace
  const waiting = await h.native.transferPrepare(transferBody('xfer-signed-1'));
  assert.equal(waiting.waitingOldTx, true);
  assert.equal(h.ops(prepared.sponsorId, 'NATIVE_TRANSFER').length, 1);
  await assert.rejects(h.native.cancel({ sponsorId: prepared.sponsorId }), /仍可能上链/);

  h.clock.now += 2 * 60_000;
  const rebuilt = await h.native.transferPrepare(transferBody('xfer-signed-1'));
  assert.ok(rebuilt.next);
  assert.notEqual(rebuilt.next.tx.txID, prepared.next.tx.txID);
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();
});

test('should adopt a signed copy found on chain instead of building a second transfer', async () => {
  const h = withBusiness();
  const prepared = await h.native.transferPrepare(transferBody('xfer-adopt-1'));
  h.tokens[A] = 0n;
  const signed = signWith(KEY_K, prepared.next.tx);
  await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed });
  h.tokens[A] = 10_000_000n;
  await h.chain.broadcastOnce(h.store.getOperation(prepared.next.operationId).signedTx); // landed from elsewhere
  h.clock.now += WINDOW;
  const out = await h.native.transferPrepare(transferBody('xfer-adopt-1'));
  assert.equal(out.done, true);
  assert.equal(h.ops(prepared.sponsorId, 'NATIVE_TRANSFER').length, 1);
  assert.equal(h.store.getOperation(prepared.next.operationId).chainState, 'SUCCESS');
  assert.equal(h.tokens[B], 1_500_000n);
  h.store.close();
});

test('should resolve a lost broadcast response by the original txID and never send a second transfer', async () => {
  let lose = true;
  const h = withBusiness({
    broadcastHook: (signed, type) => (type === 'TriggerSmartContract' && lose ? { response: { result: null, error: 'socket hang up' }, land: false } : null),
  });
  const prepared = await h.native.transferPrepare(transferBody('xfer-lost-1'));
  const out = await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) });
  assert.equal(out.receipt.broadcastState, 'UNKNOWN');
  assert.equal(out.state ?? out.approvalState, 'UNKNOWN');

  lose = false;
  // Same requestId: the recorded bytes are re-sent unchanged (same txID), then the status query reads the result.
  await h.native.transferPrepare(transferBody('xfer-lost-1'));
  const resolved = await h.native.taskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(resolved.done, true);
  const sends = h.sent('TriggerSmartContract');
  assert.ok(sends.length >= 1);
  assert.ok(sends.every((s) => s.txID === prepared.next.tx.txID));
  assert.equal(h.ops(prepared.sponsorId, 'NATIVE_TRANSFER').length, 1);
  assert.equal(h.tokens[B], 1_500_000n);
  h.store.close();
});

test('should keep the transfer successful and never resend it when resource reclaim fails', async () => {
  const h = withBusiness({
    broadcastHook: (signed, type) => (type === 'UnDelegateResourceContract' ? { response: { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'busy' }, land: false } : null),
  });
  const prepared = await h.native.transferPrepare(transferBody('xfer-reclaim-1'));
  const out = await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) });
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.equal(h.store.getTask(prepared.sponsorId).approvalState, 'SUCCESS');
  const status = await h.native.taskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(status.done, true);
  assert.equal(status.reclaiming, true);
  assert.equal(h.sent('TriggerSmartContract').length, 1);
  assert.equal(h.tokens[B], 1_500_000n);
  h.store.close();
});

test('should keep the task after the wallet declines and let the user cancel it, reclaiming delegated resources', async () => {
  const h = withBusiness();
  const prepared = await h.native.transferPrepare(transferBody('xfer-decline-1'));
  const cancelled = await h.native.cancel({ sponsorId: prepared.sponsorId, reason: 'declined in TronLink' });
  assert.equal(cancelled.approvalState, 'CANCELLED');
  assert.equal(h.store.getOperation(prepared.next.operationId).broadcastState, 'CANCELLED');
  assert.equal(h.sent('UnDelegateResourceContract').length, 2);
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  const late = await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) });
  assert.equal(late.idempotent, true);
  assert.equal(late.broadcast, false);
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();
});

test('should refuse a transfer request that does not match the recorded A / K / B / amount', async () => {
  const h = withBusiness();
  await h.native.transferPrepare(transferBody('xfer-same-1'));
  await assert.rejects(h.native.transferPrepare(transferBody('xfer-same-1', { amount: '2' })), /已用于另一笔请求/);
  await assert.rejects(h.native.transferPrepare(transferBody('xfer-same-1', { recipient: OUTSIDER })), /已用于另一笔请求/);
  await assert.rejects(h.native.transferPrepare(transferBody('xfer-bad-1', { amount: '0' })), /金额/);
  await assert.rejects(h.native.transferPrepare(transferBody('xfer-bad-2', { recipient: A })), /不能是 A/);
  const noPermission = harness();
  await assert.rejects(noPermission.native.transferPrepare(transferBody('xfer-noperm-1')), /先完成权限设置/);
  h.store.close();
  noPermission.store.close();
});

// ------------------------------------------------------------------ A = R

test('should never fund or delegate when A is R itself and wait on A\'s own pools', async () => {
  const h = harness({ provider: A, ownerAccount: accountOf(A, { balance: 200_000_000, actives: [defaultActive, business(3)] }) });
  const waiting = await h.native.transferPrepare(transferBody('self-xfer-1'));
  assert.equal(waiting.waitingCapacity, true);
  assert.match(waiting.message, /同一地址/);
  assert.equal(h.store.listOperations(waiting.sponsorId).length, 0);

  h.res.NetLimit = 1_000;
  h.res.EnergyLimit = 100_000;
  const ready = await h.native.transferPrepare(transferBody('self-xfer-1'));
  assert.equal(ready.next.kind, 'NATIVE_TRANSFER');
  const out = await h.native.transferBroadcast({ sponsorId: ready.sponsorId, operationId: ready.next.operationId, signed: signWith(KEY_K, ready.next.tx) });
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.deepEqual(h.broadcasts.map((x) => x.type), ['TriggerSmartContract']);
  h.store.close();
});

// ------------------------------------------------------------------ WALLET_USDT_TRANSFER: A signs with its own key

const walletBody = (requestId, extra = {}) => ({ requestId, chainId: NILE_CHAIN_ID, owner: A, recipient: B, amount: '1.25', ...extra });

test('should let A sign its own transfer under the owner permission, relay it once and confirm the Transfer event', async () => {
  const h = harness();
  const status = await h.native.walletStatus({ owner: A, chainId: NILE_CHAIN_ID });
  assert.equal(status.networkVerified, true);
  assert.equal(status.plainWallet.ok, true);
  assert.equal(status.usdtBalanceUnits, '10000000');

  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-ok-1'));
  assert.equal(prepared.mode, 'WALLET_USDT_TRANSFER');
  assert.equal(prepared.next.kind, 'WALLET_TRANSFER');
  assert.equal(prepared.next.permissionId, 0);
  assert.equal(prepared.next.callerMustBe, 'T' + A.slice(2));
  assert.deepEqual([prepared.next.transfer.amount, prepared.next.transfer.amountText], ['1250000', '1.25 USDT']);
  assert.equal(prepared.transferStatus.code, 'WAITING_SIGNATURE');
  const contract = prepared.next.tx.raw_data.contract[0];
  assert.equal(contract.Permission_id, undefined);
  assert.equal(contract.parameter.value.owner_address, A);
  assert.equal(contract.parameter.value.contract_address, USDT.hex41);
  assert.equal(contract.parameter.value.data, usdtTransferCalldata({ toHex41: B, amount: 1_250_000n }).slice(2));
  assert.equal(contract.parameter.value.call_value, 0);
  assert.equal(h.ops(prepared.sponsorId, 'FUND_TRX').length, 0);
  assert.equal(h.ops(prepared.sponsorId, 'PERMISSION_UPDATE').length, 0);

  const out = await h.native.walletTransferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) });
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.equal(out.receipt.evidence.ok, true);
  assert.equal(out.transferStatus.code, 'SUCCESS');
  assert.equal(h.tokens[A], 8_750_000n);
  assert.equal(h.tokens[B], 1_250_000n);
  assert.equal(h.store.getOperation(prepared.next.operationId).signedTx.signature.length, 1);

  const done = await h.native.walletTaskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(done.done, true);
  assert.equal(done.transfer.transferEventVerified, true);
  assert.equal(done.transfer.permissionId, 0);
  assert.equal(done.settlement.fixedFee.kind, 'WALLET_TRANSFER');
  assert.deepEqual([done.settlement.fixedFee.updateAccountPermissionFeeSun, done.settlement.fixedFee.multiSignFeeSun, done.settlement.fixedFee.expectedSun], [null, '0', '0']);
  assert.equal(done.settlement.funding.totalSun, '0');

  const again = await h.native.walletTransferPrepare(walletBody('wallet-ok-1'));
  assert.equal(again.done, true);
  assert.equal(h.sent('TriggerSmartContract').length, 1);
  assert.equal(h.sent('AccountPermissionUpdateContract').length, 0);
  h.store.close();
});

test('should refuse a wallet transfer when TronLink or the server node is not on the service network', async () => {
  const h = harness();
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-net-1', { chainId: 728126428 })), /不是本服务的/);
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-net-2', { chainId: undefined })), /缺失/);
  await assert.rejects(h.native.walletStatus({ owner: A, chainId: '3448148188x' }), /不是本服务的/);
  const offNode = harness({ serviceDeps: { assertNetwork: async () => 728126428 } });
  await assert.rejects(offNode.native.walletTransferPrepare(walletBody('wallet-net-3')), /服务端节点/);
  const badDecimals = harness({ serviceDeps: { readTokenDecimals: async () => 18 } });
  await assert.rejects(badDecimals.native.walletTransferPrepare(walletBody('wallet-dec-1')), /decimals/);
  for (const x of [h, offNode, badDecimals]) {
    assert.equal(x.store.listOpenTasks().length, 0);
    assert.equal(x.broadcasts.length, 0);
    x.store.close();
  }
});

test('should refuse native multi-sign or replaced-owner accounts instead of treating them as single-signer', async () => {
  const cases = [
    ['multi-sign owner', { permission_name: 'owner', threshold: 2, keys: [{ address: A, weight: 1 }, { address: K, weight: 1 }] }],
    ['extra owner key', { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }, { address: K, weight: 1 }] }],
    ['replaced owner', { permission_name: 'owner', threshold: 1, keys: [{ address: K, weight: 1 }] }],
    ['weight below threshold', { permission_name: 'owner', threshold: 2, keys: [{ address: A, weight: 1 }] }],
  ];
  for (const [label, owner] of cases) {
    const h = harness({ ownerAccount: accountOf(A, { owner }) });
    const status = await h.native.walletStatus({ owner: A, chainId: NILE_CHAIN_ID });
    assert.equal(status.plainWallet.ok, false, label);
    assert.match(status.plainWallet.problems.join(), /不是普通单签钱包/, label);
    await assert.rejects(h.native.walletTransferPrepare(walletBody(`wallet-multi-${label.replace(/\W/g, '')}`)), /不是普通单签钱包/, label);
    assert.equal(h.store.listOpenTasks().length, 0, label);
    assert.equal(h.broadcasts.length, 0, label);
    h.store.close();
  }
});

test('should convert amounts exactly and refuse bad amounts, addresses and an insufficient balance without a task', async () => {
  const h = harness();
  const exact = await h.native.walletTransferPrepare(walletBody('wallet-exact-1', { amount: '0.000001' }));
  assert.equal(h.store.getOperation(exact.next.operationId).expected.amount, '1');
  await h.native.walletCancel({ sponsorId: exact.sponsorId });

  for (const amount of ['0', '0.0000001', '-1', '1e3', '1,5', 'abc', '', ' ']) {
    await assert.rejects(h.native.walletTransferPrepare(walletBody(`wallet-amt-${Buffer.from(amount).toString('hex') || 'empty'}`, { amount })), /金额/, JSON.stringify(amount));
  }
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-addr-1', { recipient: 'TNotAnAddress' })), /not a TRON address/);
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-addr-2', { recipient: A })), /不能是 A/);
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-bal-1', { amount: '10.000001' })), /余额 10 USDT 不足 10\.000001 USDT/);
  assert.equal(h.store.listOpenTasks().length, 0);
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();
});

const virtualTo = (virtualHex41, receiverHex41, chainId = NILE_CHAIN_ID) => [{
  chainId,
  network: 'nile',
  virtual: { base58: 'T' + virtualHex41.slice(2), hex41: virtualHex41 },
  receiver: { base58: 'T' + receiverHex41.slice(2), hex41: receiverHex41 },
}];

test('should pay the mapped receiver when B is a virtual deposit address and confirm Transfer.to is the receiver', async () => {
  const h = harness({ serviceDeps: { virtualAddresses: virtualTo(OUTSIDER, B) } });
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-virtual-1', { recipient: 'T' + OUTSIDER.slice(2) }));
  assert.equal(prepared.next.tx.raw_data.contract[0].parameter.value.data, usdtTransferCalldata({ toHex41: B, amount: 1_250_000n }).slice(2));
  assert.deepEqual([prepared.next.transfer.to, prepared.next.transfer.virtualTo], ['T' + B.slice(2), 'T' + OUTSIDER.slice(2)]);
  assert.match(prepared.next.display, /给 B T[0-9a-f]{40}（由虚拟收款地址 T[0-9a-f]{40} 解析）/);
  assert.equal(h.store.getOperation(prepared.next.operationId).expected.toHex41, B);

  const again = await h.native.walletTransferPrepare(walletBody('wallet-virtual-1', { recipient: B }));
  assert.equal(again.next.operationId, prepared.next.operationId);

  const out = await h.native.walletTransferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) });
  assert.equal(out.receipt.evidence.ok, true);
  const done = await h.native.walletTaskStatus({ sponsorId: prepared.sponsorId });
  assert.deepEqual([done.transfer.to, done.transfer.virtualTo, done.transfer.transferEventVerified], ['T' + B.slice(2), 'T' + OUTSIDER.slice(2), true]);
  assert.equal(h.tokens[B], 1_250_000n);
  assert.equal(h.tokens[OUTSIDER], undefined);
  h.store.close();
});

test('should keep a non-virtual B unchanged, ignore a mapping for another chainId, and refuse a virtual B whose receiver is A', async () => {
  const h = harness({ serviceDeps: { virtualAddresses: [...virtualTo(OUTSIDER, A), ...virtualTo(OUTSIDER, B, 728126428)] } });
  const plain = await h.native.walletTransferPrepare(walletBody('wallet-virtual-plain-1'));
  assert.equal(plain.next.transfer.virtualTo, null);
  assert.equal(h.store.getOperation(plain.next.operationId).expected.toHex41, B);
  assert.equal(h.store.getTask(plain.sponsorId).details.virtualRecipientBase58, undefined);
  await h.native.walletCancel({ sponsorId: plain.sponsorId });
  // Nile table maps OUTSIDER → A (self); mainnet mapping to B must not apply.
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-virtual-self-1', { recipient: OUTSIDER })), /不能是 A/);
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-virtual-bad-1', { recipient: '' })), /not a TRON address/);
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();
});

test('should resolve a virtual B under the business permission the same way as the wallet path', async () => {
  const h = withBusiness({ serviceDeps: { virtualAddresses: virtualTo(OUTSIDER, B) } });
  const prepared = await h.native.transferPrepare(transferBody('xfer-virtual-1', { recipient: OUTSIDER }));
  assert.equal(prepared.next.tx.raw_data.contract[0].parameter.value.data, usdtTransferCalldata({ toHex41: B, amount: 1_500_000n }).slice(2));
  assert.deepEqual([prepared.next.transfer.to, prepared.next.transfer.virtualTo], ['T' + B.slice(2), 'T' + OUTSIDER.slice(2)]);
  const out = await h.native.transferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_K, prepared.next.tx) });
  assert.equal(out.receipt.evidence.ok, true);
  assert.equal(h.tokens[B], 1_500_000n);
  assert.equal(h.tokens[OUTSIDER], undefined);
  h.store.close();
});

test('should resolve a virtual B on the server-signed estimate and start path', async () => {
  const h = harness({ serviceDeps: { virtualAddresses: virtualTo(OUTSIDER, B) }, contractReply: usdtContractReply() });
  const est = await h.native.serverTransferEstimate({ ownerHex41: A, recipientHex41: OUTSIDER, amount: 1_250_000n });
  assert.equal(est.enoughBalance, true);
  const started = await h.native.serverTransferStart({
    requestId: 'server-virtual-1', planId: 'plan-virtual-1', ownerHex41: A, recipientHex41: OUTSIDER, amount: 1_250_000n,
  });
  assert.equal(started.next.kind, 'SERVER_TRANSFER');
  // SERVER_TRANSFER next has no unsigned tx for the page — the service signs later; the built op still pays B.
  const op = h.store.getOperation(started.next.operationId);
  assert.equal(op.unsignedTx.raw_data.contract[0].parameter.value.data, usdtTransferCalldata({ toHex41: B, amount: 1_250_000n }).slice(2));
  assert.deepEqual([started.next.transfer.to, started.next.transfer.virtualTo], ['T' + B.slice(2), 'T' + OUTSIDER.slice(2)]);
  assert.equal(h.store.getTask(started.sponsorId).details.recipientHex41, B);
  await h.native.serverCancel({ sponsorId: started.sponsorId });
  h.store.close();
});

test('should reject a signature from anyone but A and any change to the prepared transaction', async () => {
  const h = harness();
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-tamper-1'));
  const call = (signed) => h.native.walletTransferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed });
  await assert.rejects(call(signWith(KEY_K, prepared.next.tx)), /不是 A/);
  const otherRecipient = signWith(KEY_A, prepared.next.tx);
  otherRecipient.raw_data_hex = otherRecipient.raw_data_hex.replace(B.slice(2), OUTSIDER.slice(2));
  await assert.rejects(call(otherRecipient), /不一致/);
  const otherAmount = signWith(KEY_A, prepared.next.tx);
  otherAmount.raw_data.contract[0].parameter.value.data = usdtTransferCalldata({ toHex41: B, amount: 9_000_000n }).slice(2);
  await assert.rejects(call(otherAmount), /不一致/);
  const reordered = signWith(KEY_A, prepared.next.tx);
  reordered.raw_data = Object.fromEntries(Object.entries(reordered.raw_data).reverse());
  const ok = await call(reordered);
  assert.equal(ok.receipt.chainState, 'SUCCESS');
  assert.equal(h.tokens[B], 1_250_000n);
  assert.equal(h.sent('TriggerSmartContract').length, 1);
  h.store.close();

  const h2 = harness();
  const p2 = await h2.native.walletTransferPrepare(walletBody('wallet-tamper-2'));
  const call2 = (signed) => h2.native.walletTransferBroadcast({ sponsorId: p2.sponsorId, operationId: p2.next.operationId, signed });
  await assert.rejects(call2({ ...signWith(KEY_A, p2.next.tx), txID: 'ab'.repeat(32) }), /不一致/);
  const twoSigs = signWith(KEY_A, p2.next.tx);
  twoSigs.signature.push(KEY_K.sign('0x' + p2.next.tx.txID).serialized.slice(2));
  await assert.rejects(call2(twoSigs), /不一致/);
  const later = { ...structuredClone(p2.next.tx), raw_data: { ...p2.next.tx.raw_data, expiration: p2.next.tx.raw_data.expiration + 3_600_000 } };
  await assert.rejects(call2(signWith(KEY_A, later)), /不一致/);
  assert.equal(h2.store.getOperation(p2.next.operationId).broadcastState, 'PREPARED');
  assert.equal(h2.sent('TriggerSmartContract').length, 0);
  h2.store.close();
});

test('should not broadcast when A\'s owner changes after signing, and refuse other entries\' task ids', async () => {
  const h = harness();
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-owner-change-1'));
  h.accounts[A].owner_permission = { permission_name: 'owner', threshold: 2, keys: [{ address: A, weight: 1 }, { address: K, weight: 1 }] };
  await assert.rejects(
    h.native.walletTransferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) }),
    /getsignweight/,
  );
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();

  const n = withBusiness();
  const native = await n.native.transferPrepare(transferBody('xfer-other-entry-1'));
  await assert.rejects(n.native.walletTaskStatus({ sponsorId: native.sponsorId }), /unknown sponsorId/);
  await assert.rejects(n.native.walletCancel({ sponsorId: native.sponsorId }), /unknown sponsorId/);
  await assert.rejects(n.native.walletTransferBroadcast({ sponsorId: native.sponsorId, operationId: native.next.operationId, signed: signWith(KEY_A, native.next.tx) }), /unknown sponsorId/);
  assert.equal(n.sent('TriggerSmartContract').length, 0);
  n.store.close();
});

test('should keep the task after the wallet declines, resume it by requestId, and cancel without a transfer', async () => {
  const h = harness();
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-decline-1'));
  const resumed = await h.native.walletTransferPrepare(walletBody('wallet-decline-1'));
  assert.equal(resumed.next.operationId, prepared.next.operationId);
  await assert.rejects(h.native.walletTransferPrepare(walletBody('wallet-decline-1', { amount: '2' })), /已用于另一笔请求/);
  const conflict = await h.native.walletTransferPrepare(walletBody('wallet-decline-2'));
  assert.equal(conflict.conflict.sponsorId, prepared.sponsorId);
  const cancelled = await h.native.walletCancel({ sponsorId: prepared.sponsorId, reason: 'declined in TronLink' });
  assert.equal(cancelled.transferStatus.code, 'CANCELLED');
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  assert.ok(h.sent('UnDelegateResourceContract').length >= 1);
  h.store.close();
});

const energyDelegates = (h, sponsorId) => h.ops(sponsorId, 'DELEGATE').filter((o) => o.resource === 'ENERGY');

test('should skip the energy delegation when the origin covers the call, and add it after signing if the origin ran dry', async () => {
  const h = harness({ contractReply: usdtContractReply(), originRes: { EnergyLimit: 3_400_000, EnergyUsed: 0 } });
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-origin-1'));
  const expected = h.store.getOperation(prepared.next.operationId).expected;
  assert.equal(expected.energyTotalNeedPoints, '16800');
  assert.equal(expected.energyNeedPoints, '0');
  assert.deepEqual([expected.energySplit.userPercent, expected.energySplit.originCoveredPoints, expected.energySplit.conservative], [0, '16800', false]);
  assert.equal(energyDelegates(h, prepared.sponsorId).length, 0);

  h.originRes.EnergyUsed = h.originRes.EnergyLimit - 10_000;
  const out = await h.native.walletTransferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) });
  assert.deepEqual([out.energySplit.originAvailablePoints, out.energySplit.originCoveredPoints, out.energySplit.callerNeedPoints], ['10000', '5000', '11800']);
  assert.equal(energyDelegates(h, prepared.sponsorId).length, 1);
  assert.equal(out.receipt.chainState, 'SUCCESS');
  assert.equal(h.sent('TriggerSmartContract').length, 1);
  h.store.close();
});

test('should budget the whole energy for A when the contract terms or the origin energy cannot be read', async () => {
  const cases = [
    ['getcontract fails', { contractReply: 'throw' }, /ECONNRESET/],
    ['reply is another contract', { contractReply: usdtContractReply({ contract_address: A }) }, /terms unknown/],
    ['origin resource error', { contractReply: usdtContractReply(), originRes: { Error: 'BadItemException' } }, /origin energy unknown/],
  ];
  for (const [label, opts, reason] of cases) {
    const h = harness(opts);
    const prepared = await h.native.walletTransferPrepare(walletBody(`wallet-conservative-${label.replace(/\W/g, '')}`));
    const e = h.store.getOperation(prepared.next.operationId).expected;
    assert.equal(e.energyNeedPoints, e.energyTotalNeedPoints, label);
    assert.equal(e.energySplit.conservative, true, label);
    assert.match(e.energySplit.reason, reason, label);
    assert.equal(energyDelegates(h, prepared.sponsorId).length, 1, label);
    h.store.close();
  }
});

test('should reuse existing delegations on resume only after re-reading A\'s available resources', async () => {
  const h = harness();
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-resume-res-1'));
  const delegatesAfterPrepare = h.sent('DelegateResourceContract').length;
  assert.ok(delegatesAfterPrepare >= 1);

  const reused = await h.native.walletTransferPrepare(walletBody('wallet-resume-res-1'));
  assert.equal(reused.resumed, true);
  assert.equal(reused.next.operationId, prepared.next.operationId);
  assert.equal(h.sent('DelegateResourceContract').length, delegatesAfterPrepare);
  assert.match(reused.resourceStatus.phase, /wallet-transfer:resume/);

  h.res.EnergyUsed = h.res.EnergyLimit;
  const topped = await h.native.walletTransferPrepare(walletBody('wallet-resume-res-1'));
  assert.equal(topped.next.operationId, prepared.next.operationId);
  assert.equal(h.sent('DelegateResourceContract').length, delegatesAfterPrepare + 1);
  assert.equal(topped.resourceStatus.energyReady, true);

  h.clock.now += WINDOW - 20_000;
  const rebuilt = await h.native.walletTransferPrepare(walletBody('wallet-resume-res-1'));
  assert.notEqual(rebuilt.next.operationId, prepared.next.operationId);
  assert.equal(h.store.getOperation(prepared.next.operationId).broadcastState, 'EXPIRED');
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();
});

test('should report a cancelled transfer as reclaimed only once the undelegate is confirmed on chain', async () => {
  let loseUndelegate = true;
  const h = harness({
    broadcastHook: (signed, type) => (type === 'UnDelegateResourceContract' && loseUndelegate ? { response: { result: null, error: 'socket hang up' }, land: false } : null),
  });
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-cancel-reclaim-1'));
  assert.equal(prepared.reclaimStatus.code, 'HELD');
  const cancelled = await h.native.walletCancel({ sponsorId: prepared.sponsorId });
  assert.equal(cancelled.transferStatus.code, 'CANCELLED');
  assert.equal(cancelled.reclaimStatus.code, 'PENDING');
  assert.ok(cancelled.reclaimStatus.undelegates.length >= 1);
  assert.ok(Object.values(h.store.listReservations(prepared.sponsorId)).some((r) => r.state !== 'RECLAIMED'));

  loseUndelegate = false;
  const resent = await h.native.walletTaskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(resent.reclaimStatus.code, 'PENDING');
  const undelegateTxIDs = new Set(h.sent('UnDelegateResourceContract').map((x) => x.txID));
  assert.equal(undelegateTxIDs.size, 2);
  const later = await h.native.walletTaskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(new Set(h.sent('UnDelegateResourceContract').map((x) => x.txID)).size, 2);
  assert.equal(later.transferStatus.code, 'CANCELLED');
  assert.equal(later.reclaimStatus.code, 'RECLAIMED');
  assert.equal(later.reclaimStatus.reclaimedSun, later.reclaimStatus.delegatedSun);
  assert.ok(later.reclaimStatus.undelegates.every((o) => o.chainState === 'SUCCESS'));
  assert.equal(h.sent('TriggerSmartContract').length, 0);
  h.store.close();

  const plain = harness();
  const p2 = await plain.native.walletTransferPrepare(walletBody('wallet-cancel-reclaim-2'));
  const c2 = await plain.native.walletCancel({ sponsorId: p2.sponsorId });
  assert.equal(c2.reclaimStatus.code, 'RECLAIMED');
  plain.store.close();
});

test('should resolve a wallet transfer whose broadcast reply was lost by its txID, then rebuild only after expiry', async () => {
  let lose = true;
  const h = harness({
    broadcastHook: (signed, type) => (type === 'TriggerSmartContract' && lose ? { response: { result: null, error: 'socket hang up' }, land: false } : null),
  });
  const prepared = await h.native.walletTransferPrepare(walletBody('wallet-lost-1'));
  const out = await h.native.walletTransferBroadcast({ sponsorId: prepared.sponsorId, operationId: prepared.next.operationId, signed: signWith(KEY_A, prepared.next.tx) });
  assert.equal(out.receipt.broadcastState, 'UNKNOWN');
  assert.equal(out.transferStatus.code, 'UNCONFIRMED');
  lose = false;
  await h.native.walletTransferPrepare(walletBody('wallet-lost-1'));
  const resolved = await h.native.walletTaskStatus({ sponsorId: prepared.sponsorId });
  assert.equal(resolved.done, true);
  assert.ok(h.sent('TriggerSmartContract').every((s) => s.txID === prepared.next.tx.txID));
  assert.equal(h.ops(prepared.sponsorId, 'WALLET_TRANSFER').length, 1);
  assert.equal(h.tokens[B], 1_250_000n);
  h.store.close();

  const e = harness();
  const first = await e.native.walletTransferPrepare(walletBody('wallet-expire-1'));
  e.clock.now += WINDOW + 1_000;
  const second = await e.native.walletTransferPrepare(walletBody('wallet-expire-1'));
  assert.notEqual(second.next.tx.txID, first.next.tx.txID);
  assert.equal(e.store.getOperation(first.next.operationId).broadcastState, 'EXPIRED');
  const late = await e.native.walletTransferBroadcast({ sponsorId: first.sponsorId, operationId: first.next.operationId, signed: signWith(KEY_A, first.next.tx) });
  assert.equal(late.idempotent, true);
  assert.equal(late.broadcast, false);
  const ok = await e.native.walletTransferBroadcast({ sponsorId: second.sponsorId, operationId: second.next.operationId, signed: signWith(KEY_A, second.next.tx) });
  assert.equal(ok.receipt.chainState, 'SUCCESS');
  assert.equal(e.sent('TriggerSmartContract').length, 1);
  e.store.close();
});

test('should ask A = R to top up its own TRX for the permission fee instead of transferring to itself', async () => {
  const h = harness({ provider: A, ownerAccount: accountOf(A, { balance: 5_000_000 }) });
  const out = await h.native.setupPrepare(setupBody('self-setup-1'));
  assert.equal(out.waitingFunds, true);
  assert.match(out.message, /同一地址/);
  assert.equal(h.broadcasts.length, 0);
  h.store.close();
});
