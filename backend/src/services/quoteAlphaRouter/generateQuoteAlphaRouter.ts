/**
 * 使用 @uniswap/smart-order-router AlphaRouter 生成 CLASSIC URA 报价。
 * 非 CLASSIC 路由类型委托给内置 generateQuote（与 slice 多 configs 行为一致）。
 *
 * Trading API 上多策略 `gasEstimates` 与 EIP-1559/legacy 费用计算集中在
 * `routes/tradingApi/services/gasEstimates.ts`（在拿到 `TransactionRequest` 后由 swap/approval 等调用），
 * 不在本模块内实现。
 */

import { MAX_AUTO_SLIPPAGE_TOLERANCE, resolveEffectiveClassicSlippagePercent } from '@uniswap/trading-api-route-types'
import { BigNumber } from '@ethersproject/bignumber'
import type { JsonRpcProvider } from '@ethersproject/providers'
import type { AlphaRouterConfig, SwapOptions, SwapOptionsUniversalRouter } from '@uniswap/smart-order-router'
import {
  AlphaRouter,
  INTENT,
  StaticGasPriceProvider,
  SwapType,
} from '@uniswap/smart-order-router'
import { DEFAULT_ROUTING_CONFIG_BY_CHAIN } from '@uniswap/smart-order-router/build/main/routers/alpha-router/config.js'
import { ChainId, Currency, CurrencyAmount, Percent, TradeType, isNativeCurrency } from '@laotl5342/sdk-core'
import { Protocol } from '@laotl5342/router-sdk'
import {
  getChainFromChainId,
  getStablecoinAddressByChain,
  getStablecoinSymbolsByChain,
  UNCONNECTED_ADDRESS,
} from '../../constants/chainAddresses.js'
import {
  getRpcProviderByChainIdForQuote,
  destroyAllRpcProviders,
  destroyHttpKeepAliveAgents,
  destroyRpcProvidersForChain,
  ensureQuoteRpcProvider,
  rotatePreferredQuoteRpcUrlAfterFailure,
} from '../../utils/rpc.js'
import {
  abortTrackedAxiosRequests,
  installAxiosAbortTracking,
} from '../../utils/axiosAbortTracking.js'
import { raceAgainstDeadline } from '../../utils/rpcOperationTimeout.js'
import { getLogger } from '../../utils/logger.js'
import { getSwapRouteFromClassicQuote, mapSwapRouteToClassicQuoteFields } from '../alphaRouterQuoteService.js'
import { computeClassicMarketPrice, generateQuote, sanitizeRouteTokenDecimals } from '../quoteService.js'
import { mapClassicConfigProtocolsToSorProtocols } from '../classicRoutingProtocols.js'
import { isV4OnlyClassicRequest } from '../escalateLocalClassicToSor.js'
import { computeMidPriceFormatted } from '../quoteService.calculations.js'
import { computeClassicPortionFields, buildClassicAggregatedOutputs, isClassicPortionActive } from '../quoteService.portion.js'
import { generateLimitOrderQuote, generateQuoteId } from '../quoteService.orderUtils.js'
import { generateRequestId } from '../hash-helpers.js'
import { encodeSwapRouter02FromClassicQuote, ensureClassicQuoteMethodParametersTo } from '../swapRouterEncodeService.js'
import { mapUniversalRouterVersionForSor } from '../../vendor/universalRouterVersion.js'
import type { QuoteRequest, URAQuoteResponse, ClassicQuoteData, RoutingType } from '../quoteService.types.js'
import { getBackendRouteCachingProvider, resetBackendRouteCache } from './backendRouteCache.js'
import { createAnvilE2eOnChainQuoteProvider } from './createAnvilE2eOnChainQuoteProvider.js'
import { resolveCurrencyForAlphaRouter } from './resolveCurrencyForAlphaRouter.js'
import { getSorEscalationTimeoutMs, shouldUseAnvilE2eQuoteBatchThrottling } from '../config/quoteDataSourceConfig.js'
import { withAnvilE2eLocalRpcGate } from '../../utils/anvilE2eLocalRpcGate.js'
import { sorSwapRouteToUraRoute } from './sorSwapRouteToUraRoute.js'

/** 按链缓存默认 gas provider 的 AlphaRouter；带 gasPriceWei 覆盖时用独立 key，与 routing-api E2E 一致 */
type AlphaRouterCacheEntry = {
  router: AlphaRouter
  provider: JsonRpcProvider
}

const alphaRouterByKey = new Map<string, AlphaRouterCacheEntry>()
/** Production-aligned escalate budget: API UX ≪ 90s; successful ETH→RLUSD SOR ~34s on cold fork. */
const DEFAULT_ALPHA_ROUTER_TIMEOUT_MS = 35_000

/** Ensures SOR subgraph axios can be aborted on route timeout / shutdown (production + Jest). */
let sorAxiosAbortTrackingReady = false
function ensureSorAxiosAbortTrackingInstalled(): void {
  if (sorAxiosAbortTrackingReady) {
    return
  }
  installAxiosAbortTracking()
  sorAxiosAbortTrackingReady = true
}

/** Background SOR work (e.g. subgraph axios) may continue after `withTimeout` rejects; drain before shutdown. */
const alphaRouterInFlightRoutes = new Set<Promise<unknown>>()

function trackAlphaRouterInFlight<T>(promise: Promise<T>): Promise<T> {
  const tracked = promise.finally(() => {
    alphaRouterInFlightRoutes.delete(tracked)
  }) as Promise<T>
  alphaRouterInFlightRoutes.add(tracked)
  return tracked
}

/** Count of in-flight `AlphaRouter.route` promises (including timed-out routes still settling). */
export function getAlphaRouterInFlightCount(): number {
  return alphaRouterInFlightRoutes.size
}

