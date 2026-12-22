// Persist a verified TronLink keyring ciphertext as the exclusive TRONLINK key source (step 6).
// Saves: format version, source type, trusted A, ciphertext (data/iv/salt), digest, public source metadata, import time.
// Never saves the password, K, or plaintext. No new password-encryption format — the blob stays browser-passworder
// compatible. After commit the service stays locked (no signer). Refuses when ENV/FILE/VAULT (or another TRONLINK
// file) is already configured; a first import never overwrites an existing snapshot. Replacing one (same A only) is
// the separate, explicitly confirmed commitTronlinkReplace (step 9) — never a silent rescan.
import fs from 'node:fs';
import path from 'node:path';
import {
  ENV_OWNER,
  ENV_TRONLINK_KEYRING_FILE,
  LocalWalletConfigError,
  formatEnvPathValue,
  planEnvUpdate,
  readEnvText,
  resolveLocalWalletConfig,
  sha256Hex,
  verifyEnvUpdate,
  writeEnvAtomically,
} from './local-wallet-config.mjs';
import { LocalWalletSetupError, addressBytes, base58FromHex41 } from './local-wallet-keyfile.mjs';
import { writePrivateFileExclusive } from './local-wallet-setup-vault.mjs';
import {
  TRONLINK_KEYRING_FORMAT,
  TRONLINK_LIMITS,
  TRONLINK_SOURCE_TYPE,
  parseKeyringValue,
} from './local-wallet-tronlink-source.mjs';

export const TRONLINK_KEYRING_FILE_NAME = 'local-wallet-tronlink-keyring.json';
export const TRONLINK_SNAPSHOT_KIND = 'sync-node-tron-tronlink-keyring';
export const TRONLINK_SNAPSHOT_VERSION = 1;

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };
const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const samePath = (a, b) => path.resolve(String(a)).replace(/\\/g, '/').toLowerCase() === path.resolve(String(b)).replace(/\\/g, '/').toLowerCase();

/** Canonical Base64 strings for a loaded blob (Buffers from parseKeyringValue / load). */
export function keyringFieldsFromBlob(blob) {
  if (blob?.format !== TRONLINK_KEYRING_FORMAT) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式');
  if (!Buffer.isBuffer(blob.data) || !Buffer.isBuffer(blob.iv) || !Buffer.isBuffer(blob.salt)) {
    fail('UNSUPPORTED_FORMAT', '不支持的钱包格式');
  }
  const data = blob.data.toString('base64');
  const iv = blob.iv.toString('base64');
  const salt = blob.salt.toString('base64');
  if (Buffer.from(data, 'base64').toString('base64') !== data
    || Buffer.from(iv, 'base64').toString('base64') !== iv
    || Buffer.from(salt, 'base64').toString('base64') !== salt) {
    fail('UNSUPPORTED_FORMAT', '不支持的钱包格式');
  }
  return { data, iv, salt, encoding: blob.encoding === 'json-string' ? 'json-string' : 'object' };
}

/**
 * Build the on-disk snapshot object (public fields + ciphertext only). `importedAtMs` is fixed by the caller so tests
 * stay deterministic.
 */
export function buildTronlinkSnapshotRecord({
  blob, ownerHex41, profile, extensionId = null, importedAtMs = Date.now(),
}) {
  const ownerBase58 = base58FromHex41(ownerHex41);
  const fields = keyringFieldsFromBlob(blob);
  const ciphertextSha256 = blob.ciphertextSha256
    ?? sha256Hex(JSON.stringify({ data: fields.data, iv: fields.iv, salt: fields.salt }));
  if (typeof ciphertextSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(ciphertextSha256)) {
    fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（密文摘要无效）');
  }
  if (blob.data.length > TRONLINK_LIMITS.ciphertextBytes) fail('UNSUPPORTED_FORMAT', '不支持的钱包格式（密文超出大小上限）');
  return {
    kind: TRONLINK_SNAPSHOT_KIND,
    version: TRONLINK_SNAPSHOT_VERSION,
    format: TRONLINK_KEYRING_FORMAT,
    sourceType: TRONLINK_SOURCE_TYPE,
    owner: { base58: ownerBase58, hex41: ownerHex41 },
    keyring: {
      encoding: fields.encoding,
      data: fields.data,
      iv: fields.iv,
      salt: fields.salt,
    },
    ciphertextSha256,
    source: {
      profile: String(profile ?? ''),
      extensionId: extensionId ?? blob.source?.extensionId ?? null,
      filesCopied: blob.source?.filesCopied ?? null,
    },
    importedAt: new Date(importedAtMs).toISOString(),
  };
}

