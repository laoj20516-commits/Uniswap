import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { usdtTransferCalldata } from '../scripts/native-permission-core.mjs';
import {
  checkAfterSign,
  checkBeforeSign,
  connectedAccount,
  interpretConnectReply,
  needsPolling,
  receiverConfirmProblems,
  recipientNotice,
  reclaimLine,
  walletChangeAction,
  walletDriftProblems,
} from '../scripts/wallet-transfer-page-core.mjs';

const undelegate = (chainState) => ({ resource: 'ENERGY', txID: 'aa'.repeat(32), broadcastState: 'BROADCAST', chainState });

test('should keep polling a finished or cancelled task until its delegation reclaim is confirmed on chain', () => {
  const pending = { code: 'PENDING', label: '回收已提交，等待链上确认', undelegates: [undelegate('PENDING')] };
  const reclaimed = { code: 'RECLAIMED', label: '已回收（链上确认）', undelegates: [undelegate('SUCCESS')] };
  for (const code of ['SUCCESS', 'CANCELLED']) {
    assert.equal(needsPolling({ transferStatus: { code }, reclaimStatus: pending }), true, code);
    assert.equal(needsPolling({ transferStatus: { code }, reclaimStatus: reclaimed }), false, code);
    assert.equal(needsPolling({ transferStatus: { code }, reclaimStatus: { code: 'NONE' } }), false, code);
  }
  assert.equal(needsPolling({ transferStatus: { code: 'SUBMITTED' } }), true);
  assert.equal(needsPolling({ transferStatus: { code: 'UNCONFIRMED' }, reclaimStatus: { code: 'HELD' } }), true);
  assert.equal(needsPolling(undefined), false);

  assert.match(reclaimLine({ reclaimStatus: pending }), /ENERGY a{64}（PENDING）；页面会继续按回收交易的 txID 查询/);
  assert.match(reclaimLine({ reclaimStatus: reclaimed }), /已回收（链上确认）；回收交易 ENERGY a{64}（SUCCESS）$/);
  assert.equal(reclaimLine({ reclaimStatus: { code: 'HELD', label: '任务仍持有委托' } }), '');
  assert.equal(reclaimLine({}), '');
});

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const KEYS = ['11', '22', '33'].map((b) => new ethers.SigningKey('0x' + b.repeat(32)));
const hex41Of = (key) => '41' + ethers.computeAddress(key).slice(2).toLowerCase();
const [A, K, B] = KEYS.map(hex41Of);
const [KEY_A] = KEYS;
const A58 = 'TA-base58';
const USDT = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const FEE_LIMIT = 100_000_000;
const WINDOW = 10 * 60 * 1000;
const NOW = 1_790_000_000_000;
const AMOUNT = 1_250_000n;
const hexWord = (n) => n.toString(16).padStart(16, '0');

function transferTx({ owner = A, to = B, amount = AMOUNT, permissionId, expiration = NOW + WINDOW } = {}) {
  const calldata = usdtTransferCalldata({ toHex41: to, amount });
  const contract = { type: 'TriggerSmartContract', parameter: { value: { owner_address: owner, contract_address: USDT, data: calldata.slice(2), call_value: 0 } } };
  if (permissionId !== undefined) contract.Permission_id = permissionId;
  const rawHex = '0a02abcd' + owner + USDT + calldata.slice(2) + hexWord(expiration);
  return { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data_hex: rawHex, visible: false, raw_data: { contract: [contract], fee_limit: FEE_LIMIT, expiration } };
}
const signed = (tx, key = KEY_A) => ({ ...structuredClone(tx), signature: [key.sign('0x' + tx.txID).serialized.slice(2)] });
const plainAccount = (owner = { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] }) => ({ address: A, balance: 1, owner_permission: owner });
const nextStep = (patch = {}) => ({ kind: 'WALLET_TRANSFER', permissionId: 0, callerMustBe: A58, tx: transferTx(), ...patch });
const before = (patch = {}, nowMs = NOW) => checkBeforeSign(ethers, {
  next: nextStep(), account: plainAccount(), ownerHex41: A, ownerBase58: A58, tokenHex41: USDT, toHex41: B, amount: AMOUNT,
  feeLimit: FEE_LIMIT, windowMs: WINDOW, nowMs, minRemainingMs: 30_000, ...patch,
}).join('; ');

test('should report a missing TronLink, a rejected or queued connect, and a locked wallet distinctly', () => {
  assert.equal(interpretConnectReply(undefined, { hasTronLink: false }).state, 'UNAVAILABLE');
  assert.equal(interpretConnectReply({ code: 4001, message: 'User rejected' }).state, 'REJECTED');
  assert.equal(interpretConnectReply({ code: 4000 }).state, 'PENDING');
  for (const locked of ['', null, undefined]) {
    const r = interpretConnectReply(locked);
    assert.equal(r.state, 'LOCKED');
    assert.match(r.message, /通行密钥解锁/);
  }
  assert.deepEqual(interpretConnectReply({ code: 200 }), { state: 'CONNECTED', message: null });
  assert.equal(interpretConnectReply(new Error('boom')).state, 'REJECTED');
});

test('should read A only from an unlocked TronLink account', () => {
  assert.equal(connectedAccount(undefined), null);
  assert.equal(connectedAccount({ ready: false, defaultAddress: { base58: A58 } }), null);
  assert.equal(connectedAccount({ ready: true, defaultAddress: false }), null);
  assert.equal(connectedAccount({ ready: true, defaultAddress: { base58: A58 } }), A58);
});

