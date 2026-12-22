/**
 * Playwright webServer backend entry (Windows-safe, no shell / cross-env chain).
 *
 * - Skips AUTO_START_LOCAL_RPC_CHAIN (Anvil is started by the first Playwright webServer entry).
 * - SKIP_CACHE_WARMUP=true skips pre-listen GraphQL warmup and post-listen cron (Playwright ExploreStats warmup still runs after listen).
 * - SearchTokensWeb for legacy navbar search is warmed in-process after HTTP listen when PLAYWRIGHT_E2E=1 (see playwrightSearchWarmupOnStartup.ts; soft-fail, never blocks GraphQL mount).
 * - PLAYWRIGHT_E2E=1 makes ormconfig use SQLite immediately (avoids Postgres TCP hang during permit2 import).
 * - Enables UniswapX local cosigner + Anvil filler by default (`UNISWAPX_LOCAL_COSIGNER` /
 *   `UNISWAPX_LOCAL_FILL_*`). Live-fill E2E is on for local warm `yarn playwright:test`; CI
 *   opts in via `UNISWAPX_E2E_LIVE_FILL=1` / `yarn playwright:test:uniswapx-live-fill`.
 * - PLAYWRIGHT_EXPLORE_WARMUP_MODE=fixtures|compute|auto (default auto): isolated worker verifies fixtures or cold-computes ExploreStats.
 * - Runs sync-csp + tsx (default) so long E2E suites are stable without nodemon recirculation.
 *   Set PLAYWRIGHT_BACKEND_WATCH=1 to match `backend` `yarn dev` (nodemon --watch src).
 * - Backend logs: winston File transport → `PLAYWRIGHT_RUN_DIR/logs/backend.log` at level `http`
 *   (per-request `requestLogger` lines). Wrapper keeps mirrorOutput:false to avoid Windows EPIPE.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import { startE2eStackReadinessReporter } from './e2e-stack-readiness-reporter.mjs'
import { resolvePlaywrightRunDiaryRunDirFromPointer } from './run-diary.cjs'
import {
  mergeNodeOptions,
  resolveNodePackageScript,
  runNodeScriptOrExit,
  spawnLongRunningProcess,
  stripPlaywrightNodeOptions,
} from './e2e-process-utils.mjs'
import { materializeCrossMirrorCopies } from '../scripts/utils/mirrorLogoFallback.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const backendRoot = path.resolve(__dirname, '../../../backend')
const backendPort = Number.parseInt(process.env.BACKEND_PORT || '4000', 10)
const embeddedWalletStubStorePath = path.join(backendRoot, '.local', 'embedded-wallet-playwright-stub.json')
const unitagsLocalPersistPath = path.join(backendRoot, '.local', 'unitags-playwright-local.json')

try {
  fs.unlinkSync(embeddedWalletStubStorePath)
} catch {
  /* fresh store each Playwright backend boot */
}
try {
  fs.unlinkSync(unitagsLocalPersistPath)
} catch {
  /* fresh unitags store each Playwright backend boot (fixed EW address reclaims each signup) */
}

// Diary 20260809-144239: missing Explore CoinGecko mirrors → image-proxy ~7s event-loop stall → Anvil Slow RPC.
const mirrorStats = materializeCrossMirrorCopies([
  path.join(webAppRoot, 'public', 'web'),
  path.join(backendRoot, 'src', 'web'),
])
if (mirrorStats.written > 0) {
  console.log(
    `[playwright/start-backend-e2e] materialized ${mirrorStats.written} web mirror logo(s) (skipped=${mirrorStats.skipped}, missingSource=${mirrorStats.missingSource})`,
  )
}

const frontendPort = Number.parseInt(process.env.PLAYWRIGHT_WEB_PORT || process.env.PORT || '3000', 10)
const baseURL = (process.env.REACT_APP_DOMAIN || process.env.DOMAIN || `http://localhost:${frontendPort}`).replace(
  /\/$/,
  '',
)
const anvilPort = Number.parseInt(process.env.ANVIL_PORT || '8545', 10)
const anvilMainnetRpc = `http://127.0.0.1:${anvilPort}`
const backendOrigin = `http://127.0.0.1:${backendPort}`

const playwrightRunDir = process.env.PLAYWRIGHT_RUN_DIR?.trim() || resolvePlaywrightRunDiaryRunDirFromPointer()

