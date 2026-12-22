import test from 'node:test';
import assert from 'node:assert/strict';
import { createNodeDouble } from './helpers/nile-2of3-node.mjs';
import {
  BUSINESS_OPERATIONS,
  BUSINESS_PERMISSION_NAME,
  accountPermissionSnapshot,
  contractTypesOfBitmap,
  signWeightProblems,
  txSigners,
} from '../scripts/native-permission-core.mjs';
import {
  NILE_2OF3_PERMISSION_NAME,
  TRANSFER_AMOUNT_SUN,
  auditEvidence,
  broadcastIfApproved,
  buildTransaction,
  combineSignatures,
  confirmedStatus,
  createTestSigners,
  currentHead,
  permissionUpdateContract,
  plan2of3Permission,
  prepare2of3,
  signTransaction,
  transferContract,
  weightAccepted,
} from '../scripts/nile-2of3.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const START_SUN = 10_000_000;

async function fundedLab() {
  const signers = createTestSigners();
  const node = createNodeDouble();
  node.seed(signers[0].hex41, START_SUN);
  const account = node.getAccount(signers[0].hex41);
  const plan = plan2of3Permission(account, signers[0].hex41, signers);
  const head = await currentHead(node);
  const unsigned = buildTransaction({
    contract: permissionUpdateContract(plan.body),
    blockID: head.blockID,
    nowMs: Date.now(),
  });
  const signed = signTransaction(unsigned, signers[0].privateKeyHex);
  const weight = node.signWeight(signed);
  const sent = node.broadcastOnce(signed);
  return { signers, node, plan, permissionTx: signed, permissionWeight: weight, permissionSent: sent };
}

function transferOf(from, to, permissionId, blockID, expirationMs) {
  return buildTransaction({
    contract: transferContract({ fromHex41: from, toHex41: to, amountSun: TRANSFER_AMOUNT_SUN, permissionId }),
    blockID,
    nowMs: Date.now(),
    expirationMs,
  });
}

test('should generate three distinct secp256k1 TRON accounts', () => {
  const signers = createTestSigners();
  assert.equal(signers.length, 3);
  assert.equal(new Set(signers.map((s) => s.hex41)).size, 3);
  for (const signer of signers) {
    assert.match(signer.hex41, /^41[0-9a-f]{40}$/);
    assert.match(signer.base58, /^T[1-9A-HJ-NP-Za-km-z]{33}$/);
    assert.equal(signer.hex41, '41' + ethers.computeAddress('0x' + signer.privateKeyHex).slice(2).toLowerCase());
  }
  const evidence = auditEvidence({ addresses: signers.map(({ role, hex41, base58 }) => ({ role, hex41, base58 })) });
  const text = JSON.stringify(evidence);
  for (const signer of signers) assert.equal(text.includes(signer.privateKeyHex), false);
});

test('should keep the owner and the existing active, then add a 2-of-3 transfer permission', async () => {
  const { signers, node, plan, permissionTx, permissionWeight, permissionSent } = await fundedLab();
  assert.equal(plan.action, 'ADD');
  assert.equal(plan.permissionId, 3);
  assert.equal(plan.body.owner.keys.length, 1);
  assert.equal(plan.body.owner.keys[0].address, signers[0].hex41);
  assert.equal(plan.body.owner.threshold, 1);
  assert.equal(plan.body.actives.length, 2);
  assert.equal(plan.body.actives[0].permission_name, 'active');
  assert.equal(plan.target.name, NILE_2OF3_PERMISSION_NAME);
  assert.notEqual(plan.target.name, BUSINESS_PERMISSION_NAME);
  assert.equal(plan.target.threshold, 2);
  assert.notEqual(plan.target.operations, BUSINESS_OPERATIONS);
  assert.deepEqual(contractTypesOfBitmap(plan.target.operations), [1]);
  assert.equal(weightAccepted(permissionWeight), true);
  assert.equal(permissionWeight.permission.id, 0);
  assert.deepEqual(permissionWeight.approved_list, [signers[0].hex41]);
  assert.equal(permissionSent.result, true);
  const snap = accountPermissionSnapshot(node.getAccount(signers[0].hex41), signers[0].hex41);
  assert.deepEqual(snap.owner.keys, [{ hex41: signers[0].hex41, weight: 1 }]);
  assert.equal(snap.actives[0].id, 2);
  assert.equal(snap.actives[0].threshold, 1);
  assert.equal(snap.actives[1].id, 3);
  assert.equal(snap.actives[1].threshold, 2);
  assert.deepEqual(snap.actives[1].keys.map((key) => key.weight), [1, 1, 1]);
  assert.deepEqual(contractTypesOfBitmap(snap.actives[1].operations), [1]);
  assert.equal(node.getAccount(signers[0].hex41).balance, START_SUN);
  assert.match(permissionTx.txID, /^[0-9a-f]{64}$/);
});

