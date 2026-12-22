/**
 * Shared Cypress harness env: Windows PATH, fork env, Statsig local proxy parity with Playwright.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripPlaywrightNodeOptions, mergeNodeOptions } from '../../playwright/e2e-process-utils.mjs'
import { resolveBackendPort } from '../../playwright/resolve-e2e-urls.mjs'
import { repoRoot } from './cypress-paths.mjs'

/** @returns {Record<string, string>} */
export function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const out = {}
  for (const line of readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    let value = trimmed.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

/** Load `.env.defaults` + `apps/web/.env.local` without overriding shell env. */
export function loadForkEnvFromRepo() {
  const files = [join(repoRoot, '.env.defaults'), join(repoRoot, 'apps', 'web', '.env.local')]
  for (const file of files) {
    for (const [key, value] of Object.entries(parseDotEnvFile(file))) {
      if (process.env[key] == null || process.env[key] === '') {
        process.env[key] = value
      }
    }
  }
}

/** cypress-hardhat + wallet specs expect mainnet fork upstream on :9545 by default. */
export const DEFAULT_UPSTREAM_RPC = 'http://127.0.0.1:9545'
export const CYPRESS_HARDHAT_PORT = 8545

/**
 * hardhat.config.js reads ETH_RPC_URL / MAINNET_RPC_URL when cypress-hardhat forks mainnet.
 * Harness must set these on the Cypress Node process (not only the CRA dev server).
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @param {string} [rpcUrl]
 * @returns {NodeJS.ProcessEnv}
 */
export function applyHardhatForkEnv(baseEnv = process.env, rpcUrl) {
  const url =
    rpcUrl ||
    baseEnv.CYPRESS_UPSTREAM_RPC_URL ||
    baseEnv.ETH_RPC_URL ||
    baseEnv.MAINNET_RPC_URL ||
    DEFAULT_UPSTREAM_RPC
  return {
    ...baseEnv,
    ETH_RPC_URL: url,
    MAINNET_RPC_URL: url,
  }
}

/** Local Statsig + Anvil wiring shared by wallet / mini-portfolio harnesses. */
export function buildCypressSharedBrowserEnv(input = {}) {
  const webPort = Number.parseInt(input.PORT || process.env.PORT || '3000', 10) || 3000
  const frontendOrigin = `http://127.0.0.1:${webPort}`
  return {
    DOMAIN: frontendOrigin,
    PUBLIC_ORIGIN: frontendOrigin,
    REACT_APP_DOMAIN: frontendOrigin,
    REACT_APP_RPC_USE_BACKEND_PROXY: 'true',
    REACT_APP_RPC_PROXY_APPEND_FALLBACKS: 'false',
    REACT_APP_DEV_RPC_STUB_URL: '',
    REACT_APP_LOCAL_ANVIL_FORK: 'true',
    REACT_APP_LOCAL_ANVIL_RPC_1: `http://127.0.0.1:${CYPRESS_HARDHAT_PORT}`,
    REACT_APP_LOCAL_ANVIL_RPC_8453: 'http://127.0.0.1:8546',
    GAS_ESTIMATE_RPC_URL: `http://127.0.0.1:${CYPRESS_HARDHAT_PORT}`,
    REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
    ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
    REACT_APP_STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
    STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
    REACT_APP_GATING_USE_LOCAL: '1',
    GATING_USE_LOCAL: '1',
  }
}

/** Statsig local proxy + quiet backend flags for full-stack wallet Cypress runs. */
export function buildCypressWalletStackEnv(baseEnv = process.env) {
  const backendPort = resolveBackendPort()
  const backendOrigin = `http://127.0.0.1:${backendPort}`
  return stripPlaywrightNodeOptions({
    ...baseEnv,
    NODE_ENV: 'development',
    CYPRESS_E2E: '1',
    IS_E2E_TEST: 'true',
    SKIP_CACHE_WARMUP: 'true',
    DISABLE_CACHE: 'true',
    LOG_LEVEL: 'info',
    GRAPHQL_LOG_LEVEL: 'concise',
    BACKEND_PORT: String(backendPort),
    BACKEND_ORIGIN: backendOrigin,
    REACT_APP_BACKEND_BASE_URL: backendOrigin,
    // Cypress-hardhat owns 8545/8546; do not let backend bootstrapLocalRpcChain bind them (see playwright/start-backend-e2e.mjs).
    AUTO_START_LOCAL_RPC_CHAIN: 'false',
    BACKEND_CLI_QUIET_STARTUP: '1',
    UNITAGS_USE_LOCAL: baseEnv.UNITAGS_USE_LOCAL ?? 'true',
    ...buildCypressSharedBrowserEnv(baseEnv),
  })
}

/** CRA dev server env (Windows-safe — no nested cross-env). */
export function buildCypressFrontendCraEnv(baseEnv) {
  return stripPlaywrightNodeOptions({
    ...buildCypressWalletStackEnv(baseEnv),
    BROWSER: 'none',
    CI: 'false',
    NODE_OPTIONS: mergeNodeOptions('--no-deprecation --max-old-space-size=12288'),
  })
}

/**
 * Windows shells may omit System32 / PowerShell from PATH; cypress-hardhat spawns PowerShell.
 * @param {NodeJS.ProcessEnv} env
 */
export function ensureWindowsShellPath(env) {
  if (process.platform !== 'win32') {
    return env
  }
  const next = { ...env }
  const systemRoot = next.SystemRoot || 'C:\\Windows'
  const pathDirs = [`${systemRoot}\\System32`, `${systemRoot}\\System32\\WindowsPowerShell\\v1.0`]
  const currentPath = next.PATH || next.Path || ''
  let merged = currentPath
  for (const dir of pathDirs) {
    if (!merged.toLowerCase().includes(dir.toLowerCase())) {
      merged = `${merged};${dir}`
    }
  }
  next.PATH = merged
  next.Path = merged
  return next
}