/**
 * Wait until all tracked `AlphaRouter.route` work finishes (or timeout).
 * Used by graceful shutdown and Jest teardown to avoid open-handle / orphaned axios.
 */
export async function awaitAlphaRouterIdle(timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (alphaRouterInFlightRoutes.size > 0) {
    if (Date.now() >= deadline) {
      getLogger().warn('quoteAlphaRouter', 'awaitAlphaRouterIdle', 'Timed out waiting for in-flight routes', {
        inFlightCount: alphaRouterInFlightRoutes.size,
        timeoutMs,
      })
      break
    }
    const pending = [...alphaRouterInFlightRoutes]
    let pollTimer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        ...pending,
        new Promise<void>((resolve) => {
          pollTimer = setTimeout(resolve, 50)
          pollTimer.unref?.()
        }),
      ])
    } finally {
      if (pollTimer) {
        clearTimeout(pollTimer)
      }
    }
  }
}

function resolveAlphaRouterShutdownIdleMs(explicitMs?: number): number {
  if (explicitMs != null && explicitMs > 0) {
    return explicitMs
  }
  const parsed = Number.parseInt(process.env.ALPHA_ROUTER_TIMEOUT_MS ?? `${DEFAULT_ALPHA_ROUTER_TIMEOUT_MS}`, 10)
  const routeTimeout =
    Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_ALPHA_ROUTER_TIMEOUT_MS
  return Math.min(routeTimeout + 5_000, 120_000)
}

/**
 * Abort orphaned SOR HTTP/RPC and release cached routers.
 * Used by graceful shutdown and Jest worker teardown.
 *
 * @param options.destroyHttpKeepAliveAgents — default true for process exit. Test `teardownAlphaRouter`
 *   sets false so afterEach/afterAll do not nuke `http.globalAgent` mid-suite (next suite would 500).
 */
export async function shutdownAlphaRouterBackgroundWork(
  idleTimeoutMs?: number,
  options?: { destroyHttpKeepAliveAgents?: boolean },
): Promise<void> {
  ensureSorAxiosAbortTrackingInstalled()
  await abortTrackedAxiosRequests()

  // Drop cached routers before killing providers so in-flight eth_call fails fast.
  clearAlphaRouterCache()
  destroyAllRpcProviders()

  // Providers destroyed → eth_call should reject quickly; short drain then release keep-alive.
  const postAbortDrainMs = Math.min(resolveAlphaRouterShutdownIdleMs(idleTimeoutMs), 5_000)
  await awaitAlphaRouterIdle(postAbortDrainMs)

  if (alphaRouterInFlightRoutes.size > 0) {
    getLogger().warn('quoteAlphaRouter', 'shutdownAlphaRouterBackgroundWork', 'Releasing abandoned in-flight routes after abort', {
      inFlightCount: alphaRouterInFlightRoutes.size,
    })
    alphaRouterInFlightRoutes.clear()
  }

  await abortTrackedAxiosRequests()
  if (options?.destroyHttpKeepAliveAgents !== false) {
    destroyHttpKeepAliveAgents()
  }
}

/**
 * Drain in-flight SOR routes, abort orphaned axios, drop cached routers.
 * For Jest afterEach/afterAll — does **not** destroy Node globalAgent keep-alive sockets
 * (that would break subsequent suites in the same worker). Process exit uses
 * {@link shutdownAlphaRouterBackgroundWork} with default agent teardown.
 */
export async function teardownAlphaRouter(timeoutMs?: number): Promise<void> {
  await shutdownAlphaRouterBackgroundWork(timeoutMs, { destroyHttpKeepAliveAgents: false })
}

/** Drop cached AlphaRouter instances and in-memory route cache (RPC lifecycle: destroyAllRpcProviders). */
export function clearAlphaRouterCache(): void {
  alphaRouterByKey.clear()
  resetBackendRouteCache()
}

function clearAlphaRouterEntriesForChain(chainId: number): void {
  for (const key of [...alphaRouterByKey.keys()]) {
    if (key === `c:${chainId}` || key.startsWith(`c:${chainId}:`)) {
      alphaRouterByKey.delete(key)
    }
  }
}

/** 与 `UNISWAP_V2_POOLS_JSON_PATH` 一致；显式传入便于在 backend 侧发现配置（AlphaRouter 内部也会读该 env）。 */
function localV2PoolsJsonPathFromEnv(): string | undefined {
  const p = process.env.UNISWAP_V2_POOLS_JSON_PATH?.trim()
  return p || undefined
}

function localV3PoolsJsonPathFromEnv(): string | undefined {
  const p = process.env.UNISWAP_V3_POOLS_JSON_PATH?.trim()
  return p || undefined
}

function localV4PoolsJsonPathFromEnv(): string | undefined {
  const p = process.env.UNISWAP_V4_POOLS_JSON_PATH?.trim()
  return p || undefined
}
/** Lazy cache: stablecoin addresses per chainId (aligned with STABLECOIN_ADDRESSES / tokens.ts). */
const stablecoinAddressSetByChainId = new Map<number, Set<string>>()

function getStablecoinAddressSetForChain(chainId: number): Set<string> | undefined {
  if (stablecoinAddressSetByChainId.has(chainId)) {
    const cached = stablecoinAddressSetByChainId.get(chainId)!
    return cached.size > 0 ? cached : undefined
  }
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    stablecoinAddressSetByChainId.set(chainId, new Set())
    return undefined
  }
  const set = new Set<string>()
  for (const symbol of getStablecoinSymbolsByChain(chain)) {
    const addr = getStablecoinAddressByChain(chain, symbol)
    if (addr) {
      set.add(addr.toLowerCase())
    }
  }
  stablecoinAddressSetByChainId.set(chainId, set)
  return set.size > 0 ? set : undefined
}

