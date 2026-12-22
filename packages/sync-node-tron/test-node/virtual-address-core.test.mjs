import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  NILE_CHAIN_ID,
  NILE_VAULT_C,
  NILE_VIRTUAL_V,
  VIRTUAL_DEPOSIT_ADDRESSES,
  directDepositToVirtualProblem,
  isWatchedDepositTarget,
  resolveDepositAddress,
  virtualAssociationView,
  virtualEntryOf,
  virtualReceiverOf,
  watchedDepositHex41s,
} from '../scripts/virtual-address-core.mjs';

const require = createRequire(import.meta.url);
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const VIRTUAL = NILE_VIRTUAL_V.base58;
const RECEIVER = NILE_VAULT_C.base58;
const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const MAINNET_CHAIN_ID = 728126428;
const resolve = (input, chainId = NILE_CHAIN_ID) => resolveDepositAddress(input, normalizeTronAddress, { chainId });

test('should resolve the virtual business id to Nile vault C in every address form', () => {
  const v = normalizeTronAddress(VIRTUAL);
  for (const form of [VIRTUAL, ` ${VIRTUAL} `, v.hex41, '0x' + v.hex41, v.evm, v.evm.toUpperCase().replace('0X', '0x')]) {
    const r = resolve(form);
    assert.equal(r.virtual, true, form);
    assert.equal(r.chainId, NILE_CHAIN_ID, form);
    assert.equal(r.entered.base58, VIRTUAL, form);
    assert.deepEqual(r.receiver, { base58: RECEIVER, hex41: NILE_VAULT_C.hex41 }, form);
    assert.equal(r.ownershipVerified, false, form);
    assert.equal(r.depositEnabled, false, form);
    assert.equal(r.directDepositEnabled, false, form);
    assert.equal(r.multisigMember, true, form);
    assert.equal(r.settlementEnabled, true, form);
    assert.equal(r.virtualAddressType, 'EXTERNAL_REFERENCE', form);
    assert.equal(r.depositAddress.base58, RECEIVER, form);
    assert.match(r.disclaimer, /not proof of V ownership/i, form);
  }
});

test('should keep any other valid address unchanged on Nile, including vault C itself', () => {
  for (const address of [RECEIVER, USDT]) {
    const r = resolve(address);
    assert.equal(r.virtual, false, address);
    assert.deepEqual(r.receiver, r.entered, address);
    assert.equal(r.receiver.base58, address, address);
  }
});

test('should not resolve the same Base58 on mainnet or when chainId is missing', () => {
  const onMainnet = resolve(VIRTUAL, MAINNET_CHAIN_ID);
  assert.equal(onMainnet.virtual, false);
  assert.equal(onMainnet.receiver.base58, VIRTUAL);
  assert.equal(resolveDepositAddress(VIRTUAL, normalizeTronAddress).virtual, false);
  assert.equal(virtualReceiverOf(normalizeTronAddress(VIRTUAL).hex41), null);
  assert.equal(virtualReceiverOf(normalizeTronAddress(VIRTUAL).hex41, { chainId: MAINNET_CHAIN_ID }), null);
});

test('should reject invalid input with null instead of resolving or passing it through', () => {
  const badChecksum = VIRTUAL.slice(0, -1) + (VIRTUAL.endsWith('d') ? 'e' : 'd');
  for (const bad of [badChecksum, 'TNotAnAddress', '', '   ', null, undefined, 41, {}, VIRTUAL.slice(1)]) {
    assert.equal(resolve(bad), null, String(bad));
  }
  assert.equal(resolveDepositAddress(VIRTUAL, () => ({ base58: VIRTUAL, hex41: '' }), { chainId: NILE_CHAIN_ID }), null);
});

test('should look up receivers only by a well-formed hex41 key on the matching chainId', () => {
  assert.equal(virtualReceiverOf('411cd0003aa1d04336de69f4adbb6d25e043211dda', { chainId: NILE_CHAIN_ID }).base58, RECEIVER);
  for (const key of ['', undefined, null, VIRTUAL, '411CD0003AA1D04336DE69F4ADBB6D25E043211DDA', '0x1cd0003aa1d04336de69f4adbb6d25e043211dda']) {
    assert.equal(virtualReceiverOf(key, { chainId: NILE_CHAIN_ID }), null, String(key));
  }
});

