import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { NILE } from '../scripts/gov-core.mjs';
import { MAX_UINT256 } from '../scripts/approve-core.mjs';
import { SCHEME_WEBAUTHN } from '../scripts/account-core.mjs';
import { executeWithSignaturesCalldata, k1SignerIdOf, SCHEME_K1_TYPED } from '../scripts/wallet-execute-core.mjs';
import { computeExternalPlanHash, EXTERNAL_TRANSFER_ACTION } from '../scripts/external-allowance-core.mjs';
import {
  DIRECT_TRANSFER_ABI,
  DIRECT_TRANSFER_ACTION,
  TRANSFER_TOPIC,
  buildDirectTransferCall,
  buildDirectTransferChecks,
  classifyOwnerApproveBroadcast,
  compareDirectTransferTransaction,
  computeDirectPlanHash,
  directApproveCalldata,
  directApprovePlan,
  directRevokePlan,
  directTransferLogProblem,
  isDirectMax,
  serializeDirectTerms,
} from '../scripts/direct-allowance-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const OWNER = '41376c9a85fad6da04b2047c3630096da33537785d';
const ACCOUNT = '417826e5ed3d8e31ac11a6824e00911b12759c5481';
const RECIPIENT = '41aa00000000000000000000000000000000000001';
const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const RELAYER = '41bb00000000000000000000000000000000000002';
const AMOUNT = 1_000_000n;
const OWNER_BEFORE = 10_000_000n;
const RECIPIENT_BEFORE = 3_000_000n;

function triggerTx({ owner = RELAYER, contract = ACCOUNT, data, callValue }) {
  const value = { owner_address: owner, contract_address: contract, data: data.slice(2) };
  if (callValue !== undefined) value.call_value = callValue;
  return { raw_data: { contract: [{ type: 'TriggerSmartContract', parameter: { value } }] } };
}

function directPlan(overrides = {}) {
  const call = buildDirectTransferCall(ethers, { fromHex41: OWNER, toHex41: RECIPIENT, amount: AMOUNT, tokenHex41: TOKEN });
  const checks = buildDirectTransferChecks(ethers, {
    ownerHex41: OWNER,
    recipientHex41: RECIPIENT,
    tokenHex41: TOKEN,
    amount: AMOUNT,
    ownerBalanceBefore: OWNER_BEFORE,
    recipientBalanceBefore: RECIPIENT_BEFORE,
  });
  return {
    planId: 'd'.repeat(32),
    chainId: NILE.chainId,
    action: DIRECT_TRANSFER_ACTION,
    ownerHex41: OWNER,
    accountHex41: ACCOUNT,
    recipientHex41: RECIPIENT,
    tokenHex41: TOKEN,
    amount: AMOUNT,
    ownerBalanceBefore: OWNER_BEFORE,
    recipientBalanceBefore: RECIPIENT_BEFORE,
    nonce: 5n,
    deadline: 1_800_001_000,
    calls: [call],
    checks,
    ...overrides,
  };
}

function transferLog({ token = TOKEN, from = OWNER, to = RECIPIENT, value = AMOUNT } = {}) {
  const word = (hex41) => '0'.repeat(24) + hex41.slice(2);
  return { address: token.slice(2), topics: [TRANSFER_TOPIC, word(from), word(to)], data: value.toString(16).padStart(64, '0') };
}

test('should plan USDT.approve(S, max) as skip / set / clear-then-set and revoke as a single approve(S, 0)', () => {
  assert.deepEqual(directApprovePlan(MAX_UINT256), { action: 'skip', steps: [] });
  assert.deepEqual(directApprovePlan(0n), { action: 'set', steps: ['APPROVE_MAX'] });
  assert.deepEqual(directApprovePlan('1'), { action: 'clear-then-set', steps: ['APPROVE_ZERO', 'APPROVE_MAX'] });
  assert.deepEqual(directRevokePlan(0n), { action: 'skip', steps: [] });
  assert.deepEqual(directRevokePlan(MAX_UINT256), { action: 'revoke', steps: ['APPROVE_ZERO'] });
  assert.equal(isDirectMax(MAX_UINT256), true);
  assert.equal(isDirectMax(MAX_UINT256 - 1n), false);
});

test('should encode approve calldata with spender S and refuse any amount other than 0 or max', () => {
  const erc20 = new ethers.Interface(DIRECT_TRANSFER_ABI.concat('function approve(address,uint256)'));
  const [spender, max] = erc20.decodeFunctionData('approve', directApproveCalldata(ethers, { accountHex41: ACCOUNT, amount: MAX_UINT256 }));
  assert.equal(spender.toLowerCase(), '0x' + ACCOUNT.slice(2));
  assert.equal(max, MAX_UINT256);
  assert.equal(erc20.decodeFunctionData('approve', directApproveCalldata(ethers, { accountHex41: ACCOUNT, amount: 0n }))[1], 0n);
  assert.throws(() => directApproveCalldata(ethers, { accountHex41: ACCOUNT, amount: AMOUNT }), /0 or uint256.max/);
  assert.throws(() => directApproveCalldata(ethers, { accountHex41: '41' + '0'.repeat(40), amount: 0n }), /not a TRON address/);
});

