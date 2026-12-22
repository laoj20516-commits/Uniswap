import test from 'node:test';
import assert from 'node:assert/strict';
import * as ethers from 'ethers';
import { TronWeb } from 'tronweb';
import {
  MAINNET,
  NILE_CHAIN_ID,
  PROBE_SPENDER,
  PROBE_SPENDER_BASE58,
  assertProbeIsUnusable,
  buildProbeTypedData,
  chainIdFromGenesisBlockId,
  tronHexToEvm,
  verifyProbeSignature,
} from '../scripts/imtoken-probe-core.mjs';

const toEvm = (b58) => '0x' + TronWeb.address.toHex(b58).slice(2).toLowerCase();
const NOW = 1_800_000_000;

test('should pin hex constants to the same accounts as their base58 forms', () => {
  assert.equal(toEvm(MAINNET.permit2Base58), MAINNET.permit2);
  assert.equal(toEvm(MAINNET.usdtBase58), MAINNET.usdt);
  assert.equal(toEvm(PROBE_SPENDER_BASE58), PROBE_SPENDER);
});

test('should derive chain ids from genesis block ids and reject malformed ids', () => {
  assert.equal(chainIdFromGenesisBlockId('00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc'), MAINNET.chainId);
  assert.equal(chainIdFromGenesisBlockId('0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc'), NILE_CHAIN_ID);
  assert.equal(chainIdFromGenesisBlockId('2b6653dc'), null);
  assert.equal(chainIdFromGenesisBlockId(undefined), null);
});

test('should convert only well-formed 41-prefixed hex addresses', () => {
  assert.equal(tronHexToEvm('41' + 'ab'.repeat(20)), '0x' + 'ab'.repeat(20));
  assert.equal(tronHexToEvm('0x' + 'ab'.repeat(20)), null);
  assert.equal(tronHexToEvm(''), null);
});

test('should match the on-chain mainnet Permit2 domain separator', () => {
  const { domain } = buildProbeTypedData('hex');
  assert.equal(ethers.TypedDataEncoder.hashDomain(domain), MAINNET.domainSeparator);
});

test('should describe the same struct in hex and base58 address formats', () => {
  const hex = buildProbeTypedData('hex');
  const b58 = buildProbeTypedData('base58');
  assert.equal(toEvm(b58.domain.verifyingContract), hex.domain.verifyingContract);
  assert.equal(toEvm(b58.message.details.token), hex.message.details.token);
  assert.equal(toEvm(b58.message.spender), hex.message.spender);
  assert.deepEqual({ ...b58.message.details, token: null }, { ...hex.message.details, token: null });
});

test('should accept only unusable probes', () => {
  assert.equal(assertProbeIsUnusable(buildProbeTypedData('hex'), NOW), true);
  assert.equal(assertProbeIsUnusable(buildProbeTypedData('base58'), NOW), true);
  const live = buildProbeTypedData('hex');
  live.message.sigDeadline = String(NOW + 60);
  assert.throws(() => assertProbeIsUnusable(live, NOW), /past/);
  const funded = buildProbeTypedData('hex');
  funded.message.details.amount = '1';
  assert.throws(() => assertProbeIsUnusable(funded, NOW), /zero/);
  const realSpender = buildProbeTypedData('hex');
  realSpender.message.spender = MAINNET.permit2;
  assert.throws(() => assertProbeIsUnusable(realSpender, NOW), /dead/);
});

test('should recover the signer of a correct TIP-712 signature and reject other signers', async () => {
  const wallet = ethers.Wallet.createRandom();
  const { domain, types, message } = buildProbeTypedData('hex');
  const signature = await wallet.signTypedData(domain, types, message);
  const ok = verifyProbeSignature(ethers, signature, wallet.address);
  assert.equal(ok.matchesOwner, true);
  assert.equal(ok.domainSeparatorMatchesMainnet, true);
  const other = verifyProbeSignature(ethers, signature, ethers.Wallet.createRandom().address);
  assert.equal(other.matchesOwner, false);
});

test('should agree with TronWeb TIP-712 signing for both address formats', async () => {
  const wallet = ethers.Wallet.createRandom();
  const tronWeb = new TronWeb({ fullHost: 'http://127.0.0.1:9', privateKey: wallet.privateKey.slice(2) });
  for (const format of ['hex', 'base58']) {
    const { domain, types, message } = buildProbeTypedData(format);
    const signature = await tronWeb.trx._signTypedData(domain, types, message);
    assert.equal(verifyProbeSignature(ethers, signature, wallet.address).matchesOwner, true, format);
  }
});

test('should report no match for malformed signatures', () => {
  const result = verifyProbeSignature(ethers, '0x1234', '0x' + '11'.repeat(20));
  assert.equal(result.recovered, null);
  assert.equal(result.matchesOwner, false);
});
