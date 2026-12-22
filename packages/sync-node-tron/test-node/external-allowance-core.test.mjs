import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { NILE } from '../scripts/gov-core.mjs';
import { MAX_UINT256, permit2DomainSeparator } from '../scripts/approve-core.mjs';
import { EXECUTE_WITH_SIGNATURES_ABI, UINT160_MAX, UINT48_MAX, finitePositiveUint160 } from '../scripts/wallet-execute-core.mjs';
import { executeWithSignaturesCalldata, k1SignerIdOf, SCHEME_K1_TYPED } from '../scripts/wallet-execute-core.mjs';
import {
  EXTERNAL_TRANSFER_ACTION,
  MAX_PERMIT2_EXPIRATION,
  PERMIT2_EXTERNAL_ABI,
  UNLIMITED_PERMIT2_AMOUNT,
  buildExternalTransferCall,
  buildExternalTransferChecks,
  checkPermitSingleForRelay,
  compareExternalTransferTransaction,
  computeExternalPlanHash,
  expectedAllowanceAfterPermit,
  isLayer1Max,
  isLayer2Unlimited,
  layer1ApproveCalldata,
  layer1ApprovePlan,
  permitSingleCalldata,
  permitSingleTypedData,
  serializeExternalTerms,
  tronPermitSingleTypedData,
} from '../scripts/external-allowance-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const OWNER = '41376c9a85fad6da04b2047c3630096da33537785d';
const ACCOUNT = '417826e5ed3d8e31ac11a6824e00911b12759c5481';
const RECIPIENT = '41aa00000000000000000000000000000000000001';
const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const PERMIT2 = NILE.permit2Hex41;
const RELAYER = '41bb00000000000000000000000000000000000002';
const AMOUNT = 1_000_000n;
const SIG_DEADLINE = 1_800_000_900n;

function triggerTx({ owner = RELAYER, contract = ACCOUNT, data, callValue }) {
  const value = { owner_address: owner, contract_address: contract, data: data.slice(2) };
  if (callValue !== undefined) value.call_value = callValue;
  return { raw_data: { contract: [{ type: 'TriggerSmartContract', parameter: { value } }] } };
}

function transferPlan(overrides = {}) {
  const call = buildExternalTransferCall(ethers, {
    fromHex41: OWNER,
    toHex41: RECIPIENT,
    amount: AMOUNT,
    tokenHex41: TOKEN,
    permit2Hex41: PERMIT2,
  });
  const checks = buildExternalTransferChecks(ethers, {
    ownerHex41: OWNER,
    accountHex41: ACCOUNT,
    tokenHex41: TOKEN,
    permit2Hex41: PERMIT2,
    recipientHex41: RECIPIENT,
    recipientBalanceAfter: AMOUNT,
    permit2Nonce: 1n,
  });
  return {
    planId: 'b'.repeat(32),
    chainId: NILE.chainId,
    action: EXTERNAL_TRANSFER_ACTION,
    ownerHex41: OWNER,
    accountHex41: ACCOUNT,
    recipientHex41: RECIPIENT,
    tokenHex41: TOKEN,
    permit2Hex41: PERMIT2,
    amount: AMOUNT,
    nonce: 3n,
    deadline: 1_800_001_000,
    calls: [call],
    checks,
    ...overrides,
  };
}

test('should keep finitePositiveUint160 refusing uint160.max while unlimited constants match Permit2 markers', () => {
  assert.equal(UNLIMITED_PERMIT2_AMOUNT, UINT160_MAX);
  assert.equal(MAX_PERMIT2_EXPIRATION, UINT48_MAX);
  assert.throws(() => finitePositiveUint160(UNLIMITED_PERMIT2_AMOUNT, 'amount'), /uint160 max/);
  assert.equal(isLayer1Max(MAX_UINT256), true);
  assert.equal(isLayer1Max(MAX_UINT256 - 1n), false);
  assert.equal(isLayer2Unlimited({ amount: UNLIMITED_PERMIT2_AMOUNT, expiration: MAX_PERMIT2_EXPIRATION }), true);
  assert.equal(isLayer2Unlimited({ amount: AMOUNT, expiration: MAX_PERMIT2_EXPIRATION }), false);
});

