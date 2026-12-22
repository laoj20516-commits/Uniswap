import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from '../scripts/gov-core.mjs';
import { BUILD_DIR } from '../scripts/chain.mjs';
import { CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI, PERMIT2_ALLOWANCE_ABI, UINT160_MAX, k1OnlySigners } from '../scripts/wallet-execute-core.mjs';
import {
  CREATE_AND_EXECUTE_ABI,
  EXECUTE_ABI,
  ROUTE_CREATE,
  ROUTE_EXECUTE,
  UINT256_MAX,
  buildMaxAllowanceCalls,
  buildMaxAllowanceChecks,
  compareDirectTransaction,
  computeMetaMaskPlanHash,
  directCall,
  recoverTxSigner,
  signedTransactionProblems,
} from '../scripts/metamask-account-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const OWNER_KEY = new ethers.SigningKey('0x' + '11'.repeat(32));
const OTHER_KEY = new ethers.SigningKey('0x' + '22'.repeat(32));
const hex41Of = (key) => '41' + ethers.computeAddress(key).slice(2).toLowerCase();
const OWNER = hex41Of(OWNER_KEY);
const OTHER = hex41Of(OTHER_KEY);
const ACCOUNT = '41376c9a85fad6da04b2047c3630096da33537785d';
const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const PERMIT2 = NILE.permit2Hex41;
const SPENDER = '417826e5ed3d8e31ac11a6824e00911b12759c5481';
const FACTORY = '41262a3a8f0e2b8b6a9f4c0f3a1b7c5d9e0f1a2b3c';
const SALT = '0x' + '5a'.repeat(32);
const AMOUNT = 1_000_000n;
const EXPIRATION = 1_800_086_400n;
const base = { tokenHex41: TOKEN, permit2Hex41: PERMIT2, spenderHex41: SPENDER, amount: AMOUNT, expiration: EXPIRATION };
const kinds = (calls) => calls.map((c) => c.kind);

function planFor(route, currentErc20Allowance = 0n) {
  const calls = buildMaxAllowanceCalls(ethers, { ...base, currentErc20Allowance });
  const checks = buildMaxAllowanceChecks(ethers, { ...base, accountHex41: ACCOUNT, permit2Nonce: 0n });
  return {
    planId: 'b'.repeat(32), chainId: NILE.chainId, route, ownerHex41: OWNER, accountHex41: ACCOUNT, ...base,
    factoryHex41: FACTORY, signers: k1OnlySigners(OWNER), threshold: 1n, salt: SALT, calls, checks,
  };
}

function triggerTx({ owner = OWNER, contract, data, callValue }) {
  const value = { owner_address: owner, contract_address: contract, data: data.slice(2) };
  if (callValue !== undefined) value.call_value = callValue;
  return { raw_data: { contract: [{ type: 'TriggerSmartContract', parameter: { value } }] } };
}

function builtTx(rawHex = '0a02abcd2208' + 'cd'.repeat(8)) {
  return { txID: ethers.sha256('0x' + rawHex).slice(2), raw_data: { ref_block_bytes: 'abcd', expiration: 1 }, raw_data_hex: rawHex, visible: false };
}

const signTx = (key, txID) => key.sign('0x' + txID).serialized.slice(2);