function alphaRouterCacheKey(chainId: number, gasPriceWeiOverride?: string): string {
  const g = typeof gasPriceWeiOverride === 'string' ? gasPriceWeiOverride.trim() : ''
  return g ? `c:${chainId}:gas:${g}` : `c:${chainId}`
}

function parseRequestGasPriceWeiOverride(raw: string | undefined): BigNumber | null {
  if (raw === undefined) {
    return null
  }
  const s = raw.trim()
  if (!s) {
    return null
  }
  try {
    const bn = BigNumber.from(s)
    if (bn.lt(0)) {
      return null
    }
    return bn
  } catch {
    return null
  }
}

function getAlphaRouter(chainId: number, gasPriceWeiOverride?: string): AlphaRouter {
  ensureSorAxiosAbortTrackingInstalled()
  const gasBn = parseRequestGasPriceWeiOverride(gasPriceWeiOverride)
  const key = alphaRouterCacheKey(chainId, gasBn != null ? gasPriceWeiOverride!.trim() : undefined)
  let entry = alphaRouterByKey.get(key)
  const provider = getRpcProviderByChainIdForQuote(chainId)
  if (!provider) {
    throw new Error(`AlphaRouter: no RPC provider for chainId ${chainId}`)
  }
  if (entry && entry.provider !== provider) {
    // Sticky quote RPC rotated (e.g. primary Alchemy disabled → fallback); rebuild router.
    alphaRouterByKey.delete(key)
    entry = undefined
  }
  if (!entry) {
    const localV2PoolsJsonPath = localV2PoolsJsonPathFromEnv()
    const localV3PoolsJsonPath = localV3PoolsJsonPathFromEnv()
    const localV4PoolsJsonPath = localV4PoolsJsonPathFromEnv()
    const routeCachingProvider = getBackendRouteCachingProvider()
    const onChainQuoteProvider =
      shouldUseAnvilE2eQuoteBatchThrottling() && chainId === ChainId.MAINNET
        ? createAnvilE2eOnChainQuoteProvider(chainId as ChainId, provider)
        : undefined
    const router = new AlphaRouter({
      chainId: chainId as ChainId,
      provider,
      ...(localV2PoolsJsonPath ? { localV2PoolsJsonPath } : {}),
      ...(localV3PoolsJsonPath ? { localV3PoolsJsonPath } : {}),
      ...(localV4PoolsJsonPath ? { localV4PoolsJsonPath } : {}),
      ...(gasBn ? { gasPriceProvider: new StaticGasPriceProvider(gasBn) } : {}),
      ...(routeCachingProvider ? { routeCachingProvider } : {}),
      ...(onChainQuoteProvider ? { onChainQuoteProvider } : {}),
    })
    entry = { router, provider }
    alphaRouterByKey.set(key, entry)
  }
  return entry.router
}

function getClassicConfig(request: QuoteRequest) {
  return request.configs?.find(
    (c) => c && typeof c === 'object' && 'routingType' in c && (c as { routingType: string }).routingType === 'CLASSIC',
  ) as { protocols?: string[] } | undefined
}

function protocolsForAlpha(classic: { protocols?: string[] } | undefined): Protocol[] {
  return mapClassicConfigProtocolsToSorProtocols(classic?.protocols)
}

function normalizeAddressLower(address: string): string {
  return address.trim().toLowerCase()
}

function isStablecoinPair(chainId: number, tokenIn: string, tokenOut: string): boolean {
  const stableSet = getStablecoinAddressSetForChain(chainId)
  if (!stableSet) {return false}
  return stableSet.has(normalizeAddressLower(tokenIn)) && stableSet.has(normalizeAddressLower(tokenOut))
}

function isAlphaRouterTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('AlphaRouter: route timeout after ')
}

/**
 * ClassicQuoteData gas USD fields — SOR {@link SwapRoute.estimatedGasUsedUSD} is sdk-core CurrencyAmount.
 * Production always exposes `toExact()` (see smart-order-router SwapRoute); do not invent from quotient.
 */
function formatSorEstimatedGasUsedUsd(estimatedGasUsedUSD: CurrencyAmount<Currency>): string {
  return estimatedGasUsedUSD.toExact()
}

function isAlphaRouterRecoverableRouteError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  return (
    error.message.startsWith('Unsupported pool type in AlphaRouter route') ||
    error.message.startsWith('SOR route mapped to zero URA hops')
  )
}

/** Infura/TLS/connect flakes during SOR should fall back to local generateQuote (same as timeout). */
function isAlphaRouterRpcTransportError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  const msg = error.message
  return (
    msg.includes('SERVER_ERROR') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('missing response') ||
    msg.includes('could not detect network') ||
    msg.includes('bad response')
  )
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
  options?: { chainId?: number },
): Promise<T> {
  const tracked = trackAlphaRouterInFlight(promise)
  // Wall-clock after Promise.race (same as approval/quote RPC): under Jest/full-suite
  // event-loop starvation a late `route()` must not win past ALPHA_ROUTER_TIMEOUT_MS.
  return raceAgainstDeadline(tracked, timeoutMs, `${label} timeout after ${timeoutMs}ms`, {
    onDeadline: () => {
      // Release callers (Anvil gate) via reject path; abort/destroy in background only.
      void Promise.resolve(abortTrackedAxiosRequests()).catch(() => undefined)
      const chainId = options?.chainId
      if (chainId != null) {
        clearAlphaRouterEntriesForChain(chainId)
        destroyRpcProvidersForChain(chainId)
      }
    },
  })
}

function getSwapperFromRequest(request: QuoteRequest): string {
  const config = request.configs?.[0]
  const swapper =
    (config && typeof config === 'object' && 'swapper' in config && (config as { swapper?: string }).swapper) ||
    (config && typeof config === 'object' && 'recipient' in config && (config as { recipient?: string }).recipient) ||
    UNCONNECTED_ADDRESS
  return swapper
}