/** Strict parse of a saved snapshot → same shape loadTronlinkKeyringSnapshot returns (Buffers + public metadata). */
export function parseTronlinkSnapshotText(text) {
  let record;
  try {
    record = JSON.parse(String(text ?? ''));
  } catch {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照不是有效 JSON');
  }
  if (!isPlainObject(record)) fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照格式无效');
  if (record.kind !== TRONLINK_SNAPSHOT_KIND || record.version !== TRONLINK_SNAPSHOT_VERSION) {
    fail('TRONLINK_SNAPSHOT_UNSUPPORTED', '不支持的 TronLink 密文快照版本');
  }
  if (record.format !== TRONLINK_KEYRING_FORMAT || record.sourceType !== TRONLINK_SOURCE_TYPE) {
    fail('TRONLINK_SNAPSHOT_UNSUPPORTED', '不支持的钱包格式');
  }
  if (!isPlainObject(record.owner) || typeof record.owner.base58 !== 'string' || typeof record.owner.hex41 !== 'string') {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照缺少可信 A');
  }
  let ownerHex41;
  try {
    ownerHex41 = addressBytes(record.owner.base58).toString('hex');
  } catch {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照中的 A 地址无效');
  }
  if (ownerHex41 !== String(record.owner.hex41).toLowerCase() || ownerHex41 !== addressBytes(record.owner.hex41).toString('hex')) {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照中的 A 地址字段不一致');
  }
  if (!isPlainObject(record.keyring)) fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照缺少 keyring');
  const encoding = record.keyring.encoding === 'json-string' ? 'json-string' : record.keyring.encoding === 'object' ? 'object' : null;
  if (!encoding) fail('TRONLINK_SNAPSHOT_UNSUPPORTED', '不支持的钱包格式');
  // Same shapes LevelDB stores: object JSON, or a JSON string wrapping that object JSON.
  const objectJson = JSON.stringify({ data: record.keyring.data, iv: record.keyring.iv, salt: record.keyring.salt });
  const levelText = encoding === 'json-string' ? JSON.stringify(objectJson) : objectJson;
  const blob = parseKeyringValue(levelText);
  if (blob.encoding !== encoding) fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照编码与内容不一致');
  if (typeof record.ciphertextSha256 !== 'string' || record.ciphertextSha256 !== blob.ciphertextSha256) {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照摘要与密文不一致');
  }
  if (!isPlainObject(record.source) || typeof record.source.profile !== 'string' || !record.source.profile) {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照缺少来源信息');
  }
  if (typeof record.importedAt !== 'string' || Number.isNaN(Date.parse(record.importedAt))) {
    fail('TRONLINK_SNAPSHOT_INVALID', 'TronLink 密文快照缺少导入时间');
  }
  return {
    ...blob,
    owner: { base58: record.owner.base58, hex41: ownerHex41 },
    source: {
      type: TRONLINK_SOURCE_TYPE,
      profile: record.source.profile,
      extensionId: record.source.extensionId ?? null,
      filesCopied: record.source.filesCopied ?? null,
    },
    importedAt: record.importedAt,
    record,
  };
}

export function tronlinkKeyringPath(keyDir) {
  return path.join(path.resolve(keyDir), TRONLINK_KEYRING_FILE_NAME);
}

