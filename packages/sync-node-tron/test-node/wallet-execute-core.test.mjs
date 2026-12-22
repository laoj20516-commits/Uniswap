import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from '../scripts/gov-core.mjs';
import { executeTypedData, hashExecute, tronExecuteTypedData } from '../scripts/account-core.mjs';
import { BUILD_DIR } from '../scripts/chain.mjs';
import {
  CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI,
  EXECUTE_WITH_SIGNATURES_ABI,
  PERMIT2_ALLOWANCE_ABI,
  SCHEME_K1_TYPED,
  UINT160_MAX,
  UINT48_MAX,
  buildAllowanceChecks,
  buildExactAllowanceCalls,
  compareExecutedTransaction,
  computePlanHash,
  createAndExecuteWithSignaturesCalldata,
  executeWithSignaturesCalldata,
  k1OnlySigners,
  k1SignerIdOf,
  k1WeightIn,
} from '../scripts/wallet-execute-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { Trx } = require('tronweb');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const ACCOUNT = '41376c9a85fad6da04b2047c3630096da33537785d';
const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const PERMIT2 = NILE.permit2Hex41;
const SPENDER = '417826e5ed3d8e31ac11a6824e00911b12759c5481';
const RELAYER = '41aa00000000000000000000000000000000000001';
const FACTORY = '41262a3a8f0e2b8b6a9f4c0f3a1b7c5d9e0f1a2b3c';
const SALT = '0x' + '5a'.repeat(32);
const AMOUNT = 1_000_000n;
const EXPIRATION = 1_800_086_400n;
const base = { tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER, amount: AMOUNT, expiration: EXPIRATION };
const kinds = (calls) => calls.map((c) => c.kind);

function planFor(controllerHex41, currentErc20Allowance = ethers.MaxUint256) {
  const calls = buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance });
  const checks = buildAllowanceChecks(ethers, { ...base, accountHex41: ACCOUNT, permit2Nonce: 0n });
  return { planId: 'a'.repeat(32), chainId: NILE.chainId, controllerHex41, accountHex41: ACCOUNT, ...base, nonce: 1n, deadline: 1_800_000_900, calls, checks };
}

function triggerTx({ owner = RELAYER, contract = ACCOUNT, data, callValue }) {
  const value = { owner_address: owner, contract_address: contract, data: data.slice(2) };
  if (callValue !== undefined) value.call_value = callValue;
  return { raw_data: { contract: [{ type: 'TriggerSmartContract', parameter: { value } }] } };
}

test('should build the exact-allowance calls for every starting TRC-20 allowance', () => {
  assert.deepEqual(kinds(buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance: AMOUNT })), ['PERMIT2_APPROVE']);
  assert.deepEqual(kinds(buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance: 0n })), ['ERC20_APPROVE_PERMIT2', 'PERMIT2_APPROVE']);
  for (const current of [ethers.MaxUint256, AMOUNT - 1n, AMOUNT + 1n]) {
    assert.deepEqual(kinds(buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance: current })), ['ERC20_APPROVE_ZERO', 'ERC20_APPROVE_PERMIT2', 'PERMIT2_APPROVE']);
  }

  const [zero, exact, p2] = buildExactAllowanceCalls(ethers, { ...base, currentErc20Allowance: ethers.MaxUint256 });
  const erc20 = new ethers.Interface(['function approve(address spender, uint256 amount)']);
  const [zeroSpender, zeroAmount] = erc20.decodeFunctionData('approve', zero.data);
  assert.deepEqual([zeroSpender.toLowerCase(), zeroAmount], ['0x' + PERMIT2.slice(2), 0n]);
  assert.equal(erc20.decodeFunctionData('approve', exact.data)[1], AMOUNT);
  const decoded = new ethers.Interface(PERMIT2_ALLOWANCE_ABI).decodeFunctionData('approve', p2.data);
  assert.deepEqual([decoded[0].toLowerCase(), decoded[1].toLowerCase(), decoded[2], decoded[3]], ['0x' + TOKEN.slice(2), '0x' + SPENDER.slice(2), AMOUNT, EXPIRATION]);
  assert.equal(zero.targetHex41, TOKEN);
  assert.equal(p2.targetHex41, PERMIT2);
  for (const c of [zero, exact, p2]) assert.equal(c.value, 0n);
});

