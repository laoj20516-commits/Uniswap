// R5.3 research lab for a self-built test wallet, plus R5.4 test-address checks.
// Address derivation is the existing TRON helper and the Owner KeyVault helper.
// It does not read TronLink, imToken, or any other app's private files.
// addressVerified stays false: a matching test address is not evidence for real wallet A.
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  pbkdf2Sync,
  randomBytes,
  sign,
  verify,
  createHash,
} from 'node:crypto';
import { base58FromHex41, deriveOwnerHex41 } from '../../../../../../packages/sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { deriveVaultOwner } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import { ethers } from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';

export const TEST_WALLET_FORMAT = 'syncnode-r53-test-wallet-v1';
export const KDF = 'PBKDF2-SHA256';
export const KDF_ITERATIONS = 210_000;
export const APPROVAL_DOMAIN = 'SyncNode.R53.DeviceApproval';
const TEST_TX = 'SyncNode R5.3 self-built test transaction';
const SIGNER_DIGEST_LABEL = 'SyncNode R5.4 independent signer test';

const fail = (code, message) => {
  throw Object.assign(Error(message), { code });
};

const b64 = (buf) => Buffer.from(buf).toString('base64');
const fromB64 = (value, label, maxBytes = 1024) => {
  if (typeof value !== 'string' || value.length < 1 || value.length > 4 * Math.ceil(maxBytes / 3)) fail('FORMAT_UNKNOWN', `${label} is missing`);
  const buf = Buffer.from(value, 'base64');
  if (buf.length < 1 || buf.length > maxBytes || b64(buf) !== value) fail('FORMAT_UNKNOWN', `${label} is not canonical base64`);
  return buf;
};

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function assertTestWallet(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) fail('FORMAT_UNKNOWN', 'wallet record is not an object');
  if (record.format !== TEST_WALLET_FORMAT || record.kdf !== KDF || record.iterations !== KDF_ITERATIONS) {
    fail('FORMAT_UNKNOWN', 'only the self-built R5.3 test-wallet format is recognized');
  }
  if (record.purpose !== 'SELF_BUILT_TEST_WALLET') fail('FORMAT_UNKNOWN', 'record is not a self-built test wallet');
  if (!/^[0-9a-f]{64}$/.test(String(record.publicIdentity ?? ''))) fail('FORMAT_UNKNOWN', 'public identity is missing');
  if (!/^41[0-9a-f]{40}$/.test(String(record.tronHex41 ?? ''))) fail('FORMAT_UNKNOWN', 'test TRON hex address is missing');
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(String(record.tronAddress ?? ''))) fail('FORMAT_UNKNOWN', 'test TRON address is missing');
}

function deriveKey(password, salt) {
  if (typeof password !== 'string' || password.length < 1 || Buffer.byteLength(password, 'utf8') > 1024) fail('PASSWORD', 'test password is required');
  return pbkdf2Sync(password, salt, KDF_ITERATIONS, 32, 'sha256');
}

function rawPrivateKeyHex(pkcs8) {
  const jwk = createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' }).export({ format: 'jwk' });
  const raw = Buffer.from(jwk.d, 'base64url');
  if (raw.length < 1 || raw.length > 32) fail('IDENTITY_MISMATCH', 'secp256k1 scalar is the wrong size');
  return raw.toString('hex').padStart(64, '0');
}

/** Same derivation Owner KeyVault uses. The hex scalar is not returned. */
export function tronIdentityOf(pkcs8) {
  const scalar = rawPrivateKeyHex(pkcs8);
  const hex41 = deriveOwnerHex41(scalar);
  const vault = deriveVaultOwner(scalar);
  if (vault.hex41 !== hex41 || vault.base58 !== base58FromHex41(hex41)) {
    fail('ADDRESS_MISMATCH', 'Owner KeyVault derivation does not match the TRON address helper');
  }
  return { hex41, base58: vault.base58 };
}

export function createTestWallet(password) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
  const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' });
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  let key;
  try {
    key = deriveKey(password, salt);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(pkcs8), cipher.final()]);
    const tron = tronIdentityOf(pkcs8);
    return {
      format: TEST_WALLET_FORMAT,
      purpose: 'SELF_BUILT_TEST_WALLET',
      kdf: KDF,
      iterations: KDF_ITERATIONS,
      salt: b64(salt),
      iv: b64(iv),
      ciphertext: b64(ciphertext),
      authTag: b64(cipher.getAuthTag()),
      publicIdentity: publicIdentityOf(pkcs8),
      tronHex41: tron.hex41,
      tronAddress: tron.base58,
    };
  } finally { key?.fill(0); pkcs8.fill(0); }
}

export function decryptTestWallet(record, password) {
  assertTestWallet(record);
  const salt = fromB64(record.salt, 'salt', 16);
  const iv = fromB64(record.iv, 'iv', 12);
  const ciphertext = fromB64(record.ciphertext, 'ciphertext');
  const authTag = fromB64(record.authTag, 'authTag', 16);
  if (salt.length !== 16 || iv.length !== 12 || authTag.length !== 16) fail('FORMAT_UNKNOWN', 'AES-GCM parameters are not the test-wallet size');
  const key = deriveKey(password, salt);
  let partial, final;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    partial = decipher.update(ciphertext);
    final = decipher.final();
    return Buffer.concat([partial, final]);
  } catch {
    fail('DECRYPT_FAILED', 'test password was rejected or the ciphertext was modified');
  } finally {
    key.fill(0); partial?.fill(0); final?.fill(0);
  }
}

