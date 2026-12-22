// Local-wallet identity: one parser / loader shared by `check` (read-only), server bootstrap (check, then take the
// identity lease and manage the init token) and `setup` (import an existing A once: validate, store the key file,
// write .env). setup never activates accounts, moves assets, delegates resources or broadcasts.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  ENV_KEY,
  ENV_KEY_FILE,
  ENV_OWNER,
  LocalWalletConfigError,
  formatEnvPathValue,
  planEnvUpdate,
  readEnvText,
  removeStaleEnvTemps,
  resolveLocalWalletConfig,
  sha256Hex,
  verifyEnvUpdate,
  writeEnvAtomically,
} from './local-wallet-config.mjs';
import {
  KEY_FILE_NAME,
  LocalWalletSetupError,
  VAULT_FILE_NAME,
  VAULT_STAGING_FILE_NAME,
  addressBytes,
  base58FromHex41,
  defaultKeyDir,
  deriveOwnerHex41,
  maskAddress,
  normalizePrivateKeyInput,
  pathSafetyProblems,
  removeStaleKeyTemps,
  writeKeyFileExclusive,
} from './local-wallet-keyfile.mjs';
import { createLocalWalletSigner, loadOwnerPrivateKeyHex } from './local-wallet-signer.mjs';
import { inspectTronlinkAtStartup } from './local-wallet-tronlink-import.mjs';
import { LOCAL_WALLET_RP_ID, inspectVaultAtStartup } from './local-wallet-vault-startup.mjs';
import { PENDING_PLAN_STATES, PENDING_SERVER_TRANSFERS_SQL, pendingRow } from './local-wallet-store.mjs';
import { newOpaqueToken, tokenHash } from './local-wallet-core.mjs';
import { plainWalletProblems } from './native-permission-core.mjs';

export const LEASE_TTL_MS = Object.freeze({ SERVER: 30_000, SETUP: 15 * 60_000 });
export const LEASE_RENEW_MS = Object.freeze({ SERVER: 10_000, SETUP: 60_000 });
export const PROGRESS_VERSION = 1;

const fail = (code, message) => { throw new LocalWalletSetupError(code, message); };
const addr = (hex41) => ({ hex41, base58: base58FromHex41(hex41) });

// ---------------------------------------------------------------- shared: config → one key source → derived address

/**
 * Parse the .env snapshot, resolve exactly one key source, load the key with the signer's loader and derive A.
 * `keyHex` is returned only to the caller that builds the signer; reports never include it. VAULT and TRONLINK
 * sources are never loaded here: they stay encrypted until a login unlock.
 */
export function loadConfiguredIdentity({ envText, envFile }) {
  const cfg = resolveLocalWalletConfig(envText);
  const out = { cfg, ownerHex41: null, ownerBase58: null, keyHex: null, derivedHex41: null, problems: cfg.problems.map(({ code, message }) => ({ code, message })) };
  if (!cfg.anyConfigured) return out;
  if (cfg.owner) {
    try {
      out.ownerHex41 = addressBytes(cfg.owner).toString('hex');
      out.ownerBase58 = base58FromHex41(out.ownerHex41);
    } catch {
      out.problems.push({ code: 'OWNER_FORMAT', message: `${ENV_OWNER} 不是有效的 TRON 地址` });
    }
  }
  if (cfg.problems.some((p) => p.code !== 'OWNER_MISSING')) return out;
  if (cfg.keySource !== 'FILE' && cfg.keySource !== 'ENV') return out;
  try {
    const raw = cfg.keySource === 'FILE'
      ? loadOwnerPrivateKeyHex({ keyFile: cfg.keyFile })
      : loadOwnerPrivateKeyHex({ envFile, envName: ENV_KEY, readEnvValue: (_f, name) => readEnvText(envText, name) });
    out.keyHex = normalizePrivateKeyInput(raw);
  } catch (e) {
    const code = e instanceof LocalWalletSetupError ? e.code : cfg.keySource === 'FILE' ? 'KEY_FILE_UNREADABLE' : 'ENV_KEY_INVALID';
    out.problems.push({ code, message: cfg.keySource === 'FILE' ? `密钥文件不可用：${e.message}` : `${ENV_KEY} 不可用：${e.message}` });
    return out;
  }
  out.derivedHex41 = deriveOwnerHex41(out.keyHex);
  if (out.ownerHex41 && out.derivedHex41 !== out.ownerHex41) out.problems.push({ code: 'ADDRESS_MISMATCH', message: '密钥推导的地址与配置的 A 不一致' });
  return out;
}

