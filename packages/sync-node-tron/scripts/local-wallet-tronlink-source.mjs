// Read a TronLink wallet's current `keyring` ciphertext from one Chrome profile and unlock A with the wallet password.
// Strict by design: Chrome must be closed; the storage directory is copied whole into an ACL-restricted temp directory
// and the copy is checked against the source (before and after) before LevelDB opens it; only the `keyring` key is
// read. Any copy, LevelDB or format failure stops here — there is no raw-byte scan, no "last blob found" guess and no
// fallback to an older ciphertext. The password comes from the caller (the local verify page), never from .env.
//
// Format TRONLINK_KEYRING_V1 (browser-passworder compatible, as used by TronLink):
//   K = hex(SHA-256(UTF8(password) || "<trlk>"))      AES key = PBKDF2-SHA256(UTF8(K), salt, 10000, 32 bytes)
//   plaintext = AES-256-GCM(key, iv).decrypt(data)    data = ciphertext || 16-byte tag; iv 16 bytes; salt 32 bytes
// Any other field (keyMetadata, version, algorithm) is an unsupported format, not a reason to try other parameters.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { LocalWalletSetupError, SECP256K1_N, base58FromHex41, deriveOwnerHex41 } from './local-wallet-keyfile.mjs';

const require = createRequire(import.meta.url);
const { ClassicLevel } = require('classic-level');

export const TRONLINK_EXTENSION_ID = 'ibnejdfjmmkpcnlpebklmnkoeoihofec';
export const TRONLINK_KEYRING_FORMAT = 'TRONLINK_KEYRING_V1';
export const TRONLINK_SOURCE_TYPE = 'TRONLINK_KEYRING';
export const TRONLINK_KDF_ITERATIONS = 10_000;
export const TRONLINK_UNLOCK_FAILED_MESSAGE = '无法解锁钱包，请检查密码或重新导入钱包数据';
export const TRONLINK_LIMITS = Object.freeze({
  files: 256,
  fileBytes: 32 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
  keyringValueBytes: 256 * 1024,
  ciphertextBytes: 128 * 1024,
  passwordBytes: 1024,
});
const K_SUFFIX = '<trlk>';
const IV_BYTES = 16;
const SALT_BYTES = 32;
const TAG_BYTES = 16;
const PROFILE_RE = /^(Default|Profile [1-9][0-9]{0,3})$/;
const KEYRING_KEY = 'keyring';

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };
const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex');

// ---------------------------------------------------------------- locating the storage

export function defaultChromeUserDataDir(env = process.env) {
  if (!env.LOCALAPPDATA) fail('CHROME_DIR', '找不到 LOCALAPPDATA；无法定位 Chrome 用户数据目录');
  return path.join(env.LOCALAPPDATA, 'Google', 'Chrome', 'User Data');
}

/**
 * `<User Data>\<profile>\Local Extension Settings\<TronLink id>`: every level from User Data down is a real directory
 * (no symlink or junction; Node reports both as symbolic links).
 */
export function tronlinkStorageDir({ userDataDir, profile }) {
  if (!PROFILE_RE.test(String(profile ?? ''))) fail('PROFILE_NAME', 'Chrome 配置名须为 Default 或 “Profile <数字>”');
  let dir = path.resolve(userDataDir);
  for (const part of [null, profile, 'Local Extension Settings', TRONLINK_EXTENSION_ID]) {
    if (part) dir = path.join(dir, part);
    let st;
    try {
      st = fs.lstatSync(dir);
    } catch {
      fail('STORAGE_MISSING', `${profile} 中没有 TronLink 存储目录`);
    }
    if (st.isSymbolicLink()) fail('STORAGE_REPARSE', 'TronLink 存储路径含有链接或重解析点；不读取');
    if (!st.isDirectory()) fail('STORAGE_NOT_DIR', 'TronLink 存储路径不是普通目录');
  }
  return dir;
}

// ---------------------------------------------------------------- Chrome must be closed

