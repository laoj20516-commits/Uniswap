import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareProxyTransfer, signProxyTransfer } from '../scripts/native-proxy-transfer.mjs';
import { createRequire } from 'node:module';
import { TRIGGER_ONLY_OPERATIONS } from '../scripts/gov-core.mjs';
import { DEFAULT_ACTIVE_OPERATIONS } from '../scripts/native-account-core.mjs';
import {
  BUSINESS_OPERATIONS,
  TRC20_TRANSFER_TOPIC,
  accountPermissionSnapshot,
  buildBusinessPermissionPlan,
  businessPermissionProblems,
  checkNativeTransferTx,
  checkPermissionUpdateTx,
  contractTypesOfBitmap,
  findBusinessPermission,
  operationsBitmap,
  ownerSignaturesNeeded,
  parseTokenAmount,
  permissionUpdateFeeSun,
  signWeightProblems,
  snapshotFingerprint,
  tallyAgainstPermission,
  transferEventsOf,
  usdtTransferCalldata,
  verifyNativeTransferTransaction,
  verifyPermissionUpdateResult,
} from '../scripts/native-permission-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const KEYS = ['11', '22', '33', '44'].map((b) => new ethers.SigningKey('0x' + b.repeat(32)));
const hex41Of = (key) => '41' + ethers.computeAddress(key).slice(2).toLowerCase();
const [A, K, B, OUTSIDER] = KEYS.map(hex41Of);
const [KEY_A, KEY_K, , KEY_OUT] = KEYS;
const USDT = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const FEE_LIMIT = 100_000_000;
const WINDOW = 10 * 60 * 1000;
const NOW = 1_790_000_000_000;
const signTx = (key, txID) => key.sign('0x' + txID).serialized.slice(2);
const hexWord = (n) => n.toString(16).padStart(16, '0');
const envelope = (rawHex, extra = {}) => ({ txID: ethers.sha256('0x' + rawHex).slice(2), raw_data_hex: rawHex, visible: false, ...extra });

/** wallet/getaccount shape for A with the default owner/active and optional extra actives. */
function accountOf(extraActives = [], { owner } = {}) {
  return {
    address: A,
    balance: 5_000_000,
    owner_permission: owner ?? { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] },
    active_permission: [
      { type: 'Active', id: 2, permission_name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{ address: A, weight: 1 }] },
      ...extraActives,
    ],
  };
}
const business = (id = 3, patch = {}) => ({
  type: 'Active', id, permission_name: 'business', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: K, weight: 1 }], ...patch,
});

function permissionTx(body, { permissionId, expiration = NOW + WINDOW } = {}) {
  const { visible: _v, ...value } = structuredClone(body);
  const contract = { type: 'AccountPermissionUpdateContract', parameter: { value } };
  if (permissionId !== undefined) contract.Permission_id = permissionId;
  return envelope('0a02abcd' + 'ef'.repeat(8) + hexWord(expiration), { raw_data: { contract: [contract], expiration } });
}

function transferTx({ owner = A, token = USDT, to = B, amount = 1_500_000n, permissionId = 3, callValue, feeLimit = FEE_LIMIT, expiration = NOW + WINDOW, data } = {}) {
  const calldata = data ?? usdtTransferCalldata({ toHex41: to, amount });
  const value = { owner_address: owner, contract_address: token, data: calldata.slice(2) };
  if (callValue !== undefined) value.call_value = callValue;
  const contract = { type: 'TriggerSmartContract', parameter: { value } };
  if (permissionId !== null) contract.Permission_id = permissionId;
  return envelope('0a02abcd' + owner + token + calldata.slice(2) + hexWord(expiration), { raw_data: { contract: [contract], fee_limit: feeLimit, expiration } });
}

const TRANSFER_TERMS = { ownerHex41: A, tokenHex41: USDT, toHex41: B, amount: 1_500_000n, permissionId: 3, feeLimit: FEE_LIMIT };