/** Read-only view of the local-wallet tables (no schema creation, no migration). */
export function readDbSnapshot(dbFile) {
  const empty = { exists: false, users: [], credentials: [], flags: {}, initSecret: null, lease: null, pending: { operations: [], plans: [], count: 0 }, error: null };
  if (!dbFile || !fs.existsSync(dbFile)) return empty;
  let db;
  try {
    db = new DatabaseSync(dbFile, { readOnly: true });
    const has = (t) => !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(t);
    const users = has('lw_users') ? db.prepare('SELECT user_id, username, owner_hex41, disabled FROM lw_users ORDER BY created_at').all()
      .map((r) => ({ userId: r.user_id, username: r.username, ownerHex41: r.owner_hex41, disabled: Number(r.disabled) === 1 })) : [];
    const credentials = has('lw_credentials') && has('lw_users')
      ? db.prepare(`SELECT c.credential_id, c.user_id, c.revoked_at, u.owner_hex41, u.disabled
          FROM lw_credentials c JOIN lw_users u ON u.user_id = c.user_id ORDER BY c.created_at`).all()
        .map((r) => ({ credentialId: r.credential_id, userId: r.user_id, ownerHex41: r.owner_hex41, revoked: r.revoked_at != null, userDisabled: Number(r.disabled) === 1 }))
      : [];
    const flags = has('lw_flags') ? Object.fromEntries(db.prepare('SELECT flag_key, flag_value FROM lw_flags').all().map((r) => [r.flag_key, r.flag_value])) : {};
    const s = has('lw_secrets') ? db.prepare(`SELECT value_hash, consumed_at FROM lw_secrets WHERE kind = 'INIT_TOKEN'`).get() : null;
    const l = has('lw_identity_lease') ? db.prepare(`SELECT * FROM lw_identity_lease WHERE lease_key = 'IDENTITY'`).get() : null;
    const operations = has('sponsor_operations') && has('sponsor_tasks') ? db.prepare(PENDING_SERVER_TRANSFERS_SQL).all().map(pendingRow) : [];
    const plans = has('lw_plans') ? db.prepare(`SELECT plan_id, state FROM lw_plans WHERE state IN (${PENDING_PLAN_STATES.map((x) => `'${x}'`).join(',')})`).all()
      .map((r) => ({ planId: r.plan_id, state: r.state })) : [];
    return {
      exists: true,
      users,
      credentials,
      flags,
      initSecret: s ? { valueHash: s.value_hash, consumedAt: s.consumed_at } : null,
      lease: l ? { holder: l.holder, purpose: l.purpose, pid: l.pid == null ? null : Number(l.pid), expiresAtMs: Number(l.expires_at_ms) } : null,
      pending: { operations, plans, count: operations.length + plans.length },
      error: null,
    };
  } catch (e) {
    return { ...empty, exists: true, error: `数据库只读打开失败：${e?.message ?? e}` };
  } finally {
    try { db?.close(); } catch { /* closed */ }
  }
}

const bindingOf = (snap) => snap.flags?.OWNER_BINDING_HEX41 ?? snap.users?.[0]?.ownerHex41 ?? null;

/** Nile identity by genesis, A exists, A's owner is a plain single key. Throws a categorised error. */
export async function readOnlyNileChecks(chain, hex41, expectedChainId) {
  let chainId;
  try {
    chainId = Number(await chain.assertChain());
  } catch (e) {
    if (/is not the expected/.test(String(e?.message))) fail('NODE_NOT_NILE', '配置的节点不是 Nile');
    fail('NODE_UNREACHABLE', '无法读取 Nile 节点（网络或节点错误）');
  }
  if (chainId !== expectedChainId) fail('NODE_NOT_NILE', '配置的节点不是 Nile');
  let account;
  try {
    account = await chain.getAccount(hex41);
  } catch {
    fail('NODE_UNREACHABLE', '无法读取 A 的账户（网络或节点错误）');
  }
  if (!account?.address) fail('ACCOUNT_MISSING', 'A 在 Nile 上尚未激活；setup 不会替你激活账户');
  const problems = plainWalletProblems(account, hex41);
  if (problems.length) fail('OWNER_NOT_PLAIN', 'A 的 Owner 不是当前支持的普通单签配置（导入密钥不能单独达到门槛）');
  return { chainId, account };
}

// ---------------------------------------------------------------- check (read-only)

/**
 * Read-only inspection used by `check` and by server bootstrap. Builds the signer the service would build (same
 * loader, same derivation), reads Nile and A, and reads the database without creating or migrating anything.
 * `configProblems` stop /local-wallet; `liveProblems` (network, owner) only make the signer "not ready".
 */
