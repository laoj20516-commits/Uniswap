/**
 * Playwright webServer frontend entry (Windows-safe, no shell `cross-env` in command).
 *
 * Mirrors `yarn start` env without relying on Playwright spawning cross-env on Windows.
 *
 * Reuse warm dev server (Tamagui ~52s cold → ~6s warm): Terminal 1 `yarn playwright:e2e:stack`
 * → `[Frontend] stack readiness OK`; Terminal 2 `yarn playwright:preflight:stack` then `yarn playwright:test …`.
 * Do not run `playwright:cleanup` between runs; `.tamagui/` + webpack cache must stay on disk.
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startE2eStackReadinessReporter } from './e2e-stack-readiness-reporter.mjs'
import {
  mergeNodeOptions,
  resolveNodePackageScript,
  spawnLongRunningProcess,
  stripPlaywrightNodeOptions,
} from './e2e-process-utils.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')

// Parity with `yarn start` → `prestart` → `ensure:permit2-sdk-dist` (this entry calls craco directly).
const ensurePermit2 = spawnSync(process.execPath, [path.join(webAppRoot, 'scripts', 'ensure-permit2-sdk-dist.mjs')], {
  cwd: webAppRoot,
  stdio: 'inherit',
  env: process.env,
})
if (ensurePermit2.status !== 0) {
  process.exit(ensurePermit2.status ?? 1)
}

const frontendPort = Number.parseInt(process.env.PLAYWRIGHT_WEB_PORT || process.env.PORT || '3000', 10)
const baseURL = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || `http://localhost:${frontendPort}`).replace(
  /\/$/,
  '',
)

const anvilPort = Number.parseInt(process.env.ANVIL_PORT || '8545', 10)
const backendPort = Number.parseInt(process.env.BACKEND_PORT || '4000', 10)
const backendOrigin = `http://127.0.0.1:${backendPort}`

const childEnv = stripPlaywrightNodeOptions({
  ...process.env,
  NODE_ENV: 'development',
  BROWSER: 'none',
  PLAYWRIGHT_E2E: '1',
  REACT_APP_PLAYWRIGHT_E2E: '1',
  // Persist Tamagui `.tamagui/` + webpack/babel caches between E2E runs (2nd compile ~6s vs ~52s Tamagui cold).
  TAMAGUI_TARGET: 'web',
  // Silence per-request proxy logs (compact default still floods piped Playwright stdio on Windows).
  SETUP_PROXY_LOG: 'off',
  // E2E asserts in-app UI, not SSR og:meta. Skip /explore/tokens|pools → backend meta proxy so deep
  // routes use webpack historyApiFallback (same as craco `index: '/'`). Backend fetchIndexHtml still
  // hardened for dev when SSR is enabled; e2e-ready also probes a deep TDP path when SSR stays on.
  SETUP_PROXY_SKIP_SSR_META: '1',
  PORT: String(frontendPort),
  DOMAIN: baseURL,
  REACT_APP_DOMAIN: baseURL,
  BACKEND_PORT: String(backendPort),
  BACKEND_ORIGIN: backendOrigin,
  REACT_APP_BACKEND_BASE_URL: backendOrigin,
  // Cypress wallet harness parity (`cypress/scripts/cypress-env.mjs` → buildCypressSharedBrowserEnv).
  REACT_APP_RPC_USE_BACKEND_PROXY: 'true',
  REACT_APP_RPC_PROXY_APPEND_FALLBACKS: 'false',
  // `.env.defaults` points /api/rpc at rpc-stub :4001; Playwright stack uses full backend POST /api/rpc → Anvil.
  REACT_APP_DEV_RPC_STUB_URL: '',
  REACT_APP_LOCAL_ANVIL_FORK: 'true',
  REACT_APP_LOCAL_ANVIL_RPC_1: `http://127.0.0.1:${anvilPort}`,
  // Mainnet-only stack: Base uses `/api/rpc?chainId=8453` → backend live Base RPCs (no :8546 Anvil).
  REACT_APP_LOCAL_ANVIL_RPC_8453: '',
  GAS_ESTIMATE_RPC_URL: `http://127.0.0.1:${anvilPort}`,
  REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
  ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
  // Local backend Statsig (setupProxy → :4000/v1/statsig-proxy), not /api/gating production gateway.
  REACT_APP_STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
  STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
  REACT_APP_GATING_USE_LOCAL: '1',
  GATING_USE_LOCAL: '1',
  // Same-origin ConnectRPC + unitags → setupProxy → backend (avoid cross-origin 127.0.0.1:4000 in browser).
  // Embedded wallet local-stub E2E (Challenge, ListAuthenticators, ExportSeedPhrase) requires this `/v2` proxy.
  API_BASE_URL_V2_OVERRIDE: '/v2',
  UNITAGS_API_URL_OVERRIDE: '/api/unitags',
  REACT_APP_UNITAGS_API_URL_OVERRIDE: '/api/unitags',
  // Playwright route stubs target live Connect `/v2` (not static `/connect-rest-fixtures`); matches `.env.defaults` + Cypress stack.
  REACT_APP_CONNECT_REST_EXPLORE_SOURCE: 'backend',
  // GraphQL TokenPrice / chart stale E2E must hit mocked operations — not static chartPriceFixture.
  REACT_APP_CHART_PRICE_FIXTURE: '0',
  // Limit tab market price must request LIMIT_ORDER (pairs with backend QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER).
  REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER: 'true',
  NODE_OPTIONS: mergeNodeOptions('--no-deprecation --max-old-space-size=12288'),
})

const cracoCli = resolveNodePackageScript(webAppRoot, '@craco/craco', 'dist/bin/craco.js')

startE2eStackReadinessReporter({
  serviceName: 'Frontend',
  probes: [{ label: 'e2e-ready', url: `${baseURL}/__dev/e2e-ready`, required: true }],
})

spawnLongRunningProcess({
  label: 'playwright/start-frontend-e2e',
  serviceName: 'Frontend',
  cwd: webAppRoot,
  command: cracoCli.command,
  args: [...cracoCli.args, 'start'],
  env: childEnv,
})
