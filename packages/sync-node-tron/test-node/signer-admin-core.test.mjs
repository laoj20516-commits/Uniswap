import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from '../scripts/gov-core.mjs';
import { BUILD_DIR } from '../scripts/chain.mjs';
import { executeWithSignaturesCalldata, k1SignerIdOf } from '../scripts/wallet-execute-core.mjs';
import {
  SIGNER_ADMIN_ABI,
  UINT64_MAX,
  buildSignerAdminPlan,
  compareSignerAdminTransaction,
  computeSignerPlanHash,
} from '../scripts/signer-admin-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const ACCOUNT = '41376c9a85fad6da04b2047c3630096da33537785d';
const SIGNER = '41da0f2c0a7d1e3b4c5f6a7b8c9d0e1f2a3b4c5d6e';
const RELAYER = '41aa00000000000000000000000000000000000001';
const PASSKEY_ID = '0x7105e5d771e33235a25c23e53e2c4839ab75be9a0ddc513bd80fad930d96aeb8';
const ACC = new ethers.Interface(JSON.parse(fs.readFileSync(path.join(BUILD_DIR, 'SyncAccount.json'), 'utf8')).abi);
const coder = ethers.AbiCoder.defaultAbiCoder();
const uint64Hash = (v) => ethers.keccak256(coder.encode(['uint64'], [v]));

function planOf(input, extra = {}) {
  const p = buildSignerAdminPlan(ethers, { accountHex41: ACCOUNT, threshold: 1n, ...input });
  return { ...p, planId: 'b'.repeat(32), chainId: NILE.chainId, nonce: 2n, deadline: 1_800_000_900, ...extra };
}

function triggerTx({ owner = RELAYER, contract = ACCOUNT, data }) {
  return { raw_data: { contract: [{ type: 'TriggerSmartContract', parameter: { value: { owner_address: owner, contract_address: contract, data: data.slice(2) } } }] } };
}

test('should keep the signer administration ABI identical to the compiled SyncAccount', () => {
  const local = new ethers.Interface(SIGNER_ADMIN_ABI);
  for (const name of ['addSigner', 'removeSigner', 'setThreshold', 'signerWeight', 'threshold']) {
    assert.equal(local.getFunction(name).selector, ACC.getFunction(name).selector, name);
  }
});

test('should build addSigner as a single self-call with weight and threshold post-checks', () => {
  const p = planOf({ action: 'ADD_K1_SIGNER', signerHex41: SIGNER, weight: 1n });
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].targetHex41, ACCOUNT);
  assert.equal(p.calls[0].value, 0n);
  const [s] = ACC.decodeFunctionData('addSigner', p.calls[0].data);
  assert.deepEqual([Number(s.kind), s.k1.toLowerCase(), s.qx, s.qy, s.weight], [1, '0x' + SIGNER.slice(2), ethers.ZeroHash, ethers.ZeroHash, 1n]);
  assert.equal(p.signerId, k1SignerIdOf(SIGNER));
  assert.deepEqual(p.checks.map((k) => k.targetHex41), [ACCOUNT, ACCOUNT]);
  assert.equal(ACC.decodeFunctionData('signerWeight', p.checks[0].data)[0], p.signerId);
  assert.equal(p.checks[0].resultHash, uint64Hash(1n));
  assert.equal(p.checks[1].data, ACC.encodeFunctionData('threshold'));
  assert.equal(p.checks[1].resultHash, uint64Hash(1n));
});

test('should build removeSigner with a zero-weight post-check and setThreshold with a threshold post-check', () => {
  const remove = planOf({ action: 'REMOVE_K1_SIGNER', signerHex41: SIGNER });
  assert.equal(ACC.decodeFunctionData('removeSigner', remove.calls[0].data)[0], k1SignerIdOf(SIGNER));
  assert.equal(remove.weight, 0n);
  assert.equal(remove.checks[0].resultHash, uint64Hash(0n));

  const set = planOf({ action: 'SET_THRESHOLD', threshold: 2n });
  assert.equal(ACC.decodeFunctionData('setThreshold', set.calls[0].data)[0], 2n);
  assert.equal(set.signerId, null);
  assert.equal(set.checks.length, 1);
  assert.equal(set.checks[0].resultHash, uint64Hash(2n));
});

