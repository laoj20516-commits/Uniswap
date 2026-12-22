/**
 * R5.65 official SDK pin → runtime UI catalog.
 * Clone trees under repo-root `upstream/` are for review; the V2.5 page uses npm
 * packages at the same versions. The connect UI is chosen by those versions
 * (AppKit modal vs SignClient QR), not a custom wallet selector.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEFAULT_LOCK = path.resolve(PACKAGE_ROOT, '../../upstream/r565-lock.json');
const DEFAULT_PKG = path.join(PACKAGE_ROOT, 'package.json');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function runtimeVersion(pkg, name) {
  const direct = pkg?.dependencies?.[name];
  if (typeof direct === 'string' && direct) return direct;
  const override = pkg?.overrides?.[name];
  if (typeof override === 'string' && override) return override;
  return null;
}

function pinByDirectory(lock, directory) {
  const row = Array.isArray(lock?.upstreams)
    ? lock.upstreams.find((item) => item?.directory === directory)
    : null;
  if (!row) return null;
  return {
    directory: row.directory,
    remote: row.remote,
    tag: row.tag,
    commit: row.commit,
    package: row.package,
    version: row.version,
  };
}

/**
 * Surfaces the frozen official SDK versions that determine the wallet UI.
 */
export function loadUpstreamSdkCatalog({
  lockPath = DEFAULT_LOCK,
  packageJsonPath = DEFAULT_PKG,
} = {}) {
  const lock = readJson(lockPath);
  const pkg = readJson(packageJsonPath) || {};
  const adapter = pinByDirectory(lock, 'tronwallet-adapter');
  const wcTron = pinByDirectory(lock, 'walletconnect-tron');
  const signClient = pinByDirectory(lock, 'walletconnect-monorepo');
  const appkit = pinByDirectory(lock, 'appkit');
  const tronweb = pinByDirectory(lock, 'tronweb');
  const walletCli = pinByDirectory(lock, 'wallet-cli');

  const runtimeAdapter = runtimeVersion(pkg, '@tronweb3/tronwallet-adapter-walletconnect');
  const runtimeSignClient = runtimeVersion(pkg, '@walletconnect/sign-client');
  const runtimeWalletCli = runtimeVersion(pkg, '@tron-walletcli/wallet-cli');
  const runtimeTronweb = runtimeVersion(pkg, 'tronweb');

  const ui = [
    {
      surface: 'connectModal',
      role: '官方连接弹层（WalletConnectAdapter → AppKit）',
      package: appkit?.package || '@reown/appkit',
      version: appkit?.version || null,
      tag: appkit?.tag || null,
    },
    {
      surface: 'walletConnectAdapter',
      role: '浏览器官方 Adapter（Nile）',
      package: adapter?.package || '@tronweb3/tronwallet-adapter-walletconnect',
      version: adapter?.version || runtimeAdapter,
      runtimeVersion: runtimeAdapter,
      versionsMatch: Boolean(adapter?.version && runtimeAdapter && adapter.version === runtimeAdapter),
    },
    {
      surface: 'signClientPairing',
      role: '服务端 SignClient 出码（浏览器 Relay 不可达时）',
      package: signClient?.package || '@walletconnect/sign-client',
      version: signClient?.version || runtimeSignClient,
      runtimeVersion: runtimeSignClient,
      versionsMatch: Boolean(signClient?.version && runtimeSignClient && signClient.version === runtimeSignClient),
    },
    {
      surface: 'tronWalletConnectProtocol',
      role: 'TRON WC 方法名 / 会话命名空间',
      package: wcTron?.package || '@tronweb3/walletconnect-tron',
      version: wcTron?.version || null,
    },
    {
      surface: 'tronweb',
      role: '地址 / 签名核验（运行 override 可高于源码钉）',
      package: 'tronweb',
      sourceVersion: tronweb?.version || null,
      runtimeVersion: runtimeTronweb,
    },
    {
      surface: 'walletCliReadonly',
      role: 'Wallet CLI 只读 / dry-run，不替代 WC 会话',
      package: walletCli?.package || '@tron-walletcli/wallet-cli',
      version: walletCli?.version || runtimeWalletCli,
      runtimeVersion: runtimeWalletCli,
      versionsMatch: Boolean(walletCli?.version && runtimeWalletCli && walletCli.version === runtimeWalletCli),
    },
  ];

  return {
    schemaVersion: 1,
    baseline: lock?.baseline || 'SyncNode R5.65 - Native Wallet Protocol Integration',
    lockPresent: Boolean(lock),
    runtimePackage: pkg.name || 'syncnode-v2.4',
    uiDeterminedBySdk: true,
    ui,
    PRODUCTION_E2E_SUCCESS: false,
  };
}
