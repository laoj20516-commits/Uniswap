import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { hashExecute, hashMessage, tronSignedMessageDigest } from '../scripts/account-core.mjs';
import {
  NILE,
  PROBE_DEADLINE,
  PROBE_NONCE,
  PROBE_TARGET_BASE58,
  PROBE_TARGET_HEX41,
  assertExecuteProbeUnusable,
  base58ToHex41,
  hex41ToBase58,
  probeDigests,
  probeExecuteTypedData,
  probeHash,
  probeMessageTypedData,
  verifyProbeSignature,
} from '../scripts/imtoken-account-probe-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { Trx } = require('tronweb');
const { normalizeTronAddress } = require('../scripts/tron-address.cjs');

const ctx = { chainId: NILE.chainId, accountHex41: '41376c9a85fad6da04b2047c3630096da33537785d' };
const NOW = 1_800_000_000;

test('should hash the probes exactly as SyncAccount does on chain', () => {
  const d = probeDigests(ethers, ctx);
  assert.equal(d.messageDigest, hashMessage(ethers, { ...ctx, hash: probeHash(ethers) }));
  assert.equal(
    d.executeDigest,
    hashExecute(ethers, { ...ctx, calls: [{ targetHex41: PROBE_TARGET_HEX41, value: 0, data: '0x' }], checks: [], nonce: PROBE_NONCE, deadline: Number(PROBE_DEADLINE) }),
  );
  assert.equal(d.tronMessageDigest, tronSignedMessageDigest(ethers, d.messageDigest));
  assert.equal(probeDigests(ethers, { ...ctx, chainId: String(NILE.chainId) }).executeDigest, d.executeDigest);
});

test('should convert base58 and hex41 both ways and reject malformed addresses', () => {
  assert.equal(hex41ToBase58(ethers, ctx.accountHex41), 'TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn');
  assert.equal(hex41ToBase58(ethers, PROBE_TARGET_HEX41), PROBE_TARGET_BASE58);
  assert.equal(base58ToHex41(ethers, 'TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn'), ctx.accountHex41);
  assert.equal(base58ToHex41(ethers, NILE.permit2), normalizeTronAddress(NILE.permit2).hex41);
  assert.equal(base58ToHex41(ethers, 'TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bm'), null);
  assert.equal(base58ToHex41(ethers, ''), null);
  assert.equal(base58ToHex41(ethers, undefined), null);
  assert.throws(() => hex41ToBase58(ethers, '0x376c9a85fad6da04b2047c3630096da33537785d'), /hex41/);
});

test('should only build Execute probes that executeWithSignatures rejects', () => {
  for (const format of ['base58', 'hex']) {
    const typed = probeExecuteTypedData(ethers, ctx, format);
    assert.equal(assertExecuteProbeUnusable(typed, NOW), true);
    assert.throws(() => assertExecuteProbeUnusable({ ...typed, message: { ...typed.message, nonce: '0' } }, NOW), /nonce/);
    assert.throws(() => assertExecuteProbeUnusable({ ...typed, message: { ...typed.message, deadline: String(NOW + 60) } }, NOW), /deadline/);
    const withValue = { ...typed, message: { ...typed.message, calls: [{ ...typed.message.calls[0], value: '1' }] } };
    assert.throws(() => assertExecuteProbeUnusable(withValue, NOW), /TRX/);
  }
  assert.throws(() => probeExecuteTypedData(ethers, ctx, 'evm'), /format/);
  assert.throws(() => probeMessageTypedData(ethers, { ...ctx, accountHex41: '' }), /hex41/);
});

test('should accept TronWeb signatures for every probe and refuse a different owner or kind', () => {
  const wallet = ethers.Wallet.createRandom();
  const ownerHex41 = '41' + wallet.address.slice(2).toLowerCase();
  const other = '41' + ethers.Wallet.createRandom().address.slice(2).toLowerCase();
  const pk = wallet.privateKey.slice(2);
  const d = probeDigests(ethers, ctx);

  const signed = {
    'typed-message-base58': ['typed-message', (() => { const t = probeMessageTypedData(ethers, ctx, 'base58'); return Trx.signTypedData(t.domain, t.types, t.message, pk); })()],
    'typed-execute-base58': ['typed-execute', (() => { const t = probeExecuteTypedData(ethers, ctx, 'base58'); return Trx.signTypedData(t.domain, t.types, t.message, pk); })()],
    'typed-execute-hex': ['typed-execute', (() => { const t = probeExecuteTypedData(ethers, ctx, 'hex'); return Trx.signTypedData(t.domain, t.types, t.message, pk); })()],
    'message-v2-bytes': ['tron-message', Trx.signMessageV2(ethers.getBytes(d.messageDigest), pk)],
    'message-v1-hex': ['tron-message', Trx.signString(d.messageDigest, pk, true)],
  };
  for (const [label, [kind, signature]] of Object.entries(signed)) {
    const ok = verifyProbeSignature(ethers, { kind, signature, ownerHex41, ctx });
    assert.equal(ok.matchesOwner, true, label);
    assert.equal(verifyProbeSignature(ethers, { kind, signature, ownerHex41: other, ctx }).matchesOwner, false, label);
  }
  assert.equal(verifyProbeSignature(ethers, { kind: 'typed-execute', signature: signed['typed-message-base58'][1], ownerHex41, ctx }).matchesOwner, false);
  assert.equal(verifyProbeSignature(ethers, { kind: 'typed-message', signature: signed['message-v2-bytes'][1], ownerHex41, ctx }).matchesOwner, false);
  const textSigned = Trx.signMessageV2(d.messageDigest, pk);
  assert.equal(verifyProbeSignature(ethers, { kind: 'tron-message', signature: textSigned, ownerHex41, ctx }).matchesOwner, false);
  assert.equal(verifyProbeSignature(ethers, { kind: 'tron-message', signature: '0x1234', ownerHex41, ctx }).recovered, null);
  assert.equal(verifyProbeSignature(ethers, { kind: 'tron-message', signature: signed['message-v2-bytes'][1], ownerHex41: '', ctx }).matchesOwner, false);
  assert.throws(() => verifyProbeSignature(ethers, { kind: 'raw', signature: '0x', ownerHex41, ctx }), /kind/);
});