test('should encode USDT.transferFrom(A, B, amount) on the token and reject A = B, zero, max, and bad addresses', () => {
  const call = buildDirectTransferCall(ethers, { fromHex41: OWNER, toHex41: RECIPIENT, amount: AMOUNT, tokenHex41: TOKEN });
  assert.equal(call.kind, 'TOKEN_TRANSFER_FROM');
  assert.equal(call.targetHex41, TOKEN);
  assert.equal(call.value, 0n);
  const [from, to, amount] = new ethers.Interface(DIRECT_TRANSFER_ABI).decodeFunctionData('transferFrom', call.data);
  assert.deepEqual([from.toLowerCase(), to.toLowerCase(), amount], ['0x' + OWNER.slice(2), '0x' + RECIPIENT.slice(2), AMOUNT]);
  // Upper-case / 0x-prefixed hex41 is the same address.
  assert.equal(buildDirectTransferCall(ethers, { fromHex41: '0x' + OWNER.toUpperCase(), toHex41: RECIPIENT, amount: String(AMOUNT), tokenHex41: TOKEN }).data, call.data);

  const base = { fromHex41: OWNER, toHex41: RECIPIENT, amount: AMOUNT, tokenHex41: TOKEN };
  assert.throws(() => buildDirectTransferCall(ethers, { ...base, toHex41: OWNER }), /differ/);
  assert.throws(() => buildDirectTransferCall(ethers, { ...base, amount: 0n }), /finite positive/);
  assert.throws(() => buildDirectTransferCall(ethers, { ...base, amount: MAX_UINT256 }), /finite positive/);
  assert.throws(() => buildDirectTransferCall(ethers, { ...base, toHex41: '' }), /Recipient B is not a TRON address/);
});

test('should pin balanceOf(A) = before − amount and balanceOf(B) = before + amount', () => {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const erc20 = new ethers.Interface(DIRECT_TRANSFER_ABI);
  const [a, b] = directPlan().checks;
  assert.equal(a.targetHex41, TOKEN);
  assert.equal(erc20.decodeFunctionData('balanceOf', a.data)[0].toLowerCase(), '0x' + OWNER.slice(2));
  assert.equal(a.resultHash, ethers.keccak256(coder.encode(['uint256'], [OWNER_BEFORE - AMOUNT])));
  assert.equal(erc20.decodeFunctionData('balanceOf', b.data)[0].toLowerCase(), '0x' + RECIPIENT.slice(2));
  assert.equal(b.resultHash, ethers.keccak256(coder.encode(['uint256'], [RECIPIENT_BEFORE + AMOUNT])));

  const base = { ownerHex41: OWNER, recipientHex41: RECIPIENT, tokenHex41: TOKEN, amount: AMOUNT, ownerBalanceBefore: OWNER_BEFORE, recipientBalanceBefore: RECIPIENT_BEFORE };
  assert.throws(() => buildDirectTransferChecks(ethers, { ...base, ownerBalanceBefore: AMOUNT - 1n }), /below the transfer amount/);
  assert.throws(() => buildDirectTransferChecks(ethers, { ...base, recipientHex41: OWNER }), /differ/);
  assert.throws(() => buildDirectTransferChecks(ethers, { ...base, recipientBalanceBefore: MAX_UINT256 }), /overflow/);
});

test('should give one direct plan hash for string/bigint terms, change on any term, and stay apart from the Permit2 plan', () => {
  const plan = directPlan();
  const h = computeDirectPlanHash(ethers, plan);
  assert.equal(computeDirectPlanHash(ethers, serializeDirectTerms(plan)), h);
  for (const mutated of [
    { amount: AMOUNT + 1n },
    { ownerHex41: RECIPIENT },
    { recipientHex41: OWNER },
    { accountHex41: RELAYER },
    { ownerBalanceBefore: OWNER_BEFORE + 1n },
    { recipientBalanceBefore: RECIPIENT_BEFORE + 1n },
    { nonce: 6n },
    { deadline: plan.deadline + 1 },
    { checks: [plan.checks[1], plan.checks[0]] },
  ]) {
    assert.notEqual(computeDirectPlanHash(ethers, { ...plan, ...mutated }), h);
  }
  assert.throws(() => computeDirectPlanHash(ethers, { ...plan, action: EXTERNAL_TRANSFER_ACTION }), /DIRECT_ALLOWANCE_TRANSFER/);
  assert.throws(() => computeDirectPlanHash(ethers, { ...plan, calls: [{ ...plan.calls[0], kind: 'PERMIT2_TRANSFER_FROM' }] }), /unknown call kind/);
  assert.throws(() => computeExternalPlanHash(ethers, plan), /EXTERNAL_ALLOWANCE_TRANSFER/);
});

