// Vault setup: gate, staging and the recoverable commit. The setup window (local-wallet-setup-vault-web.mjs) only hands
// in ciphertext and public metadata: the envelope built in the browser, A's address, the user name and the credential
// it verified (id, public key, counter). PRF output, DEK, KEK, recovery key and private key never reach this module.
//
// Commit order (each step re-runnable, so an interrupted setup resumes instead of leaving a half configuration):
//   STAGED         staging file (ciphertext + public metadata) written exclusively in the private key directory
//   USER_RECORDED  first admin user + credential + A binding, init closed — one DB transaction
//   VAULT_WRITTEN  envelope written exclusively to the final vault file
//   DONE           .env gets OWNER + VAULT_FILE + VAULT_ID atomically, startup inspection confirms the binding,
//                  staging file removed
// Until .env names the vault, the service sees no key source; after it does, the service starts locked.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  ENV_OWNER,
  ENV_VAULT_FILE,
  ENV_VAULT_ID,
  VAULT_ID_PATTERN,
  formatEnvPathValue,
  planEnvUpdate,
  readEnvText,
  resolveLocalWalletConfig,
  sha256Hex,
  verifyEnvUpdate,
  writeEnvAtomically,
  LocalWalletConfigError,
} from './local-wallet-config.mjs';
import {
  KEY_FILE_NAME,
  LocalWalletSetupError,
  VAULT_FILE_NAME,
  VAULT_STAGING_FILE_NAME,
  base58FromHex41,
  ensurePrivateDir,
  keyTempPrefix,
} from './local-wallet-keyfile.mjs';
import { readDbSnapshot, readProgress, writeProgress } from './local-wallet-setup.mjs';
import { LOCAL_WALLET_RP_ID, inspectVaultAtStartup } from './local-wallet-vault-startup.mjs';
import { MAX_ENVELOPE_BYTES, isCanonicalEnvelope, isHex41 } from './local-wallet-vault-format.mjs';

export const VAULT_STAGING_KIND = 'sync-node-tron-vault-setup';
export const VAULT_STAGING_VERSION = 1;
export const VAULT_USERNAME_RE = /^[A-Za-z0-9_-]{3,32}$/;
const CREDENTIAL_ID_RE = /^[A-Za-z0-9_-]{16,1023}$/;

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };

export const newVaultId = () => `vault-${randomBytes(8).toString('hex')}`;
export const envelopeFileText = (envelope) => `${JSON.stringify(envelope, null, 2)}\n`;
export const envelopeSha256 = (envelope) => sha256Hex(Buffer.from(envelopeFileText(envelope), 'utf8'));
export const vaultPathsFor = (keyDir) => ({
  vaultFile: path.join(path.resolve(keyDir), VAULT_FILE_NAME),
  stagingFile: path.join(path.resolve(keyDir), VAULT_STAGING_FILE_NAME),
});

const samePath = (a, b) => {
  const x = path.resolve(String(a ?? ''));
  const y = path.resolve(String(b ?? ''));
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
};

/**
 * Problems that make `envelope` unacceptable for this setup: not a canonical v1 envelope (extra fields refused), or
 * bound to anything other than the trusted vaultId / rpId / credential / A. The trusted side never comes from the envelope.
 */
export function envelopeSetupProblems(envelope, { vaultId, rpId, credentialId, ownerHex41 }) {
  if (!isCanonicalEnvelope(envelope)) return ['信封不是规范的 v1 结构（含多余字段、编码不规范或缺少字段）'];
  const problems = [];
  if (envelope.vaultId !== vaultId) problems.push('信封的金库标识与本次设置不一致');
  if (envelope.binding.rpId !== rpId) problems.push('信封绑定的 rpId 与本服务不一致');
  if (envelope.binding.credentialId !== credentialId) problems.push('信封绑定的凭据不是本次注册并验证的凭据');
  const ids = envelope.binding.allowedCredentialIds;
  if (ids.length !== 1 || ids[0] !== credentialId) problems.push('信封的凭据元数据只能列出本次注册的凭据');
  if (envelope.owner.hex41 !== ownerHex41 || envelope.owner.base58 !== base58FromHex41(ownerHex41)) problems.push('信封记录的地址与确认的 A 不一致');
  if (Buffer.byteLength(envelopeFileText(envelope), 'utf8') > MAX_ENVELOPE_BYTES) problems.push(`信封超过 ${MAX_ENVELOPE_BYTES} 字节`);
  return problems;
}

