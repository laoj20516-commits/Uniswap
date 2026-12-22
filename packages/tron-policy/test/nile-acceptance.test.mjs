import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as ethers from 'ethers';
import {
  PERMIT_TYPES,
  decodeRevert,
  expectedExecuteRejection,
  flipSignatureByte,
  permitDomain,
  permitMessage,
} from '../scripts/nile-acceptance-core.mjs';

const OPERATOR = 'THJ6RGobajQyGUQoQVFA8ZqMtZ48UXGr7s';
const OWNER = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const USDT = 1_000_000n;

// Policy A on Nile after its first execute: 1 USDT spent today, 4 USDT of allowance left.
const active = (overrides = {}) => ({
  operator: OPERATOR,
  state: 1,
  paused: false,
  now: 1_792_788_000n,
  validAfter: 1_792_784_802n,
  expiration: 1_795_376_802n,
  permit2CodeMatches: true,
  maxPerOperation: USDT,
  maxPerDay: 2n * USDT,
  lifetimeBudget: 5n * USDT,
  totalSpent: USDT,
  spentToday: USDT,
  baseAllowance: 4n * USDT,
  scopedAmount: 4n * USDT,
  scopedExpiration: 1_795_376_802n,
  ownerBalance: 4n * USDT,
  ...overrides,
});
const reject = (overrides, amount, caller = OPERATOR) => expectedExecuteRejection(active(overrides), { caller, amount });

test('should allow an operator execute within every limit', () => {
  assert.equal(reject({}, USDT), null);
  assert.equal(reject({}, 1n), null);
});

test('should name the first failing check in contract order', () => {
  assert.equal(reject({}, 1n, OWNER), 'operator only');
  assert.equal(reject({ paused: true }, 1n), 'inactive');
  assert.equal(reject({ state: 2 }, 1n), 'inactive');
  assert.equal(reject({ state: 0 }, 1n), 'inactive');
  assert.equal(reject({ now: 1_795_376_802n }, 1n), 'period');
  assert.equal(reject({ now: 1_792_784_801n }, 1n), 'period');
  assert.equal(reject({ permit2CodeMatches: false }, 1n), 'permit2 changed');
  assert.equal(reject({}, 0n), 'operation limit');
  assert.equal(reject({}, USDT + 1n), 'operation limit');
  assert.equal(reject({ spentToday: 2n * USDT }, 1n), 'day limit');
  assert.equal(reject({ totalSpent: 5n * USDT, spentToday: USDT }, 1n), 'lifetime limit');
  assert.equal(reject({ baseAllowance: 0n }, 1n), 'base allowance');
  assert.equal(reject({ scopedAmount: 0n }, 1n), 'scoped allowance');
  assert.equal(reject({ now: 1_795_376_801n, scopedExpiration: 1_795_376_800n }, 1n), 'scoped allowance');
  assert.equal(reject({ ownerBalance: 0n }, 1n), 'TRANSFER_FROM_FAILED');
});

test('should report the day limit before the lifetime limit when both are exhausted', () => {
  assert.equal(reject({ totalSpent: 5n * USDT, spentToday: 2n * USDT }, 1n), 'day limit');
});

test('should treat string and number amounts the same', () => {
  assert.equal(reject({}, String(USDT + 1n)), 'operation limit');
  assert.equal(reject({}, Number(USDT)), null);
});

test('should flip exactly one bit and reject out-of-range indexes', () => {
  const sig = '0x' + '00'.repeat(65);
  const flipped = flipSignatureByte(sig, 63);
  assert.equal(flipped.length, sig.length);
  assert.equal(Buffer.from(flipped.slice(2), 'hex')[63], 1);
  assert.throws(() => flipSignatureByte(sig, 65));
  assert.throws(() => flipSignatureByte(sig, -1));
});

test('should decode Error(string), custom errors and empty revert data', () => {
  const iface = new ethers.Interface(JSON.parse(fs.readFileSync(new URL('../verification/Permit2.evm.json', import.meta.url), 'utf8')).abi);
  const errorString = '0x08c379a0' + ethers.AbiCoder.defaultAbiCoder().encode(['string'], ['day limit']).slice(2);
  assert.equal(decodeRevert(iface, errorString), 'day limit');
  assert.equal(decodeRevert(iface, errorString.slice(2)), 'day limit');
  assert.equal(decodeRevert(iface, iface.getError('InvalidNonce').selector), 'InvalidNonce');
  assert.equal(decodeRevert(iface, ''), 'no revert data');
  assert.equal(decodeRevert(iface, '0xdeadbeef'), '0xdeadbeef');
});

test('should produce Permit2 typed data that recovers to the signer only on the signed domain', async () => {
  const wallet = ethers.Wallet.createRandom();
  const message = permitMessage({ token: ethers.ZeroAddress.replace(/0$/, '1'), amount: '5000000', expiration: 1_795_376_802, nonce: 0, spender: ethers.ZeroAddress.replace(/0$/, '2'), sigDeadline: 1_792_790_000 });
  const nile = permitDomain(3448148188, '0x19a1957711e5714eb9958811ea5bc95155b9044f');
  const sig = await wallet.signTypedData(nile, PERMIT_TYPES, message);
  assert.equal(ethers.verifyTypedData(nile, PERMIT_TYPES, message, sig), wallet.address);
  assert.notEqual(ethers.verifyTypedData(permitDomain(728126428, nile.verifyingContract), PERMIT_TYPES, message, sig), wallet.address);
});

test('should allow exactly the owner page import map in its CSP', () => {
  const html = fs.readFileSync(new URL('../scripts/nile-owner.html', import.meta.url), 'utf8');
  const server = fs.readFileSync(new URL('../scripts/nile-deploy-server.mjs', import.meta.url), 'utf8');
  const inline = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
  const constant = server.match(/const OWNER_IMPORT_MAP = '([^']*)';/)[1];
  assert.equal(inline, constant);
  assert.equal([...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>/g)].length, 1);
});