test('should refuse unlimited, zero or out-of-range amounts and expirations', () => {
  for (const amount of [0n, UINT160_MAX, UINT160_MAX + 1n, -1n]) {
    assert.throws(() => buildExactAllowanceCalls(ethers, { ...base, amount, currentErc20Allowance: 0n }), /amount/);
  }
  for (const expiration of [0n, UINT48_MAX + 1n]) {
    assert.throws(() => buildExactAllowanceCalls(ethers, { ...base, expiration, currentErc20Allowance: 0n }), /expiration/);
  }
  assert.throws(() => buildExactAllowanceCalls(ethers, { ...base, spenderHex41: '41' + '0'.repeat(40), currentErc20Allowance: 0n }), /Spender/);
});

test('should pin both post-checks to the exact resulting allowances', () => {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const [erc20, p2] = buildAllowanceChecks(ethers, { ...base, accountHex41: ACCOUNT, permit2Nonce: 3n });
  assert.equal(erc20.targetHex41, TOKEN);
  assert.equal(erc20.resultHash, ethers.keccak256(coder.encode(['uint256'], [AMOUNT])));
  assert.equal(p2.targetHex41, PERMIT2);
  assert.equal(p2.resultHash, ethers.keccak256(coder.encode(['uint160', 'uint48', 'uint48'], [AMOUNT, EXPIRATION, 3n])));
  const [user, token, spender] = new ethers.Interface(PERMIT2_ALLOWANCE_ABI).decodeFunctionData('allowance', p2.data);
  assert.deepEqual([user, token, spender].map((a) => a.toLowerCase()), ['0x' + ACCOUNT.slice(2), '0x' + TOKEN.slice(2), '0x' + SPENDER.slice(2)]);
});

test('should keep the executeWithSignatures ABI identical to the compiled SyncAccount', () => {
  const artifact = new ethers.Interface(JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'SyncAccount.json'), 'utf8')).abi);
  const local = new ethers.Interface(EXECUTE_WITH_SIGNATURES_ABI);
  assert.equal(local.getFunction('executeWithSignatures').selector, artifact.getFunction('executeWithSignatures').selector);
});

test('should keep the createAndExecuteWithSignatures ABI identical to the compiled SyncAccountFactory', () => {
  const artifact = new ethers.Interface(JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'SyncAccountFactory.json'), 'utf8')).abi);
  const local = new ethers.Interface(CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI);
  assert.equal(local.getFunction('createAndExecuteWithSignatures').selector, artifact.getFunction('createAndExecuteWithSignatures').selector);
  const plan = { ...planFor(RELAYER, 0n), create: { factoryHex41: FACTORY, signers: k1OnlySigners(RELAYER), threshold: 1n, salt: SALT } };
  const sigs = [[SCHEME_K1_TYPED, k1SignerIdOf(RELAYER), '0x' + '11'.repeat(65)]];
  const data = createAndExecuteWithSignaturesCalldata(ethers, { ...plan, signatures: sigs });
  const [signers, threshold, salt] = artifact.decodeFunctionData('createAndExecuteWithSignatures', data);
  assert.deepEqual([Number(signers[0].kind), signers[0].k1.toLowerCase(), signers[0].weight, threshold, salt], [1, '0x' + RELAYER.slice(2), 1n, 1n, SALT]);
});

