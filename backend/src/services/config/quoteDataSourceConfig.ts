/**
 * Quote pool / RPC data-source flags shared by quoteService, multihop, v4PoolService, and rpc.
 */
import { isQuoteProbeSwapperAddress } from '../../constants/chainAddresses.js'
import { isLocalDataOnlyMode } from '../../config/localDataPreference.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * Playwright / Cypress wallet stack: quotes and swaps execute on pinned Anvil only
 * (`start-backend-e2e.mjs`: REACT_APP_LOCAL_ANVIL_FORK + RPC_LOCAL_NODE_EXCLUSIVE).
 * Prefers local generateQuote + capped on-chain pool refresh (SOR optional via QUOTE_ANVIL_LOCAL_FIRST).
 */
export function isLocalAnvilForkExclusiveQuoteMode(): boolean {
  return (
    process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true' &&
    process.env.RPC_LOCAL_NODE_EXCLUSIVE === '1'
  )
}

function anvilForkExclusiveQuoteFastPathEnabled(): boolean {
  return parseServiceEnvBool('QUOTE_ANVIL_E2E_FAST_PATH', true)
}

/** Lower SOR multicall fan-out on single-process Anvil (Playwright Permit2 / swap E2E). */
export function shouldUseAnvilE2eQuoteBatchThrottling(): boolean {
  return isLocalAnvilForkExclusiveQuoteMode() && anvilForkExclusiveQuoteFastPathEnabled()
}

/** Subgraph-first pool lookup when tier C / production alignment (not USE_LOCAL_ONLY). */
export function shouldUseSubgraphFirstForQuote(): boolean {
  return !isLocalDataOnlyMode() && process.env.QUOTE_USE_SUBGRAPH_FIRST === 'true'
}

/**
 * On-chain quote probes (V4 quoter, pool refresh, AlphaRouter) should use live RPC instead of
 * pinned Anvil fork when subgraph-first is enabled, unless QUOTE_PREFER_LIVE_RPC=false explicitly.
 */
export function shouldPreferLiveRpcForQuotes(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return false
  }
  const explicit = process.env.QUOTE_PREFER_LIVE_RPC?.trim()
  if (explicit !== undefined && explicit !== '') {
    return parseServiceEnvBool('QUOTE_PREFER_LIVE_RPC', false)
  }
  return shouldUseSubgraphFirstForQuote()
}

/**
 * Tier A 本地池模式：默认跳过链上 slot0/reserves 刷新。
 * Tier C 子图优先：默认跳过（子图已带 sqrtPrice/liquidity），可用 QUOTE_SUBGRAPH_SKIP_ONCHAIN_POOL_REFRESH=false 打开。
 * Anvil exclusive：默认 *不*跳过 — fork slot0/liquidity 必须与 pinned block 对齐，否则 DAI/USDT 等稳定币对无有效 route。
 */
export function shouldSkipOnChainPoolRefreshForQuote(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return parseServiceEnvBool('QUOTE_ANVIL_SKIP_ONCHAIN_POOL_REFRESH', false)
  }
  if (isLocalDataOnlyMode()) {
    return parseServiceEnvBool('QUOTE_LOCAL_SKIP_ONCHAIN_REFRESH', true)
  }
  if (shouldUseSubgraphFirstForQuote()) {
    return parseServiceEnvBool('QUOTE_SUBGRAPH_SKIP_ONCHAIN_POOL_REFRESH', true)
  }
  return false
}

/**
 * Quote 生成阶段跳过 gas probe（非 swap 的 eth_estimateGas）。
 * 仅影响 quoteService.generateQuote 内部探测；createSwapService 对真实钱包仍走链上 estimateGas。
 */
/**
 * Classic quote JSON gasEstimates attachment (eth_estimateGas fan-out).
 * Disabled on Anvil E2E by default — swap step still estimates gas; quote SLA stays under frontend debounce.
 */
export function shouldAttachGasEstimatesOnQuoteResponse(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return parseServiceEnvBool('QUOTE_ANVIL_ATTACH_GAS_ESTIMATES', false)
  }
  const raw = process.env.QUOTE_ATTACH_GAS_ESTIMATES
  if (raw === undefined || raw === '') {
    return process.env.USE_LOCAL_ONLY !== 'true'
  }
  return parseServiceEnvBool('QUOTE_ATTACH_GAS_ESTIMATES', true)
}

