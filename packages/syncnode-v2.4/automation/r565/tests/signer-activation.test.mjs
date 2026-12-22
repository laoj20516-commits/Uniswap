import test from 'node:test';
import assert from 'node:assert/strict';
import { GateError } from '../gate.mjs';
import {
  assertSignerActivationProof,
  createIndependentSignerActivationBridge,
} from '../signer-activation.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const S = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const planHash = 'ab'.repeat(32);
const txid = 'cd'.repeat(32);
const error = (code) => (e) => e instanceof GateError && e.code === code;

const validProof = {
  ready: true,
  network: 'nile',
  permissionId: 3,
  txid,
  account: A,
  signer: S,
  planHash,
  chainActive3: true,
};

test('activation rejects ready+permissionId-only proofs from ZIP style', () => {
  assert.throws(
    () => assertSignerActivationProof({ ready: true, permissionId: 3 }, { account: A, signer: S, planHash }),
    error('NETWORK_NOT_NILE'),
  );
});

test('activation requires txid account signer planHash and chain readback', () => {
  assert.throws(
    () => assertSignerActivationProof({ ...validProof, txid: undefined }, { account: A, signer: S, planHash }),
    error('INVALID_TXID'),
  );
  assert.throws(
    () => assertSignerActivationProof({ ...validProof, account: S }, { account: A, signer: S, planHash }),
    error('ACCOUNT_MISMATCH'),
  );
  assert.throws(
    () => assertSignerActivationProof({ ...validProof, chainActive3: false }, { account: A, signer: S, planHash }),
    error('ACTIVE_3_NOT_CONFIRMED'),
  );
  const ok = assertSignerActivationProof(validProof, { account: A, signer: S, planHash });
  assert.equal(ok.activated, true);
  assert.equal(ok.PRODUCTION_E2E_SUCCESS, false);
});

test('reuse sentinel accepted only with reuse flag', () => {
  assert.throws(
    () => assertSignerActivationProof({ ...validProof, txid: 'ACTIVE3_ALREADY' }, { account: A, signer: S, planHash }),
    error('INVALID_TXID'),
  );
  const ok = assertSignerActivationProof(
    { ...validProof, txid: 'ACTIVE3_ALREADY', reuse: true },
    { account: A, signer: S, planHash },
  );
  assert.equal(ok.reuse, true);
});

test('signer bridge blocks sign until full activation proof', async () => {
  const bridge = createIndependentSignerActivationBridge({
    getAddress: async () => S,
    signTransaction: async (tx) => ({ ...tx, signature: ['sig'] }),
    inspectTransaction: async () => ({
      owner: A,
      permissionId: 3,
      contractType: 'TriggerSmartContract',
    }),
    policyCheck: async () => true,
  });
  assert.equal(bridge.status().activated, false);
  await assert.rejects(bridge.signApprovedTransfer({}), error('ACTIVE_3_NOT_READY'));
  bridge.activate(validProof, { account: A, signer: S, planHash });
  const signed = await bridge.signApprovedTransfer({ txID: txid });
  assert.deepEqual(signed.signature, ['sig']);
});