test('should refuse one signature under the 2-of-3 permission and leave the balance', async () => {
  const { signers, node, plan } = await fundedLab();
  const head = await currentHead(node);
  const unsigned = transferOf(signers[0].hex41, signers[1].hex41, plan.permissionId, head.blockID);
  const signed = signTransaction(unsigned, signers[0].privateKeyHex);
  const weight = node.signWeight(signed);
  const sent = node.broadcastOnce(signed);
  assert.equal(weight.result.code, 'NOT_ENOUGH_PERMISSION');
  assert.equal(weight.current_weight, 1);
  assert.equal(weight.permission.threshold, 2);
  assert.equal(sent.result, false);
  assert.equal(sent.code, 'NOT_ENOUGH_PERMISSION');
  assert.equal(node.getAccount(signers[0].hex41).balance, START_SUN);
  assert.deepEqual(node.getAccount(signers[1].hex41), {});
});

test('should accept two different signatures, move Nile-shaped balances, and return a SUCCESS receipt', async () => {
  const { signers, node, plan, permissionTx } = await fundedLab();
  const [a, b, c] = signers;
  const head = await currentHead(node);
  const unsigned = transferOf(a.hex41, b.hex41, plan.permissionId, head.blockID);
  const signed = combineSignatures(unsigned, [signTransaction(unsigned, a.privateKeyHex), signTransaction(unsigned, b.privateKeyHex)]);
  const weight = node.signWeight(signed);
  assert.deepEqual(signWeightProblems(weight, { permissionId: plan.permissionId, signers: [a.hex41, b.hex41] }), []);
  assert.equal(weight.current_weight, 2);
  assert.deepEqual(txSigners(ethers, signed).slice().sort(), weight.approved_list.slice().sort());
  assert.equal(weight.approved_list.includes(c.hex41), false);
  await assert.rejects(() => broadcastIfApproved(node, signed, {}), (error) => error.code === 'BROADCAST_DISABLED');
  assert.equal(node.getAccount(a.hex41).balance, START_SUN);
  const sent = await broadcastIfApproved(node, signed, { allowBroadcast: true, approveBroadcast: true });
  assert.equal(sent.result, true);
  const receipt = await confirmedStatus(node, signed.txID);
  assert.equal(receipt.status, 'SUCCESS');
  assert.equal(receipt.receiptResult, 'SUCCESS');
  assert.equal(typeof receipt.blockNumber, 'number');
  assert.equal(node.getAccount(a.hex41).balance, START_SUN - TRANSFER_AMOUNT_SUN);
  assert.equal(node.getAccount(b.hex41).balance, TRANSFER_AMOUNT_SUN);
  const again = node.getAccount(a.hex41).balance;
  assert.equal(again, START_SUN - TRANSFER_AMOUNT_SUN);
  const evidence = auditEvidence({
    ledger: 'node-api-double',
    addresses: signers.map(({ role, hex41, base58 }) => ({ role, hex41, base58 })),
    permissionTxID: permissionTx.txID,
    transferTxID: signed.txID,
    signatures: signed.signature.length,
    weight,
    receipt,
    balances: { A: node.getAccount(a.hex41).balance, B: node.getAccount(b.hex41).balance },
    privateKeyHex: a.privateKeyHex,
  });
  assert.equal(evidence.ledger, 'node-api-double');
  assert.equal(evidence.signatures, 2);
  assert.equal(evidence.privateKeyHex, undefined);
  assert.equal(JSON.stringify(evidence).includes(a.privateKeyHex), false);
  assert.equal(JSON.stringify(evidence).includes(b.privateKeyHex), false);
});