export function shouldSkipSwapGasSimulationForQuote(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return parseServiceEnvBool('QUOTE_ANVIL_SKIP_GAS_PROBE', anvilForkExclusiveQuoteFastPathEnabled())
  }
  if (isLocalDataOnlyMode()) {
    return parseServiceEnvBool('QUOTE_LOCAL_SKIP_GAS_PROBE', true)
  }
  if (shouldUseSubgraphFirstForQuote()) {
    return parseServiceEnvBool('QUOTE_SKIP_SWAP_GAS_SIMULATION', true)
  }
  return false
}

/**
 * 探针 / 未连接 sender：跳过 eth_estimateGas，仍走 quote.gasUseEstimate×1.2 + getFeeData（见 resolveClassicGasEstimates）。
 */
export function shouldUseQuoteFieldGasEstimatesOnly(sender?: string): boolean {
  return Boolean(sender && isQuoteProbeSwapperAddress(sender))
}

/**
 * Local Trading API closed loop: generateQuote first (classic route + UniswapX wrap from that
 * route). Escalate empty V4/MIXED classics to AlphaRouter — same as official routing-api fallback,
 * without a live-gateway hop. QUOTE_FORCE_ALPHA_ROUTER=true runs SOR first.
 * Anvil exclusive + fast path：默认 local-first — AlphaRouter multicall 会拖垮单进程 Anvil，
 * 导致 Permit2 nonce / UI swap quote 饿死（见 production-smoke 20260714-014032）。
 *
 * Non-Anvil: default alpha-router (SOR-first via {@link getUnifiedRoutingQuoteProvider}).
 * Opt into local multihop-first with QUOTE_LOCAL_FIRST=true or UNIFIED_ROUTING_QUOTE_PROVIDER=local.
 */
export function shouldUseLocalGenerateQuoteWithoutSor(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return parseServiceEnvBool('QUOTE_ANVIL_LOCAL_FIRST', anvilForkExclusiveQuoteFastPathEnabled())
  }
  if (parseServiceEnvBool('QUOTE_FORCE_ALPHA_ROUTER', false)) {
    return false
  }
  if (parseServiceEnvBool('QUOTE_LOCAL_FIRST', false)) {
    return true
  }
  const provider = (process.env.UNIFIED_ROUTING_QUOTE_PROVIDER ?? '').trim().toLowerCase()
  if (provider === 'local') {
    return true
  }
  return false
}

/** Warn when classic route build exceeds this threshold (ms). Override: QUOTE_SLOW_ROUTE_BUILD_MS. */
export function getSlowRouteBuildingWarnThresholdMs(): number {
  const explicit = Number.parseInt(process.env.QUOTE_SLOW_ROUTE_BUILD_MS ?? '', 10)
  if (Number.isFinite(explicit) && explicit > 0) {
    return explicit
  }
  // Warm graphPool + LocalGraphRouteProvider on mainnet is often ~2–3s in local dev.
  if (process.env.NODE_ENV === 'development') {
    return 3_000
  }
  return 500
}

/**
 * Trading API create_swap prefers `universalRouter` over SwapRouter02 `methodParameters`
 * (`swapService.buildTransactionFromClassicQuote`). When Universal Router encode succeeds,
 * skip AlphaRouter.routeWithTrade enrichment (cold-quote SLA + Anvil RPC load).
 *
 * Override: QUOTE_SKIP_SWAPROUTER02_ENRICH_WHEN_UR=false to keep dual enrichment.
 */
export function shouldSkipSwapRouter02EnrichmentWhenUniversalRouterPresent(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return parseServiceEnvBool('QUOTE_ANVIL_SKIP_SWAPROUTER02_ENRICH', true)
  }
  return parseServiceEnvBool('QUOTE_SKIP_SWAPROUTER02_ENRICH_WHEN_UR', true)
}

/**
 * Hard ceiling for POST /v1/quote (and indicative) handler work after validation.
 * Must stay under frontend {@link TRADING_API_CLIENT_TIMEOUT_MS} (10s prod / 20s Playwright E2E).
 * Override: QUOTE_REQUEST_DEADLINE_MS.
 */
export function getQuoteRequestDeadlineMs(): number {
  const explicit = Number.parseInt(process.env.QUOTE_REQUEST_DEADLINE_MS ?? '', 10)
  if (Number.isFinite(explicit) && explicit > 0) {
    return explicit
  }
  const isE2e = process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true'
  // Leave ~1.5s for TLS/proxy under the axios client budget (approval uses the same pattern).
  return isE2e ? 18_500 : 8_500
}

/** Minimum remaining wall budget (ms) required to start AlphaRouter escalation. */
export const MIN_SOR_ESCALATION_BUDGET_MS = 1_000