/** Build the staging record (public data + ciphertext only). */
export function buildVaultStaging({ ownerHex41, username, displayName = username, vaultId, rpId = LOCAL_WALLET_RP_ID, keyDir, credential, envelope }) {
  return {
    kind: VAULT_STAGING_KIND,
    version: VAULT_STAGING_VERSION,
    owner: { hex41: ownerHex41, base58: base58FromHex41(ownerHex41) },
    username,
    displayName,
    vaultId,
    rpId,
    vaultFile: vaultPathsFor(keyDir).vaultFile,
    credential: {
      credentialId: credential.credentialId,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: Number(credential.counter ?? 0),
      transports: Array.isArray(credential.transports) ? credential.transports.filter((t) => typeof t === 'string') : [],
      deviceType: typeof credential.deviceType === 'string' ? credential.deviceType : null,
      backedUp: !!credential.backedUp,
    },
    envelope,
    envelopeSha256: envelopeSha256(envelope),
  };
}

/** Validate a staging record against the trusted context; returns it with `credential.publicKeyBytes`. Throws STAGING_INVALID. */
export function validateVaultStaging(record, { keyDir, rpId = LOCAL_WALLET_RP_ID }) {
  const bad = (why) => fail('STAGING_INVALID', `未完成的金库设置记录无效：${why}。不会自动处理，请人工核对密钥目录`);
  if (!record || typeof record !== 'object') bad('不是对象');
  if (record.kind !== VAULT_STAGING_KIND || record.version !== VAULT_STAGING_VERSION) bad('类型或版本不符');
  const ownerHex41 = record.owner?.hex41;
  if (!isHex41(ownerHex41) || ownerHex41 !== String(ownerHex41).toLowerCase() || record.owner.base58 !== base58FromHex41(ownerHex41)) bad('地址无效');
  if (!VAULT_USERNAME_RE.test(String(record.username ?? ''))) bad('用户名无效');
  if (typeof record.displayName !== 'string' || !record.displayName || record.displayName.length > 64) bad('显示名称无效');
  if (!VAULT_ID_PATTERN.test(String(record.vaultId ?? ''))) bad('金库标识无效');
  if (record.rpId !== rpId) bad('rpId 与本服务不一致');
  if (!samePath(record.vaultFile, vaultPathsFor(keyDir).vaultFile)) bad('金库文件位置不在本实例的密钥目录');
  const c = record.credential;
  if (!c || !CREDENTIAL_ID_RE.test(String(c.credentialId ?? ''))) bad('凭据标识无效');
  const publicKeyBytes = typeof c.publicKey === 'string' && /^[A-Za-z0-9_-]+$/.test(c.publicKey) ? Buffer.from(c.publicKey, 'base64url') : Buffer.alloc(0);
  if (!publicKeyBytes.length) bad('凭据公钥无效');
  if (!Number.isInteger(c.counter) || c.counter < 0) bad('凭据计数器无效');
  const problems = envelopeSetupProblems(record.envelope, { vaultId: record.vaultId, rpId, credentialId: c.credentialId, ownerHex41 });
  if (problems.length) bad(problems.join('；'));
  if (record.envelopeSha256 !== envelopeSha256(record.envelope)) bad('信封摘要不一致');
  return { ...record, credential: { ...c, publicKeyBytes } };
}

/**
 * Where a vault setup stands. FRESH: nothing configured, no users, nothing pending. RESUME: a validated staging record
 * exists. ALREADY_CONFIGURED: .env names a complete vault and nothing is pending. BLOCKED: anything else (raw key
 * source configured, a different A, users already registered, leftovers) — never overwritten automatically.
 */