export async function inspectLocalWalletIdentity({
  envFile, repoRoot = null, dbFile = null, chain, expectedChainId, acl, initTokenFile = null, keepSigner = false, signerOptions = {},
  rpId = LOCAL_WALLET_RP_ID,
}) {
  const envText = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
  const id = loadConfiguredIdentity({ envText, envFile });
  const { cfg } = id;
  const isVault = cfg.keySource === 'VAULT';
  const isTronlink = cfg.keySource === 'TRONLINK';
  const startsLocked = isVault || isTronlink;
  const configProblems = id.problems.map((p) => p.message);
  const liveProblems = [];
  const snap = readDbSnapshot(dbFile);
  const report = {
    configured: cfg.anyConfigured,
    network: { status: 'SKIP', chainId: null, message: null },
    wallet: id.ownerBase58,
    keySource: cfg.keySource,
    keyFile: cfg.keyFile,
    keyReadable: !!id.keyHex,
    filePermissions: { status: cfg.keySource === 'FILE' ? 'SKIP' : 'N/A', problems: [] },
    address: { status: id.keyHex && id.ownerHex41 ? (id.derivedHex41 === id.ownerHex41 ? 'PASS' : 'FAIL') : 'SKIP' },
    owner: { status: 'SKIP', problems: [] },
    vault: null,
    tronlink: null,
    locked: startsLocked,
    users: { initialized: false, count: 0, binding: null, bindingMatches: null },
    initToken: { pending: false, filePresent: false, fileMatches: null },
    signingPaused: false,
    pending: { count: 0, items: [] },
    lease: null,
    configProblems,
    liveProblems,
    ok: false,
    ready: false,
  };

  let vaultState = null;
  if (isVault && !configProblems.length) {
    const pathProblems = pathSafetyProblems(cfg.vaultFile, { repoRoot }).map((p) => `金库文件位置：${p.message}`);
    const vault = vaultState = pathProblems.length
      ? { envelopeReadable: false, bindingTrusted: false, unlocked: false, signerAvailable: false, problems: [] }
      : inspectVaultAtStartup({
        vaultFile: cfg.vaultFile, vaultId: cfg.vaultId, ownerHex41: id.ownerHex41, rpId,
        credentials: snap.error ? null : snap.credentials,
      });
    report.vault = {
      file: cfg.vaultFile,
      vaultId: cfg.vaultId,
      envelopeReadable: vault.envelopeReadable,
      bindingTrusted: vault.bindingTrusted,
      unlocked: false,
      signerAvailable: false,
      problems: [...pathProblems, ...vault.problems.map((p) => p.message)],
      codes: vault.problems.map((p) => p.code),
    };
    configProblems.push(...report.vault.problems.map((m) => (m.startsWith('金库') ? m : `金库：${m}`)));
  }

  if (isTronlink && !configProblems.length) {
    const pathProblems = pathSafetyProblems(cfg.tronlinkKeyringFile, { repoRoot }).map((p) => `TronLink 密文位置：${p.message}`);
    const tl = pathProblems.length
      ? { snapshotReadable: false, bindingTrusted: false, unlocked: false, signerAvailable: false, problems: [] }
      : inspectTronlinkAtStartup({ keyringFile: cfg.tronlinkKeyringFile, ownerHex41: id.ownerHex41 });
    report.tronlink = {
      file: cfg.tronlinkKeyringFile,
      snapshotReadable: tl.snapshotReadable,
      bindingTrusted: tl.bindingTrusted,
      unlocked: false,
      signerAvailable: false,
      profile: tl.profile ?? null,
      ciphertextSha256: tl.ciphertextSha256 ?? null,
      problems: [...pathProblems, ...tl.problems.map((p) => p.message)],
      codes: tl.problems.map((p) => p.code),
    };
    configProblems.push(...report.tronlink.problems.map((m) => (m.startsWith('TronLink') ? m : `TronLink：${m}`)));
  }

  if (cfg.keySource === 'FILE' && cfg.keyFile) {
    const pathProblems = pathSafetyProblems(cfg.keyFile, { repoRoot }).map((p) => p.message);
    const permProblems = [...pathProblems];
    if (fs.existsSync(cfg.keyFile)) {
      for (const target of [path.dirname(cfg.keyFile), cfg.keyFile]) {
        try {
          const { problems } = acl.inspect(target);
          permProblems.push(...problems.map((m) => `${target === cfg.keyFile ? '密钥文件' : '密钥目录'}：${m}`));
        } catch (e) {
          permProblems.push(e?.message ?? String(e));
        }
      }
    }
    report.filePermissions = { status: permProblems.length ? 'FAIL' : 'PASS', problems: permProblems };
    configProblems.push(...permProblems);
  }

  if (cfg.anyConfigured) {
    try {
      const chainId = Number(await chain.assertChain());
      report.network = chainId === expectedChainId
        ? { status: 'PASS', chainId, message: null }
        : { status: 'FAIL', chainId, message: '节点不是 Nile' };
    } catch (e) {
      report.network = { status: 'FAIL', chainId: null, message: /is not the expected/.test(String(e?.message)) ? '节点不是 Nile' : '无法读取节点' };
    }
    if (report.network.status !== 'PASS') {
      if (report.network.message === '节点不是 Nile') configProblems.push('节点不是 Nile');
      else liveProblems.push(report.network.message);
    }
  }

  let signer = null;
  if (id.keyHex && id.ownerHex41 && id.derivedHex41 === id.ownerHex41) {
    try {
      signer = createLocalWalletSigner({
        privateKeyHex: id.keyHex,
        expectedOwner: addr(id.ownerHex41),
        getAccount: (hex41) => chain.getAccount(hex41),
        toAddress: (raw) => addr(String(raw).toLowerCase()),
        ...signerOptions,
      });
    } catch (e) {
      configProblems.push(`签名模块拒绝该密钥：${e?.message ?? e}`);
    }
    if (signer && report.network.status === 'PASS') {
      try {
        const account = await chain.getAccount(id.ownerHex41);
        if (!account?.address) {
          report.owner = { status: 'FAIL', problems: ['A 在 Nile 上尚未激活'] };
        } else {
          const live = await signer.refreshOwnerPermission();
          report.owner = { status: live.ok ? 'PASS' : 'FAIL', problems: live.problems };
        }
      } catch (e) {
        report.owner = { status: 'FAIL', problems: [`读取 A 失败：${e?.message ?? e}`] };
      }
      if (report.owner.status !== 'PASS') liveProblems.push(...report.owner.problems.map((m) => `Owner：${m}`));
    }
  } else if ((isVault || isTronlink) && id.ownerHex41 && report.network.status === 'PASS') {
    try {
      const account = await chain.getAccount(id.ownerHex41);
      const problems = account?.address ? plainWalletProblems(account, id.ownerHex41) : ['A 在 Nile 上尚未激活'];
      report.owner = { status: problems.length ? 'FAIL' : 'PASS', problems };
    } catch (e) {
      report.owner = { status: 'FAIL', problems: [`读取 A 失败：${e?.message ?? e}`] };
    }
    if (report.owner.status !== 'PASS') liveProblems.push(...report.owner.problems.map((m) => `Owner：${m}`));
  }
  id.keyHex = null;

  if (snap.error) liveProblems.push(snap.error);
  const binding = bindingOf(snap);
  report.users = {
    initialized: snap.users.length > 0,
    count: snap.users.length,
    binding: binding ? base58FromHex41(binding) : null,
    bindingMatches: binding && id.ownerHex41 ? binding === id.ownerHex41 : null,
  };
  if (report.users.bindingMatches === false) configProblems.push('配置的 A 与已注册用户关联的 A 不一致（更换资产账户须走独立迁移流程）');
  report.signingPaused = snap.flags.SIGNING_PAUSED === '1';
  report.pending = { count: snap.pending.count, items: [...snap.pending.operations, ...snap.pending.plans] };
  report.lease = snap.lease ? { ...snap.lease, active: snap.lease.expiresAtMs > Date.now() } : null;
  const initPending = !!(snap.initSecret && !snap.initSecret.consumedAt) && snap.users.length === 0;
  const filePresent = !!(initTokenFile && fs.existsSync(initTokenFile));
  let fileMatches = null;
  if (filePresent && snap.initSecret?.valueHash) {
    fileMatches = tokenHash(fs.readFileSync(initTokenFile, 'utf8').trim()) === snap.initSecret.valueHash && initPending;
  }
  report.initToken = { pending: initPending, filePresent, fileMatches };

  const identityChecked = isVault
    ? !!report.vault?.bindingTrusted
    : isTronlink
      ? !!report.tronlink?.bindingTrusted
      : report.address.status === 'PASS';
  report.ok = cfg.complete && configProblems.length === 0 && liveProblems.length === 0 && identityChecked && report.owner.status === 'PASS';
  // Vault / TronLink stay locked at startup; never ready to sign here until a login unlock path is wired.
  report.ready = !startsLocked && report.ok && report.users.initialized && !report.signingPaused;
  return keepSigner ? { report, signer, vaultState } : { report };
}

