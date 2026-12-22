import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  PUBLIC_CHAIN_IDS,
  assertLoopbackHost,
  chainIdFromGenesisBlockId,
  missingChainParameters,
  parseTreAccounts,
  operationsBitmap,
  permissionUpdateBody,
  checkAccountPermissions,
  checkTriggerTx,
  hashOperationBatch,
  revertReason,
} from '../scripts/tre-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { TronWeb } = require('tronweb');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const key = (n) => n.toString(16).padStart(64, '0');
const addressOf = (k) => TronWeb.address.fromPrivateKey(k);
const [G, A, B, C] = [5, 6, 7, 8].map((n) => addressOf(key(n)));

test('assertLoopbackHost accepts only bare loopback origins', () => {
  assert.equal(assertLoopbackHost('http://127.0.0.1:9090'), 'http://127.0.0.1:9090');
  assert.equal(assertLoopbackHost('http://localhost:19090/'), 'http://localhost:19090');
  assert.equal(assertLoopbackHost('http://[::1]:9090'), 'http://[::1]:9090');
  for (const bad of ['https://nile.trongrid.io', 'https://api.trongrid.io', 'http://10.0.0.5:9090', 'http://127.0.0.1.nip.io:9090', 'http://127.0.0.1:9090/wallet', 'http://u:p@127.0.0.1:9090', 'ftp://127.0.0.1', 'not a url', '']) {
    assert.throws(() => assertLoopbackHost(bad), /TRE host/, bad);
  }
});

test('chainIdFromGenesisBlockId identifies the public chains the script refuses', () => {
  assert.equal(chainIdFromGenesisBlockId('00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc'), 728126428);
  assert.equal(PUBLIC_CHAIN_IDS[728126428], 'mainnet');
  assert.equal(PUBLIC_CHAIN_IDS[3448148188], 'nile');
  for (const bad of [null, '', '0x' + '00'.repeat(32), 'zz'.repeat(32), '00'.repeat(31)]) assert.equal(chainIdFromGenesisBlockId(bad), null);
});

test('missingChainParameters lists required TVM and multisig switches that are absent or zero', () => {
  const on = { chainParameter: [{ key: 'getAllowTvmConstantinople', value: 1 }, { key: 'getAllowTvmIstanbul', value: 1 }, { key: 'getAllowMultiSign', value: 1 }] };
  assert.deepEqual(missingChainParameters(on), []);
  assert.deepEqual(missingChainParameters({ chainParameter: [{ key: 'getAllowTvmIstanbul', value: 1 }, { key: 'getAllowMultiSign' }] }), ['getAllowTvmConstantinople', 'getAllowMultiSign']);
  assert.deepEqual(missingChainParameters(null), ['getAllowTvmConstantinople', 'getAllowTvmIstanbul', 'getAllowMultiSign']);
});

test('parseTreAccounts accepts the known shapes and rejects malformed or duplicate keys', () => {
  const keys = [key(1), '0x' + key(2)];
  const expected = [{ address: addressOf(key(1)), privateKey: key(1) }, { address: addressOf(key(2)), privateKey: key(2) }];
  assert.deepEqual(parseTreAccounts({ privateKeys: keys }, addressOf), expected);
  assert.deepEqual(parseTreAccounts({ accounts: [{ privateKey: key(1) }, { private_key: key(2) }] }, addressOf), expected);
  assert.deepEqual(parseTreAccounts(keys, addressOf), expected);
  for (const bad of [null, {}, { privateKeys: [] }, { privateKeys: ['12'] }, { privateKeys: [key(1), key(1)] }, 'x']) {
    assert.equal(parseTreAccounts(bad, addressOf), null, JSON.stringify(bad));
  }
});

test('operationsBitmap sets exactly the requested contract-type bits', () => {
  const trigger = operationsBitmap([31]);
  assert.equal(trigger.length, 64);
  assert.equal(trigger, '00000080' + '00'.repeat(28));
  assert.equal(operationsBitmap([0, 1, 46]), '0300' + '00'.repeat(3) + '40' + '00'.repeat(26));
  assert.throws(() => operationsBitmap([256]), /Invalid contract type/);
});