export function assessVaultSetupGate({ envText, keyDir, dbFile, progressFile = null, rpId = LOCAL_WALLET_RP_ID }) {
  const cfg = resolveLocalWalletConfig(envText);
  const { vaultFile, stagingFile } = vaultPathsFor(keyDir);
  const blocked = (code, message) => ({ mode: 'BLOCKED', code, message, cfg });
  const hasStaging = fs.existsSync(stagingFile);

  if (cfg.definedKeySources.includes('ENV') || cfg.definedKeySources.includes('FILE')) {
    return blocked('KEY_SOURCE_PRESENT', '已配置原始私钥来源（.env 私钥或密钥文件）；setup-vault 不会覆盖。改用加密金库须走独立迁移流程');
  }
  if (cfg.problems.some((p) => !['OWNER_MISSING'].includes(p.code))) {
    return blocked('ENV_CONFLICT', `现有配置需要人工处理（不会自动选择或覆盖）：${cfg.problems.map((p) => p.message).join('；')}`);
  }

  let staging = null;
  if (hasStaging) {
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(stagingFile, 'utf8')); } catch { parsed = null; }
    try {
      staging = validateVaultStaging(parsed, { keyDir, rpId });
    } catch (e) {
      return blocked(e.code ?? 'STAGING_INVALID', e.message);
    }
  }

  if (cfg.keySource === 'VAULT') {
    if (!staging) {
      return cfg.complete && samePath(cfg.vaultFile, vaultFile)
        ? { mode: 'ALREADY_CONFIGURED', cfg, message: '加密金库已配置；不会重复设置。请运行：node scripts/local-wallet-admin.mjs check' }
        : blocked('VAULT_CONFIGURED', '已配置加密金库来源但不是本实例密钥目录中的金库；不会覆盖，需人工处理');
    }
    if (!samePath(cfg.vaultFile, staging.vaultFile) || cfg.vaultId !== staging.vaultId) {
      return blocked('VAULT_CONFIGURED', '.env 中的金库配置与未完成的设置记录不一致；不会覆盖，需人工处理');
    }
  }
  if (cfg.owner && staging && cfg.owner !== staging.owner.base58) {
    return blocked('OWNER_CONFIG_MISMATCH', `.env 中的 ${ENV_OWNER} 与未完成的金库设置记录的 A 不一致`);
  }

  const snap = readDbSnapshot(dbFile);
  if (snap.error) return blocked('DB_UNREADABLE', snap.error);
  if (staging) return { mode: 'RESUME', cfg, staging, snap };

  if (fs.existsSync(vaultFile)) return blocked('VAULT_FILE_EXISTS', '密钥目录中已有金库文件但没有设置记录；不会覆盖，需人工处理');
  const progress = readProgress(progressFile);
  if (fs.existsSync(path.join(keyDir, KEY_FILE_NAME)) || progress?.keyFile) {
    return blocked('FILE_SETUP_PENDING', '密钥目录中有原始私钥文件或未完成的 setup；不会再创建加密金库，需人工处理');
  }
  if (snap.users.length || snap.flags.INIT_CLOSED === '1') {
    return blocked('USERS_EXIST', '数据库中已有管理用户；setup-vault 只用于首次设置，不覆盖已有用户关联');
  }
  return { mode: 'FRESH', cfg, snap };
}

/**
 * Write `text` to `dir/fileName` without ever replacing an existing file: restricted temp (wx) → content + fsync →
 * read back → hard link to the final name. An existing final file with identical bytes counts as done (resume).
 */
export function writePrivateFileExclusive({ dir, fileName, text, acl, repoRoot = null }) {
  const safeDir = ensurePrivateDir(dir, { acl, repoRoot });
  const finalPath = path.join(safeDir, fileName);
  if (fs.existsSync(finalPath)) {
    if (fs.readFileSync(finalPath, 'utf8') === text) return { file: finalPath, existed: true };
    fail('FILE_EXISTS', `${fileName} 已存在且内容不同；不会覆盖`);
  }
  const tmp = path.join(safeDir, `${keyTempPrefix(fileName)}${randomBytes(6).toString('hex')}`);
  try {
    fs.closeSync(fs.openSync(tmp, 'wx', 0o600));
    acl.restrict(tmp);
    const fd = fs.openSync(tmp, 'r+');
    try {
      fs.writeSync(fd, Buffer.from(text, 'utf8'));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (fs.readFileSync(tmp, 'utf8') !== text) fail('WRITE_VERIFY_FAILED', `${fileName} 临时文件回读不一致`);
    try {
      fs.linkSync(tmp, finalPath);
    } catch (e) {
      if (e?.code === 'EEXIST') fail('FILE_EXISTS', `${fileName} 已存在；不会覆盖`);
      fail('WRITE_FAILED', `无法创建 ${fileName}（${e?.code ?? 'error'}）`);
    }
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ENOENT or removed on the next run */ }
  }
  const { problems } = acl.inspect(finalPath);
  if (problems.length) fail('ACL_FAILED', `${fileName} 访问权限不符合要求：${problems.join('；')}`);
  return { file: finalPath, existed: false };
}

/** The server's credential records in the shape inspectVaultAtStartup expects. */
function credentialRecords(lw) {
  return lw.listUsers().flatMap((u) => lw.listCredentials(u.userId, { includeRevoked: true }).map((c) => ({
    credentialId: c.credentialId, userId: u.userId, ownerHex41: u.ownerHex41, revoked: c.revokedAt != null, userDisabled: u.disabled,
  })));
}