ensurePlaywrightLoopbackBypassesProxy()

const childEnv = stripPlaywrightNodeOptions({
  ...process.env,
  ...(playwrightRunDir ? { PLAYWRIGHT_RUN_DIR: playwrightRunDir } : {}),
  NODE_ENV: 'development',
  PLAYWRIGHT_E2E: '1',
  IS_E2E_TEST: 'true',
  SKIP_CACHE_WARMUP: 'true',
  // Keep in-memory exploreStats / localData indexes warm within a Playwright run (matches production cache-on).
  // Full startup warmup stays off via SKIP_CACHE_WARMUP; do not set DISABLE_CACHE here — cold ExploreStats per chain
  // exceeds the frontend ConnectRPC timeout when every request recomputes without cache.
  // Keep swap-critical warmup (AlphaRouter + graph pools) — avoids 30s+ cold POST /v1/quote on first E2E fill.
  // Full GraphQL ExploreStats warmup stays off via SKIP_CACHE_WARMUP.
  // Closed-loop E2E: do not block TokenPrice/TokenWeb on production interface GraphQL when
  // local historicalPrice windows are stale (Playwright diary: Arbitrum WETH OHLC ~7.7s).
  // Production tier C still enables upstream via .env.defaults outside this launcher.
  TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED:
    process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED ?? 'false',
  DISABLE_SWAP_WARMUP: process.env.DISABLE_SWAP_WARMUP ?? 'false',
  // routing-api SingleJsonRpcProvider / bounded SOR parity: fail fast → local generateQuote fallback.
  ALPHA_ROUTER_TIMEOUT_MS: process.env.ALPHA_ROUTER_TIMEOUT_MS ?? '8000',
  QUOTE_ANVIL_E2E_FAST_PATH: process.env.QUOTE_ANVIL_E2E_FAST_PATH ?? 'true',
  // Skip AlphaRouter on Anvil by default — local generateQuote + fork pool refresh for swap UI quotes.
  QUOTE_ANVIL_LOCAL_FIRST: process.env.QUOTE_ANVIL_LOCAL_FIRST ?? 'true',
  QUOTE_ANVIL_SKIP_GAS_PROBE: process.env.QUOTE_ANVIL_SKIP_GAS_PROBE ?? 'true',
  // Refresh pool slot0/reserves from the fork so classic routes validate in the swap form.
  QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH: process.env.QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH ?? 'false',
  AUTO_START_LOCAL_RPC_CHAIN: 'false',
  BACKEND_CLI_QUIET_STARTUP: '1',
  LOG_LEVEL: 'info',
  GRAPHQL_LOG_LEVEL: 'concise',
  PORT: String(frontendPort),
  DOMAIN: baseURL,
  REACT_APP_DOMAIN: baseURL,
  META_PAGE_BASE_URL: baseURL,
  BACKEND_PORT: String(backendPort),
  BACKEND_ORIGIN: backendOrigin,
  REACT_APP_BACKEND_BASE_URL: backendOrigin,
  GATING_USE_LOCAL: '1',
  REACT_APP_GATING_USE_LOCAL: '1',
  REACT_APP_STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
  STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
  NODE_OPTIONS: mergeNodeOptions('--no-deprecation --max-old-space-size=8192'),
  // Cypress wallet stack parity (`cypress/scripts/cypress-env.mjs` → buildCypressWalletStackEnv).
  REACT_APP_LOCAL_ANVIL_FORK: 'true',
  REACT_APP_LOCAL_ANVIL_RPC_1: anvilMainnetRpc,
  // Mainnet-only stack: do not pin Base to :8546 (Anvil Base is not started).
  // Unset any inherited REACT_APP_LOCAL_ANVIL_RPC_8453 so exclusive mode falls back to live Base RPCs.
  REACT_APP_LOCAL_ANVIL_RPC_8453: '',
  GAS_ESTIMATE_RPC_URL: anvilMainnetRpc,
  // Playwright wallet traffic uses POST /api/rpc — pin to Anvil only (no live-mainnet fallback when circuits open).
  RPC_LOCAL_NODE_EXCLUSIVE: '1',
  RPC_LOCAL_NODE_URL: anvilMainnetRpc,
  // Bound Anvil JSON-RPC concurrency (not exclusive mutex). Mutex queued browser /api/rpc 10s+.
  // Diary 20260809-100913 used 2 while Multicall storage was still cold (Alchemy aborts).
  // Connect warmup now primes useBestToken + wagmi batch + bridge bytecode; default 6 matches
  // production-like parallel /api/rpc (diary 20260809-175958: concurrency=2 queued Multicall ~6.7s).
  ANVIL_E2E_RPC_CONCURRENCY: process.env.ANVIL_E2E_RPC_CONCURRENCY ?? '6',
  // Do not inherit .env.defaults RPC_PROXY_FETCH_TIMEOUT_MS=30000 onto exclusive Anvil loopback
  // (diary 20260809-093520: Multicall3 eth_call ~20s Slow Request). Dedicated knobs in rpcProxy.
  RPC_PROXY_ANVIL_FETCH_TIMEOUT_MS: process.env.RPC_PROXY_ANVIL_FETCH_TIMEOUT_MS ?? '8000',
  RPC_PROXY_REMOTE_FETCH_TIMEOUT_MS: process.env.RPC_PROXY_REMOTE_FETCH_TIMEOUT_MS ?? '2500',
  // Override `.env` Alchemy/Infura MAINNET_* so exclusive lists never offer a remote 2nd hop.
  MAINNET_RPC_URL: anvilMainnetRpc,
  ETH_RPC_URL: anvilMainnetRpc,
  RPC_URL_1: anvilMainnetRpc,
  RPC_URL: anvilMainnetRpc,
  // UniswapX local settlement closed loop (DUTCH_V2 RFQ cosign → Anvil reactor.execute → markFilled).
  // Stubbed UniswapXV2.e2e still intercepts /rfq|/orders; live-fill runs by default on local warm stack.
  UNISWAPX_LOCAL_COSIGNER: process.env.UNISWAPX_LOCAL_COSIGNER ?? '1',
  UNISWAPX_LOCAL_FILL_ENABLED: process.env.UNISWAPX_LOCAL_FILL_ENABLED ?? '1',
  UNISWAPX_LOCAL_FILL_RPC_URL: process.env.UNISWAPX_LOCAL_FILL_RPC_URL ?? anvilMainnetRpc,
  // Production SLA: 2s per RPC op on Anvil, 12s handler deadline (see approvalConfig E2E defaults).
  APPROVAL_ALLOWANCE_CHECK_TIMEOUT: process.env.APPROVAL_ALLOWANCE_CHECK_TIMEOUT ?? '2000',
  APPROVAL_REQUEST_DEADLINE_MS: process.env.APPROVAL_REQUEST_DEADLINE_MS ?? '12000',
  APPROVAL_RPC_PROVIDER_HTTP_TIMEOUT_MS: process.env.APPROVAL_RPC_PROVIDER_HTTP_TIMEOUT_MS ?? '2000',
  // Positions: Anvil exclusive already skips indexed lookups in positionsDataSourcePolicy;
  // caps keep non-Anvil fail-fast if env turns exclusivity off.
  LIST_POSITIONS_SUBGRAPH_TIMEOUT_CEILING_MS: process.env.LIST_POSITIONS_SUBGRAPH_TIMEOUT_CEILING_MS ?? '1500',
  GET_POSITION_API_TIMEOUT_CEILING_MS: process.env.GET_POSITION_API_TIMEOUT_CEILING_MS ?? '1500',
  GET_POSITION_USE_EXTERNAL_API: process.env.GET_POSITION_USE_EXTERNAL_API ?? 'false',
  GET_POSITION_API_ENABLED: process.env.GET_POSITION_API_ENABLED ?? 'false',
  LIST_POSITIONS_USE_SUBGRAPH: process.env.LIST_POSITIONS_USE_SUBGRAPH ?? 'false',
  POSITIONS_V4_TOKEN_ID_ONCHAIN_FIRST: process.env.POSITIONS_V4_TOKEN_ID_ONCHAIN_FIRST ?? 'true',
  NO_PROXY: process.env.NO_PROXY,
  no_proxy: process.env.no_proxy,
  UNITAGS_USE_LOCAL: process.env.UNITAGS_USE_LOCAL ?? 'true',
  UNITAGS_LOCAL_PERSIST_FILE: process.env.UNITAGS_LOCAL_PERSIST_FILE ?? unitagsLocalPersistPath,
  // Limit market-price quotes: force LIMIT_ORDER (pairs with frontend REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER).
  QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER: process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER ?? 'true',
  // Diary 20260809-131607: GRAPH_POOL default 5m expired mid TokenExplore→Limit (~26m) → MISS/BUILD ~8s /api/quote.
  // Align with production routing graph lifetime for long warm-stack Playwright diaries.
  GRAPH_POOL_CACHE_TTL: process.env.GRAPH_POOL_CACHE_TTL ?? String(30 * 60 * 1000),
  // Per-chain ExploreStats: local price history only (no GraphQL/rewards fan-out on cold cache).
  EXPLORE_STATS_PER_CHAIN_SKIP_HEAVY: 'true',
  TOKEN_PROJECTS_UPSTREAM_ENABLED: 'false',
  FEEDATA_EXTERNAL_API_ENABLED: 'false',
  PROTECTION_EXTERNAL_API_ENABLED: 'false',
  // Connect ExploreStats served from connect-rest-fixtures; warmup runs in an isolated worker process.
  CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE: '1',
  // Warmup worker mode: fixtures (fast) | compute | auto. Default fixtures — verify committed connect-rest-fixtures only.
  // Set PLAYWRIGHT_EXPLORE_WARMUP_MODE=compute to exercise real cold getExploreStats in E2E.
  PLAYWRIGHT_EXPLORE_WARMUP_MODE: process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE ?? 'fixtures',
  // Fresh passkey store per Playwright run; `EMBEDDED_WALLET_LOCAL_STUB=true` comes from repo `.env.defaults`.
  EMBEDDED_WALLET_LOCAL_STUB_STORE_PATH: embeddedWalletStubStorePath,
  // WebAuthn rpID = web relying party (popup / CreateWallet), never chrome-extension:// hostname.
  EMBEDDED_WALLET_LOCAL_RP_ID: process.env.EMBEDDED_WALLET_LOCAL_RP_ID ?? 'localhost',
})