test('should plan layer-1 USDT.approve(Permit2, max) as skip / set / clear-then-set', () => {
  assert.deepEqual(layer1ApprovePlan(MAX_UINT256), { action: 'skip', steps: [] });
  assert.deepEqual(layer1ApprovePlan(0n), { action: 'set', steps: ['APPROVE_MAX'] });
  assert.deepEqual(layer1ApprovePlan(1n), { action: 'clear-then-set', steps: ['APPROVE_ZERO', 'APPROVE_MAX'] });
  assert.deepEqual(layer1ApprovePlan(AMOUNT), { action: 'clear-then-set', steps: ['APPROVE_ZERO', 'APPROVE_MAX'] });

  const zero = layer1ApproveCalldata(ethers, { permit2Hex41: PERMIT2, amount: 0n });
  const max = layer1ApproveCalldata(ethers, { permit2Hex41: PERMIT2, amount: MAX_UINT256 });
  const erc20 = new ethers.Interface(['function approve(address,uint256)']);
  assert.equal(erc20.decodeFunctionData('approve', zero)[1], 0n);
  assert.equal(erc20.decodeFunctionData('approve', max)[1], MAX_UINT256);
  assert.throws(() => layer1ApproveCalldata(ethers, { permit2Hex41: PERMIT2, amount: AMOUNT }), /0 or uint256.max/);
});

test('should build PermitSingle typed data with uint160.max / uint48.max and recover A', async () => {
  const wallet = ethers.Wallet.createRandom();
  const owner = normalizeTronAddress('41' + wallet.address.slice(2).toLowerCase());
  const typed = permitSingleTypedData({
    chainId: NILE.chainId,
    permit2Hex41: PERMIT2,
    tokenHex41: TOKEN,
    spenderHex41: ACCOUNT,
    nonce: 0n,
    sigDeadline: SIG_DEADLINE,
  });
  assert.equal(typed.message.details.amount, UNLIMITED_PERMIT2_AMOUNT);
  assert.equal(typed.message.details.expiration, MAX_PERMIT2_EXPIRATION);
  assert.equal(typed.message.spender.toLowerCase(), '0x' + ACCOUNT.slice(2));
  assert.equal(typed.domain.verifyingContract.toLowerCase(), '0x' + PERMIT2.slice(2));
  assert.match(permit2DomainSeparator(ethers, { chainId: NILE.chainId, permit2Hex41: PERMIT2 }), /^0x[0-9a-f]{64}$/);

  const signature = await wallet.signTypedData(typed.domain, typed.types, typed.message);
  assert.equal(ethers.verifyTypedData(typed.domain, typed.types, typed.message, signature), wallet.address);

  const shown = tronPermitSingleTypedData(typed, (hex41) => normalizeTronAddress(hex41).base58);
  assert.match(shown.message.details.token, /^T/);
  assert.equal(shown.message.details.amount, UNLIMITED_PERMIT2_AMOUNT.toString());
  assert.equal(shown.message.details.expiration, MAX_PERMIT2_EXPIRATION.toString());
  assert.equal(shown.message.sigDeadline, SIG_DEADLINE.toString());
  assert.equal(typeof shown.message.details.amount, 'string');

  for (const bad of [
    { amount: AMOUNT },
    { expiration: 1n },
  ]) {
    assert.throws(
      () => permitSingleTypedData({
        chainId: NILE.chainId,
        permit2Hex41: PERMIT2,
        tokenHex41: TOKEN,
        spenderHex41: ACCOUNT,
        nonce: 0n,
        sigDeadline: SIG_DEADLINE,
        ...bad,
      }),
      /must be/,
    );
  }

  const data = permitSingleCalldata(ethers, { ownerHex41: owner.hex41, typed, signature });
  const [ownerArg, permitArg, sigArg] = new ethers.Interface(PERMIT2_EXTERNAL_ABI).decodeFunctionData('permit', data);
  assert.equal(ownerArg.toLowerCase(), wallet.address.toLowerCase());
  assert.equal(permitArg.details.amount, UNLIMITED_PERMIT2_AMOUNT);
  assert.equal(permitArg.details.expiration, MAX_PERMIT2_EXPIRATION);
  assert.equal(permitArg.spender.toLowerCase(), '0x' + ACCOUNT.slice(2));
  assert.equal(sigArg, signature);

  const domain = permit2DomainSeparator(ethers, { chainId: NILE.chainId, permit2Hex41: PERMIT2 });
  assert.deepEqual(
    checkPermitSingleForRelay(ethers, {
      typed,
      signature,
      ownerHex41: owner.hex41,
      tokenHex41: TOKEN,
      spenderHex41: ACCOUNT,
      permit2Hex41: PERMIT2,
      chainId: NILE.chainId,
      domainSeparatorOnChain: domain,
      allowanceNonceOnChain: 0n,
      nowSeconds: Number(SIG_DEADLINE) - 10,
    }),
    [],
  );
  assert.match(
    checkPermitSingleForRelay(ethers, {
      typed,
      signature,
      ownerHex41: owner.hex41,
      tokenHex41: TOKEN,
      spenderHex41: ACCOUNT,
      permit2Hex41: PERMIT2,
      chainId: NILE.chainId,
      domainSeparatorOnChain: domain,
      allowanceNonceOnChain: 1n,
      nowSeconds: Number(SIG_DEADLINE) - 10,
    }).join(';'),
    /nonce/,
  );
  assert.deepEqual(expectedAllowanceAfterPermit({ priorNonce: 0n }), {
    amount: UNLIMITED_PERMIT2_AMOUNT,
    expiration: MAX_PERMIT2_EXPIRATION,
    nonce: 1n,
  });
});