test('should refuse unknown actions, invalid addresses, self-signers and out-of-range weights or thresholds', () => {
  assert.throws(() => planOf({ action: 'UPGRADE', signerHex41: SIGNER }), /unknown signer action/);
  assert.throws(() => planOf({ action: 'ADD_K1_SIGNER', signerHex41: '41' + '0'.repeat(40), weight: 1n }), /Signer/);
  assert.throws(() => planOf({ action: 'ADD_K1_SIGNER', signerHex41: 'T-not-hex', weight: 1n }), /Signer/);
  assert.throws(() => planOf({ action: 'ADD_K1_SIGNER', signerHex41: ACCOUNT, weight: 1n }), /own signer/);
  for (const weight of [0n, -1n, UINT64_MAX + 1n]) assert.throws(() => planOf({ action: 'ADD_K1_SIGNER', signerHex41: SIGNER, weight }), /weight/);
  for (const threshold of [0n, UINT64_MAX + 1n]) assert.throws(() => planOf({ action: 'SET_THRESHOLD', threshold }), /threshold/);
});

test('should give the same plan for 0x-prefixed or upper-case hex41 addresses', () => {
  const a = planOf({ action: 'ADD_K1_SIGNER', signerHex41: SIGNER, weight: 1n });
  const b = planOf({ action: 'ADD_K1_SIGNER', signerHex41: '0x' + SIGNER.toUpperCase(), weight: 1n, accountHex41: ACCOUNT.toUpperCase() });
  assert.equal(computeSignerPlanHash(ethers, a), computeSignerPlanHash(ethers, b));
});

test('should change the plan hash when any term changes', () => {
  const p = planOf({ action: 'ADD_K1_SIGNER', signerHex41: SIGNER, weight: 1n });
  const h = computeSignerPlanHash(ethers, p);
  assert.match(h, /^0x[0-9a-f]{64}$/);
  const variants = [
    { ...p, planId: 'c'.repeat(32) },
    { ...p, nonce: 3n },
    { ...p, deadline: p.deadline + 1 },
    { ...p, weight: 2n },
    { ...p, threshold: 2n },
    { ...p, signerHex41: RELAYER },
    { ...p, calls: [{ ...p.calls[0], data: p.calls[0].data.slice(0, -2) + '02' }] },
    { ...p, checks: [p.checks[0], { ...p.checks[1], resultHash: uint64Hash(2n) }] },
  ];
  for (const v of variants) assert.notEqual(computeSignerPlanHash(ethers, v), h);
  assert.throws(() => computeSignerPlanHash(ethers, { ...p, calls: [{ ...p.calls[0], kind: 'REMOVE_K1_SIGNER' }] }), /does not match action/);
});

test('should accept only the executed transaction that matches the plan and its passkey signature', () => {
  const p = planOf({ action: 'ADD_K1_SIGNER', signerHex41: SIGNER, weight: 1n });
  const sigs = [[4, PASSKEY_ID, '0x1234']];
  const data = executeWithSignaturesCalldata(ethers, { ...p, signatures: sigs });
  assert.equal(data, ACC.encodeFunctionData('executeWithSignatures', [p.calls.map((c) => ['0x' + c.targetHex41.slice(2), c.value, c.data]), p.checks.map((k) => ['0x' + k.targetHex41.slice(2), k.data, k.resultHash]), p.nonce, p.deadline, sigs]));
  const opts = { relayerHex41: RELAYER, signatures: [{ scheme: 4, signerId: PASSKEY_ID }] };
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data }), p, opts), null);
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data, owner: SIGNER }), p, opts), 'SENDER_MISMATCH');
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data, contract: SIGNER }), p, opts), 'TARGET_MISMATCH');
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data }), { ...p, nonce: 3n }, opts), 'NONCE_MISMATCH');
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data }), p, { ...opts, signatures: [{ scheme: 1, signerId: k1SignerIdOf(SIGNER) }] }), 'SIGNER_MISMATCH');
  const other = planOf({ action: 'REMOVE_K1_SIGNER', signerHex41: SIGNER });
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data }), other, opts), 'CALLDATA_MISMATCH:0');
  assert.equal(compareSignerAdminTransaction(ethers, triggerTx({ data: ACC.encodeFunctionData('threshold') }), p, opts), 'NOT_EXECUTE_WITH_SIGNATURES');
});