test('should accept a pair that does not include the owner key', async () => {
  const { signers, node, plan } = await fundedLab();
  const [a, b, c] = signers;
  const head = await currentHead(node);
  const unsigned = transferOf(a.hex41, c.hex41, plan.permissionId, head.blockID);
  const signed = combineSignatures(unsigned, [signTransaction(unsigned, b.privateKeyHex), signTransaction(unsigned, c.privateKeyHex)]);
  const sent = node.broadcastOnce(signed);
  assert.equal(sent.result, true);
  assert.equal(node.getAccount(a.hex41).balance, START_SUN - TRANSFER_AMOUNT_SUN);
  assert.equal(node.getAccount(c.hex41).balance, TRANSFER_AMOUNT_SUN);
  assert.deepEqual(node.signWeight(signed).approved_list.slice().sort(), [b.hex41, c.hex41].sort());
});

test('should reject a repeated signer without moving the balance', async () => {
  const { signers, node, plan } = await fundedLab();
  const head = await currentHead(node);
  const unsigned = transferOf(signers[0].hex41, signers[1].hex41, plan.permissionId, head.blockID);
  const once = signTransaction(unsigned, signers[0].privateKeyHex);
  const duplicated = { ...once, signature: [once.signature[0], once.signature[0]] };
  const weight = node.signWeight(duplicated);
  const sent = node.broadcastOnce(duplicated);
  assert.equal(weight.result.code, 'OTHER_ERROR');
  assert.equal(weight.result.message, 'Duplicate signature');
  assert.equal(weight.current_weight, 1);
  assert.equal(sent.result, false);
  assert.equal(node.getAccount(signers[0].hex41).balance, START_SUN);
});

test('should reject signatures after raw_data changes', async () => {
  const { signers, node, plan } = await fundedLab();
  const [a, b] = signers;
  const head = await currentHead(node);
  const unsigned = transferOf(a.hex41, b.hex41, plan.permissionId, head.blockID);
  const signed = combineSignatures(unsigned, [signTransaction(unsigned, a.privateKeyHex), signTransaction(unsigned, b.privateKeyHex)]);
  const raw = structuredClone(signed.raw_data);
  raw.contract[0].parameter.value.amount = 1;
  const tampered = buildTransaction({
    contract: raw.contract[0],
    blockID: head.blockID,
    nowMs: raw.timestamp,
    expirationMs: raw.expiration,
  });
  tampered.signature = signed.signature;
  assert.notEqual(tampered.txID, signed.txID);
  const weight = node.signWeight(tampered);
  const sent = node.broadcastOnce(tampered);
  // The same signature bytes recover against the new txID to a key that is not on this permission.
  assert.equal(weightAccepted(weight), false);
  assert.ok(weight.result.code === 'PERMISSION_ERROR' || weight.result.code === 'SIGNATURE_FORMAT_ERROR');
  assert.notDeepEqual(weight.approved_list?.slice().sort(), [a.hex41, b.hex41].sort());
  assert.equal(sent.result, false);
  assert.equal(node.getAccount(a.hex41).balance, START_SUN);
});

test('should reject an expired transaction and a second submit of the same transaction', async () => {
  const { signers, node, plan } = await fundedLab();
  const [a, b] = signers;
  const head = await currentHead(node);
  const expired = transferOf(a.hex41, b.hex41, plan.permissionId, head.blockID, Date.now() - 1_000);
  const expiredSigned = combineSignatures(expired, [signTransaction(expired, a.privateKeyHex), signTransaction(expired, b.privateKeyHex)]);
  assert.equal(node.signWeight(expiredSigned).result.code, 'TRANSACTION_EXPIRATION_ERROR');
  assert.equal(node.broadcastOnce(expiredSigned).code, 'TRANSACTION_EXPIRATION_ERROR');
  assert.equal(node.getAccount(a.hex41).balance, START_SUN);
  const live = transferOf(a.hex41, b.hex41, plan.permissionId, head.blockID);
  const signed = combineSignatures(live, [signTransaction(live, a.privateKeyHex), signTransaction(live, b.privateKeyHex)]);
  assert.equal(node.broadcastOnce(signed).result, true);
  const replay = node.broadcastOnce(signed);
  assert.equal(replay.result, false);
  assert.equal(replay.code, 'DUP_TRANSACTION_ERROR');
  assert.equal(node.getAccount(a.hex41).balance, START_SUN - TRANSFER_AMOUNT_SUN);
  assert.equal(node.getAccount(b.hex41).balance, TRANSFER_AMOUNT_SUN);
});

