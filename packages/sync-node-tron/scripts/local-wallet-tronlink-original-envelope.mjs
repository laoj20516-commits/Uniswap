// Parse and decrypt the ORIGINAL TronLink 4.11.2 envelope. No extension messaging, RP spoofing or raw-handle HTTP API.
import { createHash, createPublicKey, createCipheriv, randomBytes, pbkdf2Sync } from 'node:crypto';
import { createRequire } from 'node:module';
import { LocalWalletSetupError, base58FromHex41 } from './local-wallet-keyfile.mjs';
import { TRONLINK_EXTENSION_ID, parseKeyringValue, decryptKeyringWithMasterKey, ownerKeyFromKeyring,
  tronlinkStorageDir, assertChromeClosed, snapshotStorageDir, removeSnapshotDir } from './local-wallet-tronlink-source.mjs';
const require = createRequire(import.meta.url);
const { ClassicLevel } = require('classic-level');
export const ORIGINAL_TRONLINK_VERSION = '4.11.2';
export const ORIGINAL_TRONLINK_ENCODING = 'tronlink-4.11.2-hex-userHandle-plus-hex-salt-utf8-sha256';
export const ORIGINAL_TRONLINK_STORAGE_KEYS = Object.freeze([
  'keyring', 'passkey_vault', 'passkey_tronlink_salt', 'passkey_credential_id', 'passkey_credential_public_key',
]);
const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };
function hexValue(value, label, bytes = null) {
  if (typeof value !== 'string' || value.length > 8192) fail('ORIGINAL_FORMAT', `${label} 格式不受支持`);
  // Chrome storage adapter JSON-serializes strings; explicit exports may already have unwrapped them.
  if (value.startsWith('"')) { try { value = JSON.parse(value); } catch { fail('ORIGINAL_FORMAT', `${label} 格式不受支持`); } }
  if (typeof value !== 'string' || !/^(?:[0-9a-fA-F]{2})+$/.test(value) || bytes != null && value.length !== bytes*2) {
    fail('ORIGINAL_FORMAT', `${label} 必须为指定长度的十六进制字符串`);
  }
  return value; // Do NOT normalize case: the original hashes e + n as UTF-8 strings.
}
export function deriveOriginalTronlinkWrappingKey(userHandleHex, saltHex) {
  const h = hexValue(userHandleHex, 'userHandle', 32);
  const s = hexValue(saltHex, 'passkey_tronlink_salt', 32);
  return Buffer.from(createHash('sha256').update(h+s, 'utf8').digest('hex'), 'ascii');
}
/** Format interoperability helper only; it does not write into Chrome or replace any original envelope. */
export function wrapOriginalTronlinkMasterKey(k, userHandleHex, saltHex) {
  if (!Buffer.isBuffer(k) || k.length !== 64 || !/^[0-9a-f]{64}$/.test(k.toString('utf8'))) fail('ORIGINAL_MASTER_KEY', '主密钥格式不正确');
  const w = deriveOriginalTronlinkWrappingKey(userHandleHex, saltHex);
  const salt = randomBytes(32), iv = randomBytes(16); let aes, plain;
  try {
    aes = pbkdf2Sync(w, salt, 10000, 32, 'sha256');
    plain = Buffer.from(JSON.stringify(k.toString('utf8')), 'utf8');
    const cipher = createCipheriv('aes-256-gcm', aes, iv);
    const data = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    return JSON.stringify({ data: data.toString('base64'), iv: iv.toString('base64'), salt: salt.toString('base64') });
  } finally { w.fill(0); aes?.fill(0); plain?.fill(0); }
}

