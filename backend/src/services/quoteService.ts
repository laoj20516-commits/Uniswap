/**
 * Quote Service（路由/报价）
 *
 * Implements quote logic for Unified Routing API.
 * Fetches pool data from subgraph and calculates routes and prices.
 *
 * 与 convert（Data API）区分：
 * - 本模块：swap 报价（tokenIn/tokenOut/amount/chainId、CLASSIC/DUTCH/BRIDGE 等），走池子与 Router。
 * - convert：货币换算（derivedETH + bundle），见 graphql/services/convertDataApiService.ts 与 QueryResolver.convert，不查池、不走 Router。
 * 报价请求必须带 tokenInChainId/tokenOutChainId，无「无 chain 默认链 1」语义；convert 的默认链与缓存策略在 convertDataApiService 与 CacheKeyBuilder.convert 中实现。
 *
 * 报价中的 USD 估价锚定 derivedETH：当需要输出代币 USD 价（如 gas 成本以输出代币/USD 计价）时，与 convert 一致，
 * 优先用池子 token.priceUSD（若已有），否则回退到 currencyService.getPriceInUsdFromChainAndAddress（derivedETH 语义：native=1*ethPriceUSD，token=priceUSD）。
 *
 * ## Trading API Quote 数据流（确保一致）
 * 1. 入口：routes/tradingApi/index.ts — 解析 tokenIn/tokenOut（支持 0x0000、DEFAULT_NATIVE_ADDRESS、NATIVE、ETH 等），
 *    识别原生/包装原生后构造 quoteServiceRequest（原样传 requestBody.tokenIn/tokenOut），调用 generateQuote。
 * 2. 本模块 quoteService.ts — resolveCurrencyForPoolLookup(tokenIn, tokenOut) → tokenInForPools/tokenOutForPools（原生→WETH 仅用于查池）；
 *    getTokenInfo(tokenIn/tokenOut) 用 quoteService.blockchain（原生时返回链原生 symbol/name/decimals）；
 *    buildRouteAndQuote 使用请求的 tokenIn/tokenOut 作为输出中的地址（响应保持 0x0000 等 Trading API 约定）。
 * 3. quoteService.addresses.ts — 链地址（WETH、Permit2、Reactor）；quoteService.routeUtils.ts — 路由构建与缓存键（normalizeTokenForCacheKey）；
 *    quoteService.orderUtils.ts — 订单编码（WRAP/UNWRAP 用 WETH 与 DEFAULT_NATIVE_ADDRESS）；quoteService.calculations.ts — 池内 native/WETH 等价。
 * 4. 响应校验：utils/validateTradingApiResponse.ts — QuoteResponseSchema 校验顶层；地址格式由 AddressSchema/isValidAddressFormat 接受 0x0000 与原生符号。
 * 5. CLASSIC 报价的 `portionBips` / `portionAmount` / `portionRecipient` 由 `quoteService.portion.ts` 计算，与 URA `getSwapFee` 及前端 `SwapFeeInfo` 一致；可选 integrator 费见该文件 env 说明。
 *
 * ## 命名约定（与 DATA_FLOW.md 一致）
 * - 对外 API：Quote 请求/响应/路由只暴露 tokenIn/tokenOut（或 input.token / output.token）。
 * - 内部：池结构为 token0/token1；方向相关逻辑用 tokenIn/tokenOut；从池取某代币价格时通过 getTokenPriceUSDFromV3Pool(pool, tokenAddress) 做映射。
 */

import { resolveEffectiveClassicSlippagePercent, formatTokenInRouteDecimals } from '@uniswap/trading-api-route-types'
import { GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS } from 'utilities/src/time/time.js'
import { getLogger } from '../utils/logger.js'
import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits, parseUnits } from '@ethersproject/units'
import { getCurrentTimestamp, formatInterval } from './time-helpers/index.js'
import { generateRequestId } from './hash-helpers.js'
import { safeToNumber } from './math-helpers/index.js'
import { getPoolsFromLocalData } from '../graphql/services/poolService.js'
import { isLocalDataOnlyMode } from '../config/localDataPreference.js'
import {
  getQuoteRequestDeadlineMs,
  getSlowRouteBuildingWarnThresholdMs,
  shouldSkipOnChainPoolRefreshForQuote,
  shouldSkipSwapGasSimulationForQuote,
  shouldSkipSwapRouter02EnrichmentWhenUniversalRouterPresent,
  shouldUseSubgraphFirstForQuote,
} from './config/quoteDataSourceConfig.js'
import { getPriceInUsdFromChainAndAddress } from '../graphql/services/currencyService.js'
import { UNKNOWN_TOKEN_SYMBOL } from '../graphql/utils/validation.js'
import { resolveCurrencyForPoolLookup, mapPoolIdsToRequestCurrencies } from './currencyForPools.js'
import { filterPoolsPreferOptimismCanonicalUsdc } from './quoteService.poolStablecoinPreference.js'
import { refreshPoolsStateFromChain } from './quoteService.livePoolState.js'
import {
  buildClassicAggregatedOutputs,
  computeClassicPortionFields,
  DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
  zeroClassicPortionFields,
} from './quoteService.portion.js'
import { sanitizeRouteTokenDecimals } from './quoteService.sanitizeRouteTokenDecimals.js'
import { parseServiceEnvBool } from './config/parseServiceEnvBool.js'
import { resolveTradeTypeAmountQuoteLegs } from './quoteTradeTypeLegs.js'
import { fetchPoolsFromSubgraphForQuote } from '../graphql/services/poolService.subgraph.js'
import { shouldSkipSubgraphWhenGraphPoolWarm } from './config/quoteSubgraphConfig.js'

/**
 * 获取报价用池子数据。
 * - USE_LOCAL_ONLY=true：仅用本地 unified 池数据（与 index 启动说明一致，忽略 QUOTE_USE_SUBGRAPH_FIRST）。
 * - 否则：QUOTE_USE_SUBGRAPH_FIRST=true 时先子图（短超时），失败或为空再本地；graphPool 已覆盖该 pair 时可跳过子图。
 */