test('should keep the mapping table self-consistent and pin V→vault C with depositEnabled=false', () => {
  const keys = new Set(VIRTUAL_DEPOSIT_ADDRESSES.map((e) => `${e.chainId}:${e.virtual.hex41}`));
  assert.equal(keys.size, VIRTUAL_DEPOSIT_ADDRESSES.length);
  for (const e of VIRTUAL_DEPOSIT_ADDRESSES) {
    const { chainId, network, virtual, receiver } = e;
    assert.equal(Number.isSafeInteger(chainId), true);
    assert.equal(typeof network, 'string');
    assert.equal(normalizeTronAddress(virtual.base58)?.hex41, virtual.hex41, virtual.base58);
    assert.equal(normalizeTronAddress(receiver.base58)?.hex41, receiver.hex41, receiver.base58);
    assert.notEqual(receiver.hex41, virtual.hex41);
    assert.equal(keys.has(`${chainId}:${receiver.hex41}`), false, `receiver ${receiver.base58} is itself virtual on ${chainId}`);
    assert.equal(e.ownershipVerified, false);
    assert.equal(e.depositEnabled, false);
    assert.equal(e.directDepositEnabled, false);
    assert.equal(e.multisigMember, true);
    assert.equal(e.settlementEnabled, true);
    assert.equal(e.virtualAddressType, 'EXTERNAL_REFERENCE');
    assert.equal(e.depositAddress.hex41, e.receiver.hex41);
  }
  assert.equal(VIRTUAL_DEPOSIT_ADDRESSES.every((e) => e.chainId === NILE_CHAIN_ID), true);
  assert.equal(Object.isFrozen(VIRTUAL_DEPOSIT_ADDRESSES) && Object.isFrozen(VIRTUAL_DEPOSIT_ADDRESSES[0].receiver), true);
  assert.equal(VIRTUAL_DEPOSIT_ADDRESSES[0].receiver.hex41, NILE_VAULT_C.hex41);
});

test('should watch vault C for deposits and refuse direct deposits to V', () => {
  const watched = watchedDepositHex41s({ chainId: NILE_CHAIN_ID });
  assert.deepEqual(watched, [NILE_VAULT_C.hex41]);
  assert.equal(isWatchedDepositTarget(NILE_VAULT_C.hex41, { chainId: NILE_CHAIN_ID }), true);
  assert.equal(isWatchedDepositTarget(normalizeTronAddress(VIRTUAL).hex41, { chainId: NILE_CHAIN_ID }), false);
  assert.equal(watchedDepositHex41s({ chainId: MAINNET_CHAIN_ID }).length, 0);
  assert.match(directDepositToVirtualProblem(normalizeTronAddress(VIRTUAL).hex41, { chainId: NILE_CHAIN_ID }), /depositEnabled=false/);
  assert.equal(directDepositToVirtualProblem(NILE_VAULT_C.hex41, { chainId: NILE_CHAIN_ID }), null);
  assert.equal(virtualEntryOf(normalizeTronAddress(VIRTUAL).hex41, { chainId: NILE_CHAIN_ID }).receiver.base58, RECEIVER);
});

test('should expose association view that never claims ownership of V', () => {
  const vHex = NILE_VIRTUAL_V.hex41;
  const bare = virtualAssociationView(vHex, { chainId: NILE_CHAIN_ID });
  assert.equal(bare.ownershipVerified, false);
  assert.equal(bare.vaultAddress, RECEIVER);
  assert.equal(bare.onChainDeclaresVirtual, null);
  assert.match(bare.disclaimer, /not proof/i);

  const matched = virtualAssociationView(vHex, {
    chainId: NILE_CHAIN_ID,
    onChain: { virtualAddressHex41: vHex, isVirtualMultisigMember: true },
  });
  assert.equal(matched.onChainDeclaresVirtual, true);
  assert.equal(matched.onChainVirtualIsOwner, true);

  const mismatch = virtualAssociationView(vHex, {
    chainId: NILE_CHAIN_ID,
    onChain: { virtualAddressHex41: NILE_VAULT_C.hex41, isVirtualMultisigMember: false },
  });
  assert.equal(mismatch.onChainDeclaresVirtual, false);
  assert.equal(mismatch.onChainVirtualIsOwner, false);
});