function sorIntentRoutingOverlay(request: QuoteRequest): Partial<AlphaRouterConfig> {
  if (request.intent === 'pricing') {
    return { intent: INTENT.PRICING, useCachedRoutes: true, optimisticCachedRoutes: true }
  }
  return { intent: INTENT.QUOTE, useCachedRoutes: true, optimisticCachedRoutes: true }
}

function parseDebugRoutingForAlphaRouter(request: QuoteRequest): Partial<AlphaRouterConfig> {
  const secret = process.env.UNICORN_SECRET?.trim()
  const reqSecret = typeof request.unicornSecret === 'string' ? request.unicornSecret.trim() : ''
  if (!request.debugRoutingConfig?.trim() || !secret || reqSecret !== secret) {
    return {}
  }
  try {
    const parsed: unknown = JSON.parse(request.debugRoutingConfig)
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    return parsed as Partial<AlphaRouterConfig>
  } catch {
    return {}
  }
}

function parseClassicSlippagePercent(slippageTolerance: string): Percent {
  const slippagePer10k = Math.round(parseFloat(slippageTolerance) * 100)
  return new Percent(slippagePer10k, 10_000)
}

function classicEnableFeeOnTransferFeeFetching(request: QuoteRequest): boolean {
  const cfg = request.configs?.[0]
  if (cfg != null && typeof cfg === 'object' && 'enableFeeOnTransferFeeFetching' in cfg) {
    return (cfg as { enableFeeOnTransferFeeFetching?: boolean }).enableFeeOnTransferFeeFetching === true
  }
  return false
}

function classicGetSwapOptionsForSor(
  request: QuoteRequest,
  options?: { universalRouterVersion?: '1.2' | '2.0' | '2.2.0' },
  portion?: { portionBips: number; portionAmount: string; portionRecipient: string },
): SwapOptions | undefined {
  const raw =
    request.classicSlippageTolerance?.trim() ||
    (() => {
      const cfg = request.configs?.[0]
      if (cfg != null && 'slippageTolerance' in cfg && cfg.slippageTolerance != null) {
        return String(cfg.slippageTolerance)
      }
      return request.isUSDQuote === true ? '' : String(MAX_AUTO_SLIPPAGE_TOLERANCE)
    })()
  if (!raw) {
    return undefined
  }
  const version = mapUniversalRouterVersionForSor(options?.universalRouterVersion)
  const deadlineStr = request.classicDeadline?.trim()
  const deadlineSec = deadlineStr ? parseInt(deadlineStr, 10) : 360
  const deadlineOrPreviousBlockhash =
    Number.isFinite(deadlineSec) && deadlineSec > 0
      ? Math.floor(Date.now() / 1000) + deadlineSec
      : Math.floor(Date.now() / 1000) + 360
  const recipient =
    request.classicRecipient?.trim() ||
    getSwapperFromRequest(request) ||
    UNCONNECTED_ADDRESS

  const swapOptions: SwapOptionsUniversalRouter = {
    type: SwapType.UNIVERSAL_ROUTER,
    // SDK 5.11.3 includes V2_2_0 (`2.2.0`); workspace SOR types may still omit that member.
    version: version as SwapOptionsUniversalRouter['version'],
    deadlineOrPreviousBlockhash,
    recipient,
    slippageTolerance: parseClassicSlippagePercent(raw),
  }

  // Align with routing-api SwapOptionsFactory.populateFeeOptions
  if (portion && isClassicPortionActive(portion)) {
    const isExactIn = request.type !== 'EXACT_OUTPUT'
    if (isExactIn) {
      (swapOptions as SwapOptions & { fee?: { fee: Percent; recipient: string } }).fee = {
        fee: new Percent(portion.portionBips, 10_000),
        recipient: portion.portionRecipient,
      }
    } else {
      (swapOptions as SwapOptions & { flatFee?: { amount: string; recipient: string } }).flatFee = {
        amount: portion.portionAmount,
        recipient: portion.portionRecipient,
      }
    }
  }

  return swapOptions
}

/** 与 quoteService.generateQuote LIMIT_ORDER 分支一致，保证 limitPrice 与 classic.amountDecimals / quoteDecimals 对齐 */
function computeLimitPriceFromClassic(
  classic: ClassicQuoteData,
  tradeType: 'EXACT_INPUT' | 'EXACT_OUTPUT',
  tokenInDecimalsFallback: number,
  tokenOutDecimalsFallback: number,
): BigNumber {
  const parseLimitDecimals = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || raw === '') {
      return fallback
    }
    const n = parseInt(String(raw), 10)
    if (!Number.isFinite(n) || n < 0 || n > 255) {
      return fallback
    }
    return n
  }
  const amountBN = BigNumber.from(classic.amount)
  const quoteBN = BigNumber.from(classic.quote)
  const dIn = parseLimitDecimals(classic.amountDecimals, tokenInDecimalsFallback)
  const dOut = parseLimitDecimals(classic.quoteDecimals, tokenOutDecimalsFallback)
  if (tradeType === 'EXACT_INPUT') {
    const den = amountBN.mul(BigNumber.from(10).pow(dOut))
    return den.isZero() ? BigNumber.from(0) : quoteBN.mul(BigNumber.from(10).pow(dIn)).div(den)
  }
  const den = quoteBN.mul(BigNumber.from(10).pow(dOut))
  return den.isZero() ? BigNumber.from(0) : amountBN.mul(BigNumber.from(10).pow(dIn)).div(den)
}

/** True when any hop is a V4 pool (V4-only or V3+V4 mixed) — SwapRouter02 cannot encode these. */
function classicRouteContainsV4Pool(classic: ClassicQuoteData): boolean {
  return (classic.route ?? []).some(
    (path) =>
      Array.isArray(path) &&
      path.some((hop) => hop != null && typeof hop === 'object' && 'type' in hop && hop.type === 'v4-pool'),
  )
}