export function parseOriginalTronlinkEnvelope(values) {
  if (!values || Object.getPrototypeOf(values) !== Object.prototype || Object.keys(values).sort().join(',') !== [...ORIGINAL_TRONLINK_STORAGE_KEYS].sort().join(',')) {
    fail('ORIGINAL_FORMAT', '原版封装必须恰好包含五个受支持的存储字段');
  }
  const saltHex = hexValue(values.passkey_tronlink_salt, 'passkey_tronlink_salt', 32);
  const credentialIdHex = hexValue(values.passkey_credential_id, 'passkey_credential_id');
  const publicKeyHex = hexValue(values.passkey_credential_public_key, 'passkey_credential_public_key');
  const keyring = parseKeyringValue(values.keyring), passkeyVault = parseKeyringValue(values.passkey_vault);
  try {
    const key = createPublicKey({ key: Buffer.from(publicKeyHex, 'hex'), format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') fail('ORIGINAL_PUBLIC_KEY', '原版凭据公钥不是受支持的 P-256 SPKI');
  } catch { fail('ORIGINAL_PUBLIC_KEY', '原版凭据公钥不是受支持的 P-256 SPKI'); }
  return { extensionVersion: ORIGINAL_TRONLINK_VERSION, encoding: ORIGINAL_TRONLINK_ENCODING,
    rpID: TRONLINK_EXTENSION_ID, origin: `chrome-extension://${TRONLINK_EXTENSION_ID}`,
    saltHex, credentialIdHex, publicKeyHex, keyring, passkeyVault };
}
/** Internal crypto adapter. handle comes from an already-authorized original ceremony, not a web request. */
export function unwrapOriginalTronlinkMasterKey(envelope, userHandleHex) {
  if (envelope?.encoding !== ORIGINAL_TRONLINK_ENCODING) fail('ORIGINAL_FORMAT', '不是受支持的原版封装');
  const w = deriveOriginalTronlinkWrappingKey(userHandleHex, envelope.saltHex); let plain;
  try {
    plain = decryptKeyringWithMasterKey(envelope.passkeyVault, w);
    let value; try { value = JSON.parse(plain.toString('utf8')); } catch { fail('ORIGINAL_VAULT', '原版 passkey_vault 内容不受支持'); }
    if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) fail('ORIGINAL_VAULT', '原版 passkey_vault 内容不受支持');
    return Buffer.from(value, 'ascii');
  } finally { w.fill(0); plain?.fill(0); }
}
export function unlockOriginalTronlinkOwner(envelope, userHandleHex, { ownerHex41 }) {
  const k = unwrapOriginalTronlinkMasterKey(envelope, userHandleHex); let plain;
  try {
    plain = decryptKeyringWithMasterKey(envelope.keyring, k);
    return { privateKeyHex: ownerKeyFromKeyring(plain, { ownerHex41 }), owner: { hex41: ownerHex41, base58: base58FromHex41(ownerHex41) } };
  } finally { k.fill(0); plain?.fill(0); }
}
/** Explicit local import only. Reads an allowlist from a consistent, ACL-protected copy; no real source writes. */
export async function loadOriginalTronlinkEnvelope({ userDataDir, profile, acl, countChrome, tmpParent }) {
  const dir = tronlinkStorageDir({ userDataDir, profile }); assertChromeClosed({ countChrome });
  const snap = snapshotStorageDir({ dir, acl, ...(tmpParent ? { tmpParent } : {}) });
  let db;
  try {
    assertChromeClosed({ countChrome });
    db = new ClassicLevel(snap.tmpDir, { createIfMissing: false, keyEncoding: 'utf8', valueEncoding: 'utf8' });
    await db.open();
    const values = {};
    for (const key of ORIGINAL_TRONLINK_STORAGE_KEYS) {
      const value = await db.get(key);
      if (typeof value !== 'string' || Buffer.byteLength(value) > 256*1024) fail('ORIGINAL_STORAGE', '原版封装字段不存在或过大');
      values[key] = value;
    }
    return parseOriginalTronlinkEnvelope(values);
  } catch (e) {
    if (e instanceof LocalWalletSetupError) throw e;
    fail('ORIGINAL_STORAGE', '无法读取完整的原版封装；未使用原始扫描或旧值回退');
  } finally {
    try { await db?.close(); } finally { removeSnapshotDir(snap.tmpDir); }
  }
}
/** This installed official version exposes no supported credential-export/bridge action to a DApp. */
export function originalCredentialReuseCapability() {
  return { status: 'BLOCKED', scope: 'WEB_EXTENSION_API', code: 'OFFICIAL_BRIDGE_UNAVAILABLE', extensionVersion: ORIGINAL_TRONLINK_VERSION,
    rpID: TRONLINK_EXTENSION_ID, origin: `chrome-extension://${TRONLINK_EXTENSION_ID}`,
    reason: '原凭据需在 TronLink 自身来源中认证；当前官方扩展未向 SyncNode 暴露授权桥接接口',
    newCredentialIsReuse: false };
}