test('should refuse to combine signatures of two different transactions', async () => {
  const { signers, node, plan } = await fundedLab();
  const [a, b] = signers;
  const head = await currentHead(node);
  const first = transferOf(a.hex41, b.hex41, plan.permissionId, head.blockID);
  const second = transferOf(a.hex41, signers[2].hex41, plan.permissionId, head.blockID);
  await assert.rejects(
    async () => combineSignatures(first, [signTransaction(first, a.privateKeyHex), signTransaction(second, b.privateKeyHex)]),
    (error) => error.code === 'SIGNERS_DIVERGED',
  );
  assert.equal(node.getAccount(a.hex41).balance, START_SUN);
});

function quoteNode(balanceSun) {
  const signers = createTestSigners();
  const node = createNodeDouble();
  if (balanceSun !== undefined) node.seed(signers[0].hex41, balanceSun);
  node.seedParameters({
    getUpdateAccountPermissionFee: 111_000_000,
    getMultiSignFee: 1_000_000,
    getTransactionFee: 1_000,
  });
  node.seedResource({ freeNetLimit: 1500, freeNetUsed: 0, NetLimit: 0, NetUsed: 0 });
  return { signers, node };
}

test('should stop before broadcast when the Nile account is not activated', async () => {
  const { signers, node } = quoteNode();
  const report = await prepare2of3(node, { accountHex41: signers[0].hex41, signers });
  assert.equal(report.stage, 'ACCOUNT_INACTIVE');
  assert.equal(report.broadcast, false);
  assert.equal(report.nileMultisig, 'not-accepted');
  assert.equal(report.fees.ownerUpdateFeeSun, 111_000_000);
  assert.equal(report.fees.twoSignatureSurchargeSun, 1_000_000);
  assert.equal(node.applied(), 0);
});

test('should quote the node permission fee and preserve owner plus active 2 while waiting for approval', async () => {
  const { signers, node } = quoteNode(200_000_000);
  const report = await prepare2of3(node, { accountHex41: signers[0].hex41, signers });
  assert.equal(report.stage, 'AWAITING_BROADCAST_APPROVAL');
  assert.equal(report.broadcast, false);
  assert.equal(report.nileMultisig, 'not-accepted');
  assert.equal(report.fees.updateAccountPermissionFeeSun, 111_000_000);
  assert.notEqual(report.fees.ownerUpdateFeeSun, 100_000_000);
  assert.equal(report.quotedSun, 111_000_000);
  assert.equal(report.bandwidthBurnSun, 0);
  assert.equal(report.permissionId, 3);
  assert.equal(report.preserved.owner.threshold, 1);
  assert.deepEqual(report.preserved.owner.keys, [{ address: signers[0].hex41, weight: 1 }]);
  assert.equal(report.preserved.active2.name, 'active');
  assert.equal(report.preserved.active2.threshold, 1);
  assert.deepEqual(report.preserved.active2.keys, [{ address: signers[0].hex41, weight: 1 }]);
  assert.equal(report.preserved.active3.threshold, 2);
  assert.deepEqual(report.preserved.active3.contractTypes, [1]);
  assert.equal(report.preserved.active3.keys.length, 3);
  assert.match(report.unsignedTxID, /^[0-9a-f]{64}$/);
  assert.equal(node.applied(), 0);
  assert.equal(JSON.stringify(report).includes(signers[0].privateKeyHex), false);
});

test('should refuse a balance below the fee the node quoted', async () => {
  const { signers, node } = quoteNode(10_000_000);
  const report = await prepare2of3(node, { accountHex41: signers[0].hex41, signers });
  assert.equal(report.stage, 'BALANCE_BELOW_QUOTED_FEE');
  assert.equal(report.fees.ownerUpdateFeeSun, 111_000_000);
  assert.equal(node.applied(), 0);
});

test('should stop when the node does not provide the permission fee', async () => {
  const signers = createTestSigners();
  const node = createNodeDouble();
  node.seed(signers[0].hex41, 200_000_000);
  await assert.rejects(
    async () => prepare2of3(node, { accountHex41: signers[0].hex41, signers }),
    (error) => error.code === 'FEE_UNAVAILABLE',
  );
  assert.equal(node.applied(), 0);
});