test('should treat TronLink account, node and lock messages as wallet changes and ignore other messages', () => {
  for (const action of ['accountsChanged', 'setAccount', 'setNode', 'disconnect', 'lockWallet']) {
    assert.equal(walletChangeAction({ message: { action } }), action);
  }
  assert.equal(walletChangeAction({ message: { action: 'tabReply' } }), null);
  assert.equal(walletChangeAction({ isTronLink: true }), null);
  assert.equal(walletChangeAction('setAccount'), null);
});

test('should block the plan when the account, the network or the wallet epoch changed after preparing', () => {
  const planned = { address: A58, chainId: 3448148188, epoch: 2 };
  assert.deepEqual(walletDriftProblems({ planned, current: { ...planned } }), []);
  assert.match(walletDriftProblems({ planned, current: { ...planned, address: 'TOther' } }).join(), /不是准备时的 A/);
  assert.match(walletDriftProblems({ planned, current: { ...planned, address: null } }).join(), /没有已解锁的账户/);
  assert.match(walletDriftProblems({ planned, current: { ...planned, chainId: 728126428 } }).join(), /网络/);
  assert.match(walletDriftProblems({ planned, current: { ...planned, epoch: 3 } }).join(), /发生过变化/);
});

test('should accept A\'s own owner-permission transfer and let an unlocked plain wallet sign directly', () => {
  assert.equal(before(), '');
});

test('should refuse to sign anything but A → USDT.transfer(B, amount) under the default owner permission', () => {
  assert.match(before({ next: nextStep({ kind: 'NATIVE_TRANSFER' }) }), /不是钱包转账/);
  assert.match(before({ next: nextStep({ permissionId: 2 }) }), /不是默认 owner 权限/);
  assert.match(before({ next: nextStep({ tx: transferTx({ permissionId: 2 }) }) }), /Permission_id is 2/);
  assert.match(before({ next: nextStep({ callerMustBe: 'TSomeoneElse' }) }), /签名人/);
  assert.match(before({ next: nextStep({ tx: transferTx({ to: K }) }) }), /calldata/);
  assert.match(before({ next: nextStep({ tx: transferTx({ amount: AMOUNT + 1n }) }) }), /calldata/);
  assert.match(before({ next: nextStep({ tx: transferTx({ owner: K }) }) }), /owner_address is not A/);
  assert.match(before({ next: nextStep({ tx: signed(transferTx()) }) }), /already signed/);
});

test('should refuse native multi-sign or a replaced owner before TronLink opens', () => {
  const multi = plainAccount({ permission_name: 'owner', threshold: 2, keys: [{ address: A, weight: 1 }, { address: K, weight: 1 }] });
  assert.match(before({ account: multi }), /不是普通单签钱包/);
  assert.match(before({ account: plainAccount({ permission_name: 'owner', threshold: 1, keys: [{ address: K, weight: 1 }] }) }), /不是普通单签钱包/);
  assert.match(before({ account: { address: B } }), /读不到 A 的权限/);
});

const VIRTUAL_B = { entered: { base58: 'TVirtual', hex41: K }, receiver: { base58: 'TReceiver', hex41: B }, virtual: true };
const PLAIN_B = { entered: { base58: 'TReceiver', hex41: B }, receiver: { base58: 'TReceiver', hex41: B }, virtual: false };

test('should show the real on-chain receiver under the recipient field and warn that direct wallet transfers are not redirected', () => {
  assert.equal(recipientNotice(null), '');
  assert.equal(recipientNotice(PLAIN_B), '实际链上接收地址：TReceiver');
  const notice = recipientNotice(VIRTUAL_B);
  assert.match(notice, /TVirtual 是 SyncNode 虚拟收款地址/);
  assert.match(notice, /实际链上接收地址：TReceiver/);
  assert.match(notice, /在 TronLink 或其他钱包中直接转给 TVirtual，仍会转入该地址本身/);
});

test('should require confirming the exact resolved receiver of a virtual address before preparing', () => {
  assert.match(receiverConfirmProblems(null, null).join(), /不是有效的 TRON 地址/);
  assert.match(receiverConfirmProblems(VIRTUAL_B, null).join(), /请先核对实际链上接收地址 TReceiver 并勾选确认/);
  assert.match(receiverConfirmProblems(VIRTUAL_B, K).join(), /勾选确认/);
  assert.deepEqual(receiverConfirmProblems(VIRTUAL_B, B), []);
  assert.deepEqual(receiverConfirmProblems(PLAIN_B, null), []);
});

test('should refuse to sign a transfer that pays the virtual address instead of its resolved receiver', () => {
  const toHex41 = VIRTUAL_B.receiver.hex41;
  assert.equal(before({ toHex41 }), '');
  assert.match(before({ toHex41, next: nextStep({ tx: transferTx({ to: VIRTUAL_B.entered.hex41 }) }) }), /calldata/);
});

test('should refuse to sign when too little time is left and refuse a signed copy that differs or arrives late', () => {
  const tx = transferTx();
  assert.match(before({}, NOW + WINDOW - 10_000), /剩余有效期 10 秒/);
  assert.deepEqual(checkAfterSign({ prepared: tx, signed: signed(tx), nowMs: NOW, minRemainingMs: 20_000 }), []);
  assert.match(checkAfterSign({ prepared: tx, signed: { ...signed(tx), raw_data_hex: tx.raw_data_hex + '00' }, nowMs: NOW, minRemainingMs: 20_000 }).join(), /不一致/);
  assert.match(checkAfterSign({ prepared: tx, signed: tx, nowMs: NOW, minRemainingMs: 20_000 }).join(), /签名数/);
  assert.match(checkAfterSign({ prepared: tx, signed: signed(tx), nowMs: NOW + WINDOW - 5_000, minRemainingMs: 20_000 }).join(), /接近过期/);
});
