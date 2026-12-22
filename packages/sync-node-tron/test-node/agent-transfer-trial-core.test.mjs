import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  AGENT_TRANSFER_TRIAL,
  grantProblems,
  parseSignedTransferExport,
  trialSubmitPhase,
  trialTransferProblems,
} from '../scripts/agent-transfer-trial-core.mjs';
import { usdtTransferCalldata } from '../scripts/native-permission-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { utils: tronUtils } = require('tronweb');

const NOW = 1_790_000_000_000;
const OWNER_KEY = new ethers.SigningKey('0x' + '11'.repeat(32));
const OTHER_KEY = new ethers.SigningKey('0x' + '22'.repeat(32));
const hex41Of = (key) => '41' + ethers.computeAddress(key.publicKey).slice(2).toLowerCase();
const OWNER = hex41Of(OWNER_KEY);
const SCOPE = Object.freeze({ ...AGENT_TRANSFER_TRIAL, ownerHex41: OWNER });
const evm = (hex41) => '0x' + hex41.slice(2);

function unsignedTx({ amount = SCOPE.amount, feeLimit = SCOPE.feeLimitSun, expiration = NOW + 300_000 } = {}) {
  const t = {
    visible: false,
    raw_data: {
      contract: [{
        parameter: {
          value: {
            owner_address: SCOPE.ownerHex41,
            contract_address: SCOPE.tokenHex41,
            data: usdtTransferCalldata({ toHex41: SCOPE.recipientHex41, amount }).slice(2),
          },
          type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
        },
        type: 'TriggerSmartContract',
      }],
      ref_block_bytes: '0001',
      ref_block_hash: '11'.repeat(8),
      expiration,
      timestamp: NOW,
      fee_limit: feeLimit,
    },
  };
  t.raw_data_hex = tronUtils.transaction.txPbToRawDataHex(tronUtils.transaction.txJsonToPb(t)).toLowerCase();
  t.txID = ethers.sha256('0x' + t.raw_data_hex).slice(2);
  return t;
}
const signWith = (key, tx) => ({ ...tx, signature: [key.sign('0x' + tx.txID).serialized.slice(2)] });

function liveGrant(overrides = {}) {
  return {
    owner: evm(SCOPE.ownerHex41),
    controller: evm(SCOPE.controllerHex41),
    agentId: SCOPE.agentId,
    token: evm(SCOPE.tokenHex41),
    recipient: evm(SCOPE.recipientHex41),
    maxAmount: 1_000_000n,
    notBefore: 1_000n,
    notAfter: 2_000n,
    epoch: 1n,
    revoked: false,
    ...overrides,
  };
}
const liveInput = (overrides = {}) => ({
  grant: liveGrant(),
  controllerOfEvm: evm(SCOPE.controllerHex41).toUpperCase().replace('0X', '0x'),
  epochOf: 1n,
  status: 0n,
  nowSec: 1_500,
  scope: SCOPE,
  ...overrides,
});

test('should accept an agent sign-only export and a bare signed tx', () => {
  const signed = signWith(OWNER_KEY, unsignedTx());
  const agent = parseSignedTransferExport({ signedTransaction: signed, txID: signed.txID, network: 'Nile', broadcast: false });
  assert.equal(agent.exportShape, 'agent');
  assert.equal(agent.txID, signed.txID);
  assert.equal(parseSignedTransferExport(signed).exportShape, 'bare');
});

test('should refuse exports that claim broadcast, came from auto-sign, mismatch txID, or carry ≠1 signature', () => {
  const signed = signWith(OWNER_KEY, unsignedTx());
  assert.throws(() => parseSignedTransferExport({ signedTransaction: signed, broadcast: true }), /broadcast:true/);
  assert.throws(() => parseSignedTransferExport({ signedTransaction: signed, automatic: true }), /autoSignTransfer/);
  assert.throws(() => parseSignedTransferExport({ signedTransaction: signed, txID: 'ab'.repeat(32) }), /does not match/);
  assert.throws(() => parseSignedTransferExport({ signedTransaction: { ...signed, signature: [...signed.signature, signed.signature[0]] } }), /exactly one/);
  assert.throws(() => parseSignedTransferExport({ signedTransaction: { ...signed, signature: [] } }), /exactly one/);
  assert.throws(() => parseSignedTransferExport(null), /JSON object/);
  assert.throws(() => parseSignedTransferExport({ txID: signed.txID }), /expected agent export/);
});

test('should accept the prepared tx signed once by A inside the trial scope', () => {
  const unsigned = unsignedTx();
  assert.deepEqual(trialTransferProblems(ethers, { unsigned, signed: signWith(OWNER_KEY, unsigned), nowMs: NOW, scope: SCOPE }), []);
});

