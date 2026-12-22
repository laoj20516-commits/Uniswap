import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign as opensslSign } from 'node:crypto';
import { GetPublicKeyCommand, SignCommand } from '@aws-sdk/client-kms';
import { utils } from 'tronweb';
import { kmsSigningBackend, kmsSignatureToTron, parseDerSignature, secp256k1SpkiToAddress } from '../src/kms-signing-backend.mjs';
import { ServerAccountSigner } from '../src/server-account-signer.mjs';
import { verifySignature } from '../src/transaction.mjs';
import { fixture, OWNER, TO, TEST_KEY } from './fixture.mjs';

const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const bytes = hex => [...Buffer.from(hex, 'hex')];
const derInt = n => {let h = n.toString(16); if (h.length % 2) h = '0' + h; let b = Buffer.from(h, 'hex'); if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]); return Buffer.concat([Buffer.from([2, b.length]), b]);};
const der = (r, s) => {const body = Buffer.concat([derInt(r), derInt(s)]); return Buffer.concat([Buffer.from([0x30, body.length]), body]);};
function spkiOf(privateKeyHex) {
  const pub = Buffer.from(utils.crypto.getPubKeyFromPriKey(bytes(privateKeyHex)));
  return createPublicKey({key:{kty:'EC', crv:'secp256k1', x:pub.subarray(1, 33).toString('base64url'), y:pub.subarray(33, 65).toString('base64url')}, format:'jwk'}).export({type:'spki', format:'der'});
}
const OTHER_KEY = '2'.padStart(64, '0');
const localSignature = tx => utils.crypto.signTransaction(TEST_KEY, structuredClone(tx)).signature[0].toLowerCase();

// Stands in for the AWS SDK KMSClient at the send() boundary; key material never leaves this object.
function fakeKms({privateKey = TEST_KEY, highS = false, keySpec = 'ECC_SECG_P256K1', keyUsage = 'SIGN_VERIFY', publicKey = spkiOf(TEST_KEY), signature} = {}) {
  const kms = {commands:[], async send(command) {
    kms.commands.push(command);
    if (command instanceof GetPublicKeyCommand) return {KeyId:command.input.KeyId, KeySpec:keySpec, KeyUsage:keyUsage, SigningAlgorithms:['ECDSA_SHA_256'], PublicKey:new Uint8Array(publicKey)};
    if (command instanceof SignCommand) {
      if (signature) return {Signature:signature, SigningAlgorithm:'ECDSA_SHA_256'};
      const sig = utils.crypto.ECKeySign(bytes(Buffer.from(command.input.Message).toString('hex')), bytes(privateKey));
      const r = BigInt('0x' + sig.slice(0, 64)), s = BigInt('0x' + sig.slice(64, 128));
      return {Signature:new Uint8Array(der(r, highS ? N - s : s)), SigningAlgorithm:'ECDSA_SHA_256'};
    }
    throw Error('Unexpected KMS command');
  }};
  return kms;
}
const KEY_ID = 'arn:aws:kms:ap-east-1:000000000000:key/00000000-0000-0000-0000-000000000000';
const owner = {threshold:1, keys:[{address:OWNER, weight:1}]};