test('proxy signs the minimum transfer as K while owner stays A; never broadcasts', async () => {
  const chain = {
    assertChain: async () => 3448148188,
    getAccount: async () => accountOf([business(4)]),
    buildTrigger: async (b) => {
      assert.equal(b.ownerHex41, A);
      assert.equal(b.permissionId, 4);
      return transferTx({ amount: 1n, permissionId: 4 });
    },
    signWeight: async () => ({ result: {}, permission: { id: 4, threshold: 1 }, current_weight: 1, approved_list: [K] }),
    broadcastOnce: () => { throw Error('must never broadcast'); },
  };
  const prepared = await prepareProxyTransfer({ chain, ethers, expectedChainId: 3448148188, ownerHex41: A, signerHex41: K, tokenHex41: USDT, toHex41: B, nowMs: NOW, windowMs: WINDOW });
  const options = { chain, ethers, prepared, validateEncoding: () => true, nowMs: NOW };
  const signed = await signProxyTransfer({ ...options, signDigest: async id => signTx(KEY_K, id) });
  assert.equal(signed.tx.raw_data.contract[0].parameter.value.owner_address, A);
  assert.equal(signed.broadcast, false);
  assert.equal(signed.chainVerified, false);
  await assert.rejects(signProxyTransfer({ ...options, signDigest: async id => signTx(KEY_A, id) }), /proxy K/);
  await assert.rejects(signProxyTransfer({ ...options, validateEncoding: () => false, signDigest: () => { throw Error('must not sign'); } }), /encoding/);
  chain.getAccount = async () => accountOf([]);
  await assert.rejects(signProxyTransfer({ ...options, signDigest: () => { throw Error('must not sign'); } }), /no active/);
});

test('should set only bit 31 for TriggerSmartContract (operations[31>>3] |= 1<<(31&7))', () => {
  assert.equal(BUSINESS_OPERATIONS, TRIGGER_ONLY_OPERATIONS);
  assert.equal(BUSINESS_OPERATIONS.slice(6, 8), '80');
  assert.deepEqual(contractTypesOfBitmap(BUSINESS_OPERATIONS), [31]);
  assert.deepEqual(contractTypesOfBitmap(operationsBitmap([0, 1, 31, 46])), [0, 1, 31, 46]);
  assert.throws(() => operationsBitmap([256]), /outside/);
  assert.throws(() => contractTypesOfBitmap('ab'), /32 bytes/);
});

test('should make implicit default permissions explicit and fingerprint any change', () => {
  const implicit = accountPermissionSnapshot({ address: A, balance: 1 }, A);
  const explicit = accountPermissionSnapshot(accountOf(), A);
  assert.equal(snapshotFingerprint(implicit), snapshotFingerprint(explicit));
  assert.notEqual(snapshotFingerprint(explicit), snapshotFingerprint(accountPermissionSnapshot(accountOf([business()]), A)));
  assert.throws(() => accountPermissionSnapshot({}, A), /not found/);
  assert.throws(() => accountPermissionSnapshot({ address: B }, A), /another address/);
});

test('should judge the business permission by its whole content, not by name', () => {
  const snap = (extra) => accountPermissionSnapshot(accountOf(extra), A);
  assert.equal(findBusinessPermission(snap([]), K).status, 'MISSING');
  const match = findBusinessPermission(snap([business(3)]), K);
  assert.deepEqual([match.status, match.permissionId], ['MATCH', 3]);
  const cases = [
    [business(3, { threshold: 2, keys: [{ address: K, weight: 2 }] }), /threshold 2/],
    [business(3, { keys: [{ address: OUTSIDER, weight: 1 }] }), /keys/],
    [business(3, { keys: [{ address: K, weight: 1 }, { address: OUTSIDER, weight: 1 }] }), /keys/],
    [business(3, { operations: DEFAULT_ACTIVE_OPERATIONS }), /operations allow/],
  ];
  for (const [p, pattern] of cases) {
    const found = findBusinessPermission(snap([p]), K);
    assert.equal(found.status, 'CONFLICT');
    assert.match(found.diff.join('; '), pattern);
  }
  assert.equal(findBusinessPermission(snap([business(3), business(4)]), K).status, 'CONFLICT');
  // Same content under another name is not reused.
  const other = findBusinessPermission(snap([business(3, { permission_name: 'ops' })]), K);
  assert.deepEqual([other.status, other.sameContentIds], ['MISSING', [3]]);
});

