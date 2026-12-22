import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { TRC20_TRANSFER_TOPIC, usdtTransferCalldata } from '../scripts/native-permission-core.mjs';
import { collectCalldata, vaultInterface } from '../scripts/v33-core.mjs';
import { solidReceiptProblem, verifyCollectionA, verifyCollectionB, verifySettlementExecution } from '../scripts/v33-receipts.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const OTHER_TOKEN = '41' + '0f'.repeat(20);
const VAULT = '41' + 'c0'.repeat(20);
const V = '41' + '77'.repeat(20);
const OPERATOR = '41' + '0b'.repeat(20);
const R1 = '41' + 'a1'.repeat(20);
const R2 = '41' + 'a2'.repeat(20);
const STRANGER = '41' + '66'.repeat(20);
const FEE_LIMIT = 100_000_000;
const SOLID = 500;
const COLLECTION_ID = '0x' + 'ab'.repeat(32);
const BATCH_ID = '0x' + 'ba'.repeat(32);
const PAYLOAD_HASH = '0x' + '9a'.repeat(32);

const word = (hex41) => '0'.repeat(24) + hex41.slice(2);
const transferLog = (from, to, amount, emitter = TOKEN) => ({
  address: emitter.slice(2),
  topics: [TRC20_TRANSFER_TOPIC, word(from), word(to)],
  data: BigInt(amount).toString(16).padStart(64, '0'),
});
const vaultLog = (name, args, emitter = VAULT) => {
  const { data, topics } = vaultInterface.encodeEventLog(vaultInterface.getEvent(name), args);
  return { address: emitter.slice(2), topics: topics.map((t) => t.slice(2)), data: data.slice(2) };
};

function confirmedTx({ owner, target, data, permissionId }) {
  const contract = { type: 'TriggerSmartContract', parameter: { value: { owner_address: owner, contract_address: target, data: data.slice(2) } } };
  if (permissionId !== undefined) contract.Permission_id = permissionId;
  const rawHex = '0a02abcd' + owner + target + data.slice(2);
  return { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data_hex: rawHex, raw_data: { contract: [contract], fee_limit: FEE_LIMIT }, ret: [{ contractRet: 'SUCCESS' }] };
}
const infoFor = (tx, logs, patch = {}) => ({ id: tx.txID, blockNumber: 400, receipt: { result: 'SUCCESS' }, log: logs, ...patch });

// ------------------------------------------------------------------ route A

const collectTx = confirmedTx({ owner: OPERATOR, target: VAULT, data: collectCalldata({ collectionId: COLLECTION_ID, sourceHex41: V, amount: 500n }) });
const planA = { txId: collectTx.txID, operator: OPERATOR, vault: VAULT, token: TOKEN, source: V, collectionId: COLLECTION_ID, amount: 500n, feeLimit: FEE_LIMIT };
const goodLogsA = () => [transferLog(V, VAULT, 500n), vaultLog('Collected', [COLLECTION_ID, '0x' + V.slice(2), 500n])];
const checkA = (logs, { tx = collectTx, info = {}, plan = planA, solidHeight = SOLID } = {}) =>
  verifyCollectionA({ tx, info: infoFor(tx, logs, info), plan, solidHeight });

test('should accept route A only with one Transfer(V, C, n) and one matching Collected in a solidified success', () => {
  assert.equal(checkA(goodLogsA()), null);
  assert.equal(checkA([vaultLog('Collected', [COLLECTION_ID, '0x' + V.slice(2), 500n]), transferLog(V, VAULT, 500n)]), null, 'order free');
});

test('should reject route A evidence that is missing, forged, duplicated or not yet solid', () => {
  const [transfer, collected] = goodLogsA();
  const cases = [
    [[collected], /Transfer\(V, C, 500\)/],
    [[transfer], /Collected/],
    [[transfer, transfer, collected], /Transfer\(V, C, 500\)/],
    [[transferLog(V, VAULT, 500n, OTHER_TOKEN), collected], /Transfer\(V, C, 500\)/],
    [[transferLog(V, VAULT, 499n), collected], /Transfer\(V, C, 500\)/],
    [[transfer, vaultLog('Collected', [COLLECTION_ID, '0x' + V.slice(2), 500n], STRANGER)], /Collected/],
    [[transfer, vaultLog('Collected', ['0x' + 'cd'.repeat(32), '0x' + V.slice(2), 500n])], /does not match/],
    [[transfer, vaultLog('Collected', [COLLECTION_ID, '0x' + V.slice(2), 501n])], /does not match/],
    [[transfer, { ...collected, data: collected.data.slice(2) }], /Collected/],
  ];
  for (const [logs, pattern] of cases) assert.match(String(checkA(logs)), pattern);

  assert.match(String(checkA(goodLogsA(), { info: { result: 'FAILED' } })), /execution result/);
  assert.match(String(checkA(goodLogsA(), { info: { receipt: { result: 'REVERT' } } })), /execution result/);
  assert.match(String(checkA(goodLogsA(), { info: { blockNumber: SOLID + 1 } })), /not solidified/);
  assert.match(String(checkA(goodLogsA(), { tx: { ...collectTx, ret: [{ contractRet: 'REVERT' }] } })), /contractRet/);
  assert.match(String(checkA(goodLogsA(), { plan: { ...planA, txId: 'ff'.repeat(32) } })), /not the recorded/);
  assert.match(String(checkA(goodLogsA(), { plan: { ...planA, amount: 501n } })), /calldata/);
  assert.match(String(checkA(goodLogsA(), { plan: { ...planA, amount: '500' } })), /malformed/);
  assert.match(String(verifyCollectionA({ tx: null, info: null, plan: planA, solidHeight: SOLID })), /not found/);
});

// ------------------------------------------------------------------ route B