/** Number of running chrome.exe processes (Windows tasklist). A failed check is an error, never "zero". */
export function countChromeProcesses({ run = null } = {}) {
  let out;
  try {
    out = run
      ? run()
      : execFileSync('tasklist', ['/FI', 'IMAGENAME eq chrome.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    fail('PROCESS_CHECK_FAILED', '无法检查 Chrome 是否仍在运行；未读取钱包');
  }
  return String(out).split(/\r?\n/).filter((line) => /^"chrome\.exe",/i.test(line.trim())).length;
}

export function assertChromeClosed({ countChrome }) {
  const n = countChrome();
  if (!Number.isInteger(n) || n < 0) fail('PROCESS_CHECK_FAILED', '无法检查 Chrome 是否仍在运行；未读取钱包');
  if (n > 0) {
    fail('CHROME_RUNNING', `检测到 ${n} 个 Chrome 进程仍在运行。请关闭全部 Chrome 窗口（包括后台运行的 Chrome）后重试；不会强行读取正在使用的数据库`);
  }
}

// ---------------------------------------------------------------- consistent copy

function hashFile(file) {
  const buf = fs.readFileSync(file);
  return { size: buf.length, sha256: sha256Hex(buf) };
}

function listStorageFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  if (!entries.length) fail('STORAGE_EMPTY', 'TronLink 存储目录为空');
  if (entries.length > TRONLINK_LIMITS.files) fail('STORAGE_TOO_LARGE', 'TronLink 存储目录文件过多');
  for (const e of entries) {
    if (!e.isFile()) fail('STORAGE_UNEXPECTED_ENTRY', 'TronLink 存储目录含有子目录、链接或其它非普通文件；不读取');
  }
  const names = entries.map((e) => e.name).sort();
  if (!names.includes('CURRENT')) fail('STORAGE_NOT_LEVELDB', 'TronLink 存储目录不是完整的 LevelDB 数据库（缺少 CURRENT）');
  return names;
}

function hashAll(dir, names) {
  let total = 0;
  return names.map((name) => {
    const st = fs.lstatSync(path.join(dir, name));
    if (!st.isFile()) fail('STORAGE_UNEXPECTED_ENTRY', 'TronLink 存储目录含有非普通文件；不读取');
    if (st.size > TRONLINK_LIMITS.fileBytes) fail('STORAGE_TOO_LARGE', 'TronLink 存储中有文件超出大小上限');
    total += st.size;
    if (total > TRONLINK_LIMITS.totalBytes) fail('STORAGE_TOO_LARGE', 'TronLink 存储总大小超出上限');
    return { name, ...hashFile(path.join(dir, name)) };
  });
}

const sameFiles = (a, b) => a.length === b.length && a.every((f, i) => f.name === b[i].name && f.size === b[i].size && f.sha256 === b[i].sha256);

export function removeSnapshotDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  if (fs.existsSync(dir)) fail('TEMP_CLEANUP_FAILED', `临时副本目录未能删除：${dir}`);
}

/**
 * Copy every file of the storage directory into a new ACL-restricted temp directory. The source is hashed before and
 * after the copy and the copies are hashed too; any difference (Chrome still writing) or any copy error stops here.
 */
export function snapshotStorageDir({ dir, acl, tmpParent = os.tmpdir(), copyFile = fs.copyFileSync }) {
  const names = listStorageFiles(dir);
  const before = hashAll(dir, names);
  const tmpDir = fs.mkdtempSync(path.join(tmpParent, 'lw-tronlink-'));
  try {
    acl.restrict(tmpDir);
    for (const name of names) {
      const target = path.join(tmpDir, name);
      try {
        copyFile(path.join(dir, name), target);
      } catch (e) {
        fail('COPY_FAILED', `复制 ${name} 失败（${e?.code ?? 'ERROR'}）；未读取钱包。请确认 Chrome 已完全关闭`);
      }
      acl.restrict(target);
    }
    const after = hashAll(dir, listStorageFiles(dir));
    if (!sameFiles(before, after)) fail('STORAGE_CHANGING', '复制期间 TronLink 数据库发生变化；请确认 Chrome 已完全关闭后重试');
    const copies = hashAll(tmpDir, names);
    if (!sameFiles(before, copies)) fail('COPY_MISMATCH', '数据库副本与原文件不一致；未读取钱包');
    return { tmpDir, files: before };
  } catch (e) {
    removeSnapshotDir(tmpDir);
    throw e;
  }
}

// ---------------------------------------------------------------- keyring value

/** The `keyring` value from a LevelDB copy (never the live database). */
export async function readKeyringValue(dbDir) {
  const db = new ClassicLevel(dbDir, { createIfMissing: false, keyEncoding: 'utf8', valueEncoding: 'utf8' });
  try {
    await db.open();
  } catch (e) {
    fail('LEVELDB_OPEN_FAILED', `无法用 LevelDB 打开数据库副本（${e?.code ?? 'ERROR'}）；不改用其它读取方式`);
  }
  try {
    let value;
    try {
      value = await db.get(KEYRING_KEY);
    } catch (e) {
      if (e?.code !== 'LEVEL_NOT_FOUND') fail('LEVELDB_READ_FAILED', `读取 keyring 失败（${e?.code ?? 'ERROR'}）`);
      value = undefined;
    }
    if (value == null) fail('KEYRING_MISSING', '该 TronLink 存储中没有 keyring（钱包未创建或已重置）');
    if (Buffer.byteLength(value, 'utf8') > TRONLINK_LIMITS.keyringValueBytes) fail('KEYRING_TOO_LARGE', 'keyring 超出大小上限');
    return value;
  } finally {
    await db.close().catch(() => {});
  }
}

