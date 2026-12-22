import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const {
  TVM_CREATE2_PREFIX,
  EVM_CREATE2_PREFIX,
  normalizeTronAddress,
  create2Address,
  loadProxyBytecode,
  predictSpenderAddress,
} = require('../scripts/tron-address.cjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USDT = { base58: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', hex41: '41a614f803b6fd780986a42c78ec9c7f77e6ded13c', evm: '0xa614f803b6fd780986a42c78ec9c7f77e6ded13c' };

test('normalizeTronAddress maps Base58, 41-hex and 20-byte forms to the same address', () => {
  for (const form of [USDT.base58, USDT.hex41, '0x' + USDT.hex41, USDT.evm, USDT.evm.toUpperCase().replace('0X', '0x')]) {
    assert.deepEqual(normalizeTronAddress(form), USDT, form);
  }
});

test('normalizeTronAddress returns null for malformed input instead of guessing', () => {
  const badChecksum = USDT.base58.slice(0, -1) + (USDT.base58.endsWith('t') ? 'u' : 't');
  for (const bad of [badChecksum, '', ' ', null, undefined, 41, '42' + USDT.hex41.slice(2), USDT.evm.slice(0, -2), 'T' + '1'.repeat(33), '0x' + '00'.repeat(21)]) {
    assert.equal(normalizeTronAddress(bad), null, String(bad));
  }
});

test('create2Address reproduces EIP-1014 vectors with 0xff and differs with the TIP-26 0x41 prefix', () => {
  const zero32 = '0x' + '00'.repeat(32);
  assert.equal(create2Address({ prefix: EVM_CREATE2_PREFIX, deployer: '0x' + '00'.repeat(20), salt: zero32, initCode: '0x00' }), '0x4d1a2e2bb4f88f0250f26ffff098b0b30b26bf38');
  assert.equal(create2Address({ prefix: EVM_CREATE2_PREFIX, deployer: '0xdeadbeef00000000000000000000000000000000', salt: zero32, initCode: '0x00' }), '0xb928f69bb1d91cd65274e3c79d8986362984fda3');
  const args = { deployer: '0xdeadbeef00000000000000000000000000000000', salt: zero32, initCode: '0x00' };
  assert.notEqual(create2Address({ prefix: TVM_CREATE2_PREFIX, ...args }), create2Address({ prefix: EVM_CREATE2_PREFIX, ...args }));
  assert.throws(() => create2Address({ prefix: '0x00', ...args }), /Unknown CREATE2 prefix/);
});

test('create2Address with 0x41 matches an address TVM produced on Nile (tron-policy V3 simulated create)', async (t) => {
  const policyDir = path.resolve(root, '../tron-policy');
  const configFile = path.join(policyDir, 'nile-dsim-config.local.verified.json');
  const artifactFile = path.join(policyDir, 'build-tvm-v3/Permit2PolicySpenderV3.json');
  if (!fs.existsSync(configFile) || !fs.existsSync(artifactFile)) return t.skip('tron-policy Nile vector not present');
  const core = await import(pathToFileURL(path.join(policyDir, 'scripts/nile-v3-core.mjs')).href);
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  const evm = (a) => normalizeTronAddress(a).evm;
  const values = core.policyValues(config.policy, evm);
  const initCode = core.spenderInitCode(ethers, JSON.parse(fs.readFileSync(artifactFile, 'utf8')), {
    values,
    permit2: evm(config.permit2),
    networkId: config.networkId,
    permit2RuntimeHash: config.permit2RuntimeHash,
  });
  const predicted = create2Address({ prefix: TVM_CREATE2_PREFIX, deployer: config.factory, salt: config.policyHash, initCode });
  assert.equal(normalizeTronAddress(predicted).base58, config.spender);
});

test('predictSpenderAddress follows SyncNodeFactory salt and TRC1967Proxy initcode from the TVM build', (t) => {
  if (!fs.existsSync(path.join(root, 'build-tvm/TRC1967Proxy.json'))) return t.skip('run compile:tvm first');
  const factory = 'TCRMqc6jWtmWisRE2yN42kFaH3FbZLu76E';
  const implementation = USDT.base58;
  const owner = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
  const proxyBytecode = loadProxyBytecode();
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const f = normalizeTronAddress(factory).evm;
  const o = normalizeTronAddress(owner).evm;
  const initData = new ethers.Interface(['function initialize(address,address)']).encodeFunctionData('initialize', [o, f]);
  const initCode = ethers.concat([proxyBytecode, coder.encode(['address', 'bytes'], [USDT.evm, initData])]);
  const salt = ethers.keccak256(coder.encode(['address', 'uint256'], [o, 0]));
  const expected = ethers.dataSlice(ethers.keccak256(ethers.concat(['0x41', f, salt, ethers.keccak256(initCode)])), 12);

  const first = predictSpenderAddress({ factory, implementation, owner, nonce: 0 });
  assert.equal(first.evm, expected.toLowerCase());
  assert.match(first.base58, /^T/);
  assert.deepEqual(predictSpenderAddress({ factory: normalizeTronAddress(factory).hex41, implementation: USDT.evm, owner: o, nonce: 0n }), first);
  assert.notEqual(predictSpenderAddress({ factory, implementation, owner, nonce: 1 }).evm, first.evm);
  assert.throws(() => predictSpenderAddress({ factory: 'not-an-address', implementation, owner, nonce: 0 }), /Invalid TRON address for factory/);
  assert.throws(() => predictSpenderAddress({ factory, implementation, owner, nonce: -1 }), /Invalid nonce/);
});