/**
 * Startup / `check` view of a TRONLINK key source: snapshot readable and owner matches trusted config.
 * Never decrypts. Always reports unlocked:false / signerAvailable:false (password unlock is a later step).
 */
export function inspectTronlinkAtStartup({ keyringFile, ownerHex41 }) {
  const problems = [];
  const problem = (code, message) => { problems.push({ code, message }); return null; };
  if (!keyringFile) return { snapshotReadable: false, bindingTrusted: false, unlocked: false, signerAvailable: false, problems: [{ code: 'TRONLINK_CONFIG_INCOMPLETE', message: 'TronLink 密文路径未配置' }] };
  if (!ownerHex41) return { snapshotReadable: false, bindingTrusted: false, unlocked: false, signerAvailable: false, problems: [{ code: 'TRONLINK_OWNER_UNKNOWN', message: '未配置有效的 A，无法核对密文快照' }] };
  let text;
  try {
    text = fs.readFileSync(keyringFile, 'utf8');
  } catch (e) {
    return {
      snapshotReadable: false, bindingTrusted: false, unlocked: false, signerAvailable: false,
      problems: [{ code: e?.code === 'ENOENT' ? 'TRONLINK_FILE_MISSING' : 'TRONLINK_FILE_UNREADABLE', message: e?.code === 'ENOENT' ? 'TronLink 密文快照不存在' : `TronLink 密文快照无法读取（${e?.code ?? 'error'}）` }],
    };
  }
  let snap;
  try {
    snap = parseTronlinkSnapshotText(text);
  } catch (e) {
    return {
      snapshotReadable: false, bindingTrusted: false, unlocked: false, signerAvailable: false,
      problems: [{ code: e?.code ?? 'TRONLINK_SNAPSHOT_INVALID', message: e?.message ?? 'TronLink 密文快照无效' }],
    };
  }
  if (snap.owner.hex41 !== ownerHex41) problem('TRONLINK_OWNER_MISMATCH', '密文快照中的 A 与配置不一致');
  return {
    snapshotReadable: true,
    bindingTrusted: problems.length === 0,
    unlocked: false,
    signerAvailable: false,
    ciphertextSha256: snap.ciphertextSha256,
    profile: snap.source.profile,
    problems,
  };
}

/**
 * Gate before writing: no other key source; no conflicting OWNER; optional existing identical snapshot is OK to resume.
 */
export function assessTronlinkImportGate({ envText, keyDir, ownerHex41 }) {
  const cfg = resolveLocalWalletConfig(String(envText ?? ''));
  const other = cfg.definedKeySources.filter((s) => s !== 'TRONLINK');
  if (other.length) {
    return {
      ok: false,
      code: 'KEY_SOURCE_PRESENT',
      message: `已配置其他密钥来源（${other.join('、')}）；不会导入 TronLink 密文。密钥来源互斥，需人工处理`,
    };
  }
  if (cfg.problems.some((p) => p.code === 'KEY_SOURCE_CONFLICT')) {
    return { ok: false, code: 'KEY_SOURCE_CONFLICT', message: '密钥来源配置冲突；不会导入' };
  }
  const ownerBase58 = base58FromHex41(ownerHex41);
  if (cfg.owner && addressBytes(cfg.owner).toString('hex') !== ownerHex41) {
    return {
      ok: false,
      code: 'OWNER_CONFIG_MISMATCH',
      message: `.env 中的 ${ENV_OWNER} 与要导入的 A 不一致；不会覆盖`,
    };
  }
  const file = tronlinkKeyringPath(keyDir);
  if (fs.existsSync(file)) {
    try {
      const existing = parseTronlinkSnapshotText(fs.readFileSync(file, 'utf8'));
      if (existing.owner.hex41 !== ownerHex41) {
        return { ok: false, code: 'TRONLINK_FILE_EXISTS', message: '密钥目录中已有另一账户的 TronLink 密文快照；不会覆盖' };
      }
    } catch (e) {
      return {
        ok: false,
        code: e?.code ?? 'TRONLINK_FILE_EXISTS',
        message: `密钥目录中已有无法识别的 TronLink 密文快照；不会覆盖（${e?.message ?? e}）`,
      };
    }
  }
  if (cfg.keySource === 'TRONLINK' && cfg.tronlinkKeyringFile && !samePath(cfg.tronlinkKeyringFile, file)) {
    return {
      ok: false,
      code: 'TRONLINK_CONFIGURED',
      message: `.env 已指向其他 TronLink 密文文件；不会覆盖，需人工处理`,
    };
  }
  return { ok: true, ownerBase58, file, cfg };
}

