// Where one /local-wallet instance keeps its files. The default instance keeps the historical paths (cache/ plus the
// default key directory, A's settings in ../tron-policy/.env). A named test instance (`--instance <name>`) keeps
// everything it writes — A's config, key directory, database, passkey state, log, init token and setup progress —
// under %LOCALAPPDATA%\SyncNodeTron\instances\<name>, and reads only the shared Nile / R settings from
// ../tron-policy/.env. It never reads or writes the default instance's key, A config or database.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultKeyDir, LocalWalletSetupError } from './local-wallet-keyfile.mjs';
import { resolveLocalWalletConfig } from './local-wallet-config.mjs';
import { openSponsorStore } from './resource-sponsor-store.mjs';
import { missingProvenanceSchema, openLocalWalletStore } from './local-wallet-store.mjs';

export const DEFAULT_PORT = 8792;
export const INSTANCE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const INSTANCE_OWNER_ENV = 'local-wallet.env';

const fail = (code, message) => {
  throw new LocalWalletSetupError(code, message);
};
const fsKey = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
const isInside = (child, parent) => {
  const rel = path.relative(fsKey(parent), fsKey(child));
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
};

const PATH_KEYS = Object.freeze(['ownerEnvFile', 'dbFile', 'stateFile', 'logFile', 'initTokenFile', 'progressFile', 'keyDir']);

/** Paths for the default instance (`instance` null) or a named test instance. */
export function resolveInstancePaths({ root, instance = null, env = process.env }) {
  const sharedEnvFile = path.resolve(root, '..', 'tron-policy', '.env');
  const repoRoot = path.resolve(root, '..', '..');
  const cache = path.join(root, 'cache');
  const legacy = {
    instance: null,
    dir: cache,
    sharedEnvFile,
    ownerEnvFile: sharedEnvFile,
    repoRoot,
    dbFile: path.join(cache, 'nile-resource-sponsor.sqlite'),
    stateFile: path.join(cache, 'nile-passkey-state.json'),
    logFile: path.join(cache, 'nile-passkey-log.jsonl'),
    initTokenFile: path.join(cache, 'local-wallet-init-token.txt'),
    progressFile: path.join(cache, 'local-wallet-setup.json'),
    keyDir: defaultKeyDir(env),
    sessionCookie: 'lw_session',
  };
  if (instance == null) return legacy;
  if (typeof instance !== 'string' || !INSTANCE_NAME.test(instance) || instance === 'default') {
    fail('INSTANCE_NAME', '实例名只能用小写字母、数字和连字符（1–32 位，以字母或数字开头），且不能是 default');
  }
  const dir = path.join(path.dirname(legacy.keyDir), 'instances', instance);
  const paths = {
    instance,
    dir,
    sharedEnvFile,
    ownerEnvFile: path.join(dir, INSTANCE_OWNER_ENV),
    repoRoot,
    dbFile: path.join(dir, 'nile-resource-sponsor.sqlite'),
    stateFile: path.join(dir, 'nile-passkey-state.json'),
    logFile: path.join(dir, 'nile-passkey-log.jsonl'),
    initTokenFile: path.join(dir, 'local-wallet-init-token.txt'),
    progressFile: path.join(dir, 'local-wallet-setup.json'),
    keyDir: path.join(dir, 'keys'),
    sessionCookie: `lw_session_${instance}`,
  };
  for (const k of PATH_KEYS) {
    for (const other of [...PATH_KEYS.map((x) => legacy[x]), cache]) {
      if (isInside(paths[k], other) || isInside(other, paths[k])) fail('INSTANCE_PATH', `测试实例路径与正式环境重叠：${paths[k]}`);
    }
  }
  if (isInside(dir, repoRoot)) fail('INSTANCE_PATH', `测试实例目录不能在仓库内：${dir}`);
  return paths;
}

/**
 * Problems with a test instance's A config: it may only name a key file inside its own key directory (never the
 * default key directory, never an inline key). The default instance is not restricted here.
 */