/** Lines for `check` (no key material; the wallet address is masked). */
export function formatCheckLines(report, { broadcast = '未执行' } = {}) {
  const st = (s) => ({ PASS: '通过', FAIL: '不通过', SKIP: '未检查', 'N/A': '不适用' }[s] ?? s);
  const sourceLabel = { FILE: '文件', ENV: '.env 变量', VAULT: '加密金库', TRONLINK: 'TronLink 密文' }[report.keySource] ?? '未配置';
  const lockedLines = (labelReadable, readable, bindingTrusted, unlockHint) => [
    `${labelReadable}：${readable ? '可读取' : '不可读取'}`,
    `可信绑定：${bindingTrusted ? '通过' : '不通过'}`,
    `钱包解锁：${unlockHint}`,
    `签名器：不可用（锁定期间不创建签名器）`,
    '地址校验：解锁时核对',
    `就绪：${report.ready ? '是' : '否（锁定或未登录解锁时，check --require-ready 不会通过）'}`,
  ];
  const keyLines = report.keySource === 'VAULT'
    ? lockedLines(
      '金库信封',
      report.vault?.envelopeReadable,
      report.vault?.bindingTrusted,
      report.vault?.unlocked ? '已解锁' : '未解锁（启动时保持锁定；通行密钥解锁入口尚未接入）',
    )
    : report.keySource === 'TRONLINK'
      ? lockedLines(
        '密文快照',
        report.tronlink?.snapshotReadable,
        report.tronlink?.bindingTrusted,
        report.tronlink?.unlocked ? '已解锁' : '未解锁（启动时保持锁定；用原 TronLink 密码在 /local-wallet 解锁）',
      )
      : [
        `密钥读取：${report.configured ? (report.keyReadable ? '可读取' : '不可读取') : '未配置'}`,
        `文件权限：${st(report.filePermissions.status)}${report.filePermissions.problems.length ? `（${report.filePermissions.problems.join('；')}）` : ''}`,
        `地址校验：${st(report.address.status)}`,
      ];
  const lines = [
    `网络：${report.network.status === 'PASS' ? `Nile（chainId ${report.network.chainId}）` : report.network.status === 'SKIP' ? '未检查' : `不通过（${report.network.message}）`}`,
    `钱包：${report.wallet ? maskAddress(report.wallet) : '未配置'}`,
    `密钥来源：${sourceLabel}`,
    ...keyLines,
    `Owner 校验：${st(report.owner.status)}${report.owner.problems.length ? `（${report.owner.problems.join('；')}）` : ''}`,
    `用户初始化：${report.users.initialized ? '已完成' : '待完成'}`,
    `账户关联：${report.users.bindingMatches === null ? '—' : report.users.bindingMatches ? '一致' : `不一致（已关联 ${maskAddress(report.users.binding)}）`}`,
    `签名：${report.signingPaused ? '已暂停' : '未暂停'}`,
    `未决任务：${report.pending.count}`,
    `初始化凭证文件：${report.initToken.filePresent ? (report.initToken.fileMatches ? '有效，待使用' : '已失效（服务下次启动会处理）') : report.initToken.pending ? '缺失（服务下次启动会重新生成）' : '无'}`,
    `身份租约：${report.lease?.active ? `${report.lease.purpose} 持有（PID ${report.lease.pid ?? '—'}）` : '空闲'}`,
    `广播：${broadcast}`,
  ];
  const problems = [...report.configProblems, ...report.liveProblems];
  if (!report.configured) problems.push('本地钱包尚未配置：运行 setup-web 在本机页面导入现有 A');
  if (problems.length) lines.push('', '问题：', ...[...new Set(problems)].map((p) => `- ${p}`));
  return lines;
}