/**
 * After password verification succeeded: write the snapshot (exclusive) and set OWNER + TRONLINK path in .env.
 * Returns { owner, keyringFile, locked: true }. Does not create a signer.
 */
export function commitTronlinkImport({
  blob, ownerHex41, profile, envFile, keyDir, acl, repoRoot = null, importedAtMs = Date.now(),
}) {
  const gate = assessTronlinkImportGate({
    envText: fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '',
    keyDir,
    ownerHex41,
  });
  if (!gate.ok) fail(gate.code, gate.message);

  const record = buildTronlinkSnapshotRecord({
    blob, ownerHex41, profile, extensionId: blob.source?.extensionId ?? null, importedAtMs,
  });
  // Re-parse to lock the on-disk shape before writing.
  const text = `${JSON.stringify(record, null, 2)}\n`;
  parseTronlinkSnapshotText(text);

  writePrivateFileExclusive({ dir: keyDir, fileName: TRONLINK_KEYRING_FILE_NAME, text, acl, repoRoot });
  const keyringFile = gate.file;

  const set = {
    [ENV_OWNER]: record.owner.base58,
    [ENV_TRONLINK_KEYRING_FILE]: formatEnvPathValue(keyringFile),
  };
  const envBytes = fs.existsSync(envFile) ? fs.readFileSync(envFile) : Buffer.alloc(0);
  const envText = envBytes.toString('utf8');
  const planned = planEnvUpdate(envText, { set });
  if (planned.changed) {
    fs.mkdirSync(path.dirname(envFile), { recursive: true });
    writeEnvAtomically({
      file: envFile,
      expectedSha256: sha256Hex(envBytes),
      nextText: planned.text,
      restrict: (p) => acl.restrict(p),
      verify: (written) => {
        verifyEnvUpdate(envText, written, set, readEnvText);
        const cfg = resolveLocalWalletConfig(written);
        if (!cfg.complete || cfg.keySource !== 'TRONLINK' || !samePath(cfg.tronlinkKeyringFile, keyringFile) || cfg.owner !== record.owner.base58) {
          throw new LocalWalletConfigError('ENV_VERIFY_FAILED', '新配置重新解析后不是唯一的 TronLink 密文来源');
        }
      },
    });
  }

  return {
    owner: record.owner.base58,
    keyringFile,
    ciphertextSha256: record.ciphertextSha256,
    locked: true,
  };
}

/**
 * Gate for an explicit re-import (e.g. after the TronLink password changed): the instance must already use exactly
 * this TRONLINK snapshot for the same A. Never a first import, never another A, never another key source.
 */
