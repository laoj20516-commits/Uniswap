import { createHash, createPublicKey } from 'node:crypto';
import { GetPublicKeyCommand, SignCommand } from '@aws-sdk/client-kms';
import { utils } from 'tronweb';
import { address, check, copy } from './policy.mjs';
import { verifySignature } from './transaction.mjs';
import { PREVIOUS_ACCOUNT } from './server-account-signer.mjs';

const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const HALF_N = N >> 1n;

// Strict DER: SEQUENCE { INTEGER r, INTEGER s }, short-form lengths, minimal positive integers, no trailing data.
export function parseDerSignature(der) {
  const b = Buffer.from(der);
  check(b.length >= 8 && b.length <= 72 && b[0] === 0x30 && b[1] === b.length - 2, 'Malformed DER signature');
  let i = 2;
  const integer = () => {
    check(b[i] === 0x02, 'Malformed DER signature');
    const length = b[i + 1];
    check(length >= 1 && length <= 33 && i + 2 + length <= b.length, 'Malformed DER signature');
    const v = b.subarray(i + 2, i + 2 + length);
    check(!(v[0] & 0x80), 'Negative DER integer');
    check(length === 1 || v[0] !== 0 || (v[1] & 0x80), 'Non-minimal DER integer');
    i += 2 + length;
    return BigInt('0x' + v.toString('hex'));
  };
  const r = integer(), s = integer();
  check(i === b.length, 'Trailing DER data');
  check(r > 0n && r < N && s > 0n && s < N, 'DER signature out of range');
  return {r, s};
}

// KMS does not guarantee low-s and returns no recovery id: normalize s, then pick v (27/28) that recovers the account.
export function kmsSignatureToTron(der, digestHex, account) {
  const {r, s} = parseDerSignature(der);
  const rs = r.toString(16).padStart(64, '0') + (s > HALF_N ? N - s : s).toString(16).padStart(64, '0');
  const expected = address(account);
  for (const v of ['1b', '1c']) {
    let recovered;
    try { recovered = address(utils.crypto.ecRecover(digestHex, rs + v)); } catch { continue; }
    if (recovered === expected) return rs + v;
  }
  throw Error('KMS signature does not recover to the configured account');
}

export function secp256k1SpkiToAddress(spki) {
  const key = createPublicKey({key:Buffer.from(spki), format:'der', type:'spki'});
  check(key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'secp256k1', 'KMS public key must be secp256k1 (ECC_SECG_P256K1)');
  const {x, y} = key.export({format:'jwk'});
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
  return address(Buffer.from(utils.crypto.computeAddress(point)).toString('hex'));
}

export async function kmsAccount({keyId, client, timeoutMs = 10000}) {
  check(typeof keyId === 'string' && keyId.length > 0 && keyId.length <= 2048, 'KMS key ID required');
  check(client && typeof client.send === 'function', 'KMS client required');
  check(Number.isSafeInteger(timeoutMs) && timeoutMs > 0, 'Invalid KMS timeout');
  const info = await client.send(new GetPublicKeyCommand({KeyId:keyId}), {abortSignal:AbortSignal.timeout(timeoutMs)});
  check(info.KeySpec === 'ECC_SECG_P256K1', 'KMS key spec must be ECC_SECG_P256K1 (secp256k1)');
  check(info.KeyUsage === 'SIGN_VERIFY' && info.SigningAlgorithms?.includes('ECDSA_SHA_256'), 'KMS key must allow SIGN_VERIFY with ECDSA_SHA_256');
  return secp256k1SpkiToAddress(info.PublicKey);
}

// Non-exportable key in AWS KMS: the process only ever holds the key ID, never key material.
export async function kmsSigningBackend({account, keyId, client, timeoutMs = 10000}) {
  const derived = await kmsAccount({keyId, client, timeoutMs});
  check(derived === address(account) && derived !== PREVIOUS_ACCOUNT, 'Independent server signing account required');
  const owner = {threshold:1, keys:[{address:derived, weight:1}]};
  return {account:derived, custody:'aws-kms', sign:async tx => {
    const unsigned = copy(tx);
    check(typeof unsigned.raw_data_hex === 'string' && /^([0-9a-f]{2})+$/.test(unsigned.raw_data_hex)
      && createHash('sha256').update(Buffer.from(unsigned.raw_data_hex, 'hex')).digest('hex') === unsigned.txID, 'txID must be the SHA-256 of raw_data_hex');
    const result = await client.send(new SignCommand({KeyId:keyId, Message:Buffer.from(unsigned.txID, 'hex'), MessageType:'DIGEST', SigningAlgorithm:'ECDSA_SHA_256'}),
      {abortSignal:AbortSignal.timeout(timeoutMs)});
    check(result?.Signature && (result.SigningAlgorithm ?? 'ECDSA_SHA_256') === 'ECDSA_SHA_256', 'Unexpected KMS signing response');
    const signed = {...unsigned, signature:[kmsSignatureToTron(result.Signature, unsigned.txID, derived)]};
    verifySignature(signed, owner);
    return signed;
  }};
}