/**
 * Apply Universal Router methodParameters from AlphaRouter.route() when present
 * (routing-api parity: packages/routing-api quote.ts writes swapRoute.methodParameters).
 */
function applySorRouteMethodParameters(
  classic: ClassicQuoteData,
  swapRoute: { methodParameters?: { calldata: string; value: string; to?: string } | undefined } | null | undefined,
): void {
  if (!swapRoute?.methodParameters?.calldata) {
    return
  }
  try {
    const mapped = mapSwapRouteToClassicQuoteFields(swapRoute as Parameters<typeof mapSwapRouteToClassicQuoteFields>[0])
    const mappedBlock = Number.parseInt(mapped.blockNumber, 10)
    if (Number.isFinite(mappedBlock) && mappedBlock > 0) {
      classic.blockNumber = mapped.blockNumber
    }
    classic.gasPriceWei = mapped.gasPriceWei
    classic.gasUseEstimate = mapped.gasUseEstimate
    classic.quoteGasAdjusted = mapped.quoteGasAdjusted
    classic.gasUseEstimateQuote = mapped.gasUseEstimateQuote
    classic.gasUseEstimateQuoteDecimals = mapped.gasUseEstimateQuoteDecimals
    classic.methodParameters = mapped.methodParameters
  } catch {
    const mp = swapRoute.methodParameters
    classic.methodParameters = {
      calldata: mp.calldata,
      value: mp.value ?? '0',
      to: mp.to ?? '',
    }
  }
}

/**
 * Align with quoteService.generateQuote encode stage + routing-api:
 * - Prefer SOR-produced Universal Router methodParameters (required for V4 / mixed).
 * - Always attach `universalRouter` commands/inputs when our encoder can (frontend create_swap / trade parity).
 * - V2/V3-only: fall back to SwapRouter02 enrichment when SOR omitted calldata.
 */
async function enrichSorClassicWithSwapCalldata(
  classic: ClassicQuoteData,
  _request: QuoteRequest,
  classicCfg: ReturnType<typeof getClassicConfig>,
  options?: { universalRouterVersion?: '1.2' | '2.0' | '2.2.0' },
  sorSwapRoute?: { methodParameters?: { calldata: string; value: string; to?: string } } | null,
): Promise<void> {
  const firstHop = classic.route[0]?.[0]
  if (!firstHop || classic.route.length === 0 || classic.quote === '0') {
    return
  }

  applySorRouteMethodParameters(classic, sorSwapRoute)

  const swapOptions = {
    recipient: classic.output?.recipient ?? classic.swapper,
    slippageTolerance: classic.slippage ?? MAX_AUTO_SLIPPAGE_TOLERANCE,
    deadline:
      typeof classicCfg === 'object' &&
      classicCfg != null &&
      'deadline' in classicCfg &&
      typeof (classicCfg as { deadline?: number }).deadline === 'number'
        ? (classicCfg as { deadline?: number }).deadline
        : undefined,
  }

  // Production UI / create_swap prefer universalRouter; local generateQuote always fills it.
  // SOR may only supply methodParameters — still encode UR commands when the route is supported.
  try {
    const { encodeUniversalRouterFromClassicQuote } = await import('../universalRouterEncodeService.js')
    const universalEncoded = await encodeUniversalRouterFromClassicQuote(classic, {
      ...swapOptions,
      universalRouterVersion: options?.universalRouterVersion ?? '2.0',
    })
    if (universalEncoded) {
      classic.universalRouter = universalEncoded
    }
  } catch (err) {
    getLogger().warn('quoteAlphaRouter', 'enrichSorClassicWithSwapCalldata', 'Universal Router encode failed (non-blocking)', {
      error: err instanceof Error ? err.message : String(err),
      requestId: classic.requestId,
    })
  }

  if (classicRouteContainsV4Pool(classic)) {
    // V4 / mixed: SOR methodParameters (if any) + UR V4_SWAP above; skip SwapRouter02.
    ensureClassicQuoteMethodParametersTo(classic)
    return
  }

  if (classic.methodParameters?.calldata) {
    ensureClassicQuoteMethodParametersTo(classic)
    return
  }

  try {
    const swapRoute = await getSwapRouteFromClassicQuote(classic, swapOptions)
    if (swapRoute?.methodParameters) {
      applySorRouteMethodParameters(classic, swapRoute)
    } else {
      const methodParams = await encodeSwapRouter02FromClassicQuote(classic, swapOptions)
      if (methodParams) {
        classic.methodParameters = methodParams
      }
    }
  } catch (err) {
    getLogger().warn('quoteAlphaRouter', 'enrichSorClassicWithSwapCalldata', 'SwapRouter02/AlphaRouter encode failed', {
      error: err instanceof Error ? err.message : String(err),
      requestId: classic.requestId,
    })
    try {
      const methodParams = await encodeSwapRouter02FromClassicQuote(classic, swapOptions)
      if (methodParams) {
        classic.methodParameters = methodParams
      }
    } catch (encodeErr) {
      getLogger().warn('quoteAlphaRouter', 'enrichSorClassicWithSwapCalldata', 'SwapRouter02 encode fallback failed', {
        error: encodeErr instanceof Error ? encodeErr.message : String(encodeErr),
        requestId: classic.requestId,
      })
    }
  }

  ensureClassicQuoteMethodParametersTo(classic)
}