test('should encode Permit2.transferFrom(A,B,amount,USDT) and refuse unlimited transfer amount', () => {
  const call = buildExternalTransferCall(ethers, {
    fromHex41: OWNER,
    toHex41: RECIPIENT,
    amount: AMOUNT,
    tokenHex41: TOKEN,
    permit2Hex41: PERMIT2,
  });
  assert.equal(call.kind, 'PERMIT2_TRANSFER_FROM');
  assert.equal(call.targetHex41, PERMIT2);
  assert.equal(call.value, 0n);
  const decoded = new ethers.Interface(PERMIT2_EXTERNAL_ABI).decodeFunctionData('transferFrom', call.data);
  assert.deepEqual(
    [decoded[0], decoded[1], decoded[2], decoded[3]].map((x, i) => (i === 2 ? x : String(x).toLowerCase())),
    ['0x' + OWNER.slice(2), '0x' + RECIPIENT.slice(2), AMOUNT, '0x' + TOKEN.slice(2)],
  );
  assert.throws(
    () => buildExternalTransferCall(ethers, {
      fromHex41: OWNER,
      toHex41: RECIPIENT,
      amount: UNLIMITED_PERMIT2_AMOUNT,
      tokenHex41: TOKEN,
      permit2Hex41: PERMIT2,
    }),
    /finite/,
  );
  assert.throws(
    () => buildExternalTransferCall(ethers, {
      fromHex41: OWNER,
      toHex41: OWNER,
      amount: AMOUNT,
      tokenHex41: TOKEN,
      permit2Hex41: PERMIT2,
    }),
    /differ/,
  );
});

test('should pin post-checks to unlimited layer-2 allowance and B balance', () => {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const [p2, bal] = buildExternalTransferChecks(ethers, {
    ownerHex41: OWNER,
    accountHex41: ACCOUNT,
    tokenHex41: TOKEN,
    permit2Hex41: PERMIT2,
    recipientHex41: RECIPIENT,
    recipientBalanceAfter: 5n * AMOUNT,
    permit2Nonce: 7n,
  });
  assert.equal(p2.targetHex41, PERMIT2);
  assert.equal(
    p2.resultHash,
    ethers.keccak256(coder.encode(['uint160', 'uint48', 'uint48'], [UNLIMITED_PERMIT2_AMOUNT, MAX_PERMIT2_EXPIRATION, 7n])),
  );
  assert.equal(bal.targetHex41, TOKEN);
  assert.equal(bal.resultHash, ethers.keccak256(coder.encode(['uint256'], [5n * AMOUNT])));
});