export function assessTronlinkReplaceGate({ envText, keyDir, ownerHex41 }) {
  const cfg = resolveLocalWalletConfig(String(envText ?? ''));
  const other = cfg.definedKeySources.filter((s) => s !== 'TRONLINK');
  if (other.length) {
    return { ok: false, code: 'KEY_SOURCE_PRESENT', message: `已配置其他密钥来源（${other.join('、')}）；不会替换。密钥来源互斥，需人工处理` };
  }
  if (cfg.problems.some((p) => p.code === 'KEY_SOURCE_CONFLICT')) {
    return { ok: false, code: 'KEY_SOURCE_CONFLICT', message: '密钥来源配置冲突；不会替换' };
  }
  if (cfg.keySource !== 'TRONLINK' || !cfg.tronlinkKeyringFile || !cfg.owner) {
    return { ok: false, code: 'TRONLINK_NOT_CONFIGURED', message: '当前实例尚未配置 TronLink 密文来源；首次导入请用 tronlink-import' };
  }
  if (addressBytes(cfg.owner).toString('hex') !== ownerHex41) {
    return { ok: false, code: 'OWNER_CONFIG_MISMATCH', message: `.env 中的 ${ENV_OWNER} 与要重新导入的 A 不一致；重新导入只能替换同一 A 的快照` };
  }
  const file = tronlinkKeyringPath(keyDir);
  if (!samePath(cfg.tronlinkKeyringFile, file)) {
    return { ok: false, code: 'TRONLINK_CONFIGURED', message: '.env 指向的 TronLink 密文不在本实例密钥目录；不会替换，需人工处理' };
  }
  let existing;
  try {
    existing = parseTronlinkSnapshotText(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e?.code === 'ENOENT') return { ok: false, code: 'TRONLINK_FILE_MISSING', message: '现有 TronLink 密文快照不存在；不会替换' };
    return { ok: false, code: e?.code ?? 'TRONLINK_SNAPSHOT_INVALID', message: `现有 TronLink 密文快照无法识别；不会替换（${e?.message ?? e}）` };
  }
  if (existing.owner.hex41 !== ownerHex41) {
    return { ok: false, code: 'TRONLINK_OWNER_MISMATCH', message: '现有密文快照属于另一账户；不会替换' };
  }
  return { ok: true, file, previousCiphertextSha256: existing.ciphertextSha256 };
}

/**
 * After password verification of the NEW keyring succeeded and the user confirmed: replace the snapshot atomically
 * (staged private file → rename over). .env is unchanged (same A, same path). Identical ciphertext → no write.
 * A running service sees the changed bytes, locks, and refuses unlock until restarted.
 */
export function commitTronlinkReplace({
  blob, ownerHex41, profile, envFile, keyDir, acl, repoRoot = null, importedAtMs = Date.now(),
}) {
  const gate = assessTronlinkReplaceGate({
    envText: fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '',
    keyDir,
    ownerHex41,
  });
  if (!gate.ok) fail(gate.code, gate.message);
  const record = buildTronlinkSnapshotRecord({
    blob, ownerHex41, profile, extensionId: blob.source?.extensionId ?? null, importedAtMs,
  });
  const text = `${JSON.stringify(record, null, 2)}\n`;
  parseTronlinkSnapshotText(text);
  const result = {
    owner: record.owner.base58,
    keyringFile: gate.file,
    ciphertextSha256: record.ciphertextSha256,
    previousCiphertextSha256: gate.previousCiphertextSha256,
    locked: true,
  };
  if (record.ciphertextSha256 === gate.previousCiphertextSha256) return { ...result, unchanged: true };

  const staged = writePrivateFileExclusive({
    dir: keyDir,
    fileName: `${TRONLINK_KEYRING_FILE_NAME}.replace-${process.pid}-${Date.now().toString(36)}`,
    text,
    acl,
    repoRoot,
  });
  try {
    fs.renameSync(staged.file, gate.file);
  } catch (e) {
    try { fs.unlinkSync(staged.file); } catch { /* already gone */ }
    fail('WRITE_FAILED', `无法替换 TronLink 密文快照（${e?.code ?? 'error'}）；现有快照未改动`);
  }
  const back = parseTronlinkSnapshotText(fs.readFileSync(gate.file, 'utf8'));
  if (back.ciphertextSha256 !== record.ciphertextSha256 || back.owner.hex41 !== ownerHex41) {
    fail('WRITE_VERIFY_FAILED', '替换后回读的密文快照不一致；请勿启动服务，需人工核对');
  }
  const { problems } = acl.inspect(gate.file);
  if (problems.length) fail('ACL_FAILED', `替换后的密文快照访问权限不符合要求：${problems.join('；')}`);
  return { ...result, unchanged: false };
}