export async function generateQuoteAlphaRouter(
  request: QuoteRequest,
  options?: {
    universalRouterVersion?: '1.2' | '2.0' | '2.2.0'
    skipLocalFallback?: boolean
    /** Internal: already attempted one quote-RPC rotation after SOR timeout/transport failure. */
    rpcFailoverAttempted?: boolean
    /**
     * Hard ceiling for `AlphaRouter.route` (ms). Trading API escalation passes remaining
     * quote-request budget so SOR cannot outlive `withServiceDeadline` (~8.5s).
     */
    routeTimeoutMs?: number
    /** Passed through from Trading API; used when routeTimeoutMs is omitted on escalation. */
    deadlineAt?: number
  },
): Promise<URAQuoteResponse> {
  const routingType = (request.configs?.[0]?.routingType ?? 'CLASSIC') as RoutingType
  const classicCfg = getClassicConfig(request)
  const intent = request.intent

  // 限价页「市价」：前端在 REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER 下只发 configs[0].routingType=LIMIT_ORDER，
  // 但仍需要经典现货 route 供 executionPrice；若此处委托 local generateQuote，易与自研 route/精度不一致（如 USDC 展示天文数字）。
  const limitMarketPriceUsesSor =
    intent === 'limit_market_price' && routingType === 'LIMIT_ORDER'

  if (routingType !== 'CLASSIC' && !limitMarketPriceUsesSor) {
    getLogger().info('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'Non-CLASSIC routing; delegating to local generateQuote', { routingType })
    return generateQuote(request, options)
  }

  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type,
  } = request

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().warn('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'Cross-chain not supported by AlphaRouter mode; using local generateQuote')
    return generateQuote(request, options)
  }

  const chain = getChainFromChainId(tokenInChainId)
  if (!chain) {
    return generateQuote(request, options)
  }

  const buildSorClassicQuote = async (): Promise<{
    classic: ClassicQuoteData
    tokenInDecimals: number
    tokenOutDecimals: number
    classicRouteEndpointsUseWrappedNative: boolean
  }> => {
    const currencyInResolved = await resolveCurrencyForAlphaRouter(chain, tokenIn)
    const currencyOutResolved = await resolveCurrencyForAlphaRouter(chain, tokenOut)
    if (!currencyInResolved || !currencyOutResolved) {
      throw new Error('AlphaRouter: could not resolve currencyIn/currencyOut')
    }

    const hasExplicitProtocols = !!(classicCfg?.protocols && classicCfg.protocols.length > 0)
    const sorProtocols = hasExplicitProtocols
      ? protocolsForAlpha(classicCfg)
      : isStablecoinPair(tokenInChainId, tokenIn, tokenOut)
        ? [Protocol.V3]
        : protocolsForAlpha(classicCfg)

    // routing-api passes native Currency into AlphaRouter: V4 pools use native address (0x0),
    // V2/V3 use wrapped. Wrapping before route() makes V4-only ETH↔token miss native pools.
    const protocolsIncludeV4 = sorProtocols.includes(Protocol.V4)
    const currencyIn =
      protocolsIncludeV4 || !isNativeCurrency(currencyInResolved)
        ? currencyInResolved
        : currencyInResolved.wrapped
    const currencyOut =
      protocolsIncludeV4 || !isNativeCurrency(currencyOutResolved)
        ? currencyOutResolved
        : currencyOutResolved.wrapped
    const classicRouteEndpointsUseWrappedNative =
      !protocolsIncludeV4 &&
      (isNativeCurrency(currencyInResolved) || isNativeCurrency(currencyOutResolved))

    const isExactIn = type === 'EXACT_INPUT'
    const tradeType = isExactIn ? TradeType.EXACT_INPUT : TradeType.EXACT_OUTPUT
    const amountCurrency = isExactIn ? currencyIn : currencyOut
    const amountCA = CurrencyAmount.fromRawAmount(amountCurrency, amount)

    const routingConfig: AlphaRouterConfig = {
      ...DEFAULT_ROUTING_CONFIG_BY_CHAIN(tokenInChainId as ChainId),
      ...sorIntentRoutingOverlay(request),
      protocols: sorProtocols,
      ...parseDebugRoutingForAlphaRouter(request),
      // routing-api QuoteHandler: only when explicitly true (TokenFeeDetector / FOT closed loop).
      ...(classicEnableFeeOnTransferFeeFetching(request)
        ? { enableFeeOnTransferFeeFetching: true }
        : {}),
    }

    await ensureQuoteRpcProvider(tokenInChainId)
    const router = getAlphaRouter(tokenInChainId, request.gasPriceWei)
    const swapOpts = classicGetSwapOptionsForSor(request, options)
    const envTimeout = Number.parseInt(process.env.ALPHA_ROUTER_TIMEOUT_MS ?? `${DEFAULT_ALPHA_ROUTER_TIMEOUT_MS}`, 10)
    const configuredTimeoutMs =
      Number.isFinite(envTimeout) && envTimeout > 0 ? envTimeout : DEFAULT_ALPHA_ROUTER_TIMEOUT_MS
    // Trading API / escalation: never let SOR outlive the HTTP quote SLA.
    // Primary alpha-router path must also honor `deadlineAt` (not only skipLocalFallback escalation).
    const deadlineCapped =
      options?.routeTimeoutMs != null && Number.isFinite(options.routeTimeoutMs) && options.routeTimeoutMs > 0
        ? options.routeTimeoutMs
        : options?.deadlineAt != null && Number.isFinite(options.deadlineAt)
          ? getSorEscalationTimeoutMs(options.deadlineAt)
          : configuredTimeoutMs
    const boundedTimeoutMs = Math.min(
      configuredTimeoutMs,
      Number.isFinite(deadlineCapped) && deadlineCapped > 0 ? deadlineCapped : configuredTimeoutMs,
    )
    const routeCall = () =>
      router.route(
        amountCA,
        isExactIn ? currencyOut : currencyIn,
        tradeType,
        swapOpts,
        routingConfig,
      )
    // Timeout must wrap the gated call from *inside* the gate. Nesting
    // `withTimeout(withAnvilE2eLocalRpcGate(route))` leaves the gate held until the
    // abandoned SOR `route()` finishes (minutes on a busy Anvil) — starving Permit2
    // nonce / approval reads that only start their own timers after acquiring the gate.
    const executeRouteWithBudget = () =>
      withTimeout(routeCall(), boundedTimeoutMs, 'AlphaRouter: route', { chainId: tokenInChainId })
    const swapRoute =
      shouldUseAnvilE2eQuoteBatchThrottling() && tokenInChainId === ChainId.MAINNET
        ? await withAnvilE2eLocalRpcGate(executeRouteWithBudget)
        : await executeRouteWithBudget()

    if (!swapRoute) {
      throw new Error('AlphaRouter: no route')
    }

    try {
      const { seedLocalGraphFromSorSwapRoute } = await import('../quoteService.multihop.graphEnrichment.js')
      seedLocalGraphFromSorSwapRoute(tokenInChainId, swapRoute)
    } catch (seedErr) {
      getLogger().debug('quoteAlphaRouter', 'seedLocalGraphFromSorSwapRoute failed (non-blocking)', {
        error: seedErr instanceof Error ? seedErr.message : String(seedErr),
        chainId: tokenInChainId,
      })
    }

    const {
      quote: qAmt,
      quoteGasAdjusted,
      trade,
      estimatedGasUsed,
      estimatedGasUsedQuoteToken,
      estimatedGasUsedUSD,
      gasPriceWei,
      blockNumber,
      hitsCachedRoute,
    } = swapRoute

    const typeParam = isExactIn ? 'exactIn' : 'exactOut'
    const { route: rawRoute, routeString } = sorSwapRouteToUraRoute(swapRoute, tokenInChainId, typeParam)
    const route = sanitizeRouteTokenDecimals(rawRoute)

    const quoteOut = qAmt.quotient.toString()
    const quoteGasAdjustedStr = quoteGasAdjusted.quotient.toString()

    const tokenInDecimals = currencyIn.wrapped.decimals
    const tokenOutDecimals = currencyOut.wrapped.decimals

    /** 与 quoteService.multihop / buildRouteAndQuote 一致：quote 字段为「非指定侧」的 raw，quoteDecimals 为其代币精度 */
    const amountDecimalsStr = String(isExactIn ? tokenInDecimals : tokenOutDecimals)
    const quoteDecimalsStr = String(isExactIn ? tokenOutDecimals : tokenInDecimals)

    let priceImpact = 0
    try {
      priceImpact = Number(trade.priceImpact.toFixed(4))
    } catch {
      /* ignore */
    }

    const requestId = generateRequestId('req')
    const quoteId = generateQuoteId(requestId)

    const midPriceFormatted = isExactIn
      ? computeMidPriceFormatted(amount, quoteOut, tokenInDecimals, tokenOutDecimals)
      : computeMidPriceFormatted(quoteOut, amount, tokenInDecimals, tokenOutDecimals)

    const marketPrice = isExactIn
      ? computeClassicMarketPrice({
          amount,
          quote: quoteOut,
          tokenInChainId,
          tokenOutChainId,
          tokenIn,
          tokenOut,
          tokenInDecimals,
          tokenOutDecimals,
        })
      : computeClassicMarketPrice({
          amount: quoteOut,
          quote: amount,
          tokenInChainId,
          tokenOutChainId,
          tokenIn,
          tokenOut,
          tokenInDecimals,
          tokenOutDecimals,
        })

    const swapper =
      (classicCfg && 'recipient' in classicCfg && (classicCfg as { recipient?: string }).recipient) ||
      (classicCfg && 'swapper' in classicCfg && (classicCfg as { swapper?: string }).swapper) ||
      undefined

    const slippageNum = resolveEffectiveClassicSlippagePercent(
      {
        slippageTolerance:
          classicCfg && 'slippageTolerance' in classicCfg && (classicCfg as { slippageTolerance?: number }).slippageTolerance != null
            ? Number((classicCfg as { slippageTolerance?: number }).slippageTolerance)
            : undefined,
        classicSlippageTolerance: request.classicSlippageTolerance,
      },
      { isUsdSpotQuote: request.isUSDQuote === true },
    )

    const portionFields = computeClassicPortionFields(
      isExactIn ? quoteOut : amount,
      tokenOutDecimals,
    )

    const blockNumberStr =
      blockNumber == null ? '0' : (blockNumber as { toString: () => string }).toString()

    const classic: ClassicQuoteData = {
      requestId,
      quoteId,
      blockNumber: blockNumberStr,
      ...(hitsCachedRoute === true || hitsCachedRoute === false ? { hitsCachedRoutes: hitsCachedRoute } : {}),
      amount,
      amountDecimals: amountDecimalsStr,
      quote: quoteOut,
      quoteDecimals: quoteDecimalsStr,
      quoteGasAdjusted: quoteGasAdjustedStr,
      quoteGasAdjustedDecimals: quoteDecimalsStr,
      route,
      routeString,
      gasUseEstimate: estimatedGasUsed.toString(),
      gasUseEstimateUSD: formatSorEstimatedGasUsedUsd(estimatedGasUsedUSD),
      gasPriceWei: gasPriceWei.toString(),
      gasUseEstimateQuote: estimatedGasUsedQuoteToken.quotient.toString(),
      gasUseEstimateQuoteDecimals: String(tokenOutDecimals),
      ...(midPriceFormatted != null ? { midPriceFormatted } : {}),
      ...(marketPrice != null ? { marketPrice } : {}),
      input: { token: tokenIn, amount: isExactIn ? amount : quoteOut },
      output: { token: tokenOut, amount: isExactIn ? quoteOut : amount, recipient: swapper },
      swapper,
      chainId: tokenInChainId,
      slippage: slippageNum,
      tradeType: type,
      gasFee: estimatedGasUsed.toString(),
      gasFeeUSD: formatSorEstimatedGasUsedUsd(estimatedGasUsedUSD),
      gasFeeQuote: estimatedGasUsedQuoteToken.quotient.toString(),
      gasPrice: gasPriceWei.toString(),
      maxFeePerGas: gasPriceWei.toString(),
      maxPriorityFeePerGas: gasPriceWei.toString(),
      txFailureReasons: [],
      priceImpact,
      aggregatedOutputs: buildClassicAggregatedOutputs({
        tokenOut,
        outputAmountRaw: isExactIn ? quoteOut : amount,
        swapper,
        fallbackSwapper: UNCONNECTED_ADDRESS,
        portionBips: portionFields.portionBips,
        portionAmount: portionFields.portionAmount,
        portionRecipient: portionFields.portionRecipient,
        tradeType: type,
        slippagePercent: slippageNum,
      }),
      ...portionFields,
    }

    await enrichSorClassicWithSwapCalldata(classic, request, classicCfg, options, swapRoute)

    return { classic, tokenInDecimals, tokenOutDecimals, classicRouteEndpointsUseWrappedNative }
  }

  try {
    const { classic, tokenInDecimals, tokenOutDecimals, classicRouteEndpointsUseWrappedNative } =
      await buildSorClassicQuote()

    if (limitMarketPriceUsesSor) {
      const swapper = getSwapperFromRequest(request)
      const limitPrice = computeLimitPriceFromClassic(classic, type, tokenInDecimals, tokenOutDecimals)
      try {
        const limitOrderQuote = await generateLimitOrderQuote(request, classic, swapper, limitPrice.toString(), {
          syncAmountsWithClassic: true,
        })
        getLogger().info('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'limit_market_price: LIMIT_ORDER built from SOR classic (generateLimitOrderQuote)', {
          requestId: classic.requestId,
          quoteId: limitOrderQuote.quoteId,
          limitPrice: limitPrice.toString(),
          tokenInChainId,
        })
        return {
          routing: 'LIMIT_ORDER',
          quote: limitOrderQuote,
          classicRouteEndpointsUseWrappedNative,
          allQuotes: [
            {
              routing: 'CLASSIC',
              quote: classic,
              classicRouteEndpointsUseWrappedNative,
              allQuotes: [],
            },
          ],
        }
      } catch (enc: unknown) {
        getLogger().warn('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'SOR classic OK but generateLimitOrderQuote failed; falling back to local generateQuote', {
          error: enc instanceof Error ? enc.message : String(enc),
          stack: enc instanceof Error ? enc.stack : undefined,
        })
        return generateQuote(request, options)
      }
    }

    return {
      routing: 'CLASSIC',
      quote: classic,
      classicRouteEndpointsUseWrappedNative,
      allQuotes: [],
    }
  } catch (e: unknown) {
    if (
      (isAlphaRouterTimeoutError(e) || isAlphaRouterRpcTransportError(e)) &&
      isV4OnlyClassicRequest(request) &&
      !options?.rpcFailoverAttempted
    ) {
      const nextRpc = rotatePreferredQuoteRpcUrlAfterFailure(tokenInChainId)
      if (nextRpc) {
        clearAlphaRouterEntriesForChain(tokenInChainId)
        getLogger().warn('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'V4-only SOR failed on primary RPC; retrying once on next quote URL', {
          error: e instanceof Error ? e.message : String(e),
          tokenInChainId,
          nextRpcHost: (() => {
            try {
              return new URL(nextRpc).host
            } catch {
              return 'invalid-url'
            }
          })(),
        })
        return generateQuoteAlphaRouter(request, { ...options, rpcFailoverAttempted: true })
      }
    }
    if (
      isAlphaRouterTimeoutError(e) ||
      isAlphaRouterRecoverableRouteError(e) ||
      isAlphaRouterRpcTransportError(e)
    ) {
      if (options?.skipLocalFallback) {
        getLogger().warn('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'SOR timed out/RPC error during escalation; not re-running local generateQuote', {
          error: e instanceof Error ? e.message : String(e),
        })
        throw e
      }
      // V4-only: local generateQuote cannot substitute SOR Quoter paths — empty route 200 is not production.
      if (isV4OnlyClassicRequest(request)) {
        getLogger().error('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'SOR failed for V4-only request; not falling back to empty local classic', {
          error: e instanceof Error ? e.message : String(e),
          tokenInChainId,
          tokenIn,
          tokenOut,
        })
        throw e
      }
      getLogger().warn('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'SOR timed out, route mapping failed, or RPC transport error; falling back to local generateQuote', {
        error: e instanceof Error ? e.message : String(e),
        stack: e instanceof Error ? e.stack : undefined,
      })
      return generateQuote(request, options)
    }
    if (limitMarketPriceUsesSor) {
      getLogger().warn('quoteAlphaRouter', 'generateQuoteAlphaRouter', 'SOR failed for limit_market_price; falling back to local generateQuote', {
        error: e instanceof Error ? e.message : String(e),
        stack: e instanceof Error ? e.stack : undefined,
      })
      return generateQuote(request, options)
    }
    throw e
  }
}

/** Pre-instantiate AlphaRouter per chain to avoid cold-start latency on first quote. */
export async function warmupAlphaRouterOnStartup(chainIds: number[]): Promise<void> {
  for (const chainId of chainIds) {
    try {
      await ensureQuoteRpcProvider(chainId)
      getAlphaRouter(chainId)
      getLogger().debug('quoteAlphaRouter', 'warmupAlphaRouterOnStartup', 'AlphaRouter warmup: router ready', { chainId })
    } catch (error) {
      getLogger().warn('quoteAlphaRouter', 'warmupAlphaRouterOnStartup', 'AlphaRouter warmup: skipped chain (non-critical)', {
        chainId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