test('should plan owner + every existing active unchanged, business appended, and predict its id', () => {
  const extra = { type: 'Active', id: 3, permission_name: 'ops', threshold: 2, operations: DEFAULT_ACTIVE_OPERATIONS, keys: [{ address: A, weight: 1 }, { address: OUTSIDER, weight: 1 }] };
  const plan = buildBusinessPermissionPlan({ account: accountOf([extra]), accountHex41: A, signerHex41: K });
  assert.equal(plan.action, 'ADD');
  assert.equal(plan.expectedPermissionId, 4);
  assert.equal(plan.ownerSignaturesNeeded, 1);
  assert.deepEqual(plan.body.owner, { type: 0, permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] });
  assert.deepEqual(plan.body.actives.map((p) => p.permission_name), ['active', 'ops', 'business']);
  assert.equal(plan.body.actives[1].threshold, 2);
  assert.deepEqual(plan.body.actives[2], { type: 2, permission_name: 'business', threshold: 1, operations: BUSINESS_OPERATIONS, keys: [{ address: K, weight: 1 }] });

  assert.equal(buildBusinessPermissionPlan({ account: accountOf([business(3)]), accountHex41: A, signerHex41: K }).action, 'REUSE');
  assert.equal(buildBusinessPermissionPlan({ account: accountOf([business(3, { threshold: 2, keys: [{ address: K, weight: 2 }] })]), accountHex41: A, signerHex41: K }).action, 'CONFLICT');
  const full = Array.from({ length: 7 }, (_, i) => ({ ...extra, id: 3 + i, permission_name: `p${i}` }));
  assert.equal(buildBusinessPermissionPlan({ account: accountOf(full), accountHex41: A, signerHex41: K }).action, 'REFUSED');
  assert.equal(buildBusinessPermissionPlan({ account: { ...accountOf(), witness_permission: { type: 1, threshold: 1, keys: [{ address: A, weight: 1 }] } }, accountHex41: A, signerHex41: K }).action, 'REFUSED');
  assert.equal(buildBusinessPermissionPlan({ account: accountOf([{ ...extra, id: 5 }]), accountHex41: A, signerHex41: K }).action, 'REFUSED');
  assert.equal(ownerSignaturesNeeded({ threshold: 2, keys: [{ hex41: A, weight: 1 }, { hex41: B, weight: 1 }] }), 2);
});

test('should refuse a permission update that drops or alters any preserved permission', () => {
  const plan = buildBusinessPermissionPlan({ account: accountOf(), accountHex41: A, signerHex41: K });
  const check = (tx, nowMs = NOW) => checkPermissionUpdateTx(ethers, tx, { plan, nowMs, windowMs: WINDOW }).join('; ');
  assert.equal(check(permissionTx(plan.body)), '');
  const mutate = (fn) => {
    const b = structuredClone(plan.body);
    fn(b);
    return check(permissionTx(b));
  };
  assert.match(mutate((b) => (b.owner_address = B)), /owner_address/);
  assert.match(mutate((b) => (b.owner.keys = [{ address: K, weight: 1 }])), /owner permission differs/);
  assert.match(mutate((b) => b.actives.shift()), /expected 2 active/);
  assert.match(mutate((b) => (b.actives[0].operations = BUSINESS_OPERATIONS)), /active permission 0 differs/);
  assert.match(mutate((b) => (b.actives[1].keys = [{ address: OUTSIDER, weight: 1 }])), /active permission 1 differs/);
  assert.match(mutate((b) => (b.actives[1].operations = DEFAULT_ACTIVE_OPERATIONS)), /active permission 1 differs/);
  assert.match(mutate((b) => (b.witness = { type: 1, threshold: 1, keys: [] })), /witness/);
  assert.match(check(permissionTx(plan.body, { permissionId: 2 })), /owner permission/);
  assert.match(check(permissionTx(plan.body), NOW + WINDOW), /expired/);
  assert.match(check({ ...permissionTx(plan.body), signature: ['ab'] }), /already signed/);
});

test('should read the actual business id after the update and flag any other change', () => {
  const before = accountPermissionSnapshot(accountOf(), A);
  const ok = verifyPermissionUpdateResult({ before, account: accountOf([business(3)]), signerHex41: K });
  assert.deepEqual([ok.ok, ok.permissionId], [true, 3]);
  const bad = (account, pattern) => {
    const r = verifyPermissionUpdateResult({ before, account, signerHex41: K });
    assert.equal(r.ok, false);
    assert.equal(r.permissionId, null);
    assert.match(r.problems.join('; '), pattern);
  };
  bad(accountOf([business(3)], { owner: { permission_name: 'owner', threshold: 1, keys: [{ address: K, weight: 1 }] } }), /owner permission changed/);
  bad({ ...accountOf(), active_permission: [business(2)] }, /active permission 2 \(active\) changed/);
  bad(accountOf([business(3, { threshold: 2, keys: [{ address: K, weight: 2 }] })]), /new permission: threshold/);
  bad(accountOf([business(3), business(4)]), /exactly one new/);
  bad(accountOf(), /exactly one new/);
});