test('should verify an executed DIRECT_ALLOWANCE_TRANSFER transaction and reject tampering', () => {
  const plan = directPlan();
  const sigs = [[SCHEME_WEBAUTHN, '0x' + '22'.repeat(32), '0x1234']];
  const data = executeWithSignaturesCalldata(ethers, { ...plan, signatures: sigs });
  const expected = { relayerHex41: RELAYER, signatures: [{ scheme: SCHEME_WEBAUTHN, signerId: '0x' + '22'.repeat(32) }] };
  assert.equal(compareDirectTransferTransaction(ethers, triggerTx({ data }), plan, expected), null);

  const larger = buildDirectTransferCall(ethers, { fromHex41: OWNER, toHex41: RECIPIENT, amount: AMOUNT + 1n, tokenHex41: TOKEN });
  const cases = [
    [triggerTx({ owner: ACCOUNT, data }), 'SENDER_MISMATCH'],
    [triggerTx({ contract: TOKEN, data }), 'TARGET_MISMATCH'],
    [triggerTx({ data, callValue: 1 }), 'TRX_VALUE_NOT_ALLOWED'],
    [triggerTx({ data: plan.calls[0].data }), 'NOT_EXECUTE_WITH_SIGNATURES'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, calls: [larger], signatures: sigs }) }), 'CALLDATA_MISMATCH:0'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, checks: plan.checks.slice(1), signatures: sigs }) }), 'CHECK_COUNT_MISMATCH'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, nonce: 9n, signatures: sigs }) }), 'NONCE_MISMATCH'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, signatures: [[SCHEME_K1_TYPED, k1SignerIdOf(OWNER), '0x' + '11'.repeat(65)]] }) }), 'SIGNER_MISMATCH'],
  ];
  for (const [tx, code] of cases) assert.equal(compareDirectTransferTransaction(ethers, tx, plan, expected), code);
});

test('should treat a lost broadcast response as UNKNOWN so the saved txID remains the recovery path', () => {
  assert.deepEqual(classifyOwnerApproveBroadcast({ result: true }), { status: 'ACCEPTED' });
  assert.equal(classifyOwnerApproveBroadcast({ result: false, code: 'BANDWITH_ERROR', message: 'no' }).status, 'REFUSED');
  assert.match(classifyOwnerApproveBroadcast({ result: false, code: 'BANDWITH_ERROR', message: 'no' }).message, /BANDWITH_ERROR/);
  const lost = classifyOwnerApproveBroadcast({ result: null, error: 'fetch failed' });
  assert.equal(lost.status, 'UNKNOWN');
  assert.match(lost.message, /响应丢失/);
  assert.match(lost.message, /fetch failed/);
  assert.equal(classifyOwnerApproveBroadcast({}).status, 'UNKNOWN');
  assert.equal(classifyOwnerApproveBroadcast(null).status, 'UNKNOWN');
});

test('should accept exactly one token Transfer(A → B, amount) log and reject everything else', () => {
  const want = { tokenHex41: TOKEN, fromHex41: OWNER, toHex41: RECIPIENT, amount: AMOUNT };
  assert.equal(directTransferLogProblem({ log: [transferLog()] }, want), null);
  assert.equal(directTransferLogProblem({ log: [{ address: TOKEN.slice(2), topics: ['ab'.repeat(32)], data: '' }, transferLog()] }, want), null);
  assert.equal(directTransferLogProblem({ log: [transferLog()] }, { ...want, amount: String(AMOUNT) }), null);

  assert.match(directTransferLogProblem({}, want), /found 0/);
  assert.match(directTransferLogProblem({ log: 'nope' }, want), /found 0/);
  assert.match(directTransferLogProblem({ log: [transferLog(), transferLog()] }, want), /found 2/);
  assert.match(directTransferLogProblem({ log: [transferLog({ token: RELAYER })] }, want), /token contract/);
  assert.match(directTransferLogProblem({ log: [transferLog({ from: RECIPIENT })] }, want), /from is not owner A/);
  assert.match(directTransferLogProblem({ log: [transferLog({ to: OWNER })] }, want), /to is not recipient B/);
  assert.match(directTransferLogProblem({ log: [transferLog({ value: AMOUNT + 1n })] }, want), /is not 1000000/);
  assert.match(directTransferLogProblem({ log: [{ ...transferLog(), data: '' }] }, want), /one uint256 word/);
});