test('should give one external plan hash for string/bigint terms and change it on any term mutation', () => {
  const plan = transferPlan();
  const h = computeExternalPlanHash(ethers, plan);
  const stringified = serializeExternalTerms(plan);
  assert.equal(computeExternalPlanHash(ethers, stringified), h);
  assert.notEqual(computeExternalPlanHash(ethers, { ...plan, amount: AMOUNT + 1n }), h);
  assert.notEqual(computeExternalPlanHash(ethers, { ...plan, ownerHex41: RECIPIENT }), h);
  assert.notEqual(computeExternalPlanHash(ethers, { ...plan, recipientHex41: OWNER }), h);
  assert.notEqual(computeExternalPlanHash(ethers, { ...plan, nonce: 4n }), h);
  assert.notEqual(computeExternalPlanHash(ethers, { ...plan, deadline: plan.deadline + 1 }), h);
  assert.throws(() => computeExternalPlanHash(ethers, { ...plan, action: 'ALLOWANCE' }), /EXTERNAL_ALLOWANCE_TRANSFER/);
  assert.throws(
    () => computeExternalPlanHash(ethers, { ...plan, calls: [{ ...plan.calls[0], kind: 'PERMIT2_APPROVE' }] }),
    /unknown call kind/,
  );
});

test('should verify an executed EXTERNAL_ALLOWANCE_TRANSFER transaction and reject tampering', () => {
  const plan = { ...transferPlan(), relayerHex41: RELAYER };
  const sigs = [[SCHEME_K1_TYPED, k1SignerIdOf(ACCOUNT), '0x' + '11'.repeat(65)]];
  const data = executeWithSignaturesCalldata(ethers, { ...plan, signatures: sigs });
  const expectedSigs = [{ scheme: SCHEME_K1_TYPED, signerId: k1SignerIdOf(ACCOUNT) }];
  assert.equal(compareExternalTransferTransaction(ethers, triggerTx({ data }), plan, { relayerHex41: RELAYER, signatures: expectedSigs }), null);

  const otherCall = buildExternalTransferCall(ethers, {
    fromHex41: OWNER,
    toHex41: RECIPIENT,
    amount: AMOUNT + 1n,
    tokenHex41: TOKEN,
    permit2Hex41: PERMIT2,
  });
  const cases = [
    [triggerTx({ owner: ACCOUNT, data }), 'SENDER_MISMATCH'],
    [triggerTx({ contract: TOKEN, data }), 'TARGET_MISMATCH'],
    [triggerTx({ data, callValue: 1 }), 'TRX_VALUE_NOT_ALLOWED'],
    [triggerTx({ data: plan.calls[0].data }), 'NOT_EXECUTE_WITH_SIGNATURES'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, calls: [{ ...plan.calls[0], data: otherCall.data }], signatures: sigs }) }), 'CALLDATA_MISMATCH:0'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, nonce: 9n, signatures: sigs }) }), 'NONCE_MISMATCH'],
    [triggerTx({ data: executeWithSignaturesCalldata(ethers, { ...plan, signatures: [[SCHEME_K1_TYPED, k1SignerIdOf(OWNER), '0x' + '11'.repeat(65)]] }) }), 'SIGNER_MISMATCH'],
  ];
  for (const [tx, code] of cases) {
    assert.equal(compareExternalTransferTransaction(ethers, tx, plan, { relayerHex41: RELAYER, signatures: expectedSigs }), code);
  }
  assert.equal(new ethers.Interface(EXECUTE_WITH_SIGNATURES_ABI).parseTransaction({ data }).name, 'executeWithSignatures');
});
