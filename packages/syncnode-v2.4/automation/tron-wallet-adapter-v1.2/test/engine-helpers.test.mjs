import test from 'node:test';
import assert from 'node:assert/strict';
import {describeEngineError, maskSecret, normalizeMnemonic, normalizePrivateKey, parseAddressList, parseEvmChainId,
  parseHdIndex, parseJsonObject, parsePermissionId, toHexMessage, transferCost} from '../src/engine-helpers.mjs';

test('should accept HD indexes within the BIP32 non-hardened range only', () => {
  assert.equal(parseHdIndex('0'), 0);
  assert.equal(parseHdIndex(' 2147483647 '), 2147483647);
  for (const bad of ['2147483648', '-1', '1.5', '', 'abc', undefined, 3]) assert.equal(parseHdIndex(bad), null);
});

test('should normalize mnemonics and reject unsupported word counts', () => {
  assert.equal(normalizeMnemonic('  Abandon\nabandon abandon abandon abandon abandon abandon abandon abandon abandon abandon ABOUT '),
    'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about');
  assert.equal(normalizeMnemonic('abandon '.repeat(11)), null);
  assert.equal(normalizeMnemonic('abandon '.repeat(11) + 'ab0ut'), null);
  assert.equal(normalizeMnemonic(null), null);
});

test('should normalize private keys with or without 0x and reject zero or short keys', () => {
  const key = 'A'.repeat(64);
  assert.equal(normalizePrivateKey(key), 'a'.repeat(64));
  assert.equal(normalizePrivateKey('0x' + key), 'a'.repeat(64));
  for (const bad of ['0'.repeat(64), 'a'.repeat(63), 'g'.repeat(64), '', undefined]) assert.equal(normalizePrivateKey(bad), null);
});

test('should parse only plain JSON objects', () => {
  assert.deepEqual(parseJsonObject('{"a":1}'), {a: 1});
  for (const bad of ['[1]', 'null', '1', '{bad', '', undefined]) assert.equal(parseJsonObject(bad), null);
});

test('should dedupe address lists and return [] for invalid input', () => {
  assert.deepEqual(parseAddressList('TA, TB\nTA  TC'), ['TA', 'TB', 'TC']);
  assert.deepEqual(parseAddressList(undefined), []);
});

test('should treat decimal and hex chain IDs the same and reject non-positive values', () => {
  assert.equal(parseEvmChainId('11155111'), 11155111);
  assert.equal(parseEvmChainId('0xaa36a7'), 11155111);
  for (const bad of ['0', '0x0', '-1', 'abc', '', undefined]) assert.equal(parseEvmChainId(bad), null);
});

test('should limit permission IDs to 0-15', () => {
  assert.equal(parsePermissionId('2'), 2);
  for (const bad of ['16', '-1', 'a', '']) assert.equal(parsePermissionId(bad), null);
});

test('should hex-encode text messages and pass through 0x hex', () => {
  assert.equal(toHexMessage('syncnode'), '73796e636e6f6465');
  assert.equal(toHexMessage('0xABCD'), 'abcd');
  assert.equal(toHexMessage('0xabc'), '3078616263');
  assert.equal(toHexMessage(''), '');
});

test('should mask secrets unless revealed', () => {
  const key = 'abcdef0123456789'.repeat(4);
  assert.equal(maskSecret(key, true), key);
  assert.equal(maskSecret(key, false), 'abcd' + '•'.repeat(12) + '6789');
  assert.equal(maskSecret('', false), '');
});

test('should extract transfer cost and default malformed fields to 0', () => {
  assert.deepEqual(transferCost({fee: 1_100_000, receipt: {net_usage: 267, energy_usage_total: 0}}), {energy: 0, bandwidth: 267, burn: 1_100_000});
  assert.deepEqual(transferCost({receipt: {net_usage: '267'}}), {energy: 0, bandwidth: 0, burn: 0});
  assert.deepEqual(transferCost(undefined), {energy: 0, bandwidth: 0, burn: 0});
});

test('should map device rejections to a readable message', () => {
  assert.equal(describeEngineError(new Error('Ledger device: Condition of use not satisfied (denied by the user?) (0x6985)')), '设备上已拒绝操作。');
  assert.equal(describeEngineError({}), '操作失败。');
});