// ---------------------------------------------------------------- init token file (server bootstrap)

function writeSecretFileReplace(file, content, acl) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${randomBytes(6).toString('hex')}`;
  try {
    fs.closeSync(fs.openSync(tmp, 'wx', 0o600));
    acl.restrict(tmp);
    fs.writeFileSync(tmp, content, { encoding: 'utf8', flag: 'r+' });
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) {
      try { fs.unlinkSync(tmp); } catch { /* left behind; contains only the init token */ }
    }
  }
}

/**
 * Keep cache/local-wallet-init-token.txt in step with the database: closed init → file removed; an unconsumed token
 * whose file still matches → reused (no new token per restart); otherwise rotated atomically (old token and its
 * pending REGISTER_INIT challenges retired) and the new token written to a file only this user can read.
 */
export function syncInitTokenFile({ store, file, acl, log = () => {} }) {
  if (store.countUsers() > 0 || store.getFlag('INIT_CLOSED') === '1') {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      log({ event: 'local-wallet-init-token-file-removed' });
      return { state: 'CLOSED', removedFile: true };
    }
    return { state: 'CLOSED', removedFile: false };
  }
  const secret = store.getSecret('INIT_TOKEN');
  if (secret?.valueHash && !secret.consumedAt && fs.existsSync(file)) {
    const token = fs.readFileSync(file, 'utf8').trim();
    if (token && tokenHash(token) === secret.valueHash) return { state: 'REUSED' };
  }
  const token = newOpaqueToken(24);
  const rotated = store.rotateInitToken({ valueHash: tokenHash(token) });
  if (!rotated.ok) return { state: 'CLOSED', removedFile: false };
  writeSecretFileReplace(file, token + '\n', acl);
  log({ event: 'local-wallet-init-token-rotated', retiredChallenges: rotated.retiredChallenges });
  return { state: 'ROTATED', retiredChallenges: rotated.retiredChallenges };
}

// ---------------------------------------------------------------- server bootstrap

/**
 * Inspect, then (only when the configuration is sound) take the identity lease and sync the init-token file.
 * Returns { configured, enabled, disabled?: { code, reasons }, signer?, report }.
 */
export async function bootstrapLocalWalletIdentity({ store, holder, pid = process.pid, initTokenFile, acl, log = () => {}, ...inspectArgs }) {
  const { report, signer, vaultState } = await inspectLocalWalletIdentity({ ...inspectArgs, acl, initTokenFile, keepSigner: true });
  if (!report.configured) return { configured: false, enabled: false, report };
  if (report.keySource === 'VAULT') {
    // Startup only loads and validates the ciphertext and the trusted config; it never decrypts or builds a signer.
    const reasons = report.configProblems.length
      ? report.configProblems
      : ['钱包使用加密金库，启动时保持锁定；登录解锁入口尚未接入，签名不可用'];
    return {
      configured: true,
      enabled: false,
      locked: true,
      keySource: 'VAULT',
      report,
      vaultState: vaultState?.bindingTrusted ? vaultState : null,
      disabled: { code: report.configProblems.length ? 'VAULT_INVALID' : 'VAULT_LOCKED', reasons },
    };
  }
  if (report.keySource === 'TRONLINK') {
    const bindingOk = !!report.tronlink?.bindingTrusted;
    let owner = null;
    try {
      if (report.wallet) owner = { base58: report.wallet, hex41: addressBytes(report.wallet).toString('hex') };
    } catch { /* reported as OWNER_FORMAT in configProblems */ }
    const reasons = report.configProblems.length
      ? report.configProblems
      : bindingOk
        ? []
        : ['TronLink 密文快照不可信或不可读取'];
    if (report.configProblems.length || !bindingOk) {
      return {
        configured: true,
        enabled: false,
        locked: true,
        keySource: 'TRONLINK',
        report,
        owner,
        disabled: { code: report.configProblems.length ? 'TRONLINK_INVALID' : 'TRONLINK_UNTRUSTED', reasons: reasons.length ? reasons : ['TronLink 配置无效'] },
      };
    }
    if (!owner) {
      return {
        configured: true, enabled: false, locked: true, keySource: 'TRONLINK', report, owner: null,
        disabled: { code: 'TRONLINK_INVALID', reasons: ['未配置有效的 A'] },
      };
    }
    // Config + snapshot trusted: stay locked until password unlock; service can expose the unlock route.
    return {
      configured: true,
      enabled: false,
      locked: true,
      unlockable: true,
      keySource: 'TRONLINK',
      report,
      owner,
      tronlinkFile: report.tronlink?.file ?? null,
      disabled: null,
    };
  }
  if (report.configProblems.length || !signer) {
    return { configured: true, enabled: false, report, disabled: { code: 'CONFIG_INVALID', reasons: report.configProblems.length ? report.configProblems : ['签名身份未能加载'] } };
  }
  const lease = store.acquireLease({ holder, purpose: 'SERVER', pid, ttlMs: LEASE_TTL_MS.SERVER });
  if (!lease.ok) {
    return { configured: true, enabled: false, report, disabled: { code: 'LEASE_HELD', reasons: [`签名身份正被 ${lease.lease.purpose}（PID ${lease.lease.pid ?? '—'}）占用`] } };
  }
  let init;
  try {
    init = syncInitTokenFile({ store, file: initTokenFile, acl, log });
  } catch (e) {
    store.releaseLease(holder);
    return { configured: true, enabled: false, report, disabled: { code: 'INIT_TOKEN_FAILED', reasons: [`初始化凭证文件无法安全写入：${e?.message ?? e}`] } };
  }
  return { configured: true, enabled: true, report, signer, init };
}

// ---------------------------------------------------------------- setup (writes)

export function writeProgress(file, data) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify({ version: PROGRESS_VERSION, ...data, updatedAt: new Date().toISOString() }, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(tmp, file);
}

export function readProgress(file) {
  try {
    return file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  } catch {
    return null;
  }
}

export const sameSecret = (a, b) => {
  const x = Buffer.from(String(a ?? ''), 'utf8');
  const y = Buffer.from(String(b ?? ''), 'utf8');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};

/** Normalize two secret inputs, compare, and derive A. Does not touch the node, key file or .env. */
export function validateKeyPairInputs(first, second) {
  let keyHex;
  try {
    keyHex = normalizePrivateKeyInput(first);
  } catch (e) {
    fail(e instanceof LocalWalletSetupError ? e.code : 'KEY_FORMAT', e?.message ?? '私钥格式不正确');
  }
  let secondHex;
  try {
    secondHex = normalizePrivateKeyInput(second);
  } catch (e) {
    fail(e instanceof LocalWalletSetupError ? e.code : 'KEY_FORMAT', e?.message ?? '第二次输入的私钥格式不正确');
  }
  if (!sameSecret(keyHex, secondHex)) fail('CONFIRM_MISMATCH', '两次输入的私钥不一致');
  const ownerHex41 = deriveOwnerHex41(keyHex);
  return { keyHex, ownerHex41, ownerBase58: base58FromHex41(ownerHex41) };
}

/** Refuse when a registered user is already bound to a different A. */
export function assertOwnerBindingAllows(bindingHex41, ownerHex41) {
  if (bindingHex41 && bindingHex41 !== ownerHex41) {
    fail('OWNER_BOUND_ELSEWHERE', '已注册用户关联的是另一个 A；更换资产账户须走独立迁移流程（第二阶段），setup 不处理');
  }
}

/** Refuse while signed server transfers / plans are still unsettled. */
export function assertNoPendingTransfers(lw) {
  const now = lw.pendingServerTransfers();
  if (!now.count) return;
  const items = [
    ...now.plans.map((p) => `计划 ${p.planId}（${p.state}）`),
    ...now.operations.map((o) => `操作 ${o.operationId}（${o.broadcastState}/${o.chainState ?? '—'}）`),
  ];
  fail('PENDING_TASKS', `存在 ${now.count} 个结果未定的服务端签名交易：${items.slice(0, 5).join('、')}${items.length > 5 ? ' 等' : ''}。setup 在它们结束前不写入配置或签名身份；请先启动服务处理（或核实链上结果）后再运行`);
}

/**
 * Gate for a first-time web/CLI import that would write the signing identity.
 * Complete configuration → already done; conflicting .env → manual; pending / binding checked by callers separately.
 */
export function assessSetupImportGate({ envText, envFile, progressFile, keyDir }) {
  const id = loadConfiguredIdentity({ envText, envFile });
  const { cfg } = id;
  const blocking = id.problems.filter((p) => !['OWNER_MISSING'].includes(p.code));
  if (cfg.complete && !id.problems.length) {
    return { mode: 'ALREADY_CONFIGURED', id, message: '本地钱包配置已完整；不会重复初始化。请运行：node scripts/local-wallet-admin.mjs check' };
  }
  if (cfg.definedKeySources.includes('VAULT')) {
    const detail = id.problems.length ? `：${id.problems.map((p) => p.message).join('；')}` : '';
    return { mode: 'BLOCKED', id, code: 'VAULT_CONFIGURED', message: `已配置加密金库来源，setup 不会再导入原始私钥（两者互斥，需人工处理配置）${detail}` };
  }
  if (keyDir && [VAULT_STAGING_FILE_NAME, VAULT_FILE_NAME].some((n) => fs.existsSync(path.join(keyDir, n)))) {
    return { mode: 'BLOCKED', id, code: 'VAULT_SETUP_PENDING', message: '密钥目录中有加密金库或未完成的金库设置；不会再导入原始私钥。请运行 setup-vault 继续，或人工处理' };
  }
  if (blocking.length) {
    const code = blocking.find((p) => ['ENV_DUPLICATE', 'KEY_SOURCE_CONFLICT', 'ENV_EXPORT_SYNTAX', 'ENV_EMPTY', 'KEY_FILE_NOT_ABSOLUTE', 'VAULT_ID_WITHOUT_VAULT', 'VAULT_ID_FORMAT', 'OWNER_FORMAT'].includes(p.code)) ? 'ENV_CONFLICT'
      : blocking.find((p) => p.code === 'ADDRESS_MISMATCH') ? 'ADDRESS_MISMATCH'
        : cfg.keySource === 'FILE' ? 'KEY_FILE_UNREADABLE' : 'ENV_KEY_INVALID';
    return { mode: 'BLOCKED', id, code, message: `现有配置需要人工处理（setup 不会自动选择或覆盖）：${blocking.map((p) => p.message).join('；')}` };
  }
  if (cfg.keySource && id.derivedHex41) return { mode: 'REPAIR_OWNER', id };
  const progress = readProgress(progressFile);
  const candidate = [progress?.keyFile, path.join(keyDir, KEY_FILE_NAME)].find((f) => f && fs.existsSync(f)) ?? null;
  if (candidate) return { mode: 'RESUME', id, keyFile: candidate, progress };
  return { mode: 'FRESH', id };
}

/**
 * Write the exclusive key file (when `keyHex` is set) and/or the minimal .env owner lines.
 * Caller must already hold the identity lease and have passed Nile / binding / pending checks.
 */
export function persistImportedOwner({
  envFile, envBytes, envText, progressFile, keyDir, repoRoot, acl,
  ownerHex41, keyHex = null, existingKeyFile = null, assertReady = () => {},
}) {
  const keyFile = existingKeyFile ?? (keyHex ? path.join(keyDir, KEY_FILE_NAME) : null);
  let keySaved = !!existingKeyFile;
  if (keyHex) {
    assertReady();
    writeProgress(progressFile, { phase: 'KEY_WRITING', ownerBase58: base58FromHex41(ownerHex41), keyFile });
    writeKeyFileExclusive({ dir: keyDir, privateKeyHex: keyHex, expectedHex41: ownerHex41, acl, repoRoot });
    keySaved = true;
    writeProgress(progressFile, { phase: 'KEY_WRITTEN', ownerBase58: base58FromHex41(ownerHex41), keyFile });
  }
  const set = { [ENV_OWNER]: base58FromHex41(ownerHex41) };
  if (keyFile) set[ENV_KEY_FILE] = formatEnvPathValue(keyFile);
  try {
    const planned = planEnvUpdate(envText, { set });
    if (planned.changed) {
      assertReady();
      writeEnvAtomically({
        file: envFile,
        expectedSha256: sha256Hex(envBytes),
        nextText: planned.text,
        restrict: (p) => acl.restrict(p),
        verify: (written) => {
          verifyEnvUpdate(envText, written, set, readEnvText);
          const check = loadConfiguredIdentity({ envText: written, envFile });
          if (check.problems.length || check.derivedHex41 !== ownerHex41) throw new LocalWalletConfigError('ENV_VERIFY_FAILED', '新配置重新解析后不能推导出同一个 A');
          check.keyHex = null;
        },
      });
      writeProgress(progressFile, { phase: 'CONFIG_WRITTEN', ownerBase58: base58FromHex41(ownerHex41), keyFile });
    }
  } catch (e) {
    const reason = e?.message ?? String(e);
    if (keySaved) fail('ENV_WRITE_FAILED_KEY_SAVED', `密钥已保存、配置未完成：${reason}。修正后再次运行 setup 会继续，不会重新生成密钥。`);
    throw e;
  }
  writeProgress(progressFile, { phase: 'DONE', ownerBase58: base58FromHex41(ownerHex41), keyFile: keyFile ?? null });
  return { keyFile, keySaved, owner: base58FromHex41(ownerHex41) };
}

/**
 * First-time import of an existing A (or resume / repair of a partly finished one). Interaction goes through
 * `prompt.text(question)` / `prompt.secret(question)`; nothing typed is echoed in messages. Returns { status, ... }.
 */
export async function runSetup({
  envFile, repoRoot, dbFile, progressFile, keyDir = defaultKeyDir(), chain, expectedChainId, acl, prompt,
  openStores, out = () => {}, holder = `setup:${process.pid}:${randomBytes(4).toString('hex')}`, pid = process.pid,
  probeService = async () => null,
}) {
  const hint = await probeService().catch(() => null);
  if (hint?.localWallet === 'enabled') out('提示：8792 服务当前已启用本地钱包签名（仅作提示，是否允许继续以身份租约为准）。');

  const stores = openStores(dbFile);
  const lw = stores.lw;
  let timer = null;
  let leaseLost = false;
  const lease = lw.acquireLease({ holder, purpose: 'SETUP', pid, ttlMs: LEASE_TTL_MS.SETUP });
  if (!lease.ok) {
    stores.close();
    fail('LEASE_HELD', `签名身份正被 ${lease.lease.purpose}（PID ${lease.lease.pid ?? '—'}）占用；请先停止服务或等待另一个 setup 结束`);
  }
  timer = setInterval(() => {
    try {
      if (!lw.renewLease({ holder, ttlMs: LEASE_TTL_MS.SETUP }).ok) leaseLost = true;
    } catch { /* checked before each write */ }
  }, LEASE_RENEW_MS.SETUP);
  timer.unref?.();
  const assertLease = () => {
    if (leaseLost || !lw.leaseHeldBy(holder)) fail('LEASE_LOST', 'setup 已失去身份租约；未继续写入');
    assertNoPendingTransfers(lw);
  };

  let keyHex = null;
  try {
    removeStaleEnvTemps(envFile);
    removeStaleKeyTemps(keyDir);
    const envBytes = fs.existsSync(envFile) ? fs.readFileSync(envFile) : Buffer.alloc(0);
    const envText = envBytes.toString('utf8');
    const binding = lw.getOwnerBinding();
    const gate = assessSetupImportGate({ envText, envFile, progressFile, keyDir });
    if (gate.mode === 'ALREADY_CONFIGURED') {
      out(gate.message);
      return { status: 'ALREADY_CONFIGURED' };
    }
    if (gate.mode === 'BLOCKED') fail(gate.code, gate.message);
    // Every remaining branch writes configuration or the signing identity: refuse before asking anything.
    assertNoPendingTransfers(lw);

    // A is never typed: it is derived from the key, shown in full and confirmed before anything is checked or written.
    const confirmOwner = async (hex41) => {
      assertOwnerBindingAllows(binding, hex41);
      out(`该私钥对应的钱包 A：${base58FromHex41(hex41)}`);
      const answer = String(await prompt.text('确认这是要导入的钱包 A？输入 yes 继续：') ?? '').trim().toLowerCase();
      if (answer !== 'yes' && answer !== 'y') fail('NOT_CONFIRMED', '未确认钱包地址；已取消：未查询节点，未创建密钥文件，未修改 .env');
      return hex41;
    };

    const summary = (ownerHex41, keySource, status) => {
      out([
        '网络：Nile',
        `钱包：${maskAddress(base58FromHex41(ownerHex41))}`,
        `密钥来源：${keySource === 'FILE' ? '文件' : '.env 变量'}`,
        '地址校验：通过',
        'Owner 校验：通过',
        `用户初始化：${binding ? '已完成' : '待完成'}`,
        '未决任务：0',
        '广播：未执行',
      ].join('\n'));
      return { status, owner: base58FromHex41(ownerHex41) };
    };

    if (gate.mode === 'REPAIR_OWNER') {
      const ownerHex41 = await confirmOwner(gate.id.derivedHex41);
      await readOnlyNileChecks(chain, ownerHex41, expectedChainId);
      // Key source already configured: only append the missing OWNER line (do not rewrite KEY_FILE).
      persistImportedOwner({
        envFile, envBytes, envText, progressFile, keyDir, repoRoot, acl,
        ownerHex41, assertReady: assertLease,
      });
      return summary(ownerHex41, gate.id.cfg.keySource, 'REPAIRED_OWNER');
    }

    if (gate.mode === 'RESUME') {
      const candidate = gate.keyFile;
      out('发现已保存的密钥文件（上次 setup 未完成配置）；将核对后继续，不会要求再次输入私钥，也不会覆盖该文件。');
      const permProblems = [...pathSafetyProblems(candidate, { repoRoot }).map((p) => p.message), ...acl.inspect(path.dirname(candidate)).problems, ...acl.inspect(candidate).problems];
      if (permProblems.length) fail('ACL_FAILED', `已保存的密钥文件位置或权限不符合要求：${permProblems.join('；')}`);
      let derived;
      try {
        derived = deriveOwnerHex41(normalizePrivateKeyInput(loadOwnerPrivateKeyHex({ keyFile: candidate })));
      } catch {
        fail('KEY_FILE_UNREADABLE', '已保存的密钥文件无法读取或格式不正确');
      }
      const ownerHex41 = await confirmOwner(derived);
      await readOnlyNileChecks(chain, ownerHex41, expectedChainId);
      persistImportedOwner({
        envFile, envBytes, envText, progressFile, keyDir, repoRoot, acl,
        ownerHex41, existingKeyFile: candidate, assertReady: assertLease,
      });
      return summary(ownerHex41, 'FILE', 'RESUMED');
    }

    // Fresh import of the existing A.
    const first = await prompt.secret('A 的私钥（输入不显示）：');
    const second = await prompt.secret('再次输入 A 的私钥确认：');
    const derived = validateKeyPairInputs(first, second);
    keyHex = derived.keyHex;
    const ownerHex41 = await confirmOwner(derived.ownerHex41);
    await readOnlyNileChecks(chain, ownerHex41, expectedChainId);
    persistImportedOwner({
      envFile, envBytes, envText, progressFile, keyDir, repoRoot, acl,
      ownerHex41, keyHex, assertReady: assertLease,
    });
    keyHex = null;
    return summary(ownerHex41, 'FILE', 'IMPORTED');
  } finally {
    keyHex = null;
    clearInterval(timer);
    try { lw.releaseLease(holder); } catch { /* expires by TTL */ }
    stores.close();
  }
}