/**
 * Commit a validated staging record (fresh or resumed). `lw` is the open local-wallet store; `assertReady()` re-checks
 * lease / expiry / pending transfers before every write. Returns { owner, vaultFile, vaultId, locked: true }.
 */
export function commitVaultSetup({ staging, envFile, keyDir, repoRoot = null, acl, progressFile = null, lw, assertReady = () => {}, rpId = LOCAL_WALLET_RP_ID }) {
  const record = validateVaultStaging(staging, { keyDir, rpId });
  const { vaultFile, stagingFile } = vaultPathsFor(keyDir);
  const owner = record.owner;
  const progress = (phase) => writeProgress(progressFile, { kind: 'VAULT', phase, ownerBase58: owner.base58, vaultFile, vaultId: record.vaultId });
  const { publicKeyBytes, ...publicCredential } = record.credential;
  const stagingText = `${JSON.stringify({ ...record, credential: publicCredential }, null, 2)}\n`;

  assertReady();
  if (!fs.existsSync(stagingFile)) {
    writePrivateFileExclusive({ dir: keyDir, fileName: VAULT_STAGING_FILE_NAME, text: stagingText, acl, repoRoot });
  } else if (validateVaultStaging(JSON.parse(fs.readFileSync(stagingFile, 'utf8')), { keyDir, rpId }).envelopeSha256 !== record.envelopeSha256) {
    fail('STAGING_INVALID', '密钥目录中已有另一份未完成的金库设置记录；不会覆盖');
  }
  progress('STAGED');

  assertReady();
  const recorded = lw.createVaultAdminUser({
    username: record.username,
    displayName: record.displayName,
    ownerHex41: owner.hex41,
    credential: {
      credentialId: record.credential.credentialId,
      publicKey: publicKeyBytes,
      counter: record.credential.counter,
      transports: record.credential.transports,
      deviceType: record.credential.deviceType,
      backedUp: record.credential.backedUp,
      label: 'vault-primary',
    },
  });
  if (!recorded.ok) fail('USER_RECORD_FAILED', `无法记录管理用户与凭据（${recorded.reason}）；设置未完成，未写入金库文件和 .env`);
  progress('USER_RECORDED');

  assertReady();
  writePrivateFileExclusive({ dir: keyDir, fileName: VAULT_FILE_NAME, text: envelopeFileText(record.envelope), acl, repoRoot });
  progress('VAULT_WRITTEN');

  const set = { [ENV_OWNER]: owner.base58, [ENV_VAULT_FILE]: formatEnvPathValue(vaultFile), [ENV_VAULT_ID]: record.vaultId };
  const envBytes = fs.existsSync(envFile) ? fs.readFileSync(envFile) : Buffer.alloc(0);
  const envText = envBytes.toString('utf8');
  const planned = planEnvUpdate(envText, { set });
  if (planned.changed) {
    assertReady();
    fs.mkdirSync(path.dirname(envFile), { recursive: true });
    writeEnvAtomically({
      file: envFile,
      expectedSha256: sha256Hex(envBytes),
      nextText: planned.text,
      restrict: (p) => acl.restrict(p),
      verify: (written) => {
        verifyEnvUpdate(envText, written, set, readEnvText);
        const cfg = resolveLocalWalletConfig(written);
        if (!cfg.complete || cfg.keySource !== 'VAULT' || !samePath(cfg.vaultFile, vaultFile) || cfg.vaultId !== record.vaultId || cfg.owner !== owner.base58) {
          throw new LocalWalletConfigError('ENV_VERIFY_FAILED', '新配置重新解析后不是唯一的加密金库来源');
        }
      },
    });
  }

  // Same inspection the service runs at startup; the staging record stays until it passes, so a rerun can resume.
  const startup = inspectVaultAtStartup({
    vaultFile, vaultId: record.vaultId, ownerHex41: owner.hex41, rpId, credentials: credentialRecords(lw),
  });
  if (!startup.bindingTrusted) {
    fail('POST_CHECK_FAILED', `写入后的启动检查未通过：${startup.problems.map((p) => p.message).join('；')}。服务保持锁定；设置记录已保留，可修正后重新运行 setup-vault`);
  }
  fs.rmSync(stagingFile, { force: true });
  progress('DONE');
  return { owner: owner.base58, vaultFile, vaultId: record.vaultId, locked: true, resumedUser: !!recorded.resumed };
}