const routeBTx = confirmedTx({ owner: V, target: TOKEN, data: usdtTransferCalldata({ toHex41: VAULT, amount: 500n }), permissionId: 3 });
const planB = { txId: routeBTx.txID, source: V, token: TOKEN, vault: VAULT, amount: 500n, permissionId: 3, feeLimit: FEE_LIMIT };

test('should accept route B only for V → token.transfer(C, n) under the planned permission with its Transfer event', () => {
  assert.equal(verifyCollectionB({ tx: routeBTx, info: infoFor(routeBTx, [transferLog(V, VAULT, 500n)]), plan: planB, solidHeight: SOLID }), null);
  assert.match(String(verifyCollectionB({ tx: routeBTx, info: infoFor(routeBTx, [transferLog(V, STRANGER, 500n)]), plan: planB, solidHeight: SOLID })), /Transfer/);
  assert.match(String(verifyCollectionB({ tx: routeBTx, info: infoFor(routeBTx, [transferLog(V, VAULT, 500n)]), plan: { ...planB, permissionId: 4 }, solidHeight: SOLID })), /Permission_id/);
  assert.match(String(verifyCollectionB({ tx: routeBTx, info: infoFor(routeBTx, [transferLog(V, VAULT, 500n)], { blockNumber: SOLID + 1 }), plan: planB, solidHeight: SOLID })), /not solidified/);
});

// ------------------------------------------------------------------ settlement

const executeTx = confirmedTx({ owner: STRANGER, target: VAULT, data: vaultInterface.encodeFunctionData('executeBatch', [BATCH_ID]) });
const batch = { txId: executeTx.txID, batchId: BATCH_ID, payloadHash: PAYLOAD_HASH, total: 60n, recipientsHex41: [R1, R1, R2], amounts: [10n, 20n, 30n], vault: VAULT, token: TOKEN };
const executed = (patch = {}) => vaultLog('BatchExecuted', [patch.batchId ?? BATCH_ID, patch.payloadHash ?? PAYLOAD_HASH, patch.total ?? 60n], patch.emitter);
const payouts = () => [transferLog(VAULT, R1, 10n), transferLog(VAULT, R1, 20n), transferLog(VAULT, R2, 30n)];
const checkS = (logs, { tx = executeTx, b = batch, info = {} } = {}) => verifySettlementExecution({ tx, info: infoFor(tx, logs, info), batch: b, solidHeight: SOLID });

test('should accept a settlement whose vault payouts equal the approved items as a multiset', () => {
  assert.equal(checkS([...payouts(), executed()]), null);
  assert.equal(checkS([transferLog(VAULT, R2, 30n), transferLog(VAULT, R1, 20n), transferLog(VAULT, R1, 10n), executed()]), null, 'order free');
  assert.equal(checkS([...payouts(), transferLog(STRANGER, R1, 10n), transferLog(VAULT, R1, 10n, OTHER_TOKEN), executed()]), null, 'unrelated transfers ignored');
});

test('should reject settlement evidence with missing, extra, miscounted or forged events', () => {
  const [p1, p2, p3] = payouts();
  const cases = [
    [[p1, p2, executed()], /do not match/],
    [[...payouts(), transferLog(VAULT, R2, 1n), executed()], /do not match/],
    [[p1, p1, p3, executed()], /do not match/],
    [[p1, p2, transferLog(VAULT, STRANGER, 30n), executed()], /do not match/],
    [payouts(), /BatchExecuted/],
    [[...payouts(), executed({ emitter: STRANGER })], /BatchExecuted/],
    [[...payouts(), executed(), executed()], /BatchExecuted/],
    [[...payouts(), executed({ payloadHash: '0x' + '00'.repeat(31) + '01' })], /does not match/],
    [[...payouts(), executed({ total: 61n })], /does not match/],
  ];
  for (const [logs, pattern] of cases) assert.match(String(checkS(logs)), pattern);

  const otherBatch = confirmedTx({ owner: STRANGER, target: VAULT, data: vaultInterface.encodeFunctionData('executeBatch', ['0x' + 'bb'.repeat(32)]) });
  assert.match(String(checkS([...payouts(), executed()], { tx: otherBatch, b: { ...batch, txId: otherBatch.txID } })), /calldata/);
  assert.match(String(checkS([...payouts(), executed()], { b: { ...batch, amounts: [10n, 20n, 31n] } })), /do not match|add up/);
  assert.match(String(checkS([...payouts(), executed()], { info: { receipt: { result: 'OUT_OF_ENERGY' } } })), /execution result/);
  assert.match(String(checkS([...payouts(), executed()], { b: { ...batch, recipientsHex41: [R1, R2] } })), /malformed/);
});

test('should treat a missing or contradictory receipt as not executed', () => {
  const tx = executeTx;
  assert.equal(solidReceiptProblem(tx, infoFor(tx, []), { txId: tx.txID, solidHeight: SOLID }), null);
  assert.match(String(solidReceiptProblem(tx, {}, { txId: tx.txID, solidHeight: SOLID })), /receipt id/);
  assert.match(String(solidReceiptProblem(tx, infoFor(tx, [], { blockNumber: undefined }), { txId: tx.txID, solidHeight: SOLID })), /block number/);
  assert.match(String(solidReceiptProblem(tx, infoFor(tx, [], { receipt: undefined }), { txId: tx.txID, solidHeight: SOLID })), /execution result/);
  assert.match(String(solidReceiptProblem(tx, infoFor(tx, []), { txId: tx.txID, solidHeight: undefined })), /not solidified/);
  assert.match(String(solidReceiptProblem({ ...tx, ret: undefined }, infoFor(tx, []), { txId: tx.txID, solidHeight: SOLID })), /contractRet/);
});