async function getPoolsForQuote(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<Awaited<ReturnType<typeof getPoolsFromLocalData>>> {
  if (shouldUseSubgraphFirstForQuote()) {
    if (shouldSkipSubgraphWhenGraphPoolWarm()) {
      try {
        const { isPairCoveredByWarmGraphPool } = await import('./quoteService.multihop.js')
        if (await isPairCoveredByWarmGraphPool(chainId, tokenIn, tokenOut)) {
          getLogger().debug('quoteService', 'getPoolsForQuote', 'Skipping subgraph — warm graphPool covers pair', {
            chainId,
            tokenIn: tokenIn.toLowerCase(),
            tokenOut: tokenOut.toLowerCase(),
          })
          return getPoolsFromLocalData(chainId, tokenIn, tokenOut)
        }
      } catch {
        // fall through to subgraph
      }
    }
    try {
      const result = await fetchPoolsFromSubgraphForQuote(chainId, tokenIn, tokenOut)
      if (result.v3Pools.length > 0 || result.v2Pools.length > 0) {
        getLogger().debug('quoteService', 'getPoolsForQuote', 'Using subgraph (live) pools for quote', {
          chainId,
          tokenIn: tokenIn.toLowerCase(),
          tokenOut: tokenOut.toLowerCase(),
          v3PoolsCount: result.v3Pools.length,
          v2PoolsCount: result.v2Pools.length,
        })
        return result
      }
    } catch (err) {
      getLogger().debug('quoteService', 'getPoolsForQuote', 'Subgraph failed or empty, falling back to local pools', {
        chainId,
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }
  return getPoolsFromLocalData(chainId, tokenIn, tokenOut)
}

function shouldSkipGasProbeForLocalQuote(): boolean {
  return shouldSkipSwapGasSimulationForQuote()
}

function shouldSkipOnChainRefreshForLocalQuote(): boolean {
  return shouldSkipOnChainPoolRefreshForQuote()
}

function shouldLogLocalQuotePerfDecisions(): boolean {
  return parseServiceEnvBool('QUOTE_REQUEST_LOCAL_PERF_LOG', false)
}

/**
 * 从 V3 池子结构中按「代币地址」取出该代币的 priceUSD。
 * 池子使用 token0/token1（合约顺序）；此处按 tokenAddress 映射到方向无关的 price。
 * 仅内部使用，不暴露 token0/token1 到 Quote API。
 */
function getTokenPriceUSDFromV3Pool(
  pool: { token0: { id: string; priceUSD?: string }; token1: { id: string; priceUSD?: string } },
  tokenAddress: string
): string | undefined {
  const lower = tokenAddress.toLowerCase()
  if (pool.token1.id.toLowerCase() === lower) {return pool.token1.priceUSD}
  if (pool.token0.id.toLowerCase() === lower) {return pool.token0.priceUSD}
  return undefined
}

// 导入计算函数
import {
  calculateGasCostInOutputToken,
  computeMidPriceFormatted,
} from './quoteService.calculations.js'

// 导入区块链工具函数（含 derivedETH 锚定的价格获取）
import {
  getCurrentBlockNumber,
  estimateGasUsage,
  getBridgeGasEstimate,
  getGasPrice,
  getTokenInfo,
  getTokenPriceUSDForQuote,
  resolveDerivedETHForQuoteToken,
  fallbackBlockNumberStringForChain,
} from './quoteService.blockchain.js'

// 导入链地址配置
import {
  getChainAddresses,
  getChainAddressesV2,
  getChainAddressesV3,
  isDutchV3Enabled,
  getWrappedNativeAddress,
} from './quoteService.addresses.js'

// 导入订单生成工具
import {
  generateDutchV1Quote,
  generateDutchV2Quote,
  generateDutchV3Quote,
  generatePriorityQuote,
  generateBridgeQuote,
  generateLimitOrderQuote,
  generateWrapUnwrapQuote,
  generateQuoteId,
} from './quoteService.orderUtils.js'

// 导入路由工具
import {
  buildRouteAndQuote,
  generateRouteString,
} from './quoteService.routeUtils.js'

// 导入类型定义
import type {
  QuoteRequest,
  ClassicQuoteData,
  ClassicMarketPriceData,
  BridgeQuoteData,
  WrapUnwrapQuoteData,
  LimitOrderQuoteData,
  URAQuoteResponse,
  V3PoolInRoute,
  V2PoolInRoute,
  V4PoolInRoute,
  V4PoolInfo,
  RoutingType,
  UniswapXv3Config,
} from './quoteService.types.js'
import { TickMath } from '@laotl5342/v3-sdk'
import JSBI from 'jsbi'
import { computeV4PoolIdFromPoolKey } from './v4PoolKeyUtils.js'
import {
  getChainFromChainId,
  getStablecoinSymbolByChain,
  NATIVE_ADDRESS_FOR_TRADING_API,
  UNCONNECTED_ADDRESS,
} from '../constants/chainAddresses.js'
import {
  STABLECOIN_DECIMALS_BY_KEY,
} from '../constants/tokenKeys.js'
import { encodeUniversalRouterFromClassicQuote, canTakeClassicOutputPortion } from './universalRouterEncodeService.js'
import {
  encodeSwapRouter02FromClassicQuote,
  ensureClassicQuoteMethodParametersTo,
} from './swapRouterEncodeService.js'
import { getSwapRouteFromClassicQuote, mapSwapRouteToClassicQuoteFields } from './alphaRouterQuoteService.js'
import { classicProtocolFlagsFromConfigProtocols } from './classicRoutingProtocols.js'
import { alignRoutingTypeForCrossChainSwap, alignInvalidWrapUnwrapToClassic, alignUnavailableDutchV3ToClassic, uraQuoteResponseRouting, needsClassicPoolDataForRouting, isClassicCapableRoutingForPoolFetch } from './resolveCrossChainQuoteRouting.js'
import { routeTokenMatchesV4PoolCurrency } from './v4RouteCurrencyMatch.js'
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js'
import { isV4DynamicFeeMissingHook } from './quoteService.multihop.js'
import { isV4SwapExecutable, getV4RouterWithNativeAddress } from './quoteService.addresses.js'
// ============================================================================
// 常量定义
// ============================================================================

/**
 * 支持的路由类型列表
 * 注意：使用 'DUTCH_LIMIT' 而不是 'DUTCH_V1' 以匹配前端期望 (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')
 */
const SUPPORTED_ROUTING_TYPES: readonly RoutingType[] = [
  'CLASSIC',
  'DUTCH_LIMIT',
  'DUTCH_V2',
  'DUTCH_V3',
  'PRIORITY',
  'BRIDGE',
  'LIMIT_ORDER',
  'WRAP',
  'UNWRAP',
] as const

/** Max wait for optional external USD price fetches during CLASSIC quote (non-blocking budget). */
const QUOTE_EXTERNAL_PRICE_BUDGET_MS = 2000

/**
 * USD spot (`isUSDQuote`) synthesis budget — must stay under Trading API quote SLA.
 * Upstream TokenPrice gateway allows up to 18s, but POST /v1/quote defaults to 8.5s.
 */
function getUsdSpotSynthesisBudgetMs(deadlineAt?: number): number {
  const upstreamCap = Math.min(GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS, 12_000)
  const quoteSlaCap = Math.max(500, getQuoteRequestDeadlineMs() - 1_500)
  let budget = Math.min(upstreamCap, quoteSlaCap)
  if (deadlineAt != null && Number.isFinite(deadlineAt)) {
    const remaining = Math.floor(deadlineAt - performance.now() - 500)
    if (remaining > 0) {
      budget = Math.min(budget, remaining)
    }
  }
  return Math.max(250, budget)
}

/** Resolve `promise` within `timeoutMs`; return null when the budget is exceeded. */
export async function awaitWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  const budgetMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 0
  const deadlineAt = performance.now() + budgetMs
  // Late settle must not become unhandledRejection after we already returned null.
  void promise.then(
    () => undefined,
    () => undefined,
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const raced = await Promise.race([
      promise.then((value) => ({ timedOut: false as const, value })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), budgetMs)
        timer.unref?.()
      }),
    ])
    // Wall-clock: under full-suite load `setTimeout(budget)` can fire after a late peer already
    // won Promise.race — still treat as budget exceeded (same as raceAgainstDeadline).
    if (raced.timedOut || performance.now() >= deadlineAt) {
      return null
    }
    return raced.value
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

async function withNonBlockingExternalPrice<T>(
  label: 'tokenIn' | 'tokenOut',
  fetchPrice: () => Promise<T | null | undefined>,
): Promise<T | undefined> {
  const deadlineAt = performance.now() + QUOTE_EXTERNAL_PRICE_BUDGET_MS
  const work = fetchPrice().catch(() => undefined)
  void work.then(
    () => undefined,
    () => undefined,
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const raced = await Promise.race([
      work.then((value) => ({ timedOut: false as const, value })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), QUOTE_EXTERNAL_PRICE_BUDGET_MS)
        timer.unref?.()
      }),
    ])
    if (raced.timedOut || performance.now() >= deadlineAt) {
      getLogger().debug(
        'quoteService',
        'generateQuote',
        `${label} external price skipped due to timeout/non-blocking budget`,
        { label },
      )
      return undefined
    }
    const result = raced.value
    if (result === undefined || result === null) {
      return undefined
    }
    return result
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

/** True if every hop in the classic route is a v4-pool. */
function isV4OnlyClassicRoute(route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>): boolean {
  if (!Array.isArray(route) || route.length === 0) {
    return false
  }
  return route.every(
    (path) => Array.isArray(path) && path.length > 0 && path.every((h) => h && h.type === 'v4-pool'),
  )
}

function classicRouteIncludesV4(route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>): boolean {
  return route.some((path) => Array.isArray(path) && path.some((h) => h && h.type === 'v4-pool'))
}

/** Prefer the classic route with better fill (more out / less in). Empty or zero-quote loses. */
function pickBetterClassicRouteResult<
  T extends { route: unknown[]; quote: string },
>(a: T | null | undefined, b: T | null | undefined, isExactInput: boolean): T | null {
  const usable = (r: T | null | undefined): r is T =>
    Boolean(r && Array.isArray(r.route) && r.route.length > 0 && r.quote !== '0' && r.quote !== '')
  const aOk = usable(a)
  const bOk = usable(b)
  if (!aOk && !bOk) {
    return null
  }
  if (!aOk) {
    return b as T
  }
  if (!bOk) {
    return a as T
  }
  try {
    const aq = BigInt(a.quote)
    const bq = BigInt(b.quote)
    if (isExactInput) {
      return aq >= bq ? a : b
    }
    return aq <= bq ? a : b
  } catch {
    return a
  }
}

function resolveV4FlatPoolState(v4Pool: V4PoolInfo): { sqrtRatioX96: string; liquidity: string; tickCurrent: string } | null {
  const sqrt = v4Pool.sqrtPriceX96?.trim()
  const liq = v4Pool.liquidity?.trim()
  const tickRaw = v4Pool.tickCurrent?.trim()
  // Do not invent tick-0 / liquidity=1 placeholders — those produce dust quotes that beat real V2/V3.
  if (!sqrt || sqrt === '0') {
    return null
  }
  let tick = tickRaw
  if (!tick) {
    try {
      tick = String(TickMath.getTickAtSqrtRatio(JSBI.BigInt(sqrt)))
    } catch {
      return null
    }
  }
  if (!liq || liq === '0') {
    return null
  }
  return { sqrtRatioX96: sqrt, liquidity: liq, tickCurrent: tick }
}

function v4PoolAddressFromInfo(v4Pool: V4PoolInfo): string {
  const raw = v4Pool.poolId?.trim()
  if (raw && /^0x[a-f0-9]{62,64}$/i.test(raw)) {
    return raw.toLowerCase()
  }
  return computeV4PoolIdFromPoolKey({
    currency0: v4Pool.currency0,
    currency1: v4Pool.currency1,
    fee: v4Pool.fee,
    tickSpacing: v4Pool.tickSpacing,
    hooks: v4Pool.hooks,
  })
}

export { sanitizeRouteTokenDecimals }

/**
 * 与 buildClassicQuoteData / BRIDGE 内嵌 Classic 一致：每 1 个 base（10^baseDecimals）对应的 quote 代币 raw 数量。
 * pricePerBaseUnitRaw = (10^tokenInDecimals * quote) / amount（整数除法）。
 */
export function computeClassicMarketPrice(params: {
  amount: string
  quote: string
  tokenInChainId: number
  tokenOutChainId: number
  tokenIn: string
  tokenOut: string
  tokenInDecimals: number
  tokenOutDecimals: number
}): ClassicMarketPriceData | undefined {
  const {
    amount,
    quote,
    tokenInChainId,
    tokenOutChainId,
    tokenIn,
    tokenOut,
    tokenInDecimals,
    tokenOutDecimals,
  } = params
  if (BigInt(amount) <= 0n) {return undefined}
  const oneBaseRaw = 10n ** BigInt(tokenInDecimals)
  return {
    baseToken: {
      chainId: tokenInChainId,
      address: tokenIn,
      decimals: tokenInDecimals,
    },
    quoteToken: {
      chainId: tokenOutChainId,
      address: tokenOut,
      decimals: tokenOutDecimals,
    },
    pricePerBaseUnitRaw: ((oneBaseRaw * BigInt(quote)) / BigInt(amount)).toString(),
  }
}

/** Map classic quote raw fields to tokenIn/tokenOut leg amounts (Trading API / USD spot semantics). */
export function buildClassicQuoteLegs(params: {
  tradeType: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  tokenIn: string
  tokenOut: string
  swapper: string
  amount: string
  quote: string
}): {
  input: { token: string; amount: string }
  output: { token: string; amount: string; recipient: string }
} {
  const { inputAmount, outputAmount } = resolveTradeTypeAmountQuoteLegs(
    params.tradeType,
    params.amount,
    params.quote,
  )
  return {
    input: { token: params.tokenIn, amount: inputAmount },
    output: { token: params.tokenOut, amount: outputAmount, recipient: params.swapper },
  }
}

/**
 * Synthesize the computed-side raw amount from derivedETH-anchored USD prices when no pool route exists.
 * Returns null when prices are missing or the result would be zero.
 */
export function synthesizeQuoteAmountFromUsdPrices(params: {
  amount: string
  isExactInput: boolean
  tokenInDecimals: number
  tokenOutDecimals: number
  priceInUSD: number
  priceOutUSD: number
}): string | null {
  const { amount, isExactInput, tokenInDecimals, tokenOutDecimals, priceInUSD, priceOutUSD } = params
  if (!(priceInUSD > 0 && priceOutUSD > 0 && Number.isFinite(priceInUSD) && Number.isFinite(priceOutUSD))) {
    return null
  }
  const amountBN = BigNumber.from(amount)
  if (amountBN.lte(0)) {
    return null
  }
  let priceInBN: BigNumber
  let priceOutBN: BigNumber
  try {
    priceInBN = parseUnits(String(priceInUSD), 18)
    priceOutBN = parseUnits(String(priceOutUSD), 18)
  } catch {
    return null
  }
  if (priceInBN.lte(0) || priceOutBN.lte(0)) {
    return null
  }

  let computed: BigNumber
  if (isExactInput) {
    computed = amountBN
      .mul(BigNumber.from(10).pow(tokenOutDecimals))
      .mul(priceInBN)
      .div(BigNumber.from(10).pow(tokenInDecimals).mul(priceOutBN))
  } else {
    computed = amountBN
      .mul(BigNumber.from(10).pow(tokenInDecimals))
      .mul(priceOutBN)
      .div(BigNumber.from(10).pow(tokenOutDecimals).mul(priceInBN))
  }
  if (computed.lte(0)) {
    return null
  }
  return computed.toString()
}

/**
 * Synthesize the computed-side raw amount from derivedETH ratio (convert / Data API semantics).
 * ethPriceUSD cancels in the ratio — same closed loop as convertUsingDerivedETHAndBundle.
 */
export function synthesizeQuoteAmountFromDerivedETH(params: {
  amount: string
  isExactInput: boolean
  tokenInDecimals: number
  tokenOutDecimals: number
  fromDerivedETH: number
  toDerivedETH: number
}): string | null {
  const { amount, isExactInput, tokenInDecimals, tokenOutDecimals, fromDerivedETH, toDerivedETH } = params
  if (
    !(fromDerivedETH > 0 && toDerivedETH > 0) ||
    !Number.isFinite(fromDerivedETH) ||
    !Number.isFinite(toDerivedETH)
  ) {
    return null
  }
  const amountBN = BigNumber.from(amount)
  if (amountBN.lte(0)) {
    return null
  }
  let fromD: BigNumber
  let toD: BigNumber
  try {
    fromD = parseUnits(String(fromDerivedETH), 18)
    toD = parseUnits(String(toDerivedETH), 18)
  } catch {
    return null
  }
  if (fromD.lte(0) || toD.lte(0)) {
    return null
  }

  let computed: BigNumber
  if (isExactInput) {
    computed = amountBN
      .mul(BigNumber.from(10).pow(tokenOutDecimals))
      .mul(fromD)
      .div(BigNumber.from(10).pow(tokenInDecimals).mul(toD))
  } else {
    computed = amountBN
      .mul(BigNumber.from(10).pow(tokenInDecimals))
      .mul(toD)
      .div(BigNumber.from(10).pow(tokenOutDecimals).mul(fromD))
  }
  if (computed.lte(0)) {
    return null
  }
  return computed.toString()
}

function isQuoteLimitMarketPriceForceLimitOrderEnabled(): boolean {
  const v = process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER
  return v === 'true' || v === '1'
}

function parsePoolTokenDecimals(raw: number | string | undefined): number | undefined {
  if (raw === undefined || raw === null) {
    return undefined
  }
  const n = typeof raw === 'number' ? raw : parseInt(String(raw), 10)
  if (!Number.isFinite(n) || n < 0 || n > 255) {
    return undefined
  }
  return n
}

/**
 * `buildRouteAndQuote` 返回的 `quote` 字符串对应的精度：EXACT_INPUT 为末跳输出代币；EXACT_OUTPUT 为首跳输入代币。
 * 当 getTokenInfo/稳定币映射与池子 tokenOut 不一致时，以池子为准，避免 classic.quoteDecimals=18 而 quote 实为 USDC(6) 导致 limitPrice=0。
 */
function quoteDecimalsFromRouteHops(
  route: Array<Array<V3PoolInRoute | V2PoolInRoute | V4PoolInRoute>>,
  isExactInput: boolean,
): number | undefined {
  const seg = route[0]
  if (!seg?.length) {
    return undefined
  }
  if (isExactInput) {
    const last = seg[seg.length - 1]
    return parsePoolTokenDecimals(last.tokenOut.decimals)
  }
  const first = seg[0]
  return parsePoolTokenDecimals(first.tokenIn.decimals)
}

/**
 * 生成报价（主函数）
 * 根据请求的路由类型（CLASSIC, DUTCH_LIMIT, DUTCH_V2, DUTCH_V3, PRIORITY）生成相应的报价
 * 注意：DUTCH_LIMIT 对应前端的 URAQuoteType.DUTCH_V1
 * @param options.universalRouterVersion 与 x-universal-router-version header 一致，用于 Universal Router 编码与 routerAddress 选择
 * @param options.deadlineAt `performance.now()` wall from Trading API `withServiceDeadline` — caps USD spot synthesis
 */
export async function generateQuote(
  request: QuoteRequest,
  options?: { universalRouterVersion?: '1.2' | '2.0' | '2.2.0'; deadlineAt?: number }
): Promise<URAQuoteResponse> {
  const startTime = getCurrentTimestamp()
  const requestId = generateRequestId('req') // 使用统一的请求ID生成函数

  try {
    const {
      tokenIn,
      tokenInChainId,
      tokenOut,
      tokenOutChainId,
      amount,
      type,
      configs,
      intent,
      isUSDQuote,
    } = request

    // 输入验证
    if (!tokenIn || !tokenOut || !amount) {
      throw new Error('Missing required parameters: tokenIn, tokenOut, and amount are required')
    }

    if (BigNumber.from(amount).lte(0)) {
      throw new Error('Amount must be greater than 0')
    }

    if (!type || (type !== 'EXACT_INPUT' && type !== 'EXACT_OUTPUT')) {
      throw new Error('Invalid trade type. Must be EXACT_INPUT or EXACT_OUTPUT')
    }

    const isExactInput = type === 'EXACT_INPUT'

    // 处理路由配置（根据 configs 选择路由类型）
    // 支持的路由类型：CLASSIC, DUTCH_LIMIT, DUTCH_V2, DUTCH_V3, PRIORITY, BRIDGE, LIMIT_ORDER, WRAP, UNWRAP
    // 注意：DUTCH_LIMIT 对应前端的 URAQuoteType.DUTCH_V1
    const routingType: RoutingType = configs && configs.length > 0 ? (configs[0].routingType as RoutingType) : 'CLASSIC'

    // 记录路由配置信息（用于调试和未来扩展）
    if (configs && configs.length > 0) {
      getLogger().debug('quoteService', 'generateQuote', 'Routing configs received', {
        configsCount: configs.length,
        routingTypes: configs.map((c) => c.routingType),
        protocols: configs
          .map((c) => ('protocols' in c && c.protocols) || [])
          .flat(),
        enableFeeOnTransferFeeFetching: configs.some(
          (c) => 'enableFeeOnTransferFeeFetching' in c && c.enableFeeOnTransferFeeFetching
        ),
      })
    }

    // 验证路由类型：不支持时同链回退 CLASSIC，跨链回退 BRIDGE（与 Trading API / Across 一致）
    let finalRoutingType: RoutingType = routingType
    if (!SUPPORTED_ROUTING_TYPES.includes(routingType)) {
      const fallbackRoutingType = alignRoutingTypeForCrossChainSwap('CLASSIC', tokenInChainId, tokenOutChainId)
      getLogger().warn(
        'quoteService',
        'generateQuote',
        `Unsupported routing type, falling back to ${fallbackRoutingType}`,
        {
          requestedType: routingType,
          supportedTypes: SUPPORTED_ROUTING_TYPES,
          tokenInChainId,
          tokenOutChainId,
          fallbackRoutingType,
        },
      )
      finalRoutingType = fallbackRoutingType
    }

    const isLimitMarketPriceIntent = intent === 'limit_market_price'

    if (isLimitMarketPriceIntent) {
      getLogger().info('quoteService', 'generateQuote', 'limit_market_price intent: reference quote for limits UI', {
        requestId,
        intent,
        tokenIn,
        tokenOut,
        tokenInChainId,
        tokenOutChainId,
        amount,
        type,
        routingTypeFromFirstConfig: routingType,
        finalRoutingTypeBeforeAlign: finalRoutingType,
        configRoutingTypes: configs?.map((c) => (c as { routingType?: string }).routingType),
      })
    }

    // limit_market_price + same-chain: optional env forces LIMIT_ORDER (pairs with web REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER).
    // Otherwise align to LIMIT_ORDER only when configs include LIMIT_ORDER (URA multi-config).
    if (isLimitMarketPriceIntent) {
      const sameChain = tokenInChainId === tokenOutChainId
      const hasLimitOrderConfig =
        !!configs?.some((c) => (c as { routingType?: string }).routingType === 'LIMIT_ORDER')
      const forceLimitOrder = sameChain && isQuoteLimitMarketPriceForceLimitOrderEnabled()

      if (forceLimitOrder) {
        if (finalRoutingType !== 'LIMIT_ORDER') {
          getLogger().info('quoteService', 'generateQuote', 'limit_market_price intent: forcing LIMIT_ORDER (QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER)', {
            requestId,
            previousFinalRoutingType: finalRoutingType,
          })
        }
        finalRoutingType = 'LIMIT_ORDER'
      } else if (sameChain && hasLimitOrderConfig) {
        if (finalRoutingType !== 'LIMIT_ORDER') {
          getLogger().info('quoteService', 'generateQuote', 'limit_market_price intent: aligning to LIMIT_ORDER branch (config contains LIMIT_ORDER)', {
            requestId,
            previousFinalRoutingType: finalRoutingType,
          })
        }
        finalRoutingType = 'LIMIT_ORDER'
      } else {
        getLogger().debug('quoteService', 'generateQuote', 'limit_market_price intent: staying on spot routing (no LIMIT_ORDER config entry, or cross-chain)', {
          requestId,
          finalRoutingType,
          sameChain,
          hasLimitOrderConfig,
        })
      }
    }

    // DUTCH_LIMIT is the routing type used by frontend (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')

    // 检查 DUTCH_V3 是否启用（主要在 Arbitrum 上使用）
    // 如果请求 DUTCH_V3 但未启用，将在后面回退到 CLASSIC

    // 跨链必须走 BRIDGE（Across）：与 POST /v1/quote BEST_PRICE、indicative_quote 同一官方规则。
    // Web URA `/api/quote` 仍可能对跨链对发送 CLASSIC configs，此处对齐而非拒绝。
    if (tokenInChainId !== tokenOutChainId && finalRoutingType !== 'BRIDGE') {
      getLogger().info(
        'quoteService',
        'generateQuote',
        'Cross-chain request: aligning routing to BRIDGE (Trading API / Across production path)',
        {
          tokenInChainId,
          tokenOutChainId,
          requestedRoutingType: routingType,
          previousFinalRoutingType: finalRoutingType,
        },
      )
      finalRoutingType = alignRoutingTypeForCrossChainSwap(finalRoutingType, tokenInChainId, tokenOutChainId)
    }

    const isUsdSpotClassicQuote = isUSDQuote === true && finalRoutingType === 'CLASSIC'
    if (isUsdSpotClassicQuote) {
      getLogger().debug('quoteService', 'generateQuote', 'USD spot CLASSIC: fast path (skip pools/graph/on-chain refresh)', {
        requestId,
        tokenIn,
        tokenOut,
        tokenInChainId,
      })
    }

    // 获取 swapper 和 recipient 地址（提前定义供 BRIDGE 等多处复用）
    // ✅ 回退使用 UNCONNECTED_ADDRESS（与前端 useTrade 一致），0x0000 仅表示原生代币
    const getSwapperAndRecipient = () => {
      const config = request.configs?.[0]
      const swapper = (config && 'swapper' in config && config.swapper) ||
                      (config && 'recipient' in config && config.recipient) ||
                      UNCONNECTED_ADDRESS
      const recipient = (config && 'recipient' in config && config.recipient) || swapper
      return { swapper, recipient }
    }

    // 桥接 API 用 userAddress：swapper/recipient 优先，0x0000 与 UNCONNECTED_ADDRESS 视为未提供
    const getBridgeUserAddress = (): string | undefined => {
      const { swapper, recipient } = getSwapperAndRecipient()
      const lower = (addr: string) => addr?.toLowerCase()
      const isPlaceholder = (addr: string) =>
        lower(addr) === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase() ||
        lower(addr) === UNCONNECTED_ADDRESS.toLowerCase()
      if (swapper && !isPlaceholder(swapper)) {return swapper}
      if (recipient && !isPlaceholder(recipient)) {return recipient}
      return undefined
    }

    // ✅ 后端约定：tokenIn/tokenOut 为 NATIVE_ADDRESS_FOR_TRADING_API (0x0000...) 时，按请求的 chainId 视为该链原生币，池子查询时转为该链 WETH（与前端 Trading API 用法对齐，见 docs/TRADING_API_NATIVE_ADDRESS.md）
    // Currency → Token for pool lookup (native/DEFAULT_NATIVE_ADDRESS/0x0000 → WETH per chain); see currencyForPools.ts
    const { tokenInForPools, tokenOutForPools } = resolveCurrencyForPoolLookup(tokenInChainId, tokenIn, tokenOut)

    const classicProto = classicProtocolFlagsFromConfigProtocols(
      isClassicCapableRoutingForPoolFetch(finalRoutingType) &&
        configs?.[0] &&
        'protocols' in configs[0]
        ? (configs[0] as { protocols?: string[] }).protocols
        : undefined,
    )

    // ✅ 优化：并行获取所有需要的数据（tokenInfo、gasPrice、blockNumber、pools）
    // 这样可以减少总等待时间，提高性能
    const tParallelStart = getCurrentTimestamp()
    const skipGasProbe = shouldSkipGasProbeForLocalQuote() || isUsdSpotClassicQuote
    const skipOnChainRefresh = shouldSkipOnChainRefreshForLocalQuote() || isUsdSpotClassicQuote
    if (shouldLogLocalQuotePerfDecisions()) {
      getLogger().info('quoteService', 'generateQuote', 'local-first quote flags', {
        requestId,
        useLocalOnly: isLocalDataOnlyMode(),
        skipGasProbe,
        skipOnChainRefresh,
        tokenInChainId,
        tokenOutChainId,
      })
    }

    const localFirstShortcutsMeta = {
      skippedGasProbe: skipGasProbe,
      skippedOnChainRefresh: skipOnChainRefresh,
    }
    const withLocalFirstShortcuts = (r: URAQuoteResponse): URAQuoteResponse => ({
      ...r,
      localFirstShortcuts: localFirstShortcutsMeta,
    })

    const [
      tokenInInfo,
      tokenOutInfo,
      gasPriceWeiSettled,
      blockNumber,
      poolsData,
      v4PoolsData,
      graphPoolsWarm,
    ] = await Promise.allSettled([
      getTokenInfo(tokenIn, tokenInChainId),
      getTokenInfo(tokenOut, tokenOutChainId),
      skipGasProbe ? Promise.resolve(null) : getGasPrice(tokenInChainId),
      getCurrentBlockNumber(tokenInChainId),
      // USD spot quotes synthesize from derivedETH — no pool route, graph, or on-chain refresh.
      needsClassicPoolDataForRouting(finalRoutingType) && !isUsdSpotClassicQuote
        ? getPoolsForQuote(tokenInChainId, tokenInForPools, tokenOutForPools)
        : Promise.resolve({ v3Pools: [], v2Pools: [] }),
      needsClassicPoolDataForRouting(finalRoutingType) &&
      isClassicCapableRoutingForPoolFetch(finalRoutingType) &&
      classicProto.allowsV4 &&
      !isUsdSpotClassicQuote
        ? (async () => {
            const { getV4ChainConfig } = await import('./quoteService.addresses.js')
            if (!getV4ChainConfig(tokenInChainId)) {return []}
            const { getV4PoolsForQuote } = await import('./v4PoolService.js')
            return getV4PoolsForQuote(tokenInChainId, tokenInForPools, tokenOutForPools)
          })()
        : Promise.resolve([]),
      // Preload multihop graph in parallel with tokenInfo/pools (inflight-deduped; unblocked for USD spot).
      needsClassicPoolDataForRouting(finalRoutingType) && !isUsdSpotClassicQuote
        ? import('./quoteService.multihop.js').then(({ loadGraphPoolsForChain }) =>
            loadGraphPoolsForChain(tokenInChainId),
          )
        : Promise.resolve([]),
    ])
    const parallelFetchMs = getCurrentTimestamp() - tParallelStart

    // ✅ 处理并行结果，确保所有必需的数据都成功获取
    if (tokenInInfo.status === 'rejected' || tokenOutInfo.status === 'rejected') {
      throw new Error('Failed to fetch token information')
    }
    if (gasPriceWeiSettled.status === 'rejected') {
      getLogger().warn('quoteService', 'generateQuote', 'Failed to fetch gas price, using fallback', {
        error: gasPriceWeiSettled.reason instanceof Error ? gasPriceWeiSettled.reason.message : String(gasPriceWeiSettled.reason),
      })
    } else if (skipGasProbe && shouldLogLocalQuotePerfDecisions()) {
      getLogger().debug('quoteService', 'generateQuote', 'skip gas probe for local-first quote', {
        requestId,
        tokenInChainId,
      })
    }
    if (blockNumber.status === 'rejected') {
      getLogger().warn('quoteService', 'generateQuote', 'Failed to fetch block number, using fallback', {
        error: blockNumber.reason instanceof Error ? blockNumber.reason.message : String(blockNumber.reason),
      })
    }
    if (poolsData.status === 'rejected' && needsClassicPoolDataForRouting(finalRoutingType)) {
      getLogger().warn('quoteService', 'generateQuote', 'Failed to fetch pools, using empty pools', {
        error: poolsData.reason instanceof Error ? poolsData.reason.message : String(poolsData.reason),
      })
    }
    if (graphPoolsWarm.status === 'rejected' && needsClassicPoolDataForRouting(finalRoutingType)) {
      getLogger().warn('quoteService', 'generateQuote', 'Failed to preload multihop graph pools (non-critical)', {
        error: graphPoolsWarm.reason instanceof Error ? graphPoolsWarm.reason.message : String(graphPoolsWarm.reason),
      })
    }

    let tokenInInfoResult = tokenInInfo.status === 'fulfilled' ? tokenInInfo.value : { decimals: 18, symbol: UNKNOWN_TOKEN_SYMBOL, name: 'Unknown Token' }
    let tokenOutInfoResult = tokenOutInfo.status === 'fulfilled' ? tokenOutInfo.value : { decimals: 18, symbol: UNKNOWN_TOKEN_SYMBOL, name: 'Unknown Token' }
    // 已知稳定币强制使用正确 decimals，避免 getTokenInfo 返回 0/18 导致限额页显示「1 ETH = 306591000 USDC」
    const chainIn = getChainFromChainId(tokenInChainId)
    const chainOut = getChainFromChainId(tokenOutChainId)
    const stableKeyIn = chainIn ? getStablecoinSymbolByChain(chainIn, tokenIn) : undefined
    const stableKeyOut = chainOut ? getStablecoinSymbolByChain(chainOut, tokenOut) : undefined
    if (stableKeyIn && stableKeyIn in STABLECOIN_DECIMALS_BY_KEY) {
      const expected = STABLECOIN_DECIMALS_BY_KEY[stableKeyIn]
      if (tokenInInfoResult.decimals !== expected) {tokenInInfoResult = { ...tokenInInfoResult, decimals: expected }}
    }
    if (stableKeyOut && stableKeyOut in STABLECOIN_DECIMALS_BY_KEY) {
      const expected = STABLECOIN_DECIMALS_BY_KEY[stableKeyOut]
      if (tokenOutInfoResult.decimals !== expected) {tokenOutInfoResult = { ...tokenOutInfoResult, decimals: expected }}
    }
    let gasPriceWei =
      gasPriceWeiSettled.status === 'fulfilled' && gasPriceWeiSettled.value != null
        ? gasPriceWeiSettled.value
        : BigNumber.from('20000000000') // 20 gwei fallback
    const gasPriceOverride =
      typeof request.gasPriceWei === 'string' ? request.gasPriceWei.trim() : ''
    if (gasPriceOverride !== '') {
      try {
        const parsed = BigNumber.from(gasPriceOverride)
        if (parsed.gt(0)) {
          gasPriceWei = parsed
        }
      } catch {
        /* 非法覆盖则保留链上 / 回退价 */
      }
    }
    const blockNumberResult =
      blockNumber.status === 'fulfilled'
        ? blockNumber.value
        : fallbackBlockNumberStringForChain(tokenInChainId)
    const poolsRaw = poolsData.status === 'fulfilled' ? poolsData.value : { v3Pools: [], v2Pools: [] }
    const poolsAfterStablePreference = filterPoolsPreferOptimismCanonicalUsdc(
      tokenInChainId,
      tokenOutChainId,
      tokenIn,
      tokenOut,
      poolsRaw
    )
    const poolsForRefresh = poolsAfterStablePreference.pools
    // 默认仍可链上刷新；但本地优先模式可配置跳过（保留本地池+缓存）以降低卡顿。
    let refreshPoolsMs = 0
    if (
      !skipOnChainRefresh &&
      needsClassicPoolDataForRouting(finalRoutingType) &&
      (poolsForRefresh.v3Pools.length > 0 || poolsForRefresh.v2Pools.length > 0)
    ) {
      const tRefreshStart = getCurrentTimestamp()
      await refreshPoolsStateFromChain(tokenInChainId, poolsForRefresh)
      refreshPoolsMs = getCurrentTimestamp() - tRefreshStart
    } else if (skipOnChainRefresh && shouldLogLocalQuotePerfDecisions()) {
      getLogger().debug('quoteService', 'generateQuote', 'skip on-chain pool refresh for local-first quote', {
        requestId,
        tokenInChainId,
        v3Pools: poolsForRefresh.v3Pools.length,
        v2Pools: poolsForRefresh.v2Pools.length,
      })
    }
    const pools = mapPoolIdsToRequestCurrencies(poolsForRefresh, tokenIn, tokenOut, tokenInForPools, tokenOutForPools)

    const v4Pools = v4PoolsData?.status === 'fulfilled' ? v4PoolsData.value : []
    let v4RouteResult: { route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>; quote: string; quoteDecimals: string } | null = null
    if (!isUsdSpotClassicQuote && isClassicCapableRoutingForPoolFetch(finalRoutingType) && classicProto.allowsV4 && v4Pools.length > 0) {
      const { getV4ChainConfig } = await import('./quoteService.addresses.js')
      const { quoteV4ExactInputSingle, quoteV4ExactOutputSingle } = await import('./quoteService.blockchain.js')
      if (getV4ChainConfig(tokenInChainId)) {
        const currInResolved = currencyFromChainIdAndAddress(tokenInChainId, tokenIn)
        const currOutResolved = currencyFromChainIdAndAddress(tokenInChainId, tokenOut)
        const tokenInDisplay =
          currInResolved != null && isNativeCurrency(currInResolved) ? NATIVE_ADDRESS_FOR_TRADING_API : tokenInForPools
        const tokenOutDisplay =
          currOutResolved != null && isNativeCurrency(currOutResolved) ? NATIVE_ADDRESS_FOR_TRADING_API : tokenOutForPools

        for (const v4Pool of v4Pools) {
          if (isV4DynamicFeeMissingHook(Number(v4Pool.fee), String(v4Pool.hooks ?? '0x0000000000000000000000000000000000000000'))) {
            continue
          }
          const poolState = resolveV4FlatPoolState(v4Pool)
          if (!poolState) {
            continue
          }
          const inputIsC0 = routeTokenMatchesV4PoolCurrency(tokenInChainId, tokenInForPools, v4Pool.currency0)
          const outputIsC1 = routeTokenMatchesV4PoolCurrency(tokenInChainId, tokenOutForPools, v4Pool.currency1)
          let zeroForOne: boolean | null = null
          if (inputIsC0 && outputIsC1) {
            zeroForOne = true
          } else if (
            routeTokenMatchesV4PoolCurrency(tokenInChainId, tokenInForPools, v4Pool.currency1) &&
            routeTokenMatchesV4PoolCurrency(tokenInChainId, tokenOutForPools, v4Pool.currency0)
          ) {
            zeroForOne = false
          }
          if (zeroForOne === null) {continue}

          const poolKey = {
            currency0: v4Pool.currency0,
            currency1: v4Pool.currency1,
            fee: v4Pool.fee,
            tickSpacing: v4Pool.tickSpacing,
            hooks: v4Pool.hooks,
          }

          let quoteSideRaw: string
          let amtInStr: string
          let amtOutStr: string
          if (isExactInput) {
            const v4Quote = await quoteV4ExactInputSingle(tokenInChainId, poolKey, zeroForOne, amount)
            if (!v4Quote) {continue}
            quoteSideRaw = v4Quote.amountOut
            amtInStr = amount
            amtOutStr = v4Quote.amountOut
          } else {
            const v4Quote = await quoteV4ExactOutputSingle(tokenInChainId, poolKey, zeroForOne, amount)
            if (!v4Quote) {continue}
            quoteSideRaw = v4Quote.amountIn
            amtInStr = v4Quote.amountIn
            amtOutStr = amount
          }

          const v4PoolInRoute: V4PoolInRoute = {
            type: 'v4-pool',
            address: v4PoolAddressFromInfo(v4Pool),
            tokenIn: {
              address: tokenInDisplay,
              chainId: tokenInChainId,
              symbol: tokenInInfoResult.symbol,
              decimals: formatTokenInRouteDecimals(tokenInInfoResult.decimals),
            },
            tokenOut: {
              address: tokenOutDisplay,
              chainId: tokenOutChainId,
              symbol: tokenOutInfoResult.symbol,
              decimals: formatTokenInRouteDecimals(tokenOutInfoResult.decimals),
            },
            sqrtRatioX96: poolState.sqrtRatioX96,
            liquidity: poolState.liquidity,
            tickCurrent: poolState.tickCurrent,
            fee: String(v4Pool.fee),
            tickSpacing: String(v4Pool.tickSpacing),
            hooks: v4Pool.hooks,
            amountIn: amtInStr,
            amountOut: amtOutStr,
          }
          v4RouteResult = {
            route: [[v4PoolInRoute]],
            quote: quoteSideRaw,
            quoteDecimals: isExactInput ? tokenOutInfoResult.decimals.toString() : tokenInInfoResult.decimals.toString(),
          }
          break
        }
      }
    }

    let tokenInDecimals = tokenInInfoResult.decimals
    const tokenInSymbol = tokenInInfoResult.symbol
    let tokenOutDecimals = tokenOutInfoResult.decimals
    const tokenOutSymbol = tokenOutInfoResult.symbol

    // ✅ 从子图获取池子信息（BRIDGE 路由不需要池子，跳过此步骤）
    // 注意：pools 已经在上面并行获取了
    let buildRouteMs = 0
    if (needsClassicPoolDataForRouting(finalRoutingType)) {
      if (pools.v3Pools.length === 0 && pools.v2Pools.length === 0 && !v4RouteResult) {
        getLogger().info('quoteService', 'generateQuote', 'No direct pools in local data for token pair; continuing with multi-hop', {
          tokenIn,
          tokenOut,
          tokenInForPools,
          tokenOutForPools,
          tokenInChainId,
          requestedRoutingType: routingType,
          finalRoutingType,
          ...(tokenInChainId === 137
            ? { hint: 'Polygon (137): add WMATIC/USDC (or native 0x1010) pools to localPools.json (default source for quote pools); consolidate embeds pools in unifiedDataSource.json by default (exclude: UNIFIED_DATA_SOURCE_EXCLUDE_POOLS=1)' }
            : tokenInChainId === 8453
              ? { hint: 'Base (8453): ensure localPools.json includes Base pools (for example WETH-USDC); consolidate embeds pools in unifiedDataSource.json by default (exclude: UNIFIED_DATA_SOURCE_EXCLUDE_POOLS=1)' }
              : tokenInChainId === 196
                ? { hint: 'X Layer (196 / XLAYER): ensure localPools.json has pools for this token pair; token addresses must match (native/wrapped variants are tried)' }
                : {}),
        })
        getLogger().info('quoteService', 'generateQuote', 'Continuing to multi-hop route search without direct pools', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          requestedRoutingType: routingType,
          finalRoutingType,
        })
      }
    }

    // 构建路由并计算报价（BRIDGE 路由跳过此步骤）
    let route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]> = []
    let quote = '0'
    let quoteDecimals = tokenOutDecimals.toString()
    /** BRIDGE 路由时缓存桥接报价结果，供后续 BRIDGE 块复用，避免重复调用 */
    let bridgeQuoteResponseCached: Awaited<ReturnType<typeof import('./bridgeService.js')['getBridgeQuoteWithFallback']>> | null = null

    if (needsClassicPoolDataForRouting(finalRoutingType)) {
      const skipRouteSearchForUsdSpot = isUSDQuote === true && finalRoutingType === 'CLASSIC'
      if (skipRouteSearchForUsdSpot) {
        getLogger().debug('quoteService', 'generateQuote', 'USD spot quote: skipping pool route search', {
          requestId,
          tokenIn,
          tokenOut,
          tokenInChainId,
        })
        route = []
        quote = '0'
        quoteDecimals = isExactInput ? tokenOutDecimals.toString() : tokenInDecimals.toString()
      } else {
      // ✅ 性能监控：追踪路由构建耗时
      const routeStartTime = getCurrentTimestamp()
      const emptyClassicRoute = {
        route: [] as Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>,
        quote: '0',
        quoteDecimals: tokenOutDecimals.toString(),
      }
      let routeResult:
        | { route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>; quote: string; quoteDecimals: string }
        | null = null
      if (finalRoutingType === 'CLASSIC' && classicProto.v4Only) {
        routeResult = v4RouteResult ?? emptyClassicRoute
      } else {
        const v2v3RouteResult = await buildRouteAndQuote(
          pools,
          tokenIn,
          tokenInChainId,
          tokenInDecimals,
          tokenInSymbol,
          tokenOut,
          tokenOutChainId,
          tokenOutDecimals,
          tokenOutSymbol,
          amount,
          isExactInput,
          true,
          tokenInForPools,
          tokenOutForPools,
        )
        // Prefer executable V4 when Universal Router (production V4_SWAP) or optional V4RouterWithNative is available.
        const v4EncodeReady = isV4SwapExecutable(tokenInChainId)
        const v4Candidate = v4EncodeReady && classicProto.allowsV4 ? v4RouteResult : null
        let v2v3Candidate = v2v3RouteResult
        if (
          !v4EncodeReady &&
          v2v3Candidate &&
          classicRouteIncludesV4(v2v3Candidate.route as Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>)
        ) {
          // Multihop may emit v4-pool hops; drop unencodable V4-only results so SwapRouter02/UR can run.
          if (isV4OnlyClassicRoute(v2v3Candidate.route as Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>)) {
            getLogger().info(
              'quoteService',
              'generateQuote',
              'Discarding multihop V4-only route: no executable V4 encode path (UR / V4RouterWithNative)',
              { tokenInChainId, requestId },
            )
            v2v3Candidate = { route: [], quote: '0', quoteDecimals: tokenOutDecimals.toString() }
          }
        }
        routeResult =
          pickBetterClassicRouteResult(v4Candidate, v2v3Candidate, isExactInput) ?? emptyClassicRoute
        if (
          v4RouteResult &&
          !v4EncodeReady &&
          routeResult === v2v3Candidate &&
          v2v3Candidate
        ) {
          getLogger().info(
            'quoteService',
            'generateQuote',
            'Preferring V2/V3 over V4: no executable V4 encode path',
            {
              tokenInChainId,
              requestId,
              v4Quote: v4RouteResult.quote,
              v2v3Quote: v2v3Candidate.quote,
            },
          )
        }
      }
      buildRouteMs = getCurrentTimestamp() - routeStartTime
      const slowRouteThresholdMs = getSlowRouteBuildingWarnThresholdMs()
      if (buildRouteMs > slowRouteThresholdMs) {
        getLogger().warn('quoteService', 'generateQuote', 'Slow route building detected', {
          routeDuration: buildRouteMs,
          thresholdMs: slowRouteThresholdMs,
          tokenIn,
          tokenOut,
          tokenInChainId,
        })
      }
      getLogger().info('quoteService', 'generateQuote', 'Timing (subgraph/RPC/route)', {
        parallelFetchMs,
        refreshPoolsMs,
        buildRouteMs,
        tokenInChainId,
        requestedRoutingType: routingType,
        finalRoutingType,
      })

      // 如果找到了路径（直接或多跳），使用它
      if (routeResult.route.length > 0 && routeResult.quote !== '0') {
        route = routeResult.route
        quote = routeResult.quote
        const hopDec = quoteDecimalsFromRouteHops(route, isExactInput)
        if (hopDec != null) {
          if (isExactInput) {
            tokenOutDecimals = hopDec
          } else {
            tokenInDecimals = hopDec
          }
        }
        // `quote` 始终是「对侧」raw：EXACT_INPUT → 输出代币精度；EXACT_OUTPUT → 输入代币精度。
        quoteDecimals = isExactInput ? tokenOutDecimals.toString() : tokenInDecimals.toString()

        getLogger().debug('quoteService', 'generateQuote', 'Route found', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          routeLength: routeResult.route.length,
          hops: routeResult.route[0]?.length || 0,
          quote: routeResult.quote,
        })
      } else {
        // 没有找到任何路径或报价为 0（预期情况：该交易对在本地数据中无池或无多跳路径时）
        route = routeResult.route
        quote = routeResult.quote
        if (route.length > 0) {
          const hopDecZero = quoteDecimalsFromRouteHops(route, isExactInput)
          if (hopDecZero != null) {
            if (isExactInput) {
              tokenOutDecimals = hopDecZero
            } else {
              tokenInDecimals = hopDecZero
            }
          }
        }
        quoteDecimals = isExactInput ? tokenOutDecimals.toString() : tokenInDecimals.toString()

        getLogger().warn('quoteService', 'generateQuote', 'No route found or quote is zero (expected when pair has no pool or multi-hop path in local data)', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          tokenInSymbol,
          tokenOutSymbol,
          routeLength: routeResult.route.length,
          quote: routeResult.quote,
          hasRoute: routeResult.route.length > 0,
          hasQuote: routeResult.quote !== '0',
        })
      }
      }
    } else {
      // BRIDGE 路由：从桥接服务获取报价（bridgeService.getBridgeQuoteWithFallback，含占位符回退）
      const { getBridgeQuoteWithFallback } = await import('./bridgeService.js')
      bridgeQuoteResponseCached = await getBridgeQuoteWithFallback(
        tokenIn,
        tokenInChainId,
        tokenOut,
        tokenOutChainId,
        amount,
        getBridgeUserAddress()
      )
      quote = bridgeQuoteResponseCached.outputAmount
      quoteDecimals = tokenOutDecimals.toString()
    }

    if (
      isUSDQuote === true &&
      needsClassicPoolDataForRouting(finalRoutingType) &&
      (quote === '0' || route.length === 0)
    ) {
      const usdSpotBudgetMs = getUsdSpotSynthesisBudgetMs(options?.deadlineAt)
      let [priceInUSD, priceOutUSD] = await Promise.all([
        awaitWithin(getTokenPriceUSDForQuote(tokenInChainId, tokenIn), usdSpotBudgetMs),
        awaitWithin(getTokenPriceUSDForQuote(tokenOutChainId, tokenOut), usdSpotBudgetMs),
      ])
      if (
        priceInUSD == null ||
        priceInUSD <= 0 ||
        priceOutUSD == null ||
        priceOutUSD <= 0
      ) {
        const { getBundle } = await import('../graphql/services/currencyService.js')
        await awaitWithin(getBundle(), usdSpotBudgetMs)
        ;[priceInUSD, priceOutUSD] = await Promise.all([
          awaitWithin(getTokenPriceUSDForQuote(tokenInChainId, tokenIn), usdSpotBudgetMs),
          awaitWithin(getTokenPriceUSDForQuote(tokenOutChainId, tokenOut), usdSpotBudgetMs),
        ])
      }
      const synthesized = synthesizeQuoteAmountFromUsdPrices({
        amount,
        isExactInput,
        tokenInDecimals,
        tokenOutDecimals,
        priceInUSD: priceInUSD ?? 0,
        priceOutUSD: priceOutUSD ?? 0,
      })
      if (synthesized != null && synthesized !== '0') {
        quote = synthesized
        quoteDecimals = isExactInput ? tokenOutDecimals.toString() : tokenInDecimals.toString()
        getLogger().info('quoteService', 'generateQuote', 'USD spot quote synthesized from derivedETH prices', {
          requestId,
          tokenIn,
          tokenOut,
          tokenInChainId,
          amount,
          quote: synthesized,
          priceInUSD,
          priceOutUSD,
          type,
        })
      } else {
        const { getBundle } = await import('../graphql/services/currencyService.js')
        const bundle = await awaitWithin(getBundle(), usdSpotBudgetMs)
        const ethPriceUSD = bundle?.ethPriceUSD ? Number(bundle.ethPriceUSD) : 0
        if (ethPriceUSD > 0) {
          const [fromDerivedETH, toDerivedETH] = await Promise.all([
            awaitWithin(resolveDerivedETHForQuoteToken(tokenInChainId, tokenIn, ethPriceUSD), usdSpotBudgetMs),
            awaitWithin(resolveDerivedETHForQuoteToken(tokenOutChainId, tokenOut, ethPriceUSD), usdSpotBudgetMs),
          ])
          const synthesizedFromDerived = synthesizeQuoteAmountFromDerivedETH({
            amount,
            isExactInput,
            tokenInDecimals,
            tokenOutDecimals,
            fromDerivedETH: fromDerivedETH ?? 0,
            toDerivedETH: toDerivedETH ?? 0,
          })
          if (synthesizedFromDerived != null && synthesizedFromDerived !== '0') {
            quote = synthesizedFromDerived
            quoteDecimals = isExactInput ? tokenOutDecimals.toString() : tokenInDecimals.toString()
            getLogger().info('quoteService', 'generateQuote', 'USD spot quote synthesized from derivedETH ratio (convert path)', {
              requestId,
              tokenIn,
              tokenOut,
              tokenInChainId,
              amount,
              quote: synthesizedFromDerived,
              fromDerivedETH,
              toDerivedETH,
              type,
            })
          } else {
            getLogger().warn('quoteService', 'generateQuote', 'USD spot quote synthesis failed (missing or zero prices)', {
              requestId,
              tokenIn,
              tokenOut,
              tokenInChainId,
              priceInUSD,
              priceOutUSD,
              fromDerivedETH,
              toDerivedETH,
            })
          }
        } else {
          getLogger().warn('quoteService', 'generateQuote', 'USD spot quote synthesis failed (missing or zero prices)', {
            requestId,
            tokenIn,
            tokenOut,
            tokenInChainId,
            priceInUSD,
            priceOutUSD,
          })
        }
      }
    }

    // 生成路由字符串（BRIDGE 路由为空）
    const routeString = needsClassicPoolDataForRouting(finalRoutingType) ? generateRouteString(route) : ''

    // 计算 midPrice（中间价格）
    // midPrice = quoteAmount / inputAmount（考虑小数位数差异）
    // 使用 formatUnits 和 parseUnits 确保精度正确
    const amountBN = BigNumber.from(amount)
    const quoteBN = BigNumber.from(quote)

    // 计算价格比例（考虑小数位数）
    // price = (quote / 10^tokenOutDecimals) / (amount / 10^tokenInDecimals)
    //      = (quote * 10^tokenInDecimals) / (amount * 10^tokenOutDecimals)
    const priceNumerator = quoteBN.mul(BigNumber.from(10).pow(tokenInDecimals))
    const priceDenominator = amountBN.mul(BigNumber.from(10).pow(tokenOutDecimals))
    const midPrice = priceNumerator.div(priceDenominator)

    // 格式化价格用于日志（人类可读格式）；formatUnits 要求 decimals 非负，EXACT_OUTPUT 时可能为负（如 USDC→ETH 为 6-18=-12）
    const priceDecimals = tokenInDecimals - tokenOutDecimals
    const priceFormatted =
      priceDecimals >= 0
        ? formatUnits(midPrice, priceDecimals)
        : midPrice.toString()
    getLogger().debug('quoteService', 'generateQuote', 'Mid price calculated', {
      midPrice: midPrice.toString(),
      priceFormatted,
      tokenInSymbol,
      tokenOutSymbol,
    })

    // 估算 gas 使用量和价格（gasPriceWei 已在前面获取）
    const gasUseEstimate = estimateGasUsage(route, tokenInChainId)

    // ✅ 报价中的 USD 估价锚定 derivedETH（与 convert 一致）：优先池子 priceUSD，缺失时用 derivedETH 语义价格
    // 优先从 V3 池子获取；若无则回退到 currencyService.getPriceInUsdFromChainAndAddress（同 resolveDerivedETH 数据源）
    // 使用 getTokenPriceUSDFromV3Pool 做 pool.token0/token1 → tokenOut 的映射，不在此处直接写 token0/token1
    // USD spot already synthesized from getTokenPriceUSDForQuote — skip a second non-blocking RPC/gateway round.
    let tokenOutPriceUSD: string | undefined =
      pools.v3Pools.length > 0 ? getTokenPriceUSDFromV3Pool(pools.v3Pools[0], tokenOut) : undefined
    if (tokenOutPriceUSD === undefined && pools.v2Pools.length > 0) {
      getLogger().debug('quoteService', 'generateQuote', 'V2 pool found but priceUSD not available, will try derivedETH fallback', {
        tokenOut,
        poolId: pools.v2Pools[0].id,
      })
    }
    // 无池子 priceUSD 时回退到 blockchain 层的 derivedETH 锚定价格（与 convert 同源）
    if (tokenOutPriceUSD === undefined && !isUsdSpotClassicQuote) {
      const priceFromBlockchain = await withNonBlockingExternalPrice('tokenOut', () =>
        getTokenPriceUSDForQuote(tokenOutChainId, tokenOut),
      )
      if (priceFromBlockchain != null) {
        tokenOutPriceUSD = String(priceFromBlockchain)
        getLogger().debug('quoteService', 'generateQuote', 'Using derivedETH-anchored price for tokenOut (quoteService.blockchain)', {
          tokenOut,
          tokenOutChainId,
        })
      }
    }

    // EXACT_OUTPUT 时 `quote` 为输入侧 raw；gas 须与 smart-order-router 一致按「报价币种」计价（输入代币），见 route-with-valid-quote.ts
    let tokenInPriceUSD: string | undefined =
      pools.v3Pools.length > 0 ? getTokenPriceUSDFromV3Pool(pools.v3Pools[0], tokenIn) : undefined
    if (tokenInPriceUSD === undefined && !isUsdSpotClassicQuote) {
      const pIn = await withNonBlockingExternalPrice('tokenIn', () =>
        getTokenPriceUSDForQuote(tokenInChainId, tokenIn),
      )
      if (pIn != null) {
        tokenInPriceUSD = String(pIn)
        getLogger().debug('quoteService', 'generateQuote', 'Using derivedETH-anchored price for tokenIn (quoteService.blockchain)', {
          tokenIn,
          tokenInChainId,
        })
      }
    }

    // 原生币价由实际计算得到，不注入默认值
    const tokenOutChain = getChainFromChainId(tokenOutChainId)
    const nativeTokenPriceUSDPerETH =
      !isUsdSpotClassicQuote && tokenOutChain != null
        ? await withNonBlockingExternalPrice('tokenOut', () => getPriceInUsdFromChainAndAddress(tokenOutChain))
        : undefined
    const gasDenomDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
    const gasDenomPriceUSD = isExactInput ? tokenOutPriceUSD : tokenInPriceUSD
    const { gasUseEstimateQuote, gasUseEstimateUSD } = calculateGasCostInOutputToken(
      gasUseEstimate,
      gasPriceWei,
      gasDenomDecimals,
      gasDenomPriceUSD,
      nativeTokenPriceUSDPerETH ?? undefined
    )

    // EXACT_INPUT：quoteGasAdjusted = quote − gas（输出变少）；EXACT_OUTPUT：quote + gas（需更多输入覆盖 gas），与 @uniswap/smart-order-router 一致
    const quoteGasAdjustedBN = isExactInput
      ? quoteBN.sub(gasUseEstimateQuote)
      : quoteBN.add(gasUseEstimateQuote)
    const quoteGasAdjusted = quoteGasAdjustedBN.gt(0) ? quoteGasAdjustedBN.toString() : '0'

    const duration = getCurrentTimestamp() - startTime

    // 使用 formatUnits 格式化金额用于日志（人类可读格式）；`quote` 的对侧精度随 trade type 变化
    const quoteHumanDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
    const amountFormatted = formatUnits(amountBN, tokenInDecimals)
    const quoteFormatted = formatUnits(BigNumber.from(quote), quoteHumanDecimals)
    const quoteGasAdjustedFormatted = formatUnits(BigNumber.from(quoteGasAdjusted), quoteHumanDecimals)
    const gasCostFormatted = formatUnits(gasUseEstimateQuote, quoteHumanDecimals)

    // ✅ 性能优化：使用已导入的 generateQuoteId，避免动态导入
    // Performance optimization: Use already imported generateQuoteId, avoid dynamic import
    const quoteId = generateQuoteId(requestId)

    getLogger().info('quoteService', 'generateQuote', 'Quote generated', {
      requestId,
      quoteId,
      duration,
      durationFormatted: formatInterval(duration), // 格式化持续时间（例如 "1秒"、"500毫秒"）
      routeLength: route.length,
      quote, // 原始格式（wei）
      quoteFormatted, // 人类可读格式（用于日志）
      quoteGasAdjusted, // 原始格式（wei）
      quoteGasAdjustedFormatted, // 人类可读格式（用于日志）
      gasUseEstimate: gasUseEstimate.toString(),
      gasUseEstimateQuote: gasUseEstimateQuote.toString(),
      gasCostFormatted, // gas 成本（人类可读格式）
      gasUseEstimateUSD: formatUnits(gasUseEstimateUSD, 2), // USD 成本（以分为单位，转换为美元）
      amountFormatted, // 人类可读格式（用于日志）
      tokenInSymbol,
      tokenOutSymbol,
      requestedRoutingType: routingType,
      finalRoutingType,
      configsCount: configs?.length || 0, // 使用 configs 变量
    })

    // 获取配置值的辅助函数（从配置中提取值，如果不存在则使用默认值）
    // 注意：此函数当前未使用，但保留以备将来扩展
    // 如果需要使用，应该根据具体的配置类型进行类型守卫，而不是使用 any
    // const getConfigValue = <T>(key: string, defaultValue: T): T => {
    //   const config = request.configs?.[0]
    //   if (config && key in config) {
    //     // 使用类型守卫而不是 any
    //     const value = (config as Record<string, unknown>)[key]
    //     if (value !== undefined && value !== null) {
    //       return value as T
    //     }
    //   }
    //   return defaultValue
    // }

    // ✅ 性能优化：buildClassicQuoteData 不需要异步，移除 async
    // Performance optimization: buildClassicQuoteData doesn't need to be async, remove async
    const midPriceFormatted = computeMidPriceFormatted(amount, quote, tokenInDecimals, tokenOutDecimals)
    const gasPriceStr = gasPriceWei.toString()
    const marketPrice = computeClassicMarketPrice({
      amount,
      quote,
      tokenInChainId,
      tokenOutChainId,
      tokenIn,
      tokenOut,
      tokenInDecimals,
      tokenOutDecimals,
    })
    const buildClassicQuoteData = (): ClassicQuoteData => {
      const blockNumber = blockNumberResult
      const { swapper } = getSwapperAndRecipient()
      const config = request.configs?.[0]
      const slippageFromConfig =
        config != null && 'slippageTolerance' in config && config.slippageTolerance != null
          ? Number(config.slippageTolerance)
          : undefined
      const slippageFromClassicField =
        request.classicSlippageTolerance != null && request.classicSlippageTolerance.trim() !== ''
          ? Number(request.classicSlippageTolerance)
          : undefined
      const slippageNum = resolveEffectiveClassicSlippagePercent(
        {
          slippageTolerance:
            Number.isFinite(slippageFromConfig) ? slippageFromConfig
            : Number.isFinite(slippageFromClassicField) ? slippageFromClassicField
            : undefined,
          classicSlippageTolerance: request.classicSlippageTolerance,
        },
        { isUsdSpotQuote: isUSDQuote === true },
      )
      let portionFields = computeClassicPortionFields(
        // Portion is always taken from the output token: EXACT_INPUT → `quote` (out), EXACT_OUTPUT → `amount` (out).
        type === 'EXACT_INPUT' ? quote : amount,
        tokenOutDecimals,
      )
      // Keep quote portion* aligned with UR encode: no fee when native out or FOT buy-tax.
      if (
        !canTakeClassicOutputPortion({
          tokenOutRaw: tokenOut,
          route,
          chainId: tokenInChainId,
        })
      ) {
        portionFields = zeroClassicPortionFields(tokenOutDecimals)
      }
      const quoteLegs = buildClassicQuoteLegs({
        tradeType: type,
        tokenIn,
        tokenOut,
        swapper,
        amount,
        quote,
      })
      return {
        requestId,
        quoteId,
        blockNumber,
        amount,
        // ClassicQuoteData：amountDecimals / quoteDecimals 存「对应 raw 字段的代币精度位数」（与 AlphaRouter 路径一致）
        // EXACT_INPUT：amount 为输入侧 raw；EXACT_OUTPUT：amount 为输出侧 raw
        amountDecimals: (type === 'EXACT_INPUT' ? tokenInDecimals : tokenOutDecimals).toString(),
        quote,
        quoteDecimals,
        quoteGasAdjusted,
        quoteGasAdjustedDecimals: quoteDecimals,
        gasUseEstimate: gasUseEstimate.toString(),
        gasUseEstimateUSD: formatUnits(gasUseEstimateUSD, 2),
        gasPriceWei: gasPriceStr,
        gasUseEstimateQuote: gasUseEstimateQuote.toString(),
        gasUseEstimateQuoteDecimals: gasDenomDecimals.toString(),
        route: sanitizeRouteTokenDecimals(route),
        routeString,
        ...(midPriceFormatted != null ? { midPriceFormatted } : {}),
        ...(marketPrice != null ? { marketPrice } : {}),
        input: quoteLegs.input,
        output: quoteLegs.output,
        swapper,
        chainId: tokenInChainId,
        slippage: slippageNum,
        tradeType: type,
        gasFee: gasUseEstimate.toString(),
        gasFeeUSD: formatUnits(gasUseEstimateUSD, 2),
        gasFeeQuote: gasUseEstimateQuote.toString(),
        gasPrice: gasPriceStr,
        maxFeePerGas: gasPriceStr,
        maxPriorityFeePerGas: gasPriceStr,
        txFailureReasons: [],
        priceImpact: 0,
        aggregatedOutputs: buildClassicAggregatedOutputs({
          tokenOut,
          outputAmountRaw: type === 'EXACT_OUTPUT' ? amount : quote,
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
    }

    // 根据路由类型生成不同的响应
    // DUTCH_LIMIT is the routing type used by frontend (URAQuoteType.DUTCH_V1 = 'DUTCH_LIMIT')
    if (finalRoutingType === 'DUTCH_LIMIT') {
      // 生成 DUTCH_LIMIT 荷兰式拍卖订单（对应前端的 URAQuoteType.DUTCH_V1）
      const { swapper, recipient } = getSwapperAndRecipient()

      // 获取链地址配置（用于日志和验证）
      const chainAddresses = await getChainAddresses(tokenInChainId)

      // ✅ 性能优化：buildClassicQuoteData 不再是异步函数
      // Performance optimization: buildClassicQuoteData is no longer async
      const classicQuoteData = buildClassicQuoteData()

      // 生成 DUTCH_LIMIT 订单报价
      const dutchQuote = await generateDutchV1Quote(request, classicQuoteData, swapper, recipient)

      getLogger().info('quoteService', 'generateQuote', 'DUTCH_LIMIT quote generated', {
        requestId,
        quoteId: dutchQuote.quoteId,
        duration,
        durationFormatted: formatInterval(duration),
        orderHash: dutchQuote.orderHash,
        auctionPeriodSecs: dutchQuote.auctionPeriodSecs,
        slippageTolerance: dutchQuote.slippageTolerance,
        permit2Address: chainAddresses.permit2Address,
        reactorAddress: chainAddresses.reactor,
        tokenInSymbol,
        tokenOutSymbol,
      })

      return withLocalFirstShortcuts({
        routing: uraQuoteResponseRouting('DUTCH_LIMIT' as const),
        quote: dutchQuote,
        classicRouteEndpointsUseWrappedNative: true,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            classicRouteEndpointsUseWrappedNative: true,
            allQuotes: [],
          },
        ],
      })
    }

    // 根据路由类型生成不同的响应
    if (finalRoutingType === 'DUTCH_V2') {
      // 生成 DUTCH_V2 荷兰式拍卖订单
      const { swapper, recipient } = getSwapperAndRecipient()

      // 获取链地址配置（用于日志和验证）
      const chainAddressesV2 = await getChainAddressesV2(tokenInChainId)

      // ✅ 性能优化：buildClassicQuoteData 不再是异步函数
      // Performance optimization: buildClassicQuoteData is no longer async
      const classicQuoteData = buildClassicQuoteData()

      // 生成 DUTCH_V2 订单报价
      const dutchV2Quote = await generateDutchV2Quote(request, classicQuoteData, swapper, recipient)

      getLogger().info('quoteService', 'generateQuote', 'DUTCH_V2 quote generated', {
        requestId,
        quoteId: dutchV2Quote.quoteId,
        duration,
        durationFormatted: formatInterval(duration),
        orderHash: dutchV2Quote.orderHash,
        deadlineBufferSecs: dutchV2Quote.deadlineBufferSecs,
        slippageTolerance: dutchV2Quote.slippageTolerance,
        permit2Address: chainAddressesV2.permit2Address,
        reactorAddress: chainAddressesV2.reactor,
        cosignerAddress: chainAddressesV2.cosigner,
        tokenInSymbol,
        tokenOutSymbol,
      })

      return withLocalFirstShortcuts({
        routing: uraQuoteResponseRouting('DUTCH_V2' as const),
        quote: dutchV2Quote,
        classicRouteEndpointsUseWrappedNative: true,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            classicRouteEndpointsUseWrappedNative: true,
            allQuotes: [],
          },
        ],
      })
    }

    // 根据路由类型生成不同的响应
    if (finalRoutingType === 'DUTCH_V3') {
      // 检查 DUTCH_V3 是否启用（主要在 Arbitrum 上使用）
      // 如果请求了 DUTCH_V3，则认为已启用（由前端控制）
      const isV3Enabled = await isDutchV3Enabled(tokenInChainId, true)
      if (!isV3Enabled) {
        getLogger().warn('quoteService', 'generateQuote', 'DUTCH_V3 not enabled for this chain, falling back to CLASSIC', {
          chainId: tokenInChainId,
          requestedRoutingType: routingType,
          previousFinalRoutingType: finalRoutingType,
        })
        finalRoutingType = alignUnavailableDutchV3ToClassic(finalRoutingType, isV3Enabled)
      } else {
        // 生成 DUTCH_V3 荷兰式拍卖订单
        const { swapper, recipient } = getSwapperAndRecipient()

        // 获取链地址配置（用于日志和验证）
        const chainAddressesV3 = await getChainAddressesV3(tokenInChainId)

        // 构建 ClassicQuoteData 作为基础（用于计算）
        const classicQuoteData = buildClassicQuoteData()

        // 生成 DUTCH_V3 订单报价（需要 gasPriceWei 用于 startingBaseFee）
        const dutchV3Quote = await generateDutchV3Quote(
          request,
          classicQuoteData,
          swapper,
          recipient,
          gasPriceWei
        )

        getLogger().info('quoteService', 'generateQuote', 'DUTCH_V3 quote generated', {
          requestId,
          quoteId: dutchV3Quote.quoteId,
          duration,
          durationFormatted: formatInterval(duration),
          orderHash: dutchV3Quote.orderHash,
          deadlineBufferSecs: dutchV3Quote.deadlineBufferSecs,
          slippageTolerance: dutchV3Quote.slippageTolerance,
          startingBaseFee: dutchV3Quote.orderInfo.startingBaseFee,
          permit2Address: chainAddressesV3.permit2Address,
          reactorAddress: chainAddressesV3.reactor,
          tokenInSymbol,
          tokenOutSymbol,
        })

        return withLocalFirstShortcuts({
          routing: uraQuoteResponseRouting('DUTCH_V3' as const),
          quote: dutchV3Quote,
          classicRouteEndpointsUseWrappedNative: true,
          allQuotes: [
            {
              routing: 'CLASSIC',
              quote: classicQuoteData,
              classicRouteEndpointsUseWrappedNative: true,
              allQuotes: [],
            },
          ],
        })
      }
    }

    // 根据路由类型生成不同的响应
    if (finalRoutingType === 'PRIORITY') {
      // 生成 PRIORITY 优先订单
      const { swapper, recipient } = getSwapperAndRecipient()

      // 获取链地址配置（用于日志和验证）
      const chainAddresses = await getChainAddresses(tokenInChainId)

      // ✅ 性能优化：buildClassicQuoteData 不再是异步函数
      // Performance optimization: buildClassicQuoteData is no longer async
      const classicQuoteData = buildClassicQuoteData()

      // ✅ 使用已缓存的 blockNumber，避免重复查询
      const currentBlockNumber = safeToNumber(blockNumberResult, 0)

      // 生成 PRIORITY 订单报价
      const priorityQuote = await generatePriorityQuote(
        request,
        classicQuoteData,
        swapper,
        recipient,
        gasPriceWei,
        currentBlockNumber
      )

      getLogger().info('quoteService', 'generateQuote', 'PRIORITY quote generated', {
        requestId,
        quoteId: priorityQuote.quoteId,
        duration,
        durationFormatted: formatInterval(duration),
        orderHash: priorityQuote.orderHash,
        deadlineBufferSecs: priorityQuote.deadlineBufferSecs,
        slippageTolerance: priorityQuote.slippageTolerance,
        baselinePriorityFeeWei: priorityQuote.orderInfo.baselinePriorityFeeWei,
        auctionStartBlock: priorityQuote.orderInfo.auctionStartBlock,
        amountInMpsPerPriorityFeeWei: priorityQuote.amountInMpsPerPriorityFeeWei,
        amountOutMpsPerPriorityFeeWei: priorityQuote.amountOutMpsPerPriorityFeeWei,
        permit2Address: chainAddresses.permit2Address,
        reactorAddress: chainAddresses.reactor,
        tokenInSymbol,
        tokenOutSymbol,
      })

      return withLocalFirstShortcuts({
        routing: uraQuoteResponseRouting('PRIORITY' as const),
        quote: priorityQuote,
        classicRouteEndpointsUseWrappedNative: true,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            classicRouteEndpointsUseWrappedNative: true,
            allQuotes: [],
          },
        ],
      })
    }

    // Handle BRIDGE routing (cross-chain)
    if (finalRoutingType === 'BRIDGE') {
      // ✅ 性能优化：使用已导入的 generateQuoteId，避免动态导入
      // Performance optimization: Use already imported generateQuoteId, avoid dynamic import
      const bridgeQuoteId = generateQuoteId(requestId)

      const { swapper } = getSwapperAndRecipient()

      // ✅ 性能优化：使用已获取的 tokenInfo，避免重复查询
      // Performance optimization: Use already fetched tokenInfo, avoid duplicate queries
      // 注意：如果 tokenInChainId === tokenOutChainId，则使用之前获取的结果
      // Note: If tokenInChainId === tokenOutChainId, use previously fetched results
      const tokenInInfoBridge = tokenInInfoResult
      let tokenOutInfoBridge = tokenOutInfoResult

      // 只有在跨链情况下才需要重新获取（因为之前可能只获取了 tokenInChainId 的 tokenInfo）
      // Only need to re-fetch in cross-chain cases (because we may have only fetched tokenInChainId's tokenInfo before)
      if (tokenInChainId !== tokenOutChainId) {
        // 如果 tokenOut 的 chainId 不同，需要重新获取 tokenOutInfo
        // If tokenOut's chainId is different, need to re-fetch tokenOutInfo
        if (tokenOutChainId !== tokenInChainId) {
          try {
            tokenOutInfoBridge = await getTokenInfo(tokenOut, tokenOutChainId)
          } catch (error) {
            getLogger().warn('quoteService', 'generateQuote', 'Failed to fetch tokenOut info for bridge, using cached result', {
              error: error instanceof Error ? error.message : String(error),
              tokenOut,
              tokenOutChainId,
            })
            // 使用已获取的结果作为回退
            tokenOutInfoBridge = tokenOutInfoResult
          }
        }
      }

      // ✅ 复用已获取的桥接报价（避免重复调用 getBridgeQuoteWithFallback）
      const bridgeQuoteResponse = bridgeQuoteResponseCached ?? (await (async () => {
        const { getBridgeQuoteWithFallback } = await import('./bridgeService.js')
        return getBridgeQuoteWithFallback(tokenIn, tokenInChainId, tokenOut, tokenOutChainId, amount, getBridgeUserAddress())
      })())

      // ✅ 记录桥接报价来源（用于调试和监控）
      // Log bridge quote source (for debugging and monitoring)
      getLogger().debug('quoteService', 'generateQuote', 'Bridge quote response received', {
        requestId,
        quoteId: bridgeQuoteId,
        provider: bridgeQuoteResponse.provider,
        outputAmount: bridgeQuoteResponse.outputAmount,
        bridgeFee: bridgeQuoteResponse.bridgeFee,
        estimatedFillTimeMs: bridgeQuoteResponse.estimatedFillTimeMs,
        isLocalData: bridgeQuoteResponse.provider === 'local_data',
      })

      // ✅ 使用已缓存的 blockNumber，避免重复查询
      const blockNumber = blockNumberResult

      // ✅ 使用实际计算的 gas 使用量（配置 bridgeGasUsage + 链系数），非硬编码
      const bridgeGasUseEstimate = getBridgeGasEstimate(tokenInChainId)

      // ✅ 获取输出代币 USD 价格（derivedETH 锚定；quote 数据仅用 chainified list，无本地 market，直接用 getTokenPriceUSDForQuote）
      const tokenOutChain = getChainFromChainId(tokenOutChainId)
      let tokenOutPriceUSDForBridge: string | undefined
      try {
        if (tokenOutChain) {
          const priceFromBlockchain = await withNonBlockingExternalPrice('tokenOut', () =>
            getTokenPriceUSDForQuote(tokenOutChainId, tokenOut),
          )
          if (priceFromBlockchain != null) {tokenOutPriceUSDForBridge = String(priceFromBlockchain)}
        }
      } catch (_) {
        // 忽略
      }

      // 原生币价由实际计算得到（与 classic 一致），不注入默认值
      const nativeTokenPriceUSDPerETHBridge =
        tokenOutChain != null
          ? await withNonBlockingExternalPrice('tokenOut', () => getPriceInUsdFromChainAndAddress(tokenOutChain))
          : undefined
      const { gasUseEstimateQuote, gasUseEstimateUSD } = calculateGasCostInOutputToken(
        bridgeGasUseEstimate,
        gasPriceWei,
        tokenOutInfoBridge.decimals,
        tokenOutPriceUSDForBridge,
        nativeTokenPriceUSDPerETHBridge ?? undefined
      )

      // ✅ 从桥接服务获取的真实报价（考虑桥接费用和汇率）
      const quoteAmount = bridgeQuoteResponse.outputAmount

      // quoteGasAdjusted: 考虑桥接费用后的报价
      // 如果桥接服务返回了 bridgeFee，需要将其从输入代币计价转换为输出代币计价
      // 转换方法：使用桥接服务返回的汇率（outputAmount / inputAmount）
      // bridgeFeeInOutputToken = bridgeFee * (outputAmount / inputAmount)
      let quoteGasAdjustedAmount = quoteAmount

      if (bridgeQuoteResponse.bridgeFee) {
        const inputAmountBN = BigNumber.from(amount)
        const outputAmountBN = BigNumber.from(quoteAmount)
        const bridgeFeeBN = BigNumber.from(bridgeQuoteResponse.bridgeFee)

        // 边界检查：确保 bridgeFee 不超过 inputAmount
        if (bridgeFeeBN.gt(inputAmountBN)) {
          getLogger().warn('quoteService', 'generateQuote', 'Bridge fee exceeds input amount', {
            requestId,
            quoteId: bridgeQuoteId,
            inputAmount: amount,
            bridgeFee: bridgeQuoteResponse.bridgeFee,
          })
          // 如果桥接费用超过输入金额，使用完整的输出金额（不扣除费用）
          quoteGasAdjustedAmount = quoteAmount
        } else if (inputAmountBN.isZero()) {
          // 边界检查：避免除以零
          getLogger().warn('quoteService', 'generateQuote', 'Input amount is zero, cannot calculate exchange rate', {
            requestId,
            quoteId: bridgeQuoteId,
          })
          quoteGasAdjustedAmount = quoteAmount
        } else {
          // 计算汇率：outputAmount / inputAmount
          // 使用高精度计算，避免精度损失
          // 汇率 = (outputAmount * 10^18) / inputAmount，然后乘以 bridgeFee，再除以 10^18
          const PRECISION = BigNumber.from(10).pow(18)
          const exchangeRate = outputAmountBN.mul(PRECISION).div(inputAmountBN)

          // 将 bridgeFee 从输入代币转换为输出代币
          // bridgeFeeInOutputToken = (bridgeFee * exchangeRate) / PRECISION
          const bridgeFeeInOutputToken = bridgeFeeBN.mul(exchangeRate).div(PRECISION)

          // quoteGasAdjusted = outputAmount - bridgeFeeInOutputToken
          // 确保结果不为负数
          const quoteGasAdjustedBN = outputAmountBN.sub(bridgeFeeInOutputToken)
          quoteGasAdjustedAmount = quoteGasAdjustedBN.gt(0) ? quoteGasAdjustedBN.toString() : '0'

          getLogger().debug('quoteService', 'generateQuote', 'Bridge fee converted from input to output token', {
            requestId,
            quoteId: bridgeQuoteId,
            inputAmount: amount,
            outputAmount: quoteAmount,
            bridgeFeeInputToken: bridgeQuoteResponse.bridgeFee,
            exchangeRate: exchangeRate.toString(),
            bridgeFeeOutputToken: bridgeFeeInOutputToken.toString(),
            quoteGasAdjusted: quoteGasAdjustedAmount,
          })
        }
      } else {
        getLogger().debug('quoteService', 'generateQuote', 'No bridge fee provided, using full output amount', {
          requestId,
          quoteId: bridgeQuoteId,
          outputAmount: quoteAmount,
        })
      }


      const gasPriceStrBridge = gasPriceWei.toString()
      const configBridge = request.configs?.[0]
      const slippageBridge =
        configBridge != null && 'slippageTolerance' in configBridge && configBridge.slippageTolerance != null
          ? Number(configBridge.slippageTolerance)
          : undefined
      const bridgeClassicMarketPrice = computeClassicMarketPrice({
        amount,
        quote: quoteAmount,
        tokenInChainId,
        tokenOutChainId,
        tokenIn,
        tokenOut,
        tokenInDecimals: tokenInInfoBridge.decimals,
        tokenOutDecimals: tokenOutInfoBridge.decimals,
      })
      const classicQuoteData: ClassicQuoteData = {
        requestId,
        quoteId: bridgeQuoteId,
        blockNumber,
        amount,
        amountDecimals: tokenInInfoBridge.decimals.toString(),
        quote: quoteAmount,
        quoteDecimals: tokenOutInfoBridge.decimals.toString(),
        quoteGasAdjusted: quoteGasAdjustedAmount,
        quoteGasAdjustedDecimals: tokenOutInfoBridge.decimals.toString(),
        gasUseEstimate: bridgeGasUseEstimate.toString(),
        gasUseEstimateUSD: formatUnits(gasUseEstimateUSD, 2),
        gasPriceWei: gasPriceStrBridge,
        gasUseEstimateQuote: gasUseEstimateQuote.toString(),
        gasUseEstimateQuoteDecimals: tokenOutInfoBridge.decimals.toString(),
        route: [],
        routeString: '',
        ...(bridgeClassicMarketPrice != null ? { marketPrice: bridgeClassicMarketPrice } : {}),
        input: { token: tokenIn, amount },
        output: { token: tokenOut, amount: quoteAmount, recipient: swapper },
        swapper,
        chainId: tokenInChainId,
        slippage: slippageBridge,
        tradeType: type,
        gasFee: bridgeGasUseEstimate.toString(),
        gasFeeUSD: formatUnits(gasUseEstimateUSD, 2),
        gasFeeQuote: gasUseEstimateQuote.toString(),
        gasPrice: gasPriceStrBridge,
        maxFeePerGas: gasPriceStrBridge,
        maxPriorityFeePerGas: gasPriceStrBridge,
        txFailureReasons: [],
        priceImpact: 0,
        // Bridge does not take integrator portion on-chain; emit complete zero-fee aggregatedOutputs.
        aggregatedOutputs: buildClassicAggregatedOutputs({
          tokenOut,
          outputAmountRaw: quoteAmount,
          swapper,
          fallbackSwapper: UNCONNECTED_ADDRESS,
          portionBips: 0,
          portionAmount: '0',
          portionRecipient: DEFAULT_CLASSIC_PORTION_RECIPIENT_ZERO_FEE,
          tradeType: type,
          slippagePercent: slippageBridge,
        }),
      }
      const bridgeQuote: BridgeQuoteData = await generateBridgeQuote(
        request,
        classicQuoteData,
        swapper,
        bridgeQuoteResponse.estimatedFillTimeMs
      )

      getLogger().info('quoteService', 'generateQuote', 'BRIDGE quote generated', {
        requestId,
        quoteId: bridgeQuote.quoteId,
        tokenInChainId,
        tokenOutChainId,
        estimatedFillTimeMs: bridgeQuote.estimatedFillTimeMs,
        provider: bridgeQuoteResponse.provider,
        isLocalData: bridgeQuoteResponse.provider === 'local_data',
        outputAmount: bridgeQuoteResponse.outputAmount,
        bridgeFee: bridgeQuoteResponse.bridgeFee,
      })

      const response: URAQuoteResponse = {
        routing: uraQuoteResponseRouting('BRIDGE' as const),
        quote: bridgeQuote,
        classicRouteEndpointsUseWrappedNative: true,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            classicRouteEndpointsUseWrappedNative: true,
            allQuotes: [],
          },
        ],
      }
      return withLocalFirstShortcuts(response)
    }

    // Handle WRAP/UNWRAP routing
    if (finalRoutingType === 'WRAP' || finalRoutingType === 'UNWRAP') {
      const isWrap = finalRoutingType === 'WRAP'

      // Get wrapped native currency address for the chain
      const wrappedAddress = await getWrappedNativeAddress(tokenInChainId)
      const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../graphql/utils/currencyResolver.js')

      // Validate that this is a wrap/unwrap operation
      // ✅ 先解析为 Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、convert 一致）
      const currencyIn = currencyFromChainIdAndAddress(tokenInChainId, tokenIn)
      const currencyOut = currencyFromChainIdAndAddress(tokenInChainId, tokenOut)
      const isTokenInNative = currencyIn !== null && isNativeCurrency(currencyIn)
      const isTokenOutNative = currencyOut !== null && isNativeCurrency(currencyOut)
      const isValidWrap = isWrap &&
        isTokenInNative &&
        tokenOut.toLowerCase() === (wrappedAddress?.toLowerCase() ?? '')

      const isValidUnwrap = !isWrap &&
        tokenIn.toLowerCase() === (wrappedAddress?.toLowerCase() ?? '') &&
        isTokenOutNative

      if (!isValidWrap && !isValidUnwrap) {
        getLogger().warn('quoteService', 'generateQuote', 'Invalid WRAP/UNWRAP operation, falling back to CLASSIC', {
          requestedRoutingType: routingType,
          previousFinalRoutingType: finalRoutingType,
          tokenIn,
          tokenOut,
          isWrap,
        })
        finalRoutingType = alignInvalidWrapUnwrapToClassic(finalRoutingType)
      } else {
        // For wrap/unwrap, the quote is 1:1 (no slippage, no pools needed)
        // 注意：gasPriceWei 已经在前面获取过了，这里不需要重新获取
        const { swapper } = getSwapperAndRecipient()
        const classicQuoteData = buildClassicQuoteData()
        const wrapUnwrapQuote: WrapUnwrapQuoteData = await generateWrapUnwrapQuote(request, classicQuoteData, swapper, isWrap)

        getLogger().info('quoteService', 'generateQuote', `${finalRoutingType} quote generated`, {
          requestId,
          quoteId: wrapUnwrapQuote.quoteId,
          isWrap,
          tokenIn,
          tokenOut,
          amount,
          requestedRoutingType: routingType,
          finalRoutingType,
        })

        // Discriminant must match aligned routing (not raw configs[0].routingType)
        const response: URAQuoteResponse = {
          routing: uraQuoteResponseRouting(finalRoutingType),
          quote: wrapUnwrapQuote,
          classicRouteEndpointsUseWrappedNative: true,
          allQuotes: [],
        }
        return withLocalFirstShortcuts(response)
      }
    }

    // Handle LIMIT_ORDER routing
    if (finalRoutingType === 'LIMIT_ORDER') {
      if (isLimitMarketPriceIntent) {
        getLogger().info('quoteService', 'generateQuote', 'LIMIT_ORDER branch: limit_market_price intent bound — anchor limit quote from classic route', {
          requestId,
          tokenIn,
          tokenOut,
        })
      } else {
        getLogger().debug('quoteService', 'generateQuote', 'LIMIT_ORDER branch: intent is not limit_market_price (execution / generic LIMIT_ORDER)', {
          requestId,
          intent: intent ?? 'quote',
        })
      }

      const { swapper } = getSwapperAndRecipient()
      const classicQuoteData = buildClassicQuoteData()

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

      // limitPrice：与 generateLimitOrderQuote / priceFromLimitOrderQuote 使用同一套 decimals（classic 响应里的 amountDecimals / quoteDecimals），
      // 避免 route 层 quoteDecimals 与 tokenOutDecimals 临时变量不一致时出现天文数字。
      const amountBN = BigNumber.from(amount)
      const quoteBN = BigNumber.from(classicQuoteData.quote)
      const dIn = parseLimitDecimals(classicQuoteData.amountDecimals, tokenInDecimals)
      const dOut = parseLimitDecimals(classicQuoteData.quoteDecimals, tokenOutDecimals)
      let limitPrice: BigNumber
      if (type === 'EXACT_INPUT') {
        const den = amountBN.mul(BigNumber.from(10).pow(dOut))
        limitPrice = den.isZero() ? BigNumber.from(0) : quoteBN.mul(BigNumber.from(10).pow(dIn)).div(den)
      } else {
        // EXACT_OUTPUT：amount 为 output raw，classicQuoteData.quote 为 input raw；同上式但分子分母对调 raw 角色
        const den = quoteBN.mul(BigNumber.from(10).pow(dOut))
        limitPrice = den.isZero() ? BigNumber.from(0) : amountBN.mul(BigNumber.from(10).pow(dIn)).div(den)
      }

      const tLimitOrderEncode = getCurrentTimestamp()
      const limitOrderQuote: LimitOrderQuoteData = await generateLimitOrderQuote(
        request,
        classicQuoteData,
        swapper,
        limitPrice.toString(),
        isLimitMarketPriceIntent ? { syncAmountsWithClassic: true } : undefined,
      )
      const limitOrderEncodeMs = getCurrentTimestamp() - tLimitOrderEncode

      getLogger().info('quoteService', 'generateQuote', 'LIMIT_ORDER quote generated', {
        requestId,
        quoteId: limitOrderQuote.quoteId,
        limitPrice: limitPrice.toString(),
        tokenInChainId,
        tokenOutChainId,
      })
      getLogger().info('quoteService', 'generateQuote', 'Phase timing summary (rpc/route/encode)', {
        requestId,
        tokenInChainId,
        routingType: finalRoutingType,
        parallelFetchMs,
        refreshPoolsMs,
        buildRouteMs,
        limitOrderEncodeMs,
        totalMs: getCurrentTimestamp() - startTime,
      })

      const response: URAQuoteResponse = {
        routing: uraQuoteResponseRouting('LIMIT_ORDER' as const),
        quote: limitOrderQuote,
        classicRouteEndpointsUseWrappedNative: true,
        allQuotes: [
          {
            routing: 'CLASSIC',
            quote: classicQuoteData,
            classicRouteEndpointsUseWrappedNative: true,
            allQuotes: [],
          },
        ],
      }
      return withLocalFirstShortcuts(response)
    }

    // ✅ 构建 CLASSIC 响应
    // Build CLASSIC response
    // ✅ 性能优化：buildClassicQuoteData 是同步函数，不需要 await
    // Performance optimization: buildClassicQuoteData is synchronous, no need for await
    const quoteData = buildClassicQuoteData()

    let universalEncodeMs = 0
    let v4EncodeMs = 0
    let swapRouterEncodeMs = 0

    // 默认编码 Universal Router 的 commands/inputs
    const config0 = request.configs?.[0]
    if (quoteData.route.length > 0 && quoteData.quote !== '0') {
      try {
        const tUR = getCurrentTimestamp()
        const universalEncoded = await encodeUniversalRouterFromClassicQuote(quoteData, {
          recipient: quoteData.output?.recipient ?? quoteData.swapper,
          slippageTolerance: quoteData.slippage,
          deadline: typeof (config0 as { deadline?: number }).deadline === 'number' ? (config0 as { deadline?: number }).deadline : undefined,
          universalRouterVersion: options?.universalRouterVersion ?? '2.0',
        })
        if (universalEncoded) {
          quoteData.universalRouter = universalEncoded
        }
        universalEncodeMs = getCurrentTimestamp() - tUR
      } catch (err) {
        getLogger().warn('quoteService', 'generateQuote', 'Universal Router encode failed (non-blocking)', {
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
    // Optional custom V4RouterWithNative.unlock path (env/deploy). Production primary path is UR V4_SWAP above.
    const firstHop = quoteData.route[0]?.[0]
    if (
      firstHop &&
      'type' in firstHop &&
      firstHop.type === 'v4-pool' &&
      quoteData.route.length > 0 &&
      quoteData.quote !== '0' &&
      Boolean(getV4RouterWithNativeAddress(quoteData.chainId ?? tokenInChainId))
    ) {
      try {
        const tV4 = getCurrentTimestamp()
        const { encodeV4RouterUnlockFromQuote } = await import('./v4RouterEncodeService.js')
        const config0 = request.configs?.[0]
        const v4Encoded = await encodeV4RouterUnlockFromQuote(quoteData, {
          recipient: quoteData.output?.recipient ?? quoteData.swapper,
          slippageTolerance: quoteData.slippage,
          deadline: typeof config0 === 'object' && config0 != null && 'deadline' in config0 && typeof (config0 as { deadline?: number }).deadline === 'number' ? (config0 as { deadline?: number }).deadline : undefined,
        })
        if (v4Encoded) {
          quoteData.quoteSource = 'v4'
          quoteData.v4Router = { calldata: v4Encoded.calldata, value: v4Encoded.value, routerAddress: v4Encoded.routerAddress }
          // Prefer UR methodParameters when already filled; only set when missing.
          if (!quoteData.methodParameters?.calldata) {
            quoteData.methodParameters = {
              calldata: v4Encoded.calldata,
              value: v4Encoded.value,
              to: v4Encoded.routerAddress,
            }
          }
        }
        v4EncodeMs = getCurrentTimestamp() - tV4
      } catch (err) {
        getLogger().warn('quoteService', 'generateQuote', 'V4 Router encode failed (non-blocking)', {
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
    // SwapRouter02 calldata（V3/V2）：enrich methodParameters when Universal Router is missing.
    // create_swap prefers universalRouter first — skip AlphaRouter.routeWithTrade when UR is present
    // (diary HTTP_SLOW ~5s cold quotes spent here; production-smoke 20260714-022156).
    // v4 路由已在上面填充 v4Router/methodParameters，此处跳过
    const skipSwapRouter02 =
      shouldSkipSwapRouter02EnrichmentWhenUniversalRouterPresent() &&
      Boolean(quoteData.universalRouter?.commands && quoteData.universalRouter?.routerAddress)
    if (
      !skipSwapRouter02 &&
      quoteData.route.length > 0 &&
      quoteData.quote !== '0' &&
      quoteData.quoteSource !== 'v4'
    ) {
      const swapOptions = {
        recipient: quoteData.output?.recipient ?? quoteData.swapper,
        slippageTolerance: quoteData.slippage,
        deadline: typeof config0 === 'object' && config0 != null && 'deadline' in config0 && typeof (config0 as { deadline?: number }).deadline === 'number' ? (config0 as { deadline?: number }).deadline : undefined,
      }
      const tSwapEncode = getCurrentTimestamp()
      try {
        const swapRoute = await getSwapRouteFromClassicQuote(quoteData, swapOptions)
        if (swapRoute?.methodParameters) {
          const mapped = mapSwapRouteToClassicQuoteFields(swapRoute)
          const mappedBlock = Number.parseInt(mapped.blockNumber, 10)
          if (Number.isFinite(mappedBlock) && mappedBlock > 0) {
            quoteData.blockNumber = mapped.blockNumber
          }
          quoteData.gasPriceWei = mapped.gasPriceWei
          quoteData.gasUseEstimate = mapped.gasUseEstimate
          quoteData.quoteGasAdjusted = mapped.quoteGasAdjusted
          quoteData.gasUseEstimateQuote = mapped.gasUseEstimateQuote
          quoteData.gasUseEstimateQuoteDecimals = mapped.gasUseEstimateQuoteDecimals
          quoteData.methodParameters = mapped.methodParameters
        } else {
          const methodParams = await encodeSwapRouter02FromClassicQuote(quoteData, swapOptions)
          if (methodParams) {
            quoteData.methodParameters = methodParams
          }
        }
      } catch (err) {
        getLogger().warn('quoteService', 'generateQuote', 'SwapRouter02/AlphaRouter failed (fallback to encode only)', {
          error: err instanceof Error ? err.message : String(err),
        })
        try {
          const methodParams = await encodeSwapRouter02FromClassicQuote(quoteData, swapOptions)
          if (methodParams) {
            quoteData.methodParameters = methodParams
          }
        } catch (encodeErr) {
          getLogger().warn('quoteService', 'generateQuote', 'SwapRouter02 encode failed (non-blocking)', {
            error: encodeErr instanceof Error ? encodeErr.message : String(encodeErr),
          })
        }
      }
      swapRouterEncodeMs = getCurrentTimestamp() - tSwapEncode
    } else if (skipSwapRouter02) {
      getLogger().debug('quoteService', 'generateQuote', 'skip SwapRouter02 enrichment; Universal Router present', {
        requestId,
      })
    }

    ensureClassicQuoteMethodParametersTo(quoteData)

    // ✅ 验证报价是否有效
    // Validate if quote is valid
    const hasValidQuote =
      quoteData.quote !== '0' && (quoteData.route.length > 0 || isUSDQuote === true)

    if (!hasValidQuote) {
      getLogger().warn('quoteService', 'generateQuote', 'No valid route found or quote is zero; frontend will show NOT_FOUND', {
        requestId,
        quoteId: quoteData.quoteId,
        tokenIn,
        tokenOut,
        tokenInChainId,
        quote: quoteData.quote,
        routeLength: quoteData.route.length,
        poolsV3Count: pools.v3Pools.length,
        poolsV2Count: pools.v2Pools.length,
      })
      // ✅ 仍然返回响应；前端会检查 quote === '0' 且 route.length === 0 并显示 QuoteState.NOT_FOUND
    }

    getLogger().info('quoteService', 'generateQuote', 'CLASSIC quote generated', {
      requestId,
      quoteId: quoteData.quoteId,
      routeLength: quoteData.route.length,
      quote: quoteData.quote,
      quoteGasAdjusted: quoteData.quoteGasAdjusted,
      hasRoute: quoteData.route.length > 0,
      hasQuote: quoteData.quote !== '0',
      isValid: hasValidQuote,
    })
    getLogger().info('quoteService', 'generateQuote', 'Phase timing summary (rpc/route/encode)', {
      requestId,
      tokenInChainId,
      routingType: finalRoutingType,
      parallelFetchMs,
      refreshPoolsMs,
      buildRouteMs,
      universalEncodeMs,
      v4EncodeMs,
      swapRouterEncodeMs,
      totalMs: getCurrentTimestamp() - startTime,
    })

    return withLocalFirstShortcuts({
      routing: uraQuoteResponseRouting('CLASSIC' as const),
      quote: quoteData,
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    })
  } catch (error) {
    const duration = getCurrentTimestamp() - startTime
    getLogger().error('quoteService', 'generateQuote', 'Failed to generate quote', {
      error: error instanceof Error ? error.message : String(error),
      duration,
      durationFormatted: formatInterval(duration), // 格式化持续时间（例如 "1秒"、"500毫秒"）
    })
    throw error
  }
}

/**
 * 本地调试辅助函数
 * 直接构造一条 DUTCH_V3 路由的内部 generateQuote 调用
 *
 * 使用方式（示例）：
 *   await debugGenerateDutchV3Quote({
 *     tokenIn: DEFAULT_NATIVE_ADDRESS,  // 或 getNativeAddress(chain)
 *     tokenOut: '<USDC_ADDRESS>',
 *     chainId: 1,
 *     amount: '1000000000000000000', // 1 ETH
 *     tradeType: 'EXACT_INPUT',
 *     swapper: '<WALLET_ADDRESS>',
 *   })
 */
export async function debugGenerateDutchV3Quote(params: {
  tokenIn: string
  tokenOut: string
  chainId: number
  amount: string
  tradeType: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  swapper: string
}) {
  const { tokenIn, tokenOut, chainId, amount, tradeType, swapper } = params

  const v3Config: UniswapXv3Config = {
    routingType: uraQuoteResponseRouting('DUTCH_V3' as const),
    swapper,
  }

  const request: QuoteRequest = {
    tokenIn,
    tokenInChainId: chainId,
    tokenOut,
    tokenOutChainId: chainId,
    amount,
    type: tradeType,
    configs: [v3Config],
  } as QuoteRequest

  return generateQuote(request)
}