test('should build the max-allowance calls for every starting TRC-20 allowance', () => {
  assert.deepEqual(kinds(buildMaxAllowanceCalls(ethers, { ...base, currentErc20Allowance: UINT256_MAX })), ['PERMIT2_APPROVE']);
  assert.deepEqual(kinds(buildMaxAllowanceCalls(ethers, { ...base, currentErc20Allowance: 0n })), ['ERC20_APPROVE_PERMIT2_MAX', 'PERMIT2_APPROVE']);
  for (const current of [AMOUNT, UINT256_MAX - 1n]) {
    assert.deepEqual(kinds(buildMaxAllowanceCalls(ethers, { ...base, currentErc20Allowance: current })), ['ERC20_APPROVE_ZERO', 'ERC20_APPROVE_PERMIT2_MAX', 'PERMIT2_APPROVE']);
  }

  const [zero, max, p2] = buildMaxAllowanceCalls(ethers, { ...base, currentErc20Allowance: AMOUNT });
  const erc20 = new ethers.Interface(['function approve(address spender, uint256 amount)']);
  const [zeroSpender, zeroAmount] = erc20.decodeFunctionData('approve', zero.data);
  assert.deepEqual([zeroSpender.toLowerCase(), zeroAmount], ['0x' + PERMIT2.slice(2), 0n]);
  assert.equal(erc20.decodeFunctionData('approve', max.data)[1], UINT256_MAX);
  const decoded = new ethers.Interface(PERMIT2_ALLOWANCE_ABI).decodeFunctionData('approve', p2.data);
  assert.deepEqual([decoded[0].toLowerCase(), decoded[1].toLowerCase(), decoded[2], decoded[3]], ['0x' + TOKEN.slice(2), '0x' + SPENDER.slice(2), AMOUNT, EXPIRATION]);
  for (const c of [zero, max, p2]) assert.equal(c.value, 0n);
});

test('should pin uint256 max and the bounded Permit2 tuple in the post-checks, and refuse an unlimited Permit2 amount', () => {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const [erc20Check, p2Check] = buildMaxAllowanceChecks(ethers, { ...base, accountHex41: ACCOUNT, permit2Nonce: 3n });
  assert.equal(erc20Check.resultHash, ethers.keccak256(coder.encode(['uint256'], [UINT256_MAX])));
  assert.equal(p2Check.resultHash, ethers.keccak256(coder.encode(['uint160', 'uint48', 'uint48'], [AMOUNT, EXPIRATION, 3n])));
  for (const amount of [0n, UINT160_MAX]) {
    assert.throws(() => buildMaxAllowanceCalls(ethers, { ...base, amount, currentErc20Allowance: 0n }), /amount/);
    assert.throws(() => buildMaxAllowanceChecks(ethers, { ...base, amount, accountHex41: ACCOUNT, permit2Nonce: 0n }), /amount/);
  }
});

test('should encode createAndExecute and execute with the compiled contract selectors', () => {
  const art = (name) => new ethers.Interface(JSON.parse(fs.readFileSync(path.join(BUILD_DIR, name + '.json'), 'utf8')).abi);
  assert.equal(new ethers.Interface(CREATE_AND_EXECUTE_ABI).getFunction('createAndExecute').selector, art('SyncAccountFactory').getFunction('createAndExecute').selector);
  assert.equal(new ethers.Interface(EXECUTE_ABI).getFunction('execute').selector, art('SyncAccount').getFunction('execute').selector);

  const create = directCall(ethers, planFor(ROUTE_CREATE));
  assert.equal(create.targetHex41, FACTORY);
  const [signers, threshold, salt, calls, checks] = art('SyncAccountFactory').decodeFunctionData('createAndExecute', create.data);
  assert.deepEqual([signers.length, Number(signers[0].kind), signers[0].k1.toLowerCase(), signers[0].weight, threshold, salt, calls.length, checks.length], [1, 1, '0x' + OWNER.slice(2), 1n, 1n, SALT, 2, 2]);

  const exec = directCall(ethers, planFor(ROUTE_EXECUTE));
  assert.equal(exec.targetHex41, ACCOUNT);
  assert.equal(art('SyncAccount').decodeFunctionData('execute', exec.data)[0].length, 2);
});

test('should change the plan hash with every term and refuse unknown routes, kinds or configurations', () => {
  const p = planFor(ROUTE_CREATE);
  const h = computeMetaMaskPlanHash(ethers, p);
  assert.match(h, /^0x[0-9a-f]{64}$/);
  for (const changed of [
    { route: ROUTE_EXECUTE },
    { ownerHex41: OTHER },
    { salt: '0x' + '5b'.repeat(32) },
    { amount: AMOUNT + 1n },
    { expiration: EXPIRATION + 1n },
    { signers: k1OnlySigners(OTHER) },
    { calls: p.calls.slice(1) },
  ]) {
    assert.notEqual(computeMetaMaskPlanHash(ethers, { ...p, ...changed }), h);
  }
  assert.throws(() => computeMetaMaskPlanHash(ethers, { ...p, route: 'RELAY' }), /route/);
  assert.throws(() => computeMetaMaskPlanHash(ethers, { ...p, calls: [{ ...p.calls[0], kind: 'TRANSFER' }] }), /kind/);
  assert.throws(() => computeMetaMaskPlanHash(ethers, { ...p, signers: [] }), /signers/);
  assert.throws(() => computeMetaMaskPlanHash(ethers, { ...p, threshold: 2n }), /threshold/);
  assert.throws(() => computeMetaMaskPlanHash(ethers, { ...p, salt: '0x12' }), /salt/);
});