test('KMS backend derives the account from the secp256k1 public key and signs the txID digest', async () => {
  const f = fixture(), kms = fakeKms(), backend = await kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:kms});
  assert.equal(backend.account, OWNER);
  const tx = await f.node.build('TransferContract', {owner_address:OWNER, to_address:TO, amount:1});
  const signed = await backend.sign(tx);
  assert.deepEqual(verifySignature(signed, owner), [OWNER]);
  assert.equal(signed.signature[0], localSignature(tx));
  const input = kms.commands.find(c => c instanceof SignCommand).input;
  assert.equal(input.MessageType, 'DIGEST'); assert.equal(input.SigningAlgorithm, 'ECDSA_SHA_256');
  assert.equal(Buffer.from(input.Message).toString('hex'), tx.txID); assert.equal(input.KeyId, KEY_ID);
});
test('high-s KMS signatures are normalized to low-s with the matching recovery id', async () => {
  const f = fixture(), backend = await kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:fakeKms({highS:true})});
  const tx = await f.node.build('TransferContract', {owner_address:OWNER, to_address:TO, amount:1});
  const signed = await backend.sign(tx), s = BigInt('0x' + signed.signature[0].slice(64, 128));
  assert.ok(s <= N >> 1n); assert.match(signed.signature[0], /^[0-9a-f]{128}(1b|1c)$/);
  assert.equal(signed.signature[0], localSignature(tx));
});
test('keys that are not secp256k1 SIGN_VERIFY, or belong to another account, are refused at startup', async () => {
  await assert.rejects(kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:fakeKms({keySpec:'ECC_NIST_P256'})}), /ECC_SECG_P256K1/);
  const p256 = generateKeyPairSync('ec', {namedCurve:'prime256v1'}).publicKey.export({type:'spki', format:'der'});
  await assert.rejects(kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:fakeKms({publicKey:p256})}), /secp256k1/);
  await assert.rejects(kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:fakeKms({keyUsage:'ENCRYPT_DECRYPT'})}), /SIGN_VERIFY/);
  await assert.rejects(kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:fakeKms({publicKey:spkiOf(OTHER_KEY)})}), /Independent/);
  await assert.rejects(kmsSigningBackend({account:OWNER, keyId:'', client:fakeKms()}), /key ID/);
});
test('signatures from another key or malformed DER are rejected; mismatched txID never reaches KMS', async () => {
  const f = fixture(), tx = await f.node.build('TransferContract', {owner_address:OWNER, to_address:TO, amount:1});
  const wrong = await kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:fakeKms({privateKey:OTHER_KEY})});
  await assert.rejects(wrong.sign(tx), /does not recover/);
  const good = der(1n, 1n);
  assert.throws(() => parseDerSignature(Buffer.concat([good, Buffer.from([0])])), /Malformed|Trailing/);
  assert.throws(() => parseDerSignature(Buffer.from('3006020180020101', 'hex')), /Negative/);
  assert.throws(() => parseDerSignature(Buffer.from('300702020001020101', 'hex')), /Non-minimal/);
  assert.throws(() => parseDerSignature(der(N, 1n)), /out of range/);
  assert.throws(() => kmsSignatureToTron(der(1n, 1n), tx.txID, OWNER), /does not recover/);
  const kms = fakeKms(), backend = await kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:kms});
  await assert.rejects(backend.sign({...tx, txID:'0'.repeat(64)}), /SHA-256/);
  assert.equal(kms.commands.filter(c => c instanceof SignCommand).length, 0);
});
test('OpenSSL ECDSA_SHA_256 over raw_data on secp256k1 is what TRON verifies; P-256 or a re-hashed txID is not', async () => {
  const f = fixture(), tx = await f.node.build('TransferContract', {owner_address:OWNER, to_address:TO, amount:1});
  const raw = Buffer.from(tx.raw_data_hex, 'hex'), txid = Buffer.from(tx.txID, 'hex');
  assert.equal(createHash('sha256').update(raw).digest('hex'), tx.txID);
  const pub = Buffer.from(utils.crypto.getPubKeyFromPriKey(bytes(TEST_KEY)));
  const k1 = createPrivateKey({key:{kty:'EC', crv:'secp256k1', d:Buffer.from(TEST_KEY, 'hex').toString('base64url'), x:pub.subarray(1, 33).toString('base64url'), y:pub.subarray(33, 65).toString('base64url')}, format:'jwk'});
  for (let i = 0; i < 8; i++) {
    const signature = kmsSignatureToTron(opensslSign('sha256', raw, k1), tx.txID, OWNER);
    assert.deepEqual(verifySignature({...tx, signature:[signature]}, owner), [OWNER]);
  }
  assert.throws(() => kmsSignatureToTron(opensslSign('sha256', txid, k1), tx.txID, OWNER), /does not recover/);
  const p256 = generateKeyPairSync('ec', {namedCurve:'prime256v1'}).privateKey;
  assert.throws(() => kmsSignatureToTron(opensslSign('sha256', raw, p256), tx.txID, OWNER), /does not recover/);
});
test('secp256k1 SPKI maps to the same TRON address as the private key', () => {
  assert.equal(secp256k1SpkiToAddress(spkiOf(TEST_KEY)), OWNER);
});
test('ServerAccountSigner signs through KMS; a KMS failure keeps the reservation and is never re-signed', async t => {
  const f = fixture(), directory = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-kms-signer-'));
  const kms = fakeKms({highS:true}), backend = await kmsSigningBackend({account:OWNER, keyId:KEY_ID, client:kms});
  const policy = {network:'nile', account:OWNER, recipients:[TO], maxTrxSun:100, maxUsdtUnits:1000000, maxFeeSun:10000000, reservedFeeSun:1000000, maxSignatures:3, expiresAt:f.clock.now + 300000, permissionTarget:f.target};
  const signer = new ServerAccountSigner({directory, node:f.node, backend, policy, now:() => f.clock.now});
  t.after(() => {signer.close(); fs.rmSync(directory, {recursive:true, force:true});});
  const permission = await signer.sign({requestId:'request-perm', tx:await f.node.build('AccountPermissionUpdateContract', {owner_address:OWNER, ...f.target})});
  assert.equal(permission.state, 'signed'); assert.deepEqual(permission.signers, [OWNER]);
  const send = kms.send; kms.send = async command => {if (command instanceof SignCommand) throw Error('KMS throttled'); return send(command);};
  const tx = await f.node.build('TransferContract', {owner_address:OWNER, to_address:TO, amount:1});
  await assert.rejects(signer.sign({requestId:'request-0001', tx}), /reservation retained/);
  kms.send = send;
  await assert.rejects(signer.sign({requestId:'request-0001', tx}), /outcome unknown/);
  assert.equal(kms.commands.filter(c => c instanceof SignCommand).length, 1);
  assert.equal(fs.readFileSync(path.join(directory, 'nile-transfer-trial.jsonl'), 'utf8').includes(TEST_KEY), false);
});