test('should read K1 weights from a signer configuration and refuse invalid create terms', () => {
  const stored = JSON.parse(JSON.stringify(k1OnlySigners(RELAYER), (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  assert.equal(k1WeightIn(stored, RELAYER), 1n);
  assert.equal(k1WeightIn(stored, ACCOUNT), 0n);
  const plan = { ...planFor(RELAYER, 0n), create: { factoryHex41: FACTORY, signers: stored, threshold: '1', salt: SALT } };
  assert.match(computePlanHash(ethers, plan), /^0x[0-9a-f]{64}$/);
  for (const create of [
    { ...plan.create, signers: [] },
    { ...plan.create, threshold: '2' },
    { ...plan.create, threshold: '0' },
    { ...plan.create, salt: '0x1234' },
    { ...plan.create, factoryHex41: '41' + '0'.repeat(40) },
  ]) {
    assert.throws(() => computePlanHash(ethers, { ...plan, create }));
  }
});

test('should give one plan hash for string and bigint terms and change it when any term changes', () => {
  const controller = '4117d66d7cb4c5c12e034862a644efb636b35249bb';
  const plan = planFor(controller);
  const h = computePlanHash(ethers, plan);
  const stringified = JSON.parse(JSON.stringify(plan, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  assert.equal(computePlanHash(ethers, stringified), h);
  assert.notEqual(computePlanHash(ethers, { ...plan, amount: AMOUNT + 1n }), h);
  assert.notEqual(computePlanHash(ethers, { ...plan, controllerHex41: RELAYER }), h);
  assert.notEqual(computePlanHash(ethers, { ...plan, nonce: 2n }), h);
  assert.notEqual(computePlanHash(ethers, { ...plan, calls: plan.calls.slice(1) }), h);
  assert.notEqual(computePlanHash(ethers, { ...plan, calls: [{ ...plan.calls[0], data: plan.calls[1].data }, ...plan.calls.slice(1)] }), h);
  assert.throws(() => computePlanHash(ethers, { ...plan, calls: [{ ...plan.calls[0], kind: 'BUSINESS' }] }), /unknown call kind/);

  const create = { factoryHex41: FACTORY, signers: k1OnlySigners(controller), threshold: 1n, salt: SALT };
  const created = computePlanHash(ethers, { ...plan, create });
  assert.notEqual(created, h);
  assert.notEqual(computePlanHash(ethers, { ...plan, create: { ...create, salt: '0x' + '5b'.repeat(32) } }), created);
  assert.notEqual(computePlanHash(ethers, { ...plan, create: { ...create, signers: k1OnlySigners(RELAYER) } }), created);
  assert.notEqual(computePlanHash(ethers, { ...plan, create: { ...create, signers: k1OnlySigners(controller, 2n), threshold: 2n } }), created);
  assert.notEqual(computePlanHash(ethers, { ...plan, create: { ...create, factoryHex41: RELAYER } }), created);
});

test('should accept a wallet TIP-712 signature over the Base58 typed data and verify the executed transaction', async () => {
  const wallet = ethers.Wallet.createRandom();
  const controller = normalizeTronAddress('41' + wallet.address.slice(2).toLowerCase());
  const plan = planFor(controller.hex41);
  const typed = executeTypedData({ chainId: NILE.chainId, accountHex41: ACCOUNT, calls: plan.calls, checks: plan.checks, nonce: plan.nonce, deadline: plan.deadline });
  const shown = tronExecuteTypedData(typed, (hex41) => normalizeTronAddress(hex41).base58);
  const signature = await Trx.signTypedData(shown.domain, shown.types, shown.message, wallet.privateKey.slice(2));
  assert.equal(ethers.verifyTypedData(typed.domain, typed.types, typed.message, signature), wallet.address);
  assert.equal(ethers.TypedDataEncoder.hash(typed.domain, typed.types, typed.message), hashExecute(ethers, { chainId: NILE.chainId, accountHex41: ACCOUNT, ...plan }));

  const sigs = [[SCHEME_K1_TYPED, k1SignerIdOf(controller.hex41), signature]];
  const data = executeWithSignaturesCalldata(ethers, { ...plan, signatures: sigs });
  const expected = { ...plan, relayerHex41: RELAYER };
  assert.equal(compareExecutedTransaction(ethers, triggerTx({ data }), expected), null);

  const other = executeWithSignaturesCalldata(ethers, { ...plan, signatures: [[SCHEME_K1_TYPED, k1SignerIdOf(RELAYER), signature]] });
  const cases = [
    [triggerTx({ owner: ACCOUNT, data }), 'SENDER_MISMATCH'],
    [triggerTx({ contract: TOKEN, data }), 'TARGET_MISMATCH'],
    [triggerTx({ data, callValue: 1 }), 'TRX_VALUE_NOT_ALLOWED'],
    [triggerTx({ data: plan.calls[0].data }), 'NOT_EXECUTE_WITH_SIGNATURES'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, calls: plan.calls.slice(1), signatures: sigs }) }), 'CALL_COUNT_MISMATCH'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, calls: [{ ...plan.calls[0], data: plan.calls[1].data }, ...plan.calls.slice(1)], signatures: sigs }) }), 'CALLDATA_MISMATCH:0'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, checks: plan.checks.slice(1), signatures: sigs }) }), 'CHECK_COUNT_MISMATCH'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, nonce: 2n, signatures: sigs }) }), 'NONCE_MISMATCH'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, deadline: plan.deadline + 1, signatures: sigs }) }), 'DEADLINE_MISMATCH'],
    [triggerTx({ data: other }), 'SIGNER_MISMATCH'],
    [{ raw_data: { contract: [] } }, 'NOT_A_SINGLE_TRIGGER'],
  ];
  for (const [tx, code] of cases) assert.equal(compareExecutedTransaction(ethers, tx, expected), code);
});

