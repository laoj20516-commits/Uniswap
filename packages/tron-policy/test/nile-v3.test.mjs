import assert from 'node:assert/strict';
import test from 'node:test';
import * as ethers from 'ethers';
import { EVM_CREATE2_PREFIX, TVM_CREATE2_PREFIX, create2Address, policyHashV3, policyValues, runtimeWithImmutables } from '../scripts/nile-v3-core.mjs';

const zero32 = '0x' + '00'.repeat(32);

test('create2Address reproduces the EIP-1014 vectors with the EVM prefix', () => {
  assert.equal(create2Address(ethers, { prefix: EVM_CREATE2_PREFIX, deployer: '0x' + '00'.repeat(20), salt: zero32, initCode: '0x00' }), '0x4d1a2e2bb4f88f0250f26ffff098b0b30b26bf38');
  assert.equal(create2Address(ethers, { prefix: EVM_CREATE2_PREFIX, deployer: '0xdeadbeef00000000000000000000000000000000', salt: zero32, initCode: '0x00' }), '0xb928f69bb1d91cd65274e3c79d8986362984fda3');
});

test('should give a different address with the TVM prefix for the same inputs', () => {
  const args = { deployer: '0xdeadbeef00000000000000000000000000000000', salt: zero32, initCode: '0x00' };
  assert.notEqual(create2Address(ethers, { prefix: TVM_CREATE2_PREFIX, ...args }), create2Address(ethers, { prefix: EVM_CREATE2_PREFIX, ...args }));
});

test('policyHashV3 binds the version and every policy field, with string and number parity', () => {
  const policy = { owner: 'a', token: 'b', treasury: 'c', operator: 'd', maxPerOperation: 1, maxPerDay: 2, lifetimeBudget: 3, validAfter: 4, expiration: 5, activationDeadline: 6, policyId: '0x' + '09'.padStart(64, '0') };
  const toEvm = (x) => '0x' + x.charCodeAt(0).toString(16).padStart(40, '0');
  const base = { networkId: '0x' + '11'.repeat(32), factory: toEvm('f'), permit2: toEvm('p'), permit2RuntimeHash: '0x' + '22'.repeat(32) };
  const h = policyHashV3(ethers, { ...base, values: policyValues(policy, toEvm) });
  const asStrings = Object.fromEntries(Object.entries(policy).map(([k, v]) => [k, String(v)]));
  assert.equal(policyHashV3(ethers, { ...base, values: policyValues(asStrings, toEvm) }), h);
  assert.notEqual(policyHashV3(ethers, { ...base, values: policyValues({ ...policy, lifetimeBudget: 4 }, toEvm) }), h);
  const v2 = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(
    ['bytes32', 'address', 'uint256', 'address', 'bytes32', 'tuple(address,address,address,address,uint160,uint160,uint160,uint48,uint48,uint48,bytes32)'],
    [base.networkId, base.factory, 2, base.permit2, base.permit2RuntimeHash, policyValues(policy, toEvm)],
  ));
  assert.notEqual(v2, h);
});

test('runtimeWithImmutables fills every reference and refuses a missing value', () => {
  const artifact = { immutableNames: { 7: 'factory' }, evm: { deployedBytecode: { object: 'aa' + '00'.repeat(32) + 'bb', immutableReferences: { 7: [{ start: 1, length: 32 }] } } } };
  const filled = runtimeWithImmutables(ethers, artifact, { factory: { type: 'address', value: '0x' + '12'.repeat(20) } });
  assert.equal(filled, '0xaa' + '00'.repeat(12) + '12'.repeat(20) + 'bb');
  assert.throws(() => runtimeWithImmutables(ethers, artifact, {}), /Missing immutable factory/);
});
