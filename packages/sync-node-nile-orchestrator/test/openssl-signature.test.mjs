import test from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, sign as opensslSign } from 'node:crypto';
import { utils } from 'tronweb';
import { SECP256K1_N as N, opensslVerifyTronSignature, parseTronSignature, recoverSecp256k1PublicKey } from '../src/openssl-signature.mjs';
import { parseDerSignature } from '../src/kms-signing-backend.mjs';
import { fixture, OWNER, TO, TEST_KEY } from './fixture.mjs';

const hex32 = n => n.toString(16).padStart(64, '0');
const flip = sig => sig.slice(0, 64) + hex32(N - BigInt('0x' + sig.slice(64, 128))) + (sig.slice(128) === '1b' ? '1c' : '1b');
const transfer = () => fixture().node.build('TransferContract', {owner_address:OWNER, to_address:TO, amount:1});
const tronwebSignature = tx => utils.crypto.signTransaction(TEST_KEY, structuredClone(tx)).signature[0].toLowerCase();

// Broadcast on Nile by tools/verify-nile-high-s.mjs; block 72427731 kept the high-s copy, the low-s copy was DUP_TRANSACTION_ERROR.
const NILE = {
  txID:'8be3544d52e4b7017db196a5ebcb7dc576a0ef181a71e84f3ab9c0f04c114c3f',
  rawDataHex:'0a0228c022083d7d5f934cf7bef740b8f3b8c09a345a65080112610a2d747970652e676f6f676c65617069732e636f6d2f70726f746f636f6c2e5472616e73666572436f6e747261637412300a1541884d13379385e2fa8ef02d6143b4186260acd331121541b69faf8763326d09af228e7b0c95ca0f87f85126180170f2a0b5c09a34',
  signer:'41884d13379385e2fa8ef02d6143b4186260acd331',
  highS:'18ec1a60c7862199237f3199ee810587a2dae75039d24c86d0b685f0ce1c81f4c13206a69327787590203d2750fc0604698a47944c067f12f354f6d2b91aef1a1b',
  lowS:'18ec1a60c7862199237f3199ee810587a2dae75039d24c86d0b685f0ce1c81f43ecdf9596cd8878a6fdfc2d8af03f9fa5124955263422128cc7d67ba171b52271c',
};

test('should recover the signer of a tronweb low-s signature and confirm it with OpenSSL', async () => {
  const tx = await transfer(), low = tronwebSignature(tx);
  const r = opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, txID:tx.txID, signature:low});
  assert.equal(r.signer, OWNER); assert.equal(r.highS, false); assert.equal(r.canonicalSignature, low); assert.equal(r.txID, tx.txID);
  assert.equal(r.publicKey, Buffer.from(utils.crypto.getPubKeyFromPriKey([...Buffer.from(TEST_KEY, 'hex')])).toString('hex'));
});
test('should accept a high-s signature that tronweb ecRecover refuses, and map it back to the canonical form', async () => {
  const tx = await transfer(), low = tronwebSignature(tx), high = flip(low);
  assert.throws(() => utils.crypto.ecRecover(tx.txID, high), /non-canonical s/);
  const r = opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, txID:tx.txID, signature:high});
  assert.equal(r.signer, OWNER); assert.equal(r.highS, true); assert.equal(r.canonicalSignature, low);
});
test('should verify the high-s and low-s copies of the real Nile transaction', () => {
  for (const [signature, highS] of [[NILE.highS, true], [NILE.lowS, false]]) {
    const r = opensslVerifyTronSignature({rawDataHex:NILE.rawDataHex, txID:NILE.txID, signature});
    assert.equal(r.signer, NILE.signer); assert.equal(r.highS, highS); assert.equal(r.canonicalSignature, NILE.lowS);
  }
});
test('should recover OpenSSL-made signatures for both recovery ids, and only the right v yields the owner', async () => {
  const tx = await transfer(), raw = Buffer.from(tx.raw_data_hex, 'hex');
  const pub = Buffer.from(utils.crypto.getPubKeyFromPriKey([...Buffer.from(TEST_KEY, 'hex')]));
  const key = createPrivateKey({key:{kty:'EC', crv:'secp256k1', d:Buffer.from(TEST_KEY, 'hex').toString('base64url'), x:pub.subarray(1, 33).toString('base64url'), y:pub.subarray(33).toString('base64url')}, format:'jwk'});
  const seen = new Set();
  for (let i = 0; i < 16; i++) {
    const {r, s} = parseDerSignature(opensslSign('sha256', raw, key));
    const signers = ['1b', '1c'].map(v => opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, signature:hex32(r) + hex32(s) + v}));
    assert.equal(signers.filter(x => x.signer === OWNER).length, 1);
    seen.add(signers.findIndex(x => x.signer === OWNER));
  }
  assert.deepEqual([...seen].sort(), [0, 1]);
});
test('should reject malformed signatures, out-of-range values, and a txID that is not sha256(raw_data)', async () => {
  const tx = await transfer(), low = tronwebSignature(tx), verify = signature => opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, txID:tx.txID, signature});
  assert.throws(() => verify(low.slice(0, 128)), /65 bytes/);
  assert.throws(() => verify(low.slice(0, 128) + '1d'), /27 or 28/);
  assert.throws(() => verify(low.slice(0, 128) + '00'), /27 or 28/);
  assert.throws(() => verify(hex32(0n) + low.slice(64)), /out of range/);
  assert.throws(() => verify(low.slice(0, 64) + hex32(N) + '1b'), /out of range/);
  let x = 1n; while ((() => {try { recoverSecp256k1PublicKey(tx.txID, {r:x, s:1n, v:27}); return false; } catch { return true; }})() === false) x++;
  assert.throws(() => verify(hex32(x) + low.slice(64)), /x-coordinate/);
  assert.throws(() => opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, txID:'0'.repeat(64), signature:low}), /SHA-256/);
  assert.throws(() => opensslVerifyTronSignature({rawDataHex:'zz', signature:low}), /raw_data_hex/);
  assert.equal(parseTronSignature(low.toUpperCase()).highS, false);
});
test('should attribute a signature over tampered raw_data to a different key, never to the owner', async () => {
  const tx = await transfer(), low = tronwebSignature(tx);
  const tampered = tx.raw_data_hex.slice(0, -2) + (tx.raw_data_hex.endsWith('00') ? '01' : '00');
  assert.notEqual(opensslVerifyTronSignature({rawDataHex:tampered, signature:low}).signer, OWNER);
});