export function instanceOwnerConfigProblems(paths, envText) {
  if (!paths?.instance) return [];
  const cfg = resolveLocalWalletConfig(String(envText ?? ''));
  const problems = [];
  if (cfg.envKeyPresent || cfg.definedKeySources.includes('ENV')) {
    problems.push('测试实例只接受密钥文件、加密金库或 TronLink 密文快照，不接受 NILE_LOCAL_WALLET_OWNER_KEY');
  }
  if (cfg.keyFile && path.isAbsolute(cfg.keyFile) && !isInside(cfg.keyFile, paths.keyDir)) {
    problems.push(`测试实例的密钥文件必须位于实例密钥目录 ${paths.keyDir}`);
  }
  if (cfg.vaultFile && path.isAbsolute(cfg.vaultFile) && !isInside(cfg.vaultFile, paths.dir)) {
    problems.push(`测试实例的金库文件必须位于实例目录 ${paths.dir}`);
  }
  if (cfg.tronlinkKeyringFile && path.isAbsolute(cfg.tronlinkKeyringFile) && !isInside(cfg.tronlinkKeyringFile, paths.keyDir)) {
    problems.push(`测试实例的 TronLink 密文快照必须位于实例密钥目录 ${paths.keyDir}`);
  }
  return problems;
}

/** `nile-passkey-server.mjs [--port N] [--enable-broadcast] [--instance NAME]`; a test instance needs its own port. */
export function parseServerArgs(argv) {
  let port = null;
  let broadcastEnabled = false;
  let passwordOnly = false;
  let instance = null;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--password-only') passwordOnly = true;
    else if (a === '--enable-broadcast') broadcastEnabled = true;
    else if (a === '--port' && argv[i + 1] != null) port = Number(argv[(i += 1)]);
    else if (a === '--instance' && argv[i + 1] != null) instance = argv[(i += 1)];
    else throw Error('Unknown argument ' + a);
  }
  if (instance != null && port == null) throw Error('--instance needs its own --port (for example --port 8793)');
  if (instance != null && port === DEFAULT_PORT) throw Error(`--instance cannot use port ${DEFAULT_PORT}; that origin belongs to the default instance`);
  port ??= DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('--port must be 1024-65535');
  if(passwordOnly&&!instance)throw Error('--password-only requires an isolated --instance');
  return { port, broadcastEnabled, instance, ...(passwordOnly?{passwordOnly:true}:{}) };
}

/** `local-wallet-admin.mjs <command> [--instance NAME] [flags…]`. */
/** Admin options that take a value (public data only: never a key, password or token). */
export const ADMIN_VALUE_OPTIONS = Object.freeze(['--profile', '--owner', '--txid', '--public-origin', '--port']);

/**
 * Add the key-provenance audit schema to an existing test-instance database (schema only; no records written).
 * Refuses the default instance and never creates a database.
 * @returns {{ before: string[], after: string[], changed: boolean }}  missing tables / columns before and after
 */
export function migrateInstanceProvenanceSchema(paths) {
  if (!paths?.instance) fail('USAGE', 'migrate 只用于测试实例：请加 --instance <名称>（默认实例的数据库不在此命令范围内）');
  if (!fs.existsSync(paths.dbFile)) fail('NO_DATABASE', '本实例还没有数据库；migrate 不会新建数据库');
  const readMissing = () => {
    const db = new DatabaseSync(paths.dbFile, { readOnly: true });
    try {
      return missingProvenanceSchema(db);
    } finally {
      db.close();
    }
  };
  const before = readMissing();
  if (!before.length) return { before, after: [], changed: false };
  const sponsor = openSponsorStore({ file: paths.dbFile });
  try {
    openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
  } finally {
    sponsor.close();
  }
  return { before, after: readMissing(), changed: true };
}

export function parseAdminArgs(argv) {
  const [cmd = 'status', ...rest] = argv;
  let instance = null;
  const flags = new Set();
  const options = {};
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--instance') {
      if (rest[i + 1] == null) throw new LocalWalletSetupError('INSTANCE_NAME', '--instance 后面需要实例名');
      instance = rest[(i += 1)];
    } else if (ADMIN_VALUE_OPTIONS.includes(rest[i])) {
      if (rest[i + 1] == null || rest[i + 1].startsWith('--')) throw new LocalWalletSetupError('OPTION_VALUE', `${rest[i]} 后面需要取值`);
      options[rest[i].slice(2)] = rest[(i += 1)];
    } else {
      flags.add(rest[i]);
    }
  }
  return { cmd, instance, flags, options };
}