export function publicIdentityOf(pkcs8) {
  const key = createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'secp256k1') {
    fail('IDENTITY_MISMATCH', 'recovered key is not secp256k1');
  }
  const spki = createPublicKey(key).export({ type: 'spki', format: 'der' });
  return sha256Hex(spki);
}

/** Same recoverable secp256k1 signature the independent signer produces over a 32-byte digest. */
export function signIndependentDigest(pkcs8) {
  const digest = sha256Hex(Buffer.from(SIGNER_DIGEST_LABEL));
  const signature = new ethers.SigningKey('0x' + rawPrivateKeyHex(pkcs8)).sign('0x' + digest).serialized.slice(2);
  const recovered = ethers.recoverAddress('0x' + digest, '0x' + signature).slice(2).toLowerCase();
  return { digest, signature, hex41: '41' + recovered, base58: base58FromHex41('41' + recovered) };
}

export function signTestTransaction(pkcs8) {
  const key = createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' });
  return sign('sha256', Buffer.from(TEST_TX), key).toString('base64');
}

const signatureOk = (data, key, signature) => {
  try {
    return verify('sha256', data, key, signature);
  } catch {
    return false;
  }
};

export function verifyTestSignature(pkcs8, signatureB64) {
  const publicKey = createPublicKey(createPrivateKey({ key: pkcs8, format: 'der', type: 'pkcs8' }));
  const signature = Buffer.from(String(signatureB64 ?? ''), 'base64');
  return signatureOk(Buffer.from(TEST_TX), publicKey, signature);
}

export function issueDeviceApproval({ privateKey, deviceId, taskId, ttlMs, now }) {
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(ttlMs) || ttlMs < 1) fail('APPROVAL', 'approval window is invalid');
  const payload = {
    domain: APPROVAL_DOMAIN,
    deviceId: String(deviceId),
    taskId: String(taskId),
    nonce: randomBytes(16).toString('base64url'),
    expiresAt: now + ttlMs,
  };
  const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return {
    payload,
    publicKey: b64(publicKey),
    signature: sign('sha256', Buffer.from(canonicalJson(payload)), privateKey).toString('base64'),
  };
}

export function verifyDeviceApproval(approval, { now, nonces }) {
  const payload = approval?.payload;
  if (!payload || payload.domain !== APPROVAL_DOMAIN || typeof payload.nonce !== 'string' || payload.nonce.length < 16) {
    fail('APPROVAL', 'DeviceApproval payload is not the R5.3 test task');
  }
  if (!Number.isSafeInteger(payload.expiresAt) || payload.expiresAt <= now) fail('APPROVAL_EXPIRED', 'DeviceApproval has expired');
  const publicKey = createPublicKey({ key: fromB64(approval.publicKey, 'publicKey'), format: 'der', type: 'spki' });
  if (publicKey.asymmetricKeyType !== 'ec' || publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    fail('APPROVAL', 'DeviceApproval key must be P-256');
  }
  const signature = Buffer.from(String(approval.signature ?? ''), 'base64');
  if (!signatureOk(Buffer.from(canonicalJson(payload)), publicKey, signature)) fail('APPROVAL', 'DeviceApproval signature was rejected');
  if (nonces.has(payload.nonce)) fail('APPROVAL_REPLAY', 'DeviceApproval nonce was already used');
  nonces.add(payload.nonce);
  return payload;
}

/** Authorized recovery of one self-built test key. Real wallet A is never looked up. */
export function runAuthorizedRecovery({ record, password, approval, now, nonces }) {
  verifyDeviceApproval(approval, { now, nonces });
  const pkcs8 = decryptTestWallet(record, password);
  try {
    const testIdentityVerified = publicIdentityOf(pkcs8) === record.publicIdentity;
    if (!testIdentityVerified) fail('IDENTITY_MISMATCH', 'recovered test key does not match the test wallet identity');
    const tron = tronIdentityOf(pkcs8);
    if (tron.hex41 !== record.tronHex41 || tron.base58 !== record.tronAddress) {
      fail('ADDRESS_MISMATCH', 'recovered test key does not derive the test wallet TRON address');
    }
    const signed = signIndependentDigest(pkcs8);
    const signature = signTestTransaction(pkcs8);
    const signatureVerified = verifyTestSignature(pkcs8, signature) && signed.base58 === tron.base58 && signed.hex41 === tron.hex41;
    return {
      mode: 'R53_SELF_BUILT_TEST_WALLET',
      decrypted: true,
      testIdentityVerified,
      testAddress: tron.base58,
      testAddressHex41: tron.hex41,
      testAddressVerified: true,
      signatureVerified,
      signatureAddress: signed.base58,
      ownerKeyVaultCompatible: true,
      independentSignerVerified: signatureVerified,
      addressEvidence: {
        scope: 'SELF_BUILT_TEST_WALLET',
        verified: true,
        base58: tron.base58,
        hex41: tron.hex41,
        realWalletA: false,
      },
      addressVerified: false,
      realWalletRecovered: false,
      nileBroadcast: false,
      externalWalletRead: false,
      note: 'testAddressVerified covers only this self-built key. addressVerified false means real wallet A was not checked.',
    };
  } finally { pkcs8.fill(0); }
}