test('should verify a counterfactual create-and-execute transaction against the planned deployment configuration', () => {
  const controller = '4117d66d7cb4c5c12e034862a644efb636b35249bb';
  const create = { factoryHex41: FACTORY, signers: k1OnlySigners(controller), threshold: 1n, salt: SALT };
  const plan = { ...planFor(controller, 0n), nonce: 0n, create, relayerHex41: RELAYER };
  const sigs = [[SCHEME_K1_TYPED, k1SignerIdOf(controller), '0x' + '22'.repeat(65)]];
  const data = createAndExecuteWithSignaturesCalldata(ethers, { ...plan, signatures: sigs });
  assert.equal(compareExecutedTransaction(ethers, triggerTx({ contract: FACTORY, data }), plan), null);

  const variant = (c) => createAndExecuteWithSignaturesCalldata(ethers, { ...plan, create: { ...create, ...c }, signatures: sigs });
  const cases = [
    [triggerTx({ contract: ACCOUNT, data }), 'TARGET_MISMATCH'],
    [triggerTx({ contract: FACTORY, data: executeWithSignaturesCalldata(ethers, { ...plan, signatures: sigs }) }), 'NOT_CREATE_AND_EXECUTE_WITH_SIGNATURES'],
    [triggerTx({ contract: FACTORY, data: variant({ salt: '0x' + '5b'.repeat(32) }) }), 'CREATE_CONFIG_MISMATCH'],
    [triggerTx({ contract: FACTORY, data: variant({ signers: k1OnlySigners(RELAYER) }) }), 'CREATE_CONFIG_MISMATCH'],
    [triggerTx({ contract: FACTORY, data: variant({ signers: [...k1OnlySigners(controller), ...k1OnlySigners(RELAYER)] }) }), 'CREATE_CONFIG_MISMATCH'],
    [triggerTx({ contract: FACTORY, data: createAndExecuteWithSignaturesCalldata(ethers, { ...plan, nonce: 1n, signatures: sigs }) }), 'NONCE_MISMATCH'],
    [triggerTx({ contract: FACTORY, data: createAndExecuteWithSignaturesCalldata(ethers, { ...plan, calls: plan.calls.slice(1), signatures: sigs }) }), 'CALL_COUNT_MISMATCH'],
  ];
  for (const [tx, code] of cases) assert.equal(compareExecutedTransaction(ethers, tx, plan), code);
});