function canonicalBase64(text, field) {
  if (typeof text !== 'string' || !text || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    fail('UNSUPPORTED_FORMAT', `不支持的钱包格式（${field} 不是规范 Base64）`);
  }
  const buf = Buffer.from(text, 'base64');
  if (buf.toString('base64') !== text) fail('UNSUPPORTED_FORMAT', `不支持的钱包格式（${field} 不是规范 Base64）`);
  return buf;
}

/**
 * Parse the stored value: a browser-passworder object {data, iv, salt}, either stored as an object or as one JSON
 * string around it. Exactly those three fields; anything else is an unsupported format (no regex extraction).
 */
export function parseKeyringValue(text) {
  if (typeof text !== 'string') fail('UNSUPPORTED_FORMAT', '不支持的钱包格式');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（keyring 不是 JSON）');
  }
  let encoding = 'object';
  if (typeof value === 'string') {
    encoding = 'json-string';
    try {
      value = JSON.parse(value);
    } catch {
      fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（keyring 不是 JSON）');
    }
  }
  if (!isPlainObject(value)) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（keyring 不是对象）');
  const fields = Object.keys(value).sort();
  if (fields.join(',') !== 'data,iv,salt') {
    fail('UNSUPPORTED_FORMAT', `不支持的钱包格式（字段：${fields.slice(0, 8).map((f) => f.slice(0, 24)).join(', ')}）`);
  }
  const data = canonicalBase64(value.data, 'data');
  const iv = canonicalBase64(value.iv, 'iv');
  const salt = canonicalBase64(value.salt, 'salt');
  if (iv.length !== IV_BYTES) fail('UNSUPPORTED_FORMAT', `不支持的钱包格式（iv 为 ${iv.length} 字节，需要 ${IV_BYTES}）`);
  if (salt.length !== SALT_BYTES) fail('UNSUPPORTED_FORMAT', `不支持的钱包格式（salt 为 ${salt.length} 字节，需要 ${SALT_BYTES}）`);
  if (data.length <= TAG_BYTES) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（密文过短）');
  if (data.length > TRONLINK_LIMITS.ciphertextBytes) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（密文超出大小上限）');
  return {
    format: TRONLINK_KEYRING_FORMAT,
    encoding,
    data,
    iv,
    salt,
    ciphertextSha256: sha256Hex(JSON.stringify({ data: value.data, iv: value.iv, salt: value.salt })),
  };
}

// ---------------------------------------------------------------- decryption and A

const HEX = Buffer.from('0123456789abcdef', 'latin1');
function hexBytes(buf) {
  const out = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i += 1) {
    out[2 * i] = HEX[buf[i] >> 4];
    out[2 * i + 1] = HEX[buf[i] & 15];
  }
  return out;
}

/**
 * Decrypt the keyring with the wallet password (bytes). Returns the plaintext bytes; the caller wipes them. A failed
 * GCM tag (wrong password or damaged ciphertext) throws DECRYPT_FAILED and no plaintext is returned.
 */
export function deriveTronlinkMasterKey(passwordBytes) {
  if (!Buffer.isBuffer(passwordBytes) || !passwordBytes.length || passwordBytes.length > TRONLINK_LIMITS.passwordBytes) {
    fail('PASSWORD_FORMAT', '密码长度不正确');
  }
  const digest = createHash('sha256').update(passwordBytes).update(K_SUFFIX, 'utf8').digest();
  try { return hexBytes(digest); } finally { digest.fill(0); }
}

/** K is 64 lower-case hex characters encoded as UTF-8, not 32 raw digest bytes. Caller owns K. */
export function decryptKeyringWithMasterKey(blob, k) {
  if (!Buffer.isBuffer(k) || k.length !== 64 || !/^[0-9a-f]{64}$/.test(k.toString('ascii'))) {
    fail('MASTER_KEY_FORMAT', '主密钥格式不正确');
  }
  if (blob?.format !== TRONLINK_KEYRING_FORMAT) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式');
  let key = null;
  try {
    key = pbkdf2Sync(k, blob.salt, TRONLINK_KDF_ITERATIONS, 32, 'sha256');
    const decipher = createDecipheriv('aes-256-gcm', key, blob.iv);
    decipher.setAuthTag(blob.data.subarray(blob.data.length - TAG_BYTES));
    const head = decipher.update(blob.data.subarray(0, blob.data.length - TAG_BYTES));
    let tail;
    try { tail = decipher.final(); }
    catch { head.fill(0); fail('DECRYPT_FAILED', TRONLINK_UNLOCK_FAILED_MESSAGE); }
    const plain = Buffer.concat([head, tail]);
    head.fill(0); tail.fill(0);
    return plain;
  } finally { key?.fill(0); }
}