test('should reject a signature from a key other than A', () => {
  const unsigned = unsignedTx();
  const problems = trialTransferProblems(ethers, { unsigned, signed: signWith(OTHER_KEY, unsigned), nowMs: NOW, scope: SCOPE });
  assert.ok(problems.some((p) => /not A/.test(p)), problems.join('; '));
});

test('should reject a signed tx that is not the prepared unsigned tx', () => {
  const prepared = unsignedTx();
  const other = signWith(OWNER_KEY, unsignedTx({ expiration: NOW + 299_000 }));
  const problems = trialTransferProblems(ethers, { unsigned: prepared, signed: other, nowMs: NOW, scope: SCOPE });
  assert.ok(problems.some((p) => /prepared unsigned/.test(p)), problems.join('; '));
});

test('should reject amount above the trial amount and a fee_limit other than the hard cap', () => {
  const bigger = unsignedTx({ amount: SCOPE.amount + 1n });
  assert.ok(trialTransferProblems(ethers, { unsigned: bigger, signed: signWith(OWNER_KEY, bigger), nowMs: NOW, scope: SCOPE })
    .some((p) => /calldata/.test(p)));
  const fee = unsignedTx({ feeLimit: 100_000_000 });
  assert.ok(trialTransferProblems(ethers, { unsigned: fee, signed: signWith(OWNER_KEY, fee), nowMs: NOW, scope: SCOPE })
    .some((p) => /fee_limit/.test(p)));
});

test('should reject a signed tx that expired or is within the minimum remaining window', () => {
  const unsigned = unsignedTx({ expiration: NOW + 10_000 });
  const problems = trialTransferProblems(ethers, { unsigned, signed: signWith(OWNER_KEY, unsigned), nowMs: NOW, scope: SCOPE });
  assert.ok(problems.some((p) => /expired/.test(p)), problems.join('; '));
});

test('should pass grant checks when the live grant covers the trial', () => {
  assert.deepEqual(grantProblems(liveInput()), []);
});

test('should treat numeric and string uint values from the node the same', () => {
  const grant = liveGrant({ maxAmount: '1000000', notBefore: 1000, notAfter: '2000', epoch: '1' });
  assert.deepEqual(grantProblems(liveInput({ grant, epochOf: '1', status: '0', nowSec: '1500' })), []);
});

test('should report each grant mismatch deterministically', () => {
  const cases = [
    [{ grant: liveGrant({ revoked: true }) }, /revoked/],
    [{ grant: liveGrant({ recipient: '0x' + '00'.repeat(20) }) }, /recipient is not B/],
    [{ grant: liveGrant({ token: '0x' + '00'.repeat(20) }) }, /token/],
    [{ grant: liveGrant({ agentId: '0x' + '00'.repeat(32) }) }, /agentId/],
    [{ grant: liveGrant({ maxAmount: 999_999n }) }, /below the trial amount/],
    [{ nowSec: 999 }, /not yet valid/],
    [{ nowSec: 2_000 }, /expired/],
    [{ epochOf: 2n }, /epoch 1 differs/],
    [{ controllerOfEvm: '0x' + '00'.repeat(20) }, /controllerOf/],
    [{ status: 7n }, /REVOKED/],
    [{ status: 99n }, /authorizationStatus is 99/],
    [{ grant: null }, /nothing/],
  ];
  for (const [overrides, pattern] of cases) {
    const problems = grantProblems(liveInput(overrides));
    assert.ok(problems.some((p) => pattern.test(p)), `${JSON.stringify(overrides, (_, v) => (typeof v === 'bigint' ? v.toString() : v))} → ${problems.join('; ')}`);
  }
});

test('should only allow a new submission when no state exists or the recorded txID is provably dead', () => {
  assert.equal(trialSubmitPhase({ state: null, status: null, nowMs: NOW }).phase, 'new-submit');
  const state = { txID: 'ab'.repeat(32), expiration: NOW - 600_000 };
  assert.equal(trialSubmitPhase({ state, status: 'NOT_FOUND', nowMs: NOW }).phase, 'new-submit');
  assert.equal(trialSubmitPhase({ state: { ...state, expiration: NOW + 60_000 }, status: 'NOT_FOUND', nowMs: NOW }).phase, 'resume');
  assert.equal(trialSubmitPhase({ state, status: 'SUCCESS', nowMs: NOW }).decision.action, 'resolved');
  assert.equal(trialSubmitPhase({ state, status: 'FAILED', nowMs: NOW }).decision.action, 'failed');
});