test('should require the live business permission to be exact and reachable by K alone', () => {
  assert.deepEqual(businessPermissionProblems(accountOf([business(3)]), A, { permissionId: 3, signerHex41: K }), []);
  assert.match(businessPermissionProblems(accountOf([business(3)]), A, { permissionId: 4, signerHex41: K }).join(), /no active permission 4/);
  assert.match(businessPermissionProblems(accountOf([business(3)]), A, { permissionId: 3, signerHex41: OUTSIDER }).join(), /keys/);
  assert.match(businessPermissionProblems(accountOf([business(3, { operations: DEFAULT_ACTIVE_OPERATIONS })]), A, { permissionId: 3, signerHex41: K }).join(), /operations/);
});

test('should charge the multi-sign fee only above one signature', () => {
  assert.equal(permissionUpdateFeeSun({ updateFeeSun: 100_000_000, multiSignFeeSun: 1_000_000, signatureCount: 1 }), 100_000_000n);
  assert.equal(permissionUpdateFeeSun({ updateFeeSun: 100_000_000, multiSignFeeSun: 1_000_000, signatureCount: 2 }), 101_000_000n);
  assert.throws(() => permissionUpdateFeeSun({ updateFeeSun: null, multiSignFeeSun: 1, signatureCount: 1 }), /unavailable/);
});

test('should parse token amounts strictly (no rounding, no zero, ≤ decimals places)', () => {
  assert.equal(parseTokenAmount('1.5', 6), 1_500_000n);
  assert.equal(parseTokenAmount('0.000001', 6), 1n);
  assert.equal(parseTokenAmount(' 2 ', 6), 2_000_000n);
  for (const bad of ['0', '0.0', '-1', '1.0000001', 'abc', '', '1e6', '0x10', null, undefined]) assert.equal(parseTokenAmount(bad, 6), null, String(bad));
});

test('should accept only A → USDT.transfer(B, amount) under the business id with no value', () => {
  const check = (tx, terms = TRANSFER_TERMS, nowMs = NOW) => checkNativeTransferTx(ethers, tx, { ...terms, nowMs, windowMs: WINDOW }).join('; ');
  assert.equal(check(transferTx()), '');
  assert.match(check(transferTx({ permissionId: 2 })), /Permission_id is 2, expected 3/);
  assert.match(check(transferTx({ permissionId: null })), /Permission_id is 0/);
  assert.match(check(transferTx({ owner: OUTSIDER })), /owner_address is not A/);
  assert.match(check(transferTx({ to: OUTSIDER })), /calldata/);
  assert.match(check(transferTx({ amount: 1_500_001n })), /calldata/);
  assert.match(check(transferTx({ token: '41' + 'ab'.repeat(20) })), /contract_address is not USDT/);
  assert.match(check(transferTx({ callValue: 1 })), /sends TRX/);
  assert.match(check(transferTx({ feeLimit: 1 })), /fee_limit/);
  assert.match(check(transferTx({ data: '0x095ea7b3' + usdtTransferCalldata({ toHex41: B, amount: 1_500_000n }).slice(10) })), /calldata/);
  assert.match(check(transferTx(), TRANSFER_TERMS, NOW + WINDOW), /expired/);
  assert.match(check({ ...transferTx(), signature: ['ab'] }), /already signed/);
  const tampered = transferTx();
  tampered.raw_data_hex = tampered.raw_data_hex.replace(B.slice(2), OUTSIDER.slice(2));
  assert.match(check(tampered), /txID is not sha256/);
  assert.match(check(transferTx({ permissionId: 0 }), { ...TRANSFER_TERMS, permissionId: 0 }), /not an active permission/);
});

test('should tally signatures against the business permission and reject other signers', () => {
  const permission = accountPermissionSnapshot(accountOf([business(3)]), A).actives[1];
  const tx = transferTx();
  assert.deepEqual(tallyAgainstPermission(ethers, { ...tx, signature: [signTx(KEY_K, tx.txID)] }, permission), { signers: [K], weight: 1, enough: true, problems: [] });
  const wrong = tallyAgainstPermission(ethers, { ...tx, signature: [signTx(KEY_A, tx.txID)] }, permission);
  assert.equal(wrong.enough, false);
  assert.match(wrong.problems.join(), /not a key of permission 3/);
  assert.equal(tallyAgainstPermission(ethers, { ...tx, signature: [signTx(KEY_OUT, tx.txID)] }, permission).enough, false);
  assert.equal(tallyAgainstPermission(ethers, { ...tx, signature: ['00'.repeat(65)] }, permission).enough, false);
});