/** Floor for UniswapX (BEST_PRICE + UNISWAPX_* protocols / UNISWAPX preference) attempt before CLASSIC fallback within one handler SLA. */
export const MIN_UNISWAPX_QUOTE_ATTEMPT_BUDGET_MS = 500

/**
 * Share of {@link getQuoteRequestDeadlineMs} reserved for the first UniswapX attempt.
 * UniswapX miss still returns CLASSIC within the same HTTP deadline — not two full SLAs in series.
 * Override: QUOTE_UNISWAPX_ATTEMPT_BUDGET_SHARE (0–1) or QUOTE_UNISWAPX_ATTEMPT_MAX_MS.
 */
export const DEFAULT_UNISWAPX_QUOTE_ATTEMPT_SHARE = 0.35

/**
 * Remaining handler budget from a shared `performance.now()` deadline (Trading API quote SLA).
 */
export function getRemainingQuoteHandlerBudgetMs(
  handlerDeadlineAt: number,
  floorMs = MIN_UNISWAPX_QUOTE_ATTEMPT_BUDGET_MS,
): number {
  if (!Number.isFinite(handlerDeadlineAt)) {
    return getQuoteRequestDeadlineMs()
  }
  return Math.max(floorMs, Math.floor(handlerDeadlineAt - performance.now()))
}

/**
 * Cap the first UniswapX quote attempt so CLASSIC fallback keeps most of the shared SLA.
 */
export function getUniswapXQuoteAttemptBudgetMs(handlerDeadlineAt: number): number {
  const totalSla = getQuoteRequestDeadlineMs()
  const shareRaw = Number.parseFloat(process.env.QUOTE_UNISWAPX_ATTEMPT_BUDGET_SHARE ?? '')
  const share =
    Number.isFinite(shareRaw) && shareRaw > 0 && shareRaw < 1
      ? shareRaw
      : DEFAULT_UNISWAPX_QUOTE_ATTEMPT_SHARE
  const explicitCap = Number.parseInt(process.env.QUOTE_UNISWAPX_ATTEMPT_MAX_MS ?? '', 10)
  const shareCap = Math.max(MIN_UNISWAPX_QUOTE_ATTEMPT_BUDGET_MS, Math.floor(totalSla * share))
  const configuredCap =
    Number.isFinite(explicitCap) && explicitCap > 0 ? explicitCap : shareCap
  const remaining = getRemainingQuoteHandlerBudgetMs(handlerDeadlineAt)
  return Math.min(remaining, configuredCap)
}

/**
 * Cap SOR / AlphaRouter work so it cannot outlive the Trading API handler deadline.
 * `deadlineAt` is `performance.now()`-based (same clock as {@link withServiceDeadline}).
 * Reserve buffer for catch → keep local empty classic → response validation/mapping.
 */
export function getSorEscalationTimeoutMs(deadlineAt?: number, reserveMs = 1_500): number {
  const configured = Number.parseInt(process.env.ALPHA_ROUTER_TIMEOUT_MS ?? '', 10)
  const configuredOrDefault =
    Number.isFinite(configured) && configured > 0 ? configured : 35_000
  if (deadlineAt == null || !Number.isFinite(deadlineAt)) {
    // Escalation without an explicit handler deadline still must not exceed quote SLA.
    return Math.min(configuredOrDefault, Math.max(MIN_SOR_ESCALATION_BUDGET_MS, getQuoteRequestDeadlineMs() - 1_500))
  }
  const remaining = Math.floor(deadlineAt - performance.now() - reserveMs)
  if (remaining < MIN_SOR_ESCALATION_BUDGET_MS) {
    return 0
  }
  return Math.min(configuredOrDefault, remaining)
}

/**
 * Max concurrent eth_call for pool slot0/reserves refresh (protection against RPC fan-out).
 * Production default 8; Anvil default 4 (single-process fork).
 */
export function getQuotePoolRefreshConcurrency(): number {
  const fallback = isLocalAnvilForkExclusiveQuoteMode() ? 4 : 8
  const parsed = Number.parseInt(process.env.QUOTE_POOL_REFRESH_CONCURRENCY ?? `${fallback}`, 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback
  }
  return Math.min(32, parsed)
}

/**
 * Cap how many V3+V2 pools are refreshed per quote (sorted by liquidity when available).
 * Remaining pools keep subgraph/local state.
 */
export function getQuotePoolRefreshMaxPools(): number {
  const fallback = isLocalAnvilForkExclusiveQuoteMode() ? 24 : 48
  const parsed = Number.parseInt(process.env.QUOTE_POOL_REFRESH_MAX_POOLS ?? `${fallback}`, 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback
  }
  return Math.min(200, parsed)
}
