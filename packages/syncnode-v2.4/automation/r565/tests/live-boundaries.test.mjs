import test from 'node:test';
import assert from 'node:assert/strict';
import { GateError, isBase58CheckAddress, assertTransferPolicy } from '../gate.mjs';
import { makePlan } from '../plan.mjs';
import {
  createR565NileReader,
  verifyOwnerThreshold,
  inspectPermissionUpdate,
  inspectTransfer,
  preflightOwnerUpdate,
} from '../live-boundaries.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const S = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const owner = {
  type: 0,
  id: 0,
  threshold: 2,
  keys: [
    { address: A, weight: 1 },
    { address: S, weight: 1 },
  ],
};
const actives = [{ type: 2, id: 2, threshold: 1, keys: [{ address: A, weight: 1 }], operations: '00'.repeat(32) }];
const plan = () => makePlan({ account: A, signer: S, owner, actives });
const tx = (type) => ({ raw_data: { contract: [{ type }] } });
const error = (code) => (e) => e instanceof GateError && e.code === code;

test('Base58Check rejects format-only lookalikes', () => {
  assert.equal(isBase58CheckAddress(A), true);
  assert.equal(isBase58CheckAddress('TWrongWrongWrongWrongWrongWrongWro'), false);
});

test('makePlan requires explicit account (no TARGET default)', () => {
  assert.throws(() => makePlan({ signer: S, owner, actives }), error('ACCOUNT_REQUIRED'));
});

test('Nile reader rejects unproven network', () =>
  assert.throws(
    () =>
      createR565NileReader({
        network: 'mainnet',
        endpoint: 'https://nile.example',
        account: A,
        tronWeb: { trx: { getAccount() {} }, isAddress: () => true },
      }),
    error('NETWORK_NOT_NILE'),
  ));

test('Nile reader requires account', () =>
  assert.throws(
    () =>
      createR565NileReader({
        network: 'nile',
        endpoint: 'https://nile.example',
        tronWeb: { trx: { getAccount() {} }, isAddress: () => true },
      }),
    error('ACCOUNT_REQUIRED'),
  ));

test('Nile reader gets live injected account', async () => {
  const reader = createR565NileReader({
    network: 'nile',
    endpoint: 'https://nile.example',
    account: A,
    tronWeb: {
      isAddress: (a) => a === A,
      trx: { getAccount: async () => ({ owner_permission: owner, active_permission: actives }) },
    },
  });
  const snap = await reader.read();
  assert.equal(snap.account.owner_permission.threshold, 2);
  assert.equal(snap.ownerAddress, A);
});

test('Owner threshold accepts two unique verified signatures', async () => {
  const sigs = ['a'.repeat(130), 'b'.repeat(130)];
  const result = await verifyOwnerThreshold({
    transaction: tx('AccountPermissionUpdateContract'),
    ownerPermission: owner,
    signatures: sigs,
    verifySignature: async ({ signature }) => (signature === sigs[0] ? A : S),
  });
  assert.equal(result.totalWeight, 2);
});

test('Owner threshold rejects insufficient weight', async () =>
  assert.rejects(
    verifyOwnerThreshold({
      transaction: tx('AccountPermissionUpdateContract'),
      ownerPermission: owner,
      signatures: ['a'.repeat(130)],
      verifySignature: async () => A,
    }),
    error('OWNER_THRESHOLD_NOT_MET'),
  ));

test('Owner threshold rejects duplicated signer', async () =>
  assert.rejects(
    verifyOwnerThreshold({
      transaction: tx('AccountPermissionUpdateContract'),
      ownerPermission: owner,
      signatures: ['a'.repeat(130), 'b'.repeat(130)],
      verifySignature: async () => A,
    }),
    error('DUPLICATE_OWNER_SIGNATURE'),
  ));

test('Owner threshold rejects non-owner signer', async () =>
  assert.rejects(
    verifyOwnerThreshold({
      transaction: tx('AccountPermissionUpdateContract'),
      ownerPermission: owner,
      signatures: ['a'.repeat(130)],
      verifySignature: async () => 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg',
    }),
    error('SIGNER_NOT_OWNER'),
  ));

test('Permission update validates decoded snapshot', async () => {
  const p = plan();
  const r = await inspectPermissionUpdate({
    plan: p,
    transaction: tx('AccountPermissionUpdateContract'),
    decodePermissionUpdate: async () => ({ ownerAddress: A, owner: p.owner, actives: p.actives, witness: null }),
  });
  assert.equal(r.valid, true);
});

test('Permission update rejects modified payload', async () => {
  const p = plan();
  await assert.rejects(
    inspectPermissionUpdate({
      plan: p,
      transaction: tx('AccountPermissionUpdateContract'),
      decodePermissionUpdate: async () => ({ ownerAddress: A, owner: p.owner, actives: [], witness: null }),
    }),
    error('PERMISSION_PAYLOAD_MISMATCH'),
  );
});

test('Transfer rejects wrong decoded permission ID', async () =>
  assert.rejects(
    inspectTransfer({
      ownerAccount: A,
      transaction: tx('TriggerSmartContract'),
      decodeTransfer: async () => ({
        functionSelector: 'a9059cbb',
        permissionId: 2,
        owner: A,
        recipient: S,
        contractAddress: S,
        amountBaseUnits: '1',
      }),
      policy: { allowedContracts: [S], allowedRecipients: [S], maxAmountBaseUnits: '10' },
      expected: { recipient: S, contractAddress: S, amountBaseUnits: '1' },
    }),
    error('TRANSFER_PAYLOAD_MISMATCH'),
  ));

test('Transfer accepts amountBaseUnits policy (not sun alias required)', async () => {
  const r = await inspectTransfer({
    ownerAccount: A,
    transaction: tx('TriggerSmartContract'),
    decodeTransfer: async () => ({
      functionSelector: 'a9059cbb',
      permissionId: 3,
      owner: A,
      recipient: S,
      contractAddress: S,
      amountBaseUnits: '1',
    }),
    policy: { allowedContracts: [S], allowedRecipients: [S], maxAmountBaseUnits: '10' },
    expected: { recipient: S, contractAddress: S, amountBaseUnits: '1' },
  });
  assert.equal(r.valid, true);
  assert.equal(r.facts.amountBaseUnits, '1');
});

test('assertTransferPolicy accepts legacy amountSun alias', () => {
  assert.equal(
    assertTransferPolicy({
      recipient: S,
      contractAddress: S,
      amountSun: '1',
      maxAmountSun: '10',
      allowedContracts: [S],
      allowedRecipients: [S],
      permissionId: 3,
    }),
    true,
  );
});

test('Preflight verifies current Owner and Active snapshot', async () => {
  const p = plan();
  const r = await preflightOwnerUpdate({
    plan: p,
    reader: {
      read: async () => ({
        network: 'nile',
        endpoint: 'https://nile.example',
        account: { owner_permission: owner, active_permission: actives },
      }),
    },
  });
  assert.equal(r.readyForOwnerSigning, true);
  assert.equal(r.account, A);
});