test('should require getsignweight ENOUGH_PERMISSION under the same id with K approved', () => {
  const ok = { result: { code: 'ENOUGH_PERMISSION' }, permission: { id: 3, threshold: 1 }, approved_list: [K], current_weight: 1 };
  assert.deepEqual(signWeightProblems(ok, { permissionId: 3, signers: [K] }), []);
  const nileOwnerReply = { permission: { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] }, approved_list: [A], current_weight: 1, result: {} };
  assert.deepEqual(signWeightProblems(nileOwnerReply, { permissionId: 0, signers: [A] }), []);
  assert.match(signWeightProblems({ ...nileOwnerReply, result: undefined }, { permissionId: 0, signers: [A] }).join(), /no result/);
  assert.match(signWeightProblems({ ...nileOwnerReply, result: {}, current_weight: 0 }, { permissionId: 0, signers: [A] }).join(), /below threshold/);
  assert.match(signWeightProblems({ ...ok, result: { code: 'NOT_ENOUGH_PERMISSION' } }, { permissionId: 3, signers: [K] }).join(), /NOT_ENOUGH_PERMISSION/);
  assert.match(signWeightProblems({ ...ok, result: { code: 'PERMISSION_ERROR', message: 'not contained' } }, { permissionId: 3, signers: [K] }).join(), /PERMISSION_ERROR/);
  assert.match(signWeightProblems({ ...ok, permission: { id: 2, threshold: 1 } }, { permissionId: 3, signers: [K] }).join(), /expected 3/);
  assert.match(signWeightProblems({ ...ok, approved_list: [A] }, { permissionId: 3, signers: [K] }).join(), /does not list/);
  assert.match(signWeightProblems({ ...ok, current_weight: 0 }, { permissionId: 3, signers: [K] }).join(), /below threshold/);
});

test('should confirm the transfer only with exactly one Transfer(A, B, amount) event', () => {
  const tx = { ...transferTx(), ret: [{ contractRet: 'SUCCESS' }] };
  const log = (from, to, amount, address = USDT.slice(2)) => ({
    address, topics: [TRC20_TRANSFER_TOPIC, '0'.repeat(24) + from.slice(2), '0'.repeat(24) + to.slice(2)], data: amount.toString(16).padStart(64, '0'),
  });
  const info = (logs) => ({ id: tx.txID, blockNumber: 7, receipt: { result: 'SUCCESS' }, log: logs });
  const expected = { ...TRANSFER_TERMS, txID: tx.txID };
  assert.equal(verifyNativeTransferTransaction(ethers, tx, info([log(A, B, 1_500_000n)]), expected), null);
  const receipt = info([log(A, B, 1_500_000n)]);
  assert.match(verifyNativeTransferTransaction(ethers, tx, { ...receipt, id: '00'.repeat(32) }, expected), /receipt id/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, { ...receipt, blockNumber: undefined }, expected), /blockNumber/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, { ...receipt, receipt: undefined }, expected), /receipt is missing/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([log(K, B, 1_500_000n)]), expected), /found 0/);
  const minimum = { ...transferTx({ amount: 1n }), ret: [{ contractRet: 'SUCCESS' }] };
  assert.equal(parseTokenAmount('0.000001', 6), 1n);
  assert.equal(verifyNativeTransferTransaction(ethers, minimum,
    { id: minimum.txID, blockNumber: 8, receipt: {}, log: [log(A, B, 1n)] },
    { ...TRANSFER_TERMS, amount: 1n, txID: minimum.txID }), null);
  assert.deepEqual(transferEventsOf(info([log(A, B, 7n)]), USDT), [{ fromHex41: A, toHex41: B, amount: 7n }]);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([]), expected), /found 0/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([log(A, OUTSIDER, 1_500_000n)]), expected), /found 0/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([log(A, B, 1n)]), expected), /found 0/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([log(A, B, 1_500_000n, 'ab'.repeat(20))]), expected), /found 0/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([log(A, B, 1_500_000n), log(A, B, 1_500_000n)]), expected), /found 2/);
  assert.match(verifyNativeTransferTransaction(ethers, { ...tx, ret: [{ contractRet: 'REVERT' }] }, info([log(A, B, 1_500_000n)]), expected), /REVERT/);
  assert.match(verifyNativeTransferTransaction(ethers, tx, info([log(A, B, 1_500_000n)]), { ...expected, permissionId: 2 }), /Permission_id/);
});
