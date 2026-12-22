/**
 * Playwright webServer Anvil entry (Windows-safe).
 *
 * Must run before backend/frontend webServers: Playwright plugin setup runs before
 * globalSetup, so Anvil cannot live in playwright-global-setup.mjs without racing
 * backend RPC (Infura 429 / fork exit 1). Uses production run-anvil-fork.mjs.
 *
 * Fork upstream selection mirrors production routing-api FallbackHandler conceptually:
 * `anvilForkUrlCandidates.mjs` + `probeRpcUrl.mjs` (startup probe), not runtime UniJsonRpcProvider.
 * Do not replace this path with smart-order-router `run-integ-shards.mjs` (single URL, no prepare/bytecode).
 *
 * Env load order matches `run-anvil-fork.mjs`: `.env.defaults` → `.env` → `.env.local`, then
 * `process.env` wins — so repo-root `.env.local` `PLAYWRIGHT_ANVIL_FORK_URL` is honored without
 * requiring the shell to pre-export it.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRejectedPlaywrightE2eForkUrl } from '../scripts/anvilForkUrlCandidates.mjs'
import { spawnLongRunningProcess, stripPlaywrightNodeOptions } from './e2e-process-utils.mjs'
import {
  DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL,
  resolvePlaywrightAnvilForkUrl,
} from './resolve-playwright-anvil-fork-url.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const monorepoRoot = path.resolve(webAppRoot, '..', '..')

/** @param {string} filePath @returns {Record<string, string>} */
function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const raw = readFileSync(filePath, 'utf-8')
  /** @type {Record<string, string>} */
  const out = {}
  for (const line of raw.split(/\r?\n/)) {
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

/**
 * Same merge as `run-anvil-fork.mjs` / `runPrepareAnvilTestWallets.mjs`.
 * @returns {NodeJS.ProcessEnv}
 */
function loadPlaywrightAnvilEnv() {
  const fileEnv = {
    ...parseDotEnvFile(path.join(monorepoRoot, '.env.defaults')),
    ...parseDotEnvFile(path.join(monorepoRoot, '.env')),
    ...parseDotEnvFile(path.join(monorepoRoot, '.env.local')),
  }
  return { ...fileEnv, ...process.env }
}

const anvilEnv = loadPlaywrightAnvilEnv()
const explicitPlaywrightForkUrl = anvilEnv.PLAYWRIGHT_ANVIL_FORK_URL?.trim()
const resolvedPlaywrightForkUrl = resolvePlaywrightAnvilForkUrl(anvilEnv)

const childEnv = stripPlaywrightNodeOptions({
  ...anvilEnv,
  PLAYWRIGHT_E2E: '1',
  UNISWAP_MONOREPO_ROOT: monorepoRoot,
  ANVIL_PROBE_FORK_URLS: anvilEnv.ANVIL_PROBE_FORK_URLS ?? 'true',
  ANVIL_PREFER_ENV_RPC_FOR_FORK: '0',
  // anvil.exe + HTTP_PROXY from .env.local often TLS-handshake-eof; Playwright uses direct + archive fallback RPC.
  ANVIL_SKIP_FILE_ENV_PROXY: '1',
  // Stable pin → reuse ~/.foundry/.../storage.json (ignore .env.defaults AUTO_REFRESH=true).
  // Shell may opt in with ANVIL_AUTO_REFRESH_PINNED_LOCAL=true.
  ANVIL_AUTO_REFRESH_PINNED_LOCAL: process.env.ANVIL_AUTO_REFRESH_PINNED_LOCAL ?? 'false',
  // Swap / Permit2 E2E require Cypress-parity Permit2→UR slots in the prepare snapshot (see testWallet.ts).
  REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
  ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
  // forkWarmup.ts caches USDT/USDC/WETH balanceOf at boot — reduces anvil_setStorageAt upstream fetch.
  ANVIL_PREPARE_SKIP_FORK_WARMUP: anvilEnv.ANVIL_PREPARE_SKIP_FORK_WARMUP ?? '0',
  ANVIL_FORK_RETRIES: anvilEnv.ANVIL_FORK_RETRIES ?? '10',
  ANVIL_FORK_RETRY_BACKOFF: anvilEnv.ANVIL_FORK_RETRY_BACKOFF ?? '1000',
  ANVIL_FORK_TIMEOUT_MS: anvilEnv.ANVIL_FORK_TIMEOUT_MS ?? '120000',
  ANVIL_GAS_LIMIT: anvilEnv.ANVIL_GAS_LIMIT ?? '30000000',
})

// Dev `.env.local` MAINNET_RPC_URL is often Infura — single-URL `--pinned` forks 429 under Permit2 load.
delete childEnv.ANVIL_FORK_URL
delete childEnv.MAINNET_RPC_URL
delete childEnv.ETH_RPC_URL
delete childEnv.RPC_URL_1

if (
  explicitPlaywrightForkUrl &&
  explicitPlaywrightForkUrl !== resolvedPlaywrightForkUrl &&
  isRejectedPlaywrightE2eForkUrl(explicitPlaywrightForkUrl)
) {
  console.warn(
    `[playwright/start-anvil-e2e] rejecting flaky/Infura PLAYWRIGHT_ANVIL_FORK_URL=${explicitPlaywrightForkUrl}; probe preserves stable E2E priority (${DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL} first)`,
  )
} else if (explicitPlaywrightForkUrl && explicitPlaywrightForkUrl === resolvedPlaywrightForkUrl) {
  childEnv.ANVIL_FORK_URL = resolvedPlaywrightForkUrl
}

spawnLongRunningProcess({
  label: 'playwright/start-anvil-e2e',
  serviceName: 'Anvil',
  cwd: webAppRoot,
  command: process.execPath,
  args: [path.join(webAppRoot, 'scripts', 'run-anvil-fork.mjs'), 'mainnet', '--pinned'],
  env: childEnv,
})

if (explicitPlaywrightForkUrl && childEnv.ANVIL_FORK_URL) {
  console.log(`[playwright/start-anvil-e2e] ANVIL_FORK_URL=${childEnv.ANVIL_FORK_URL} (PLAYWRIGHT_ANVIL_FORK_URL)`)
} else {
  console.log(
    `[playwright/start-anvil-e2e] fork URLs: probe keeps E2E candidate order (${DEFAULT_PLAYWRIGHT_ANVIL_FORK_URL} first when healthy); gas-limit=${childEnv.ANVIL_GAS_LIMIT}; disable-block-gas-limit; fork-bootstrap probe; flaky tiers excluded; dev MAINNET_RPC_URL ignored`,
  )
}