test('should accept only the owner-sent createAndExecute / execute with the planned configuration, calls and checks', () => {
  const p = planFor(ROUTE_CREATE);
  const { data } = directCall(ethers, p);
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data }), p), null);
  assert.equal(compareDirectTransaction(ethers, triggerTx({ owner: OTHER, contract: FACTORY, data }), p), 'SENDER_MISMATCH');
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: ACCOUNT, data }), p), 'TARGET_MISMATCH');
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data, callValue: 1 }), p), 'TRX_VALUE_NOT_ALLOWED');
  const relayed = new ethers.Interface(CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI).encodeFunctionData('createAndExecuteWithSignatures', [...directCall(ethers, p).args, 0n, 0n, []]);
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data: relayed }), p), 'NOT_CREATE_AND_EXECUTE');
  for (const changed of [{ salt: '0x' + '5b'.repeat(32) }, { signers: k1OnlySigners(OTHER) }]) {
    assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data: directCall(ethers, { ...p, ...changed }).data }), p), 'CREATE_CONFIG_MISMATCH');
  }
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data: directCall(ethers, { ...p, calls: p.calls.slice(1) }).data }), p), 'CALL_COUNT_MISMATCH');
  const otherChecks = buildMaxAllowanceChecks(ethers, { ...base, accountHex41: ACCOUNT, permit2Nonce: 1n });
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data: directCall(ethers, { ...p, checks: otherChecks }).data }), p), 'CHECK_MISMATCH:1');

  const e = planFor(ROUTE_EXECUTE, UINT256_MAX);
  const execData = directCall(ethers, e).data;
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: ACCOUNT, data: execData }), e), null);
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: FACTORY, data: execData }), e), 'TARGET_MISMATCH');
  assert.equal(compareDirectTransaction(ethers, triggerTx({ contract: ACCOUNT, data }), e), 'NOT_EXECUTE');
});

test('should accept the wallet result only when it is the built transaction with one owner signature', () => {
  const built = builtTx();
  const sig = signTx(OWNER_KEY, built.txID);
  assert.equal(recoverTxSigner(ethers, built.txID, sig), OWNER);
  const vZeroOne = sig.slice(0, 128) + (parseInt(sig.slice(128), 16) - 27).toString(16).padStart(2, '0');
  assert.equal(recoverTxSigner(ethers, built.txID, vZeroOne), OWNER);
  assert.deepEqual(signedTransactionProblems(ethers, built, { ...built, signature: [sig] }, OWNER), []);

  const problems = (signed) => signedTransactionProblems(ethers, built, signed, OWNER).join('; ');
  assert.match(problems({ ...built, signature: [signTx(OTHER_KEY, built.txID)] }), /not the connected owner/);
  assert.match(problems({ ...built, signature: [sig, sig] }), /exactly one signature/);
  assert.match(problems({ ...built }), /exactly one signature/);
  assert.match(problems({ ...built, signature: ['00'.repeat(65)] }), /does not recover/);
  const other = builtTx('0a02abce2208' + 'cd'.repeat(8));
  assert.match(problems({ ...other, signature: [signTx(OWNER_KEY, other.txID)] }), /txID differs/);
  assert.match(problems({ ...built, raw_data: { ...built.raw_data, expiration: 2 }, signature: [sig] }), /raw_data differs/);
  assert.match(signedTransactionProblems(ethers, { ...built, txID: other.txID }, { ...built, txID: other.txID, signature: [signTx(OWNER_KEY, other.txID)] }, OWNER).join('; '), /sha256/);
});