if (!fs.existsSync(backendRoot)) {
  console.error(`[playwright/start-backend-e2e] backend directory not found: ${backendRoot}`)
  process.exit(1)
}

runNodeScriptOrExit(
  'playwright/start-backend-e2e',
  'Backend',
  backendRoot,
  path.join(backendRoot, 'scripts', 'sync-csp.mjs'),
  childEnv,
)

const tsxCli = resolveNodePackageScript(backendRoot, 'tsx', 'dist/cli.mjs')
// Default off for long E2E suites (avoids mid-run nodemon restarts). Opt in: PLAYWRIGHT_BACKEND_WATCH=1.
const backendWatchEnabled = process.env.PLAYWRIGHT_BACKEND_WATCH === '1'
const nodemonCli = backendWatchEnabled
  ? resolveNodePackageScript(backendRoot, 'nodemon', 'bin/nodemon.js')
  : null
// Absolute `node …/tsx … src/index.ts` — Windows-safe; no PATH/`yarn exec` dependency inside nodemon --exec.
const tsxExec = [tsxCli.command, ...tsxCli.args, 'src/index.ts']
  .map((part) => (/\s/.test(part) ? `"${part}"` : part))
  .join(' ')

startE2eStackReadinessReporter({
  serviceName: 'Backend',
  probes: [
    { label: 'health', url: `${backendOrigin}/health` },
    { label: 'explore', url: `${backendOrigin}/health/explore` },
    { label: 'startup', url: `${backendOrigin}/health/startup`, required: false },
  ],
})

spawnLongRunningProcess({
  label: 'playwright/start-backend-e2e',
  serviceName: 'Backend',
  cwd: backendRoot,
  command: nodemonCli ? nodemonCli.command : tsxCli.command,
  args: nodemonCli
    ? [...nodemonCli.args, '--watch', 'src', '--ext', 'ts', '--exec', tsxExec]
    : [...tsxCli.args, 'src/index.ts'],
  env: childEnv,
  // Backend Winston writes to PLAYWRIGHT_RUN_DIR/logs/backend.log; do not pipe tsx/nodemon stdio (see logger.ts).
  mirrorOutput: false,
})