export function decryptKeyring(blob, passwordBytes) {
  const k = deriveTronlinkMasterKey(passwordBytes);
  try { return decryptKeyringWithMasterKey(blob, k); }
  finally { k.fill(0); }
}

/**
 * A's private key from the decrypted keyring: { <walletId>: { addressDetails: { <base58>: { privateKey } } } }.
 * Exactly A's base58 entry; duplicates must carry the same key; the key must be 64 hex in range and derive A.
 */
export function ownerKeyFromKeyring(plain, { ownerHex41 }) {
  let tree;
  try {
    tree = JSON.parse(plain.toString('utf8'));
  } catch {
    fail('KEYRING_STRUCTURE', '钱包解密后的结构不受支持');
  }
  if (!isPlainObject(tree)) fail('KEYRING_STRUCTURE', '钱包解密后的结构不受支持');
  const ownerBase58 = base58FromHex41(ownerHex41);
  const found = [];
  for (const wallet of Object.values(tree)) {
    if (!isPlainObject(wallet)) fail('KEYRING_STRUCTURE', '钱包解密后的结构不受支持');
    if (!Object.hasOwn(wallet, 'addressDetails')) continue;
    if (!isPlainObject(wallet.addressDetails)) fail('KEYRING_STRUCTURE', '钱包解密后的结构不受支持');
    if (!Object.hasOwn(wallet.addressDetails, ownerBase58)) continue;
    const entry = wallet.addressDetails[ownerBase58];
    if (!isPlainObject(entry) || typeof entry.privateKey !== 'string') fail('KEYRING_STRUCTURE', '目标账户项结构不受支持');
    found.push(entry.privateKey);
  }
  if (!found.length) fail('OWNER_NOT_FOUND', '钱包中没有目标账户 A');
  if (new Set(found).size > 1) fail('OWNER_CONFLICT', '钱包中目标账户 A 出现多次且私钥不一致');
  const hex = found[0];
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) fail('OWNER_KEY_INVALID', '目标账户的私钥格式不正确');
  const k = BigInt(`0x${hex}`);
  if (k === 0n || k >= SECP256K1_N) fail('OWNER_KEY_INVALID', '目标账户的私钥不在 secp256k1 有效范围内');
  const privateKeyHex = hex.toLowerCase();
  if (deriveOwnerHex41(privateKeyHex) !== ownerHex41) fail('OWNER_KEY_MISMATCH', '目标账户项中的私钥推导出的地址不是 A');
  return privateKeyHex;
}

/** Decrypt and extract A's key (for a signer). The plaintext keyring is wiped before returning. */
export function unlockOwnerKey(blob, passwordBytes, { ownerHex41 }) {
  const plain = decryptKeyring(blob, passwordBytes);
  try {
    return { privateKeyHex: ownerKeyFromKeyring(plain, { ownerHex41 }), owner: { hex41: ownerHex41, base58: base58FromHex41(ownerHex41) } };
  } finally {
    plain.fill(0);
  }
}

/** Verification only: password decrypts, A is present and its key derives A. Nothing secret is returned. */
export function verifyTronlinkUnlock(blob, passwordBytes, { ownerHex41 }) {
  const { owner } = unlockOwnerKey(blob, passwordBytes, { ownerHex41 });
  return { passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: owner.base58 };
}

// ---------------------------------------------------------------- one call: closed Chrome → copy → keyring

/**
 * Chrome closed → storage dir checked → consistent copy in a restricted temp dir → LevelDB `keyring` → strict parse →
 * temp copy removed (also on failure). Returns ciphertext and public metadata only.
 */
export async function loadTronlinkKeyringSnapshot({ userDataDir, profile, acl, countChrome, tmpParent = os.tmpdir(), copyFile = fs.copyFileSync }) {
  const dir = tronlinkStorageDir({ userDataDir, profile });
  assertChromeClosed({ countChrome });
  const snap = snapshotStorageDir({ dir, acl, tmpParent, copyFile });
  try {
    assertChromeClosed({ countChrome });
    const blob = parseKeyringValue(await readKeyringValue(snap.tmpDir));
    return {
      ...blob,
      source: { type: TRONLINK_SOURCE_TYPE, profile, extensionId: TRONLINK_EXTENSION_ID, filesCopied: snap.files.length },
    };
  } finally {
    removeSnapshotDir(snap.tmpDir);
  }
}