test('permissionUpdateBody builds a 2-of-3 owner and trigger-only active over the three signers', () => {
  const body = permissionUpdateBody({ account: G, signers: [A, B, C], threshold: 2 });
  assert.equal(body.owner_address, normalizeTronAddress(G).hex41);
  assert.equal(body.owner.threshold, 2);
  assert.deepEqual(body.owner.keys.map((k) => k.address), [A, B, C].map((a) => normalizeTronAddress(a).hex41));
  assert.equal(body.actives.length, 1);
  assert.equal(body.actives[0].operations, operationsBitmap([31]));
  assert.throws(() => permissionUpdateBody({ account: G, signers: [A, A, C], threshold: 2 }), /Duplicate signer/);
  assert.throws(() => permissionUpdateBody({ account: G, signers: [G, B, C], threshold: 2 }), /must not sign for itself/);
  assert.throws(() => permissionUpdateBody({ account: G, signers: [A, B, C], threshold: 4 }), /Threshold/);
  assert.throws(() => permissionUpdateBody({ account: G, signers: [A, B, C], threshold: 1 }), /Threshold/);
  assert.throws(() => permissionUpdateBody({ account: 'bad', signers: [A, B, C], threshold: 2 }), /Invalid governance account/);
});

test('checkAccountPermissions accepts the intended layout and flags drift', () => {
  const body = permissionUpdateBody({ account: G, signers: [A, B, C], threshold: 2 });
  const account = { owner_permission: { ...body.owner }, active_permission: [{ ...body.actives[0], id: 2 }] };
  assert.deepEqual(checkAccountPermissions(account, { signers: [C, A, B], threshold: 2 }), []);
  const weak = structuredClone(account);
  weak.owner_permission.threshold = 1;
  assert.deepEqual(checkAccountPermissions(weak, { signers: [A, B, C], threshold: 2 }), ['owner permission']);
  const broad = structuredClone(account);
  broad.active_permission[0].operations = 'ff'.repeat(32);
  assert.deepEqual(checkAccountPermissions(broad, { signers: [A, B, C], threshold: 2 }), ['active operations']);
  assert.ok(checkAccountPermissions({}, { signers: [A, B, C], threshold: 2 }).length >= 2);
});

test('checkTriggerTx rejects any field that differs from the intended governance call', () => {
  const ownerHex41 = normalizeTronAddress(G).hex41;
  const contractHex41 = normalizeTronAddress(A).hex41;
  const tx = { raw_data: { contract: [{ type: 'TriggerSmartContract', Permission_id: 2, parameter: { value: { owner_address: ownerHex41, contract_address: contractHex41, data: 'abcd' } } }] } };
  const want = { ownerHex41, contractHex41, data: '0xabcd', permissionId: 2 };
  assert.deepEqual(checkTriggerTx(tx, want), []);
  const mutate = (fn) => { const t = structuredClone(tx); fn(t.raw_data.contract[0]); return checkTriggerTx(t, want); };
  assert.deepEqual(mutate((c) => { c.Permission_id = 0; }), ['Permission_id 0']);
  assert.deepEqual(mutate((c) => { c.parameter.value.data = 'abce'; }), ['data']);
  assert.deepEqual(mutate((c) => { c.parameter.value.call_value = 1; }), ['call_value']);
  assert.deepEqual(mutate((c) => { c.parameter.value.contract_address = ownerHex41; }), ['contract_address']);
  assert.deepEqual(checkTriggerTx({ raw_data: { contract: [] } }, want), ['expected exactly one contract']);
});

test('hashOperationBatch matches the TimelockController encoding', () => {
  const op = { targets: ['0x' + '11'.repeat(20)], values: [0n], payloads: ['0x1234'], predecessor: ethers.ZeroHash, salt: ethers.id('v2') };
  const manual = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['address[]', 'uint256[]', 'bytes[]', 'bytes32', 'bytes32'], [op.targets, op.values, op.payloads, op.predecessor, op.salt]));
  assert.equal(hashOperationBatch(op), manual);
  assert.notEqual(hashOperationBatch({ ...op, salt: ethers.id('v3') }), manual);
});

test('revertReason decodes Error(string) and custom errors', () => {
  const iface = new ethers.Interface(['error SpenderAddressMismatch(address predicted, address deployed)']);
  const msg = ethers.AbiCoder.defaultAbiCoder().encode(['string'], ['Unauthorized upgrade']).slice(2);
  assert.equal(revertReason('08c379a0' + msg), 'Unauthorized upgrade');
  const custom = iface.encodeErrorResult('SpenderAddressMismatch', ['0x' + '11'.repeat(20), '0x' + '22'.repeat(20)]);
  assert.match(revertReason(custom, iface), /^SpenderAddressMismatch\(/);
  assert.equal(revertReason(''), 'no data');
});
