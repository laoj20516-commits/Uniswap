const path = require('path');
const fs = require('fs');

const pkgDir = path.join(__dirname, '..');
const defaultTokenListEnv = path.join(pkgDir, '.env');
const bridgeUtilsEnv = path.join(pkgDir, '..', 'token-list-bridge-utils', '.env');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const raw = trimmed.slice(eq + 1).trim();
    let value = raw;
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
      value = raw.slice(1, -1).replace(/\\n/g, '\n');
    if (!process.env[key]) process.env[key] = value;
  }
}

function resolveMainnetRpcUrl() {
  const pick = (...keys) => {
    for (const key of keys) {
      const value = process.env[key];
      if (typeof value === 'string' && value.trim()) {
        return value.trim();
      }
    }
    return undefined;
  };
  // Match backend getEnvOverrideRpcUrl mainnet segment: prefer MAINNET_RPC_URL over stale MAINNET_RPC (e.g. expired Ankr keys).
  return (
    pick(
      'MAINNET_RPC_URL',
      'REACT_APP_MAINNET_RPC_URL',
      'ETH_RPC_URL',
      'RPC_URL_1',
      'MAINNET_RPC',
      'REACT_APP_RPC_URL',
    ) || 'https://ethereum-rpc.publicnode.com'
  );
}

function loadEnvForChainify() {
  try {
    const repoRoot = path.join(pkgDir, '..', '..');
    const loadDefaults = require(path.join(repoRoot, 'scripts', 'load-env-defaults.cjs'));
    if (typeof loadDefaults === 'function') {
      loadDefaults();
    }
  } catch {
    // optional when running outside monorepo root
  }
  loadEnvFile(defaultTokenListEnv);
  loadEnvFile(bridgeUtilsEnv);
  process.env.MAINNET_RPC = resolveMainnetRpcUrl();
}

module.exports = { loadEnvForChainify, resolveMainnetRpcUrl };
