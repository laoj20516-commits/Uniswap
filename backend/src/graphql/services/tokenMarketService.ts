/**
 * TokenMarket Service
 *
 * 专门为 GraphQL 字段 Token.market(currency: Currency): TokenMarket 服务（schema 989-1002）。
 * 提供 getTokenMarketData(chain, tokenAddress, currency)，返回与 schema TokenMarket 直接字段一致的数据；
 * 带参数的字段（historicalVolume、historicalTvl、priceHistory、ohlc、volume、pricePercentChange、priceHighLow）
 * 由 TokenMarket 的 field resolver 按需解析。
 *
 * Schema 对应（schema.ts）:
 *   type TokenMarket {
 *     id: ID!
 *     token: Token!
 *     price: Amount
 *     priceSource: PriceSource!
 *     totalValueLocked: Amount
 *     fullyDilutedValuation: Amount
 *     historicalVolume(duration: HistoryDuration!): [TimestampedAmount]   // resolver
 *     historicalTvl(duration: HistoryDuration!): [TimestampedAmount]     // resolver
 *     priceHistory(...): [TimestampedAmount]   // resolver
 *     ohlc(...): [TimestampedOhlc]              // resolver
 *     volume(...): Amount                       // resolver
 *     pricePercentChange(...): Amount           // resolver
 *     priceHighLow(...): Amount                 // resolver
 *   }
 *
 * ✅ 默认：本地 JSON / `localDataService`（historicalPrice、historicalVolume、historicalTVL、localTokens 等），满足 TDP 与 Explore 读盘约定。
 * 可选上游：`TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED` 且本地点数 < minPoints 时，`upstreamTokenPriceGateway` 请求与 app 同源的 interface GraphQL `TokenPrice`（见 env.ts / .env.defaults）。
 * 可选外部：`getTokenPriceHistory(..., { allowGraphQLFallback: true })` 在仍无数据时可回退 CoinGecko `market_chart`（非代币列表 `all.json`——该文件只有元数据，无行情序列）。
 * `fetchPriceHistoryFromCoinGecko` 同时供离线脚本（如 `generateHistoricalPriceData`）拉数。
 *
 * ## 与前端 Token 详情（TDP）图表约定
 * - `priceHistory` 与 `ohlc` 同源：`fetchPriceHistoryFromLocalData` → `historicalPrice.json`（及 localTokens 等）。
 * - `getTokenOHLC` 聚合蜡烛时须避免 `toFixed(2)` 把小币价打成 0；否则 Web 端 `useTDPPriceChartData` 会判定无效 OHLC 并走 `priceHistory` fallback（与 Apollo 缓存叠加时曾出现「缺图」）。
 * - 前端 `checkDataQuality` 要求折线至少 3 个点；生成脚本 `minDataPointsRequired` 建议保持 ≥3。
 */

import axios from 'axios'
import { getLogger } from '../../utils/logger.js'
import { getChainId, isTestnetChainId, isValidChainId } from '../client.js'
import {
  currencyFromChainAndAddress,
  currencyFromChainIdAndAddress,
  isNativeCurrency,
} from '../utils/currencyResolver.js'
// Import types from frontend generated types (auto-generated from GraphQL schema)
import type { Amount, Chain, Currency, HistoryDuration, Maybe } from '../../types/graphql.js'
// Import enums from re-export file to ensure runtime availability
import {
  Chain as ChainEnum,
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration as HistoryDurationEnum,
  PriceSource as PriceSourceEnum,
} from '../../types/graphql.js'
// Import data source types from dataSource.types.ts
// These include: data source structures, market data types, etc.
import type { AxiosError, AxiosResponse } from 'axios'
import {
  getWrappedNativeAddressByChain,
  NativeCurrencyName,
} from '../../constants/chainAddresses.js'
import { getCoinGeckoNativeTokenId, getCoinGeckoPlatform } from '../../constants/coingeckoChains.js'
import {
  getCurrentTimestamp,
  normalizeTimestampToUnix,
  TIME_INTERVALS,
} from '../../services/time-helpers/index.js'
import type {
  HistoricalPriceDataPointStructure,
  HistoricalTVLDataPointStructure,
  LocalTokenDataSource,
  TokenMarket,
} from '../../types/dataSource.types.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { CACHE_TTL, getTTLByKeySync } from '../utils/CacheTTL.js'
import { safeParseFloat } from '../utils/cleanup.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { isNativeTokenAddress } from '../utils/validation.js'
import { persistUpstreamHistoricalPricePoints } from './historicalPriceLocalStore.js'
import { getLocalHistoricalPrice, getLocalTokenForLookup } from './localDataService.js'
import { readTokenMarketUpstreamEnv } from './tokenMarketUpstreamEnv.js'
import { fetchPriceHistoryPointsFromUpstreamGateway } from './upstreamTokenPriceGateway.js'

/**
 * Token Duration type (alias for HistoryDuration for backward compatibility)
 */
export type TokenDuration = HistoryDuration

function parseOptionalPercentNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null
  }
  const n = typeof value === 'string' ? parseFloat(value) : typeof value === 'number' ? value : null
  if (n === null || isNaN(n) || !isFinite(n)) {
    return null
  }
  return n
}

/** Root-level priceChange24h/1h from enrich scripts (subgraph snapshot), not stale market.pricePercentChange stubs. */
function extractRootPriceChangePercent(
  localToken: LocalTokenDataSource | null | undefined,
  duration: HistoryDuration,
): number | null {
  if (!localToken) {
    return null
  }
  if (duration === HistoryDurationEnum.Day) {
    return parseOptionalPercentNumber(localToken.priceChange24h)
  }
  if (duration === HistoryDurationEnum.Hour) {
    return parseOptionalPercentNumber(localToken.priceChange1h)
  }
  return null
}

function parseAmountPercentValue(amount: unknown): number | null {
  if (amount == null) {
    return null
  }
  if (typeof amount === 'number' || typeof amount === 'string') {
    return parseOptionalPercentNumber(amount)
  }
  if (typeof amount === 'object' && amount !== null && 'value' in amount) {
    return parseOptionalPercentNumber((amount as { value?: unknown }).value)
  }
  return null
}

/**
 * Materialized percent fields from local JSON (enrich scripts).
 * Prefer over gateway when present — avoids blocking on stale historicalPrice + upstream TokenPrice.
 */
export function extractMaterializedPricePercentChange(
  localToken: LocalTokenDataSource | null | undefined,
  duration: HistoryDuration,
): number | null {
  if (!localToken) {
    return null
  }
  const market = localToken.market
  switch (duration) {
    case HistoryDurationEnum.FiveMinute:
    case HistoryDurationEnum.Hour:
      return (
        parseAmountPercentValue(market?.pricePercentChange1Hour) ??
        extractRootPriceChangePercent(localToken, duration)
      )
    case HistoryDurationEnum.Day:
      return (
        parseAmountPercentValue(market?.pricePercentChange24H) ??
        parseAmountPercentValue(market?.pricePercentChange1Day) ??
        parseAmountPercentValue(market?.pricePercentChange) ??
        extractRootPriceChangePercent(localToken, duration)
      )
    case HistoryDurationEnum.Week:
      return parseAmountPercentValue(market?.pricePercentChange1Week)
    case HistoryDurationEnum.Month:
      return parseAmountPercentValue(market?.pricePercentChange1Month)
    case HistoryDurationEnum.Year:
      return parseAmountPercentValue(market?.pricePercentChange1Year)
    default:
      return (
        parseAmountPercentValue(market?.pricePercentChange) ??
        extractRootPriceChangePercent(localToken, duration)
      )
  }
}

/** Fast local snapshot for TokenMarket.pricePercentChange (materialized → root priceChange). */
export function buildPricePercentChangeFromLocalSnapshot(
  localToken: LocalTokenDataSource | null | undefined,
  duration: HistoryDuration,
  currency: Currency,
  chain: Chain,
  address: string,
): Amount | null {
  const lowerAddress = chain === ChainEnum.Solana ? address : address.toLowerCase()
  const materialized = extractMaterializedPricePercentChange(localToken, duration)
  if (materialized !== null) {
    return createAmountSafe(
      materialized,
      currency,
      `${chain}:${lowerAddress}:percentChange:${duration}:materialized`,
    )
  }
  const root = extractRootPriceChangePercent(localToken, duration)
  if (root !== null) {
    return createAmountSafe(
      root,
      currency,
      `${chain}:${lowerAddress}:percentChange:${duration}:rootEarly`,
    )
  }
  return null
}

/** Fast local snapshot for TokenMarket.volume (DAY → market.volume24H / market.volume). */
export function buildVolumeFromLocalSnapshot(
  localToken: LocalTokenDataSource | null | undefined,
  duration: HistoryDuration,
  currency: Currency,
  chain: Chain,
  address: string,
): Amount | null {
  if (duration !== HistoryDurationEnum.Day) {
    return null
  }
  const lowerAddress = chain === ChainEnum.Solana ? address : address.toLowerCase()
  const raw = localToken?.market?.volume24H?.value ?? localToken?.market?.volume?.value
  if (raw === null || raw === undefined) {
    return null
  }
  const volume = typeof raw === 'number' ? raw : parseFloat(String(raw).trim())
  if (isNaN(volume) || !isFinite(volume) || volume < 0) {
    return null
  }
  return createAmountSafe(
    volume,
    currency,
    `${chain}:${lowerAddress}:volume:${duration}:localSnapshot`,
  )
}

/** Coalesce concurrent upstream TokenPrice gateway fetches for the same token/duration. */
const upstreamPriceHistoryInflight = new Map<string, Promise<HistoricalPriceDataPointStructure[]>>()

function filterPriceHistoryWithinDuration(
  points: HistoricalPriceDataPointStructure[],
  duration: HistoryDuration,
): HistoricalPriceDataPointStructure[] {
  if (!points.length) {
    return []
  }
  const days = durationToDays(duration)
  const now = Math.floor(getCurrentTimestamp() / 1000)
  const cutoffTimestamp = now - days * 86400
  return points.filter((item) => item.timestamp >= cutoffTimestamp)
}

const MIN_PRICE_EPSILON = 1e-10

function findOldestUsablePricePoint(
  history: HistoricalPriceDataPointStructure[],
): HistoricalPriceDataPointStructure | null {
  if (!history.length) {
    return null
  }
  const sorted = [...history].sort((a, b) => a.timestamp - b.timestamp)
  return (
    sorted.find(
      (point) =>
        point.price !== null &&
        point.price !== undefined &&
        !isNaN(point.price) &&
        isFinite(point.price) &&
        point.price > MIN_PRICE_EPSILON,
    ) ?? null
  )
}

/** True when history has enough points and at least one positive price for percent-change math. */
function isPriceHistoryUsableForPercentChange(
  history: HistoricalPriceDataPointStructure[] | null | undefined,
): boolean {
  if (!history || history.length < 2) {
    return false
  }
  return findOldestUsablePricePoint(history) !== null
}

function tryBuildSyntheticPriceHistoryFromRootChange(
  chain: Chain,
  lowerAddress: string,
  duration: HistoryDuration,
  currentPrice: Amount,
  localToken: LocalTokenDataSource | null | undefined,
): HistoricalPriceDataPointStructure[] | null {
  const rootChange = extractRootPriceChangePercent(localToken, duration)
  if (rootChange === null) {
    return null
  }
  const denominator = 1 + rootChange / 100
  if (denominator === 0 || !isFinite(denominator)) {
    return null
  }
  const historicalPrice = currentPrice.value / denominator
  if (
    isNaN(historicalPrice) ||
    !isFinite(historicalPrice) ||
    historicalPrice <= MIN_PRICE_EPSILON
  ) {
    return null
  }
  const chainId = getChainId(chain)
  const now = Math.floor(getCurrentTimestamp() / 1000)
  const historicalTimestamp = duration === HistoryDurationEnum.Day ? now - 86400 : now - 3600
  getLogger().debug(
    `TokenMarket: Calculated price history from current price and root priceChange for ${chain} (chainId: ${chainId}):${lowerAddress}`,
  )
  return [
    { timestamp: historicalTimestamp, price: historicalPrice, currency: CurrencyEnum.Usd },
    { timestamp: now, price: currentPrice.value, currency: CurrencyEnum.Usd },
  ]
}

/**
 * Helper function to create Amount object compatible with frontend generated types
 * Frontend Amount uses Maybe<Currency> (Currency | undefined), but we always provide currency
 */
/**
 * Helper function to safely create Amount object
 * Returns null if value is invalid (NaN/Infinity) instead of throwing
 * This prevents GraphQL Float type errors
 */
/**
 * GraphQL Float OHLC：禁止滥用 toFixed(2)，否则低价资产会落成 0，前端 TDP 将判定「蜡烛无效」并强制走 priceHistory fallback。
 */
export function roundPriceForOhlcField(price: number): number {
  if (!Number.isFinite(price)) {
    return 0
  }
  if (price === 0) {
    return 0
  }
  const abs = Math.abs(price)
  if (abs >= 1) {
    return Number(price.toFixed(4))
  }
  if (abs >= 0.01) {
    return Number(price.toFixed(6))
  }
  return Number(price.toPrecision(8))
}

/**
 * 将历史序列里的 0 / 舍入损失用上一根收盘价填平，避免 OHLC close 大面积为 0。
 */
function forwardFillZeroOhlcCandles(
  candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number }>,
): void {
  let prevClose = 0
  for (const c of candles) {
    if (c.close === 0 && prevClose > 0) {
      c.open = c.open || prevClose
      c.high = c.high || prevClose
      c.low = c.low || prevClose
      c.close = prevClose
    }
    if (c.open === 0 && c.close > 0) {
      c.open = c.close
    }
    if (c.high === 0 && c.close > 0) {
      c.high = c.close
    }
    if (c.low === 0 && c.close > 0) {
      c.low = c.close
    }
    if (c.close > 0) {
      prevClose = c.close
    }
  }
}

export function createAmountSafe(
  value: number | string | null | undefined,
  currency: Currency | undefined = CurrencyEnum.Usd,
  id?: string,
): Amount | null {
  // Validate value before creating Amount object
  const numValue = typeof value === 'number' ? value : safeParseFloat(value) ?? undefined
  if (numValue === null || numValue === undefined || isNaN(numValue) || !isFinite(numValue)) {
    getLogger().debug(
      `TokenMarketService.createAmountSafe: Invalid value (NaN/Infinity) for currency ${
        currency || CurrencyEnum.Usd
      }, returning null`,
    )
    return null
  }

  return {
    id: id || `${numValue}_${currency?.toUpperCase() || CurrencyEnum.Usd.toUpperCase()}`,
    value: numValue,
    currency: currency as Currency, // Frontend Amount uses Maybe<Currency>, backend Currency may have more values
    __typename: GraphQLTypename.Amount,
  }
}

/**
 * Normalize timestamp to seconds (Unix timestamp)
 *
 * Handles both millisecond and second timestamps from historical data files.
 * Frontend GraphQL Schema requires timestamp as Int! (seconds).
 *
 * @param timestamp - Timestamp in either seconds or milliseconds
 * @returns Timestamp in seconds
 */
export function normalizeTimestampToSeconds(
  timestamp: number | string | null | undefined,
): number | null {
  return (
    normalizeTimestampToUnix(timestamp, {
      secondsPerDay: TIME_INTERVALS.DAY / 1000,
      maxValue: 2147483647, // 2,147,483,647 (32-bit signed integer max)
    }) ?? null
  )
}

/**
 * Normalize currency string to Currency enum
 *
 * Validates and converts currency string (e.g., "USD") to Currency enum.
 * Falls back to USD if currency is invalid or undefined.
 *
 * @param currency - Currency as string or Currency enum
 * @param defaultCurrency - Default currency to use if currency is invalid
 * @returns Valid Currency enum value
 */
function normalizeCurrency(
  currency: Currency | string | undefined,
  defaultCurrency: Currency = CurrencyEnum.Usd,
): Currency {
  if (!currency) {
    return defaultCurrency
  }

  // If already a Currency enum value, return as-is
  if (typeof currency === 'string' && Object.values(CurrencyEnum).includes(currency as Currency)) {
    return currency as Currency
  }

  // Try to match string currency to enum (case-insensitive)
  const currencyUpper = typeof currency === 'string' ? currency.toUpperCase() : currency
  const matchedCurrency = Object.values(CurrencyEnum).find((c) => c.toUpperCase() === currencyUpper)

  return matchedCurrency || defaultCurrency
}

/**
 * Check if an error is an SSL certificate error
 * These errors are typically caused by network proxies, DNS hijacking, or MITM attacks
 * and should not be retried as they won't resolve with retries
 */
function isSSLError(error: unknown): boolean {
  if (!error) {
    return false
  }
  const errorMessage = error instanceof Error ? error.message : String(error)
  const lowerMessage = errorMessage.toLowerCase()
  return (
    lowerMessage.includes('certificate') ||
    lowerMessage.includes('cert') ||
    lowerMessage.includes('ssl') ||
    lowerMessage.includes('tls') ||
    lowerMessage.includes('hostname') ||
    lowerMessage.includes('altnames') ||
    (axios.isAxiosError(error) &&
      (error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
        error.code === 'CERT_HAS_EXPIRED' ||
        error.code === 'CERT_SIGNATURE_FAILURE' ||
        error.code === 'SELF_SIGNED_CERT_IN_CHAIN'))
  )
}

// Cache configuration：TTL 统一使用 CacheTTL.CACHE_TTL（毫秒），与 getTTLByKeySync / CacheCleanupManager 一致
const marketCache = new Map<string, { data: TokenMarketData; timestamp: number }>()
const priceHistoryCache = new Map<
  string,
  { data: Array<HistoricalPriceDataPointStructure>; timestamp: number }
>()

// Request deduplication: track in-flight requests to avoid duplicate API calls
const inFlightPriceHistoryRequests = new Map<
  string,
  Promise<Array<HistoricalPriceDataPointStructure> | null>
>()

// Price cache (separate from market cache for better control)
const priceCache = new Map<string, { data: Amount; timestamp: number }>()

const marketCapCache = new Map<string, { data: Amount; timestamp: number }>()
const fdvCache = new Map<string, { data: Amount; timestamp: number }>()

/**
 * TokenMarket 服务层返回类型，与 schema.ts type TokenMarket 直接字段一致
 *
 * Schema (schema.ts 989-1002):
 *   type TokenMarket {
 *     id: ID!
 *     token: Token!
 *     price: Amount
 *     priceSource: PriceSource!
 *     totalValueLocked: Amount
 *     fullyDilutedValuation: Amount
 *     historicalVolume(duration): [TimestampedAmount]   // resolver → getTokenHistoricalVolume (本地)
 *     historicalTvl(duration): [TimestampedAmount]     // resolver → getTokenHistoricalTVL (本地)
 *     priceHistory(duration, maxLength): [TimestampedAmount]  // resolver → getTokenPriceHistory (本地)
 *     ohlc(duration): [TimestampedOhlc]                 // resolver → getTokenOHLC (本地)
 *     volume(duration): Amount                          // resolver → getTokenVolume (本地)
 *     pricePercentChange(duration): Amount               // resolver → getTokenPricePercentChange (本地)
 *     priceHighLow(duration, highLow): Amount           // resolver → getTokenPriceHighLow (本地)
 *   }
 * 本类型仅包含 getTokenMarketData 一次性返回的字段；fullyDilutedValuation 由 getTokenFullyDilutedValuation 从本地获取。
 */
export type TokenMarketData = Omit<TokenMarket, 'id' | 'price' | 'totalValueLocked'> & {
  /** id: ID! (schema) */
  id: string
  /** price: Amount (schema 允许 null) */
  price: Amount | null
  /** totalValueLocked: Amount (schema 允许 null) */
  totalValueLocked: Amount | null
}

interface CoinGeckoPriceHistoryData {
  prices?: Array<[number, number]> // [timestamp, price]
}

// Note: getCoinGeckoPlatform / getCoinGeckoNativeTokenId are imported from constants/coingeckoChains.js for unified management

/**
 * Convert HistoryDuration to CoinGecko days parameter
 * Note: FIVE_MINUTE and HOUR are not supported by CoinGecko API (minimum is 1 day)
 */
function durationToDays(duration: HistoryDuration): number {
  switch (duration) {
    case 'FIVE_MINUTE':
    case 'HOUR':
      // CoinGecko doesn't support durations less than 1 day
      return 1 // Return minimum (1 day)
    case 'DAY':
      return 1
    case 'WEEK':
      return 7
    case 'MONTH':
      return 30
    case 'YEAR':
      return 365
    case 'MAX':
      return 365 // Max days for CoinGecko
    default:
      return 0
  }
}

/** Frontend TDP chart requires >= 3 points (ChartSection/util.ts); align synthetic DAY with TVL path. */
function syntheticPriceHistoryNumDataPoints(duration: HistoryDuration): {
  numDataPoints: number
  intervalSeconds: number
} {
  if (duration === HistoryDurationEnum.FiveMinute) {
    return { numDataPoints: 6, intervalSeconds: 60 }
  }
  if (duration === HistoryDurationEnum.Hour) {
    return { numDataPoints: 24, intervalSeconds: 150 }
  }
  const days = durationToDays(duration)
  const numDataPoints = duration === HistoryDurationEnum.Day ? 3 : Math.max(3, Math.min(days, 30))
  return { numDataPoints, intervalSeconds: 86400 }
}

/** Reject corrupt local TVL rows (e.g. wei mistaken for USD) — production token TVL is well below this. */
const MAX_SANE_TOKEN_TVL_USD = 1e11

/**
 * Fetch price history from CoinGecko API for price change calculation
 * Implements caching and request deduplication to avoid rate limits
 *
 * @public - Exported for use in data generation scripts
 */
export async function fetchPriceHistoryFromCoinGecko(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
): Promise<Array<HistoricalPriceDataPointStructure> | null> {
  const chainId = getChainId(chain)
  const lowerAddress = tokenAddress.toLowerCase()
  const cacheKey = `price_history_${chain}_${lowerAddress}_${duration}`

  // Check cache first
  const cached = priceHistoryCache.get(cacheKey)
  if (cached && getCurrentTimestamp() - cached.timestamp < CACHE_TTL.TOKEN_PRICE_HISTORY) {
    getLogger().debug(`TokenMarket: Price history cache HIT for ${cacheKey}`)
    return cached.data
  }

  // Check if there's already an in-flight request for this data
  const inFlightRequest = inFlightPriceHistoryRequests.get(cacheKey)
  if (inFlightRequest) {
    getLogger().debug(`TokenMarket: Reusing in-flight price history request for ${cacheKey}`)
    return inFlightRequest
  }

  // Create new request
  const requestPromise = (async () => {
    try {
      // 先解析为 Currency，再按 isNativeCurrency 精准分支（与 quote、convert、getLogoUrlForToken 一致）
      const currency = currencyFromChainIdAndAddress(chainId, tokenAddress)
      const isNative = currency !== null && isNativeCurrency(currency)
      const nativeTokenId = isNative ? getCoinGeckoNativeTokenId(chain) : null

      let url: string
      const days = durationToDays(duration)
      const apiKey = process.env.COINGECKO_API_KEY
      const apiKeyParam = apiKey ? `?x_cg_demo_api_key=${apiKey}&` : '?'

      if (isNative && nativeTokenId) {
        // For native tokens, use the native token ID endpoint
        url = `https://api.coingecko.com/api/v3/coins/${nativeTokenId}/market_chart${apiKeyParam}vs_currency=usd&days=${days}`
        getLogger().debug(
          `TokenMarket: Fetching native token price history for ${chain} using CoinGecko ID: ${nativeTokenId}`,
        )
      } else {
        // For ERC20 tokens, use the contract address endpoint
        const platform = getCoinGeckoPlatform(chain)
        if (!platform) {
          getLogger().debug(
            `TokenMarket: Unsupported chain ${chain} (chainId: ${chainId}) for CoinGecko price history`,
          )
          return null
        }
        url = `https://api.coingecko.com/api/v3/coins/${platform}/contract/${lowerAddress}/market_chart${apiKeyParam}vs_currency=usd&days=${days}`
      }

      // For testnets, CoinGecko may have limited historical data
      if (isTestnetChainId(chainId)) {
        getLogger().debug(
          `TokenMarket: Chain ${chain} (chainId: ${chainId}) is a testnet, price history may be limited`,
        )
      }

      // Custom retry logic for 429 errors with longer backoff
      let lastError: AxiosError<CoinGeckoPriceHistoryData> | null = null
      let response: AxiosResponse<CoinGeckoPriceHistoryData> | null = null

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          response = await axios.get<CoinGeckoPriceHistoryData>(url, {
            timeout: 10000, // Longer timeout for price history
            headers: {
              'User-Agent': 'Uniswap-Interface/1.0',
              Accept: 'application/json',
            },
          })
          break // Success, exit retry loop
        } catch (error: unknown) {
          // Ensure type safety for assignment to lastError, which expects AxiosError<CoinGeckoPriceHistoryData> | null.
          if (axios.isAxiosError<CoinGeckoPriceHistoryData>(error)) {
            lastError = error
          } else {
            lastError = null
          }

          // SSL errors should not be retried (they won't resolve with retries)
          if (isSSLError(error)) {
            getLogger().debug(
              `TokenMarket: SSL certificate error for CoinGecko price history ${chain} (chainId: ${chainId}):${tokenAddress}, skipping retry`,
              {
                error: error instanceof Error ? error.message : String(error),
              },
            )
            throw error
          }

          const isRateLimit = axios.isAxiosError(error) && error.response?.status === 429
          const isRetryable =
            isRateLimit ||
            (axios.isAxiosError(error) &&
              (error.code === 'ECONNABORTED' ||
                error.code === 'ETIMEDOUT' ||
                error.code === 'ENOTFOUND' ||
                (error.response?.status && error.response.status >= 500)))

          // If rate limited and we have stale cache, use it instead of retrying
          if (
            isRateLimit &&
            cached &&
            getCurrentTimestamp() - cached.timestamp < CACHE_TTL.TOKEN_PRICE_HISTORY_STALE
          ) {
            getLogger().debug(
              `TokenMarket: CoinGecko rate limited, using stale cache for ${cacheKey} (age: ${Math.round(
                (getCurrentTimestamp() - cached.timestamp) / 1000,
              )}s)`,
            )
            return cached.data
          }

          if (!isRetryable || attempt >= 2) {
            // Before throwing, check if we have stale cache to use
            if (
              cached &&
              getCurrentTimestamp() - cached.timestamp < CACHE_TTL.TOKEN_PRICE_HISTORY_STALE
            ) {
              getLogger().debug(
                `TokenMarket: API failed, using stale cache for ${cacheKey} (age: ${Math.round(
                  (getCurrentTimestamp() - cached.timestamp) / 1000,
                )}s)`,
              )
              return cached.data
            }
            throw error
          }

          // Use longer delay for rate limits (2-5 seconds)
          const delay = isRateLimit ? 2000 + Math.random() * 3000 : 500
          getLogger().debug(
            `TokenMarket: Retrying CoinGecko price history fetch (attempt ${attempt}/2)`,
            {
              chain,
              tokenAddress,
              duration,
              isRateLimit,
              delay: Math.round(delay),
              error: error instanceof Error ? error.message : String(error),
            },
          )

          await new Promise((resolve) => setTimeout(resolve, delay))
        }
      }

      if (!response) {
        if (lastError) {
          throw lastError
        } else {
          throw new Error('No response received from CoinGecko API')
        }
      }

      const data = response.data
      if (!data?.prices || data.prices.length === 0) {
        getLogger().debug(
          `TokenMarket: No price history data for ${chain} (chainId: ${chainId}):${tokenAddress}`,
        )
        return null
      }

      const priceHistory = data.prices.map(
        ([timestamp, price]: [number, number]) =>
          ({
            timestamp: normalizeTimestampToSeconds(timestamp), // Convert to seconds
            price,
            currency: CurrencyEnum.Usd,
          } as HistoricalPriceDataPointStructure),
      )

      // Cache the result
      priceHistoryCache.set(cacheKey, {
        data: priceHistory,
        timestamp: getCurrentTimestamp(),
      })

      return priceHistory
    } catch (error) {
      const chainId = getChainId(chain)
      if (isSSLError(error)) {
        // SSL errors are typically network/proxy issues, log as debug
        getLogger().debug(
          `TokenMarket: CoinGecko SSL certificate error for price history ${chain} (chainId: ${chainId}):${tokenAddress}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
      } else if (axios.isAxiosError(error)) {
        // For 429 errors, don't log as error (it's expected with rate limits)
        if (error.response?.status === 429) {
          getLogger().debug(
            `TokenMarket: CoinGecko rate limit (429) for price history ${chain} (chainId: ${chainId}):${tokenAddress}`,
          )
        } else {
          getLogger().debug(
            `TokenMarket: CoinGecko price history error for ${chain} (chainId: ${chainId}):${tokenAddress}: ${error.message}`,
          )
        }
      } else {
        getLogger().debug(
          `TokenMarket: CoinGecko price history error for ${chain} (chainId: ${chainId}):${tokenAddress}: ${String(
            error,
          )}`,
        )
      }
      return null
    } finally {
      // Remove from in-flight requests
      inFlightPriceHistoryRequests.delete(cacheKey)
    }
  })()

  // Store the in-flight request
  inFlightPriceHistoryRequests.set(cacheKey, requestPromise)

  return requestPromise
}

/**
 * Try to fetch price history from local data source
 * First tries historicalPrice.json, then falls back to current price from localTokens.json
 * When localTokenPreloaded is provided, skips getLocalToken in the fallback (reduces ~1s per request).
 */
interface FetchPriceHistoryFromLocalDataOptions {
  /**
   * Percent-change path: do not use stale historicalPrice.json or synthetic flat spot history.
   * Caller should enrich via official interface `TokenPrice` (same as apps/web) before calculating.
   */
  forPercentChange?: boolean
}

async function fetchPriceHistoryFromLocalData(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  localTokenPreloaded?: LocalTokenDataSource | null,
  fetchOptions?: FetchPriceHistoryFromLocalDataOptions,
): Promise<Array<HistoricalPriceDataPointStructure> | null> {
  const forPercentChange = fetchOptions?.forPercentChange === true
  try {
    const chainId = getChainId(chain)

    // Solana: local historical price or generate from current price
    if (chain === ChainEnum.Solana) {
      const historicalPriceData = getLocalHistoricalPrice(chain, tokenAddress)
      if (historicalPriceData && historicalPriceData.length >= 2) {
        const days = durationToDays(duration)
        const now = Math.floor(getCurrentTimestamp() / 1000)
        const cutoffTimestamp = now - days * 86400
        const filtered = historicalPriceData.filter((item) => item.timestamp >= cutoffTimestamp)
        if (filtered.length >= 2) {
          getLogger().debug(
            `TokenMarket: Solana price history from local (${filtered.length} points) for ${tokenAddress} over ${duration}`,
          )
          return filtered
        }
      }
      const { getSolanaTokenPrice } = await import('./solanaService.js')
      let price: number | null = await getSolanaTokenPrice(tokenAddress)
      if (price == null && localTokenPreloaded) {
        const p = localTokenPreloaded.market?.price?.value ?? localTokenPreloaded.price
        price = typeof p === 'number' && isFinite(p) && p > 0 ? p : null
      }
      if (price == null) {
        const localToken = localTokenPreloaded ?? getLocalTokenForLookup(chain, tokenAddress)
        const p = localToken?.market?.price?.value ?? localToken?.price
        price = typeof p === 'number' && isFinite(p) && p > 0 ? p : null
      }
      if (price != null && isFinite(price) && price > 0 && !forPercentChange) {
        const now = Math.floor(getCurrentTimestamp() / 1000)
        const { numDataPoints, intervalSeconds } = syntheticPriceHistoryNumDataPoints(duration)
        const dataPoints: Array<{ timestamp: number; price: number }> = []
        for (let i = 0; i < numDataPoints; i++) {
          const stepsAgo = numDataPoints - 1 - i
          const rawTimestamp = now - stepsAgo * intervalSeconds
          const timestamp =
            intervalSeconds >= 86400
              ? normalizeTimestampToSeconds(rawTimestamp) ?? rawTimestamp
              : Math.floor(rawTimestamp / 60) * 60
          dataPoints.push({
            timestamp: Number(timestamp.toFixed(0)),
            price: Number(price.toFixed(2)),
          })
        }
        getLogger().debug(
          `TokenMarket: Solana price history from current price (${dataPoints.length} points) for ${tokenAddress} over ${duration}`,
        )
        return dataPoints as HistoricalPriceDataPointStructure[]
      }
      return null
    }

    // 1. First, try to get historical price data from historicalPrice.json
    const historicalPriceData = getLocalHistoricalPrice(chain, tokenAddress)
    if (historicalPriceData && historicalPriceData.length > 0) {
      const days = durationToDays(duration)
      const now = Math.floor(getCurrentTimestamp() / 1000)
      const cutoffTimestamp = now - days * 86400 // Get data within the requested duration

      // Filter data points within the requested duration
      const filteredData = historicalPriceData.filter((item) => item.timestamp >= cutoffTimestamp)

      if (filteredData.length >= 2) {
        getLogger().debug(
          `TokenMarket: Fetched ${
            filteredData.length
          } historical price data points from historicalPrice.json for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration} (cutoff: ${new Date(
            cutoffTimestamp * 1000,
          ).toISOString()}, now: ${new Date().toISOString()})`,
        )
        return filteredData
      } else if (filteredData.length === 1) {
        // If only one data point, we can still use it but log a warning
        // Only log in verbose mode to reduce log noise - this is expected when data is slightly outdated
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug(
            `TokenMarket: Only 1 historical price data point found in historicalPrice.json for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}, may need more data for chart display. Run 'yarn generate:historical-price-data' to update.`,
          )
        }
        return filteredData
      } else {
        // Outside duration window: do not stamp fake "now" timestamps (hid stale local data from
        // upstream enrich + persist). Fall through to current-price synthetic / caller enrich.
        if (historicalPriceData.length >= 2) {
          getLogger().debug(
            `TokenMarket: historicalPrice.json outside ${duration} window for ${chain} (chainId: ${chainId}):${tokenAddress}; deferring to enrich/synthetic (forPercentChange=${Boolean(
              forPercentChange,
            )})`,
          )
        } else {
          getLogger().debug(
            `TokenMarket: No historical price data points within ${duration} duration for ${chain} (chainId: ${chainId}):${tokenAddress} (cutoff: ${new Date(
              cutoffTimestamp * 1000,
            ).toISOString()}, total data points: ${historicalPriceData.length}, oldest: ${
              historicalPriceData.length > 0
                ? new Date(historicalPriceData[0].timestamp * 1000).toISOString()
                : 'N/A'
            }, newest: ${
              historicalPriceData.length > 0
                ? new Date(
                    historicalPriceData[historicalPriceData.length - 1].timestamp * 1000,
                  ).toISOString()
                : 'N/A'
            })`,
          )
        }
      }
    }

    // 2. Fallback: Try to get current price from localTokens.json/unifiedDataSource and generate data points
    // Supports DAY/WEEK/MONTH/YEAR/Max, and HOUR/FIVE_MINUTE (avoids CoinGecko 404 for short durations)
    const supportedDurationsForCurrentPriceFallback = [
      HistoryDurationEnum.FiveMinute,
      HistoryDurationEnum.Hour,
      HistoryDurationEnum.Day,
      HistoryDurationEnum.Week,
      HistoryDurationEnum.Month,
      HistoryDurationEnum.Year,
      HistoryDurationEnum.Max,
    ]
    if (supportedDurationsForCurrentPriceFallback.includes(duration) && !forPercentChange) {
      // Use pre-loaded token when provided to avoid getLocalToken (~1s); else resolve from chain/address
      const localToken = localTokenPreloaded ?? getLocalTokenForLookup(chain, tokenAddress)

      // Try to get current price from local data source
      // Check multiple possible field paths in priority order using optional chaining and logical OR:
      // 1. price (root level) - e.g., { "price": 3261.67 }
      // 2. market.price.value - e.g., { "market": { "price": { "value": 3261.67 } } }
      // 3. market.priceUSD - fallback (may not exist in current schema)
      // 4. priceUSD (root level) - fallback (may not exist in current schema)
      let priceValue: string | number | null | undefined = undefined
      let priceSource: string = 'unknown'

      // Priority 1: Check market.price.value (standard TokenMarket structure)
      if (
        localToken?.market?.price?.value !== null &&
        localToken?.market?.price?.value !== undefined &&
        typeof localToken?.market?.price?.value === 'number'
      ) {
        priceValue = localToken.market.price.value
        priceSource = 'market.price.value'
      }
      // Priority 2: Check root level price field (fallback)
      else if (
        localToken?.price !== null &&
        localToken?.price !== undefined &&
        typeof localToken.price === 'number'
      ) {
        priceValue = localToken.price
        priceSource = 'root.price'
      }

      if (priceValue !== null && priceValue !== undefined && typeof priceValue === 'number') {
        const priceStr = priceValue.toString().trim()

        if (priceStr === '') {
          getLogger().debug(
            `TokenMarket: Empty price string after trimming for ${chain} (chainId: ${chainId}):${tokenAddress}`,
          )
          return null
        }

        const price = parseFloat(priceStr)

        // Align with fetchPriceFromLocalData: zero/negative is not a valid spot price — do not synthesize flat history
        if (isNaN(price) || !isFinite(price) || price <= 0) {
          getLogger().debug(
            `TokenMarket: Skipping synthetic price history from local data for ${chain} (chainId: ${chainId}):${tokenAddress} (source: ${priceSource}, value: ${priceValue}); need positive price or historicalPrice.json`,
          )
          return null
        }

        getLogger().debug(
          `TokenMarket: Using price from local data source for ${chain} (chainId: ${chainId}):${tokenAddress} (source: ${priceSource}, value: ${price})`,
        )

        // Generate multiple data points using current price (for chart display)
        const now = Math.floor(getCurrentTimestamp() / 1000)
        const { numDataPoints, intervalSeconds } = syntheticPriceHistoryNumDataPoints(duration)

        const dataPoints: Array<{ timestamp: number; price: number }> = []

        for (let i = 0; i < numDataPoints; i++) {
          const stepsAgo = numDataPoints - 1 - i
          const rawTimestamp = now - stepsAgo * intervalSeconds
          const timestamp =
            intervalSeconds >= 86400
              ? normalizeTimestampToSeconds(rawTimestamp) ?? rawTimestamp
              : Math.floor(rawTimestamp / 60) * 60

          dataPoints.push({
            timestamp: Number(timestamp.toFixed(0)),
            price: Number(price.toFixed(2)), // Use current price for all points (flat line)
          })
        }

        getLogger().debug(
          `TokenMarket: Generated ${dataPoints.length} price history data points from current price for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}`,
        )
        return dataPoints
      }
    }
  } catch (localError) {
    getLogger().debug(
      `TokenMarket: Local data source fallback failed for price history: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
  }

  return null
}

/**
 * Latest usable spot from historicalPrice rows (newest-first).
 * Trailing `price: 0` stubs are invalid for local-first (same rule as market.price.value).
 */
export function pickLatestPositiveHistoricalPrice(
  historicalPriceData: Array<{ timestamp?: number; price?: number | string }> | null | undefined,
): { timestamp: number; price: number } | null {
  if (!historicalPriceData || historicalPriceData.length === 0) {
    return null
  }
  const sorted = [...historicalPriceData].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
  for (const point of sorted) {
    const price =
      typeof point.price === 'number' ? point.price : parseFloat(String(point.price ?? ''))
    if (!isNaN(price) && isFinite(price) && price > 0) {
      return { timestamp: Number(point.timestamp ?? 0), price }
    }
  }
  return null
}

/**
 * Try to fetch price from local data source (helper function)
 * Extracts price from localTokens.json market.price.value
 * When localTokenPreloaded is provided, skips getLocalTokenWithVariants (reduces ~1s per request).
 */
async function fetchPriceFromLocalData(
  chain: Chain,
  tokenAddress: string,
  currency: Currency = CurrencyEnum.Usd,
  localTokenPreloaded?: LocalTokenDataSource | null,
): Promise<Amount | null> {
  try {
    const localToken =
      localTokenPreloaded ?? (await getLocalTokenWithVariants(chain, tokenAddress, 'price'))

    // Extract price from multiple possible field paths (本地价格一般为 USD)
    // Priority: market.price.value > price (root level)
    let priceValue: number | string | null | undefined = null
    if (localToken) {
      const marketPriceValue = localToken.market?.price?.value
      const rawPrice =
        marketPriceValue !== null &&
        marketPriceValue !== undefined &&
        typeof marketPriceValue === 'number'
          ? marketPriceValue
          : localToken.price
      if (currency === CurrencyEnum.Usd) {
        priceValue = rawPrice
      } else if (currency === CurrencyEnum.Eth) {
        // Currency.ETH：先用 USD 价，再除以 ETH 单价得到 ETH 计价（与主链 1 原生 ETH 默认一致）
        const priceUSD =
          typeof rawPrice === 'number'
            ? rawPrice
            : rawPrice != null
            ? safeParseFloat(String(rawPrice))
            : null
        if (priceUSD != null && !isNaN(priceUSD) && isFinite(priceUSD) && priceUSD > 0) {
          const { getBundle } = await import('./currencyService.js')
          const bundle = await getBundle()
          const ethPriceUSD =
            bundle?.ethPriceUSD != null ? parseFloat(String(bundle.ethPriceUSD)) : NaN
          if (ethPriceUSD > 0 && isFinite(ethPriceUSD)) {
            const priceInEth = priceUSD / ethPriceUSD
            const amount = createAmountSafe(
              priceInEth,
              CurrencyEnum.Eth,
              `${chain}:${tokenAddress}:price:ETH`,
            )
            if (amount) {
              getLogger().debug(
                `TokenMarket: Fetched price in ETH (${priceInEth}) from USD price ${priceUSD} / ethPriceUSD ${ethPriceUSD} for ${chain}:${tokenAddress}`,
              )
              return amount
            }
          }
        }
        priceValue = null
      }
    }

    if (priceValue !== null && priceValue !== undefined && typeof priceValue === 'number') {
      const price = safeParseFloat(priceValue)
      // Skip price 0: treat as invalid (missing/stale data), fall through to historicalPrice
      if (price !== null && price !== undefined && !isNaN(price) && isFinite(price) && price > 0) {
        const chainId = getChainId(chain)
        getLogger().debug(
          `TokenMarket: Fetched price ${price} (${currency}) from local data source for ${chain} (chainId: ${chainId}):${tokenAddress}`,
        )
        const amount = createAmountSafe(
          price,
          currency,
          `${chain}:${tokenAddress}:price:${currency}`,
        )
        if (amount) {
          return amount
        }
      }
    }

    // Fallback: use latest *positive* price from historicalPrice.json (many tokens only have historical data).
    // Do not stop at trailing price:0 stubs — those are missing/stale and would force upstream TokenSpotPrice.
    if (currency === CurrencyEnum.Usd) {
      const { getLocalHistoricalPrice } = await import('./localDataService.js')
      const historicalPriceData = getLocalHistoricalPrice(chain, tokenAddress)
      const latestPositive = pickLatestPositiveHistoricalPrice(historicalPriceData)
      if (latestPositive) {
        const amount = createAmountSafe(
          latestPositive.price,
          currency,
          `${chain}:${tokenAddress}:price:${currency}`,
        )
        if (amount) {
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug(
              `TokenMarket: Using latest positive price from historicalPrice.json for ${chain}:${tokenAddress}: ${latestPositive.price}`,
            )
          }
          return amount
        }
      }
    }

    // Currency.ETH fallback: historicalPrice 为 USD，换算为 ETH（主链 1 原生 ETH 默认）
    if (currency === CurrencyEnum.Eth) {
      const { getLocalHistoricalPrice } = await import('./localDataService.js')
      const historicalPriceData = getLocalHistoricalPrice(chain, tokenAddress)
      const latestPositive = pickLatestPositiveHistoricalPrice(historicalPriceData)
      if (latestPositive) {
        const priceUSD = latestPositive.price
        const { getBundle } = await import('./currencyService.js')
        const bundle = await getBundle()
        const ethPriceUSD =
          bundle?.ethPriceUSD != null ? parseFloat(String(bundle.ethPriceUSD)) : NaN
        if (ethPriceUSD > 0 && isFinite(ethPriceUSD)) {
          const priceInEth = priceUSD / ethPriceUSD
          const amount = createAmountSafe(
            priceInEth,
            CurrencyEnum.Eth,
            `${chain}:${tokenAddress}:price:ETH`,
          )
          if (amount) {
            if (process.env.VERBOSE_LOGS === 'true') {
              getLogger().debug(
                `TokenMarket: ETH price from historicalPrice.json (USD ${priceUSD} / ethPriceUSD ${ethPriceUSD}) for ${chain}:${tokenAddress}: ${priceInEth}`,
              )
            }
            return amount
          }
        }
      }
    }
  } catch (localError) {
    getLogger().debug(
      `TokenMarket: Local data source fallback failed for price: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
  }

  return null
}

/**
 * Helper: 直接按 (chain, tokenAddress) 获取本地 token，无变体回退
 */
async function getLocalTokenWithVariants(
  chain: Chain,
  tokenAddress: string,
  _context: string = 'data',
): Promise<LocalTokenDataSource | null> {
  const { getLocalTokenForLookup } = await import('./localDataService.js')
  return getLocalTokenForLookup(chain, tokenAddress) as LocalTokenDataSource | null
}

/**
 * Try to fetch TVL from local data source (helper function to avoid code duplication)
 * 支持多种本地数据字段：market.totalValueLocked.value、market.totalValueLockedUSD.value、以及数值为字符串的情况
 */
async function fetchTVLFromLocalData(chain: Chain, tokenAddress: string): Promise<Amount | null> {
  try {
    const localToken = await getLocalTokenWithVariants(chain, tokenAddress, 'TVL')
    const market = localToken?.market as
      | {
          totalValueLocked?: { value?: number | string } | number | string
          totalValueLockedUSD?: { value?: number | string } | number
        }
      | undefined

    if (!market) {
      return null
    }

    // 按优先级读取 TVL：totalValueLocked.value → totalValueLocked（数字/字符串）→ totalValueLockedUSD.value → totalValueLockedUSD（数字）
    let rawTvl: number | string | null | undefined =
      typeof market.totalValueLocked === 'object' && market.totalValueLocked !== null
        ? (market.totalValueLocked as { value?: number | string }).value
        : typeof market.totalValueLocked === 'number' || typeof market.totalValueLocked === 'string'
        ? market.totalValueLocked
        : undefined
    if (rawTvl === undefined && market.totalValueLockedUSD !== undefined) {
      rawTvl =
        typeof market.totalValueLockedUSD === 'object' && market.totalValueLockedUSD !== null
          ? (market.totalValueLockedUSD as { value?: number | string }).value
          : typeof market.totalValueLockedUSD === 'number'
          ? market.totalValueLockedUSD
          : undefined
    }
    // 兜底：部分数据源在 token 根层级提供 tvl / totalValueLocked
    if (rawTvl === undefined && localToken) {
      const root = localToken as { tvl?: number | string; totalValueLocked?: number | string }
      rawTvl = root.tvl ?? root.totalValueLocked
    }

    let tvl: number | null = null
    if (rawTvl !== null && rawTvl !== undefined) {
      const parsed = typeof rawTvl === 'number' ? rawTvl : parseFloat(String(rawTvl).trim())
      if (!isNaN(parsed) && isFinite(parsed) && parsed > 0) {
        tvl = parsed
      }
    }

    // 当 token.market 无 TVL 或为 0 时，回退到 historicalTVL.json 最新数据点
    if (tvl === null || tvl === 0) {
      const { getLocalHistoricalTVL } = await import('./localDataService.js')
      const historicalPoints = getLocalHistoricalTVL(chain, tokenAddress)
      if (historicalPoints && historicalPoints.length > 0) {
        const latest = historicalPoints[historicalPoints.length - 1]
        const latestValue =
          typeof latest.value === 'number'
            ? latest.value
            : parseFloat(String(latest.value ?? '').trim())
        if (!isNaN(latestValue) && isFinite(latestValue) && latestValue > 0) {
          tvl = latestValue
        }
      }
    }

    if (tvl === null || tvl === 0) {
      // 仅当存在 TVL 字段但值无效时打日志，避免对“本地无 TVL 数据”的 token 刷屏
      if (process.env.VERBOSE_LOGS === 'true' && rawTvl !== undefined && rawTvl !== null) {
        getLogger().debug(
          `TokenMarket: Invalid or zero TVL in local data for ${chain} (chainId: ${getChainId(
            chain,
          )}):${tokenAddress}: ${rawTvl}`,
        )
      }
      return null
    }

    if (tvl > MAX_SANE_TOKEN_TVL_USD) {
      getLogger().warn(
        `TokenMarket: Rejecting implausible TVL ${tvl} for ${chain} (chainId: ${getChainId(
          chain,
        )}):${tokenAddress}; treating as missing`,
      )
      return null
    }

    const chainId = getChainId(chain)
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `TokenMarket: Fetched TVL ${tvl} from local data source for ${chain} (chainId: ${chainId}):${tokenAddress}`,
      )
    }
    const amount = createAmountSafe(tvl, CurrencyEnum.Usd, `${chain}:${tokenAddress}:tvl`)
    if (!amount) {
      getLogger().debug(
        `TokenMarket: Failed to create Amount object for TVL ${tvl} from local data source`,
      )
      return null
    }
    return amount
  } catch (localError) {
    getLogger().debug(
      `TokenMarket: Local data source fallback failed for TVL: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
  }

  return null
}

/**
 * Fetch TVL for a specific chain
 * ✅ 统一使用本地数据源，不再查询 subgraph
 */
async function fetchTVL(chain: Chain, tokenAddress: string): Promise<Amount | null> {
  const chainId = getChainId(chain)

  // Validate chain ID before proceeding (with chain parameter for accurate validation)
  if (!isValidChainId(chainId, chain)) {
    getLogger().warn(
      `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch TVL`,
    )
    return null
  }

  // ✅ 只使用本地数据源
  try {
    const localTvl = await fetchTVLFromLocalData(chain, tokenAddress)
    if (localTvl !== null) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `TokenMarket: Fetched TVL ${localTvl.value} from local data source for ${chain} (chainId: ${chainId}):${tokenAddress}`,
        )
      }
      return localTvl
    }
  } catch (localError) {
    // Only log in verbose mode to reduce log noise
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `TokenMarket: Local data source failed for TVL ${chain} (chainId: ${chainId}):${tokenAddress}: ${
          localError instanceof Error ? localError.message : String(localError)
        }`,
      )
    }
  }

  // ✅ 本地数据源不可用时返回 null（不再查询 subgraph）
  return null
}

/**
 * Try to fetch volume from local data source (helper function to avoid code duplication)
 * DAY: from market.volume24H / market.volume; WEEK/MONTH/YEAR/MAX: 从 historicalVolume.json 聚合
 */
async function fetchVolumeFromLocalData(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  localTokenPreloaded?: LocalTokenDataSource | null,
): Promise<Amount | null> {
  try {
    // DAY: 从 token.market.volume24H / market.volume 读取
    if (duration === HistoryDurationEnum.Day) {
      if (
        !localTokenPreloaded &&
        (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true')
      ) {
        return null
      }
      const localToken =
        localTokenPreloaded ?? (await getLocalTokenWithVariants(chain, tokenAddress, 'volume'))
      const volumeValue = localToken?.market?.volume24H?.value || localToken?.market?.volume?.value

      if (volumeValue !== null && volumeValue !== undefined && typeof volumeValue === 'number') {
        const volumeStr = volumeValue.toString().trim()
        if (volumeStr === '') {
          return null
        }
        const volume = parseFloat(volumeStr)
        if (isNaN(volume) || !isFinite(volume) || volume < 0) {
          getLogger().debug(
            `TokenMarket: Invalid volume value in local data source for ${chain} (chainId: ${getChainId(
              chain,
            )}):${tokenAddress}: ${volumeValue}`,
          )
          return null
        }
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug(
            `TokenMarket: Fetched volume ${volume} from local data source for ${chain}:${tokenAddress} over ${duration}`,
          )
        }
        const amount = createAmountSafe(
          volume,
          currency,
          `${chain}:${tokenAddress}:volume:${duration}`,
        )
        if (!amount) {
          return null
        }
        return amount
      }
      return null
    }

    // WEEK / MONTH / YEAR / MAX: 从 historicalVolume.json 聚合该时间窗口内的 value 之和
    if (
      duration === HistoryDurationEnum.Week ||
      duration === HistoryDurationEnum.Month ||
      duration === HistoryDurationEnum.Year ||
      duration === HistoryDurationEnum.Max
    ) {
      const { getLocalHistoricalVolume } = await import('./localDataService.js')
      const historicalVolumeData = getLocalHistoricalVolume(chain, tokenAddress)
      if (!historicalVolumeData || historicalVolumeData.length === 0) {
        return null
      }

      const days = durationToDays(duration)
      const now = Math.floor(getCurrentTimestamp() / 1000)
      const cutoffTimestamp = now - days * 86400
      const normalizeTs = (ts: number): number => (ts > 1e12 ? Math.floor(ts / 1000) : ts)

      let sum = 0
      for (const item of historicalVolumeData) {
        const ts = normalizeTs(item.timestamp)
        if (ts >= cutoffTimestamp) {
          const v =
            typeof item.value === 'number' ? item.value : parseFloat(String(item.value ?? 0))
          if (!isNaN(v) && isFinite(v) && v >= 0) {
            sum += v
          }
        }
      }
      if (sum <= 0) {
        return null
      }
      const amount = createAmountSafe(sum, currency, `${chain}:${tokenAddress}:volume:${duration}`)
      if (!amount) {
        return null
      }
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `TokenMarket: Aggregated volume ${sum} from historicalVolume.json for ${chain}:${tokenAddress} over ${duration}`,
        )
      }
      return amount
    }

    // FIVE_MINUTE / HOUR: 本地无对应聚合，返回 null
    return null
  } catch (localError) {
    getLogger().debug(
      `TokenMarket: Local data source fallback failed for volume: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
  }
  return null
}

/**
 * Fetch volume for a specific duration and chain
 * ✅ 统一使用本地数据源，不再查询 subgraph
 * When localTokenPreloaded is provided, skips getLocalTokenWithVariants to avoid slow lookup.
 */
async function fetchVolume(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  localTokenPreloaded?: LocalTokenDataSource | null,
): Promise<Amount | null> {
  const chainId = getChainId(chain)

  // Validate chain ID before proceeding (with chain parameter for accurate validation)
  if (!isValidChainId(chainId, chain)) {
    getLogger().warn(
      `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch volume`,
    )
    return null
  }

  // ✅ 只使用本地数据源
  try {
    const localVolume = await fetchVolumeFromLocalData(
      chain,
      tokenAddress,
      duration,
      currency,
      localTokenPreloaded,
    )
    if (localVolume !== null) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `TokenMarket: Fetched volume ${localVolume.value} from local data source for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}`,
        )
      }
      return localVolume
    }
  } catch (localError) {
    // Only log in verbose mode to reduce log noise
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `TokenMarket: Local data source failed for volume ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}: ${
          localError instanceof Error ? localError.message : String(localError)
        }`,
      )
    }
  }

  // ✅ 本地数据源不可用时返回 null（不再查询 subgraph）
  return null
}

/**
 * Calculate price percent change from history data
 */
function calculatePricePercentChange(
  history: Array<HistoricalPriceDataPointStructure>,
  currentPrice: Amount,
): Amount | null {
  // Validate inputs
  if (!history || history.length < 2) {
    return null
  }

  // Validate currentPrice
  if (
    currentPrice === null ||
    currentPrice === undefined ||
    isNaN(currentPrice.value) ||
    !isFinite(currentPrice.value) ||
    currentPrice.value <= 0
  ) {
    return null
  }

  const oldestPoint = findOldestUsablePricePoint(history)
  if (!oldestPoint) {
    return null
  }
  const oldestPrice = oldestPoint.price

  // Calculate percent change
  const percentChange = ((currentPrice.value - oldestPrice) / oldestPrice) * 100

  // Validate result - check for NaN, Infinity, and also very large values that might indicate calculation errors
  if (isNaN(percentChange) || !isFinite(percentChange) || Math.abs(percentChange) > 1e10) {
    return null
  }

  const amount = createAmountSafe(percentChange, CurrencyEnum.Usd, `percentChange:${percentChange}`)
  if (!amount) {
    getLogger().debug(
      `TokenMarket: Failed to create Amount object for percentChange ${percentChange}`,
    )
    return null
  }
  return amount
}

/** Valid PriceSource values for TokenMarket (aligned with GraphQL enum) */
const VALID_PRICE_SOURCES = [
  PriceSourceEnum.SubgraphV2,
  PriceSourceEnum.SubgraphV3,
  PriceSourceEnum.SubgraphV4,
  PriceSourceEnum.UniswapX,
] as const

/**
 * Build Token reference for TokenMarket.token (aligned with chainAddresses + SDK IToken).
 * Uses chainId:address for id (SDK uses chainId + address as canonical identifier).
 */
function buildTokenReference(
  chain: Chain,
  chainId: number,
  address: string,
): { id: string; chain: Chain; address: string; __typename: typeof GraphQLTypename.Token } {
  return {
    id: `${chainId}:${address}`,
    chain,
    address,
    __typename: GraphQLTypename.Token,
  }
}

/** Bundle ETH/USD fallback for native token spot price (market currency: USD). */
export async function tryNativeUsdPriceFromBundle(
  chain: Chain,
  tokenAddress: string,
  currency: Currency,
): Promise<number | null> {
  if (currency !== CurrencyEnum.Usd) {
    return null
  }
  const { isNativeTokenAddress } = await import('../utils/validation.js')
  if (!isNativeTokenAddress(tokenAddress, chain)) {
    return null
  }
  const { getBundle } = await import('./currencyService.js')
  const bundle = await getBundle()
  const ethPriceUSD = bundle?.ethPriceUSD != null ? parseFloat(String(bundle.ethPriceUSD)) : NaN
  if (!Number.isFinite(ethPriceUSD) || ethPriceUSD <= 0) {
    return null
  }
  return ethPriceUSD
}

/**
 * Get token market data with caching and fallback strategy
 * 全部从本地数据源获取，与 schema TokenMarket (schema.ts 989-1002) 直接字段一致：
 *   id, token, price, priceSource, totalValueLocked 由此方法返回；
 *   fullyDilutedValuation 由 getTokenFullyDilutedValuation 从本地 market.fullyDilutedValuation 获取；
 *   historicalVolume/historicalTvl/priceHistory/ohlc/volume/pricePercentChange/priceHighLow 由对应 field resolver 调服务从本地获取。
 */
export async function getTokenMarketData(
  chain: Chain,
  tokenAddress: string,
  currency: Currency = CurrencyEnum.Usd,
): Promise<TokenMarketData> {
  // 透传实际请求参数：前端传什么就用什么查、用什么做缓存键
  const addressForKey = tokenAddress
  const chainId = getChainId(chain)
  const cacheKey = `${chain}:${addressForKey}:${currency}`

  const localToken = await getLocalTokenWithVariants(chain, addressForKey, 'price')
  const refAddress = localToken?.address ?? addressForKey ?? ''
  const lowerAddress = chain === ChainEnum.Solana ? refAddress : refAddress.toLowerCase()

  // Token reference: aligned with chainAddresses + SDK IToken (chainId:address)
  const token = buildTokenReference(chain, chainId, lowerAddress)

  // Validate chain ID early (with chain parameter for accurate validation)
  if (!isValidChainId(chainId, chain)) {
    getLogger().warn(
      `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, returning empty market data`,
    )
    return {
      id: `${chain}:${lowerAddress}:${currency}`,
      price: null,
      totalValueLocked: null,
      fullyDilutedValuation: undefined,
      token,
      priceSource: PriceSourceEnum.SubgraphV3,
    }
  }

  // Check cache
  const cached = marketCache.get(cacheKey)
  if (cached && getCurrentTimestamp() - cached.timestamp < CACHE_TTL.TOKEN_MARKET) {
    getLogger().debug(`TokenMarket: Cache HIT for ${cacheKey} (chainId: ${chainId})`)
    return cached.data
  }

  try {
    let price: number | null = null
    let tvl: number | null = null
    // localToken 已在外部按 tokenAddress 加载，直接使用

    // ✅ Solana 原生代币：先解析为 Currency，再按 isNativeCurrency 精准分支
    const currencyForSolana = currencyFromChainAndAddress(chain, tokenAddress)
    const isSolanaNative =
      chain === ChainEnum.Solana &&
      currencyForSolana !== null &&
      isNativeCurrency(currencyForSolana)
    const priceLookupAddress = isSolanaNative
      ? getWrappedNativeAddressByChain(ChainEnum.Solana)
      : chain === ChainEnum.Solana
      ? tokenAddress
      : lowerAddress

    // Local JSON first; missing ERC20 USD spot → official TokenSpotPrice (quote parity). Never WETH/native substitute.
    if (chain === ChainEnum.Solana) {
      const localTokenForPrice = isSolanaNative
        ? await getLocalTokenWithVariants(chain, priceLookupAddress, 'price')
        : localToken
      price =
        (await fetchPriceFromLocalData(chain, priceLookupAddress, currency, localTokenForPrice))
          ?.value ?? null
      tvl = null
      if (price !== null) {
        getLogger().debug(
          `TokenMarket: Fetched Solana price from local data: ${price} for ${tokenAddress}`,
        )
      }
    } else {
      price =
        (await fetchPriceFromLocalData(chain, lowerAddress, currency, localToken))?.value ?? null
      const tvlAmount = await fetchTVL(chain, lowerAddress)
      tvl = tvlAmount?.value ?? null
    }

    // Production parity with quote USD spot: when local has no price, use official TokenSpotPrice
    // (same gateway as getTokenPriceUSDForQuote). Never substitute native/WETH for an ERC20 address.
    if (
      (price === null || price <= 0) &&
      currency === CurrencyEnum.Usd &&
      lowerAddress &&
      !isNativeTokenAddress(lowerAddress, chain)
    ) {
      try {
        const { fetchUsdSpotPriceFromUpstreamGateway } = await import(
          './upstreamTokenSpotPriceGateway.js'
        )
        const upstreamUsd = await fetchUsdSpotPriceFromUpstreamGateway(chain, lowerAddress)
        if (upstreamUsd != null && upstreamUsd > 0) {
          price = upstreamUsd
          getLogger().debug(
            `TokenMarket: Fetched USD spot from upstream TokenSpotPrice for ${chain}:${lowerAddress}: ${upstreamUsd}`,
          )
        }
      } catch (upstreamErr) {
        getLogger().debug(
          `TokenMarket: upstream TokenSpotPrice skipped for ${chain}:${lowerAddress}: ${
            upstreamErr instanceof Error ? upstreamErr.message : String(upstreamErr)
          }`,
        )
      }
    }

    // priceSource / fullyDilutedValuation: 从本地数据源获取（localDataService.getLocalMarket），与 schema 一致
    const { getLocalMarket } = await import('./localDataService.js')
    const localMarket = getLocalMarket(chain, addressForKey)
    const rawPriceSource = localMarket?.priceSource ?? localToken?.market?.priceSource
    const priceSource =
      rawPriceSource && (VALID_PRICE_SOURCES as readonly string[]).includes(rawPriceSource)
        ? (rawPriceSource as (typeof VALID_PRICE_SOURCES)[number])
        : PriceSourceEnum.SubgraphV3

    // fullyDilutedValuation: schema TokenMarket.fullyDilutedValuation Amount，从本地 market.fullyDilutedValuation 读取
    const rawFdv = localMarket?.fullyDilutedValuation ?? localToken?.market?.fullyDilutedValuation
    const rawFdvValue =
      rawFdv != null && typeof rawFdv === 'object' && 'value' in rawFdv
        ? typeof (rawFdv as { value?: number | string }).value === 'number'
          ? (rawFdv as { value: number }).value
          : safeParseFloat(String((rawFdv as { value?: number | string }).value ?? 0))
        : null
    const fdvValue = rawFdvValue
    const fdvCurrency: Currency | undefined =
      rawFdv != null &&
      typeof rawFdv === 'object' &&
      'currency' in rawFdv &&
      (rawFdv as { currency?: unknown }).currency != null
        ? ((rawFdv as { currency: Currency }).currency as Currency)
        : undefined
    // market(currency: ETH) 时：TVL/FDV 本地为 USD，需用 getBundle() 换算为 ETH
    let ethPriceUSD: number | null = null
    if (currency === CurrencyEnum.Eth) {
      const { getBundle } = await import('./currencyService.js')
      const bundle = await getBundle()
      if (bundle?.ethPriceUSD != null) {
        const parsed = parseFloat(String(bundle.ethPriceUSD))
        if (parsed > 0 && isFinite(parsed)) {
          ethPriceUSD = parsed
        }
      }
    }

    const safeFdv: Amount | null =
      fdvValue != null && !isNaN(fdvValue) && isFinite(fdvValue) && fdvValue >= 0
        ? currency === CurrencyEnum.Eth && ethPriceUSD != null && ethPriceUSD > 0
          ? createAmountSafe(
              fdvValue / ethPriceUSD,
              CurrencyEnum.Eth,
              (rawFdv as { id?: string } | null)?.id ??
                `${chain}:${lowerAddress}:fullyDilutedValuation:ETH`,
            )
          : createAmountSafe(
              fdvValue,
              fdvCurrency ?? currency,
              (rawFdv as { id?: string } | null)?.id ??
                `${chain}:${lowerAddress}:fullyDilutedValuation:${currency}`,
            )
        : null

    // Final validation: ensure all values are valid numbers (not NaN or Infinity)
    const safePrice: Amount | null =
      price !== null && !isNaN(price) && isFinite(price) && price >= 0
        ? createAmountSafe(price, currency, `${chain}:${lowerAddress}:price:${currency}`)
        : null
    const safeTvl: Amount | null =
      tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl >= 0
        ? currency === CurrencyEnum.Eth && ethPriceUSD != null && ethPriceUSD > 0
          ? createAmountSafe(
              tvl / ethPriceUSD,
              CurrencyEnum.Eth,
              `${chain}:${lowerAddress}:tvl:ETH`,
            )
          : createAmountSafe(tvl, CurrencyEnum.Usd, `${chain}:${lowerAddress}:tvl`)
        : null

    const marketData: TokenMarketData = {
      id: `${chain}:${lowerAddress}:${currency}`,
      price: safePrice,
      totalValueLocked: safeTvl,
      fullyDilutedValuation: safeFdv ?? undefined,
      token,
      priceSource,
    }

    // Cache the result
    marketCache.set(cacheKey, {
      data: marketData,
      timestamp: getCurrentTimestamp(),
    })

    getLogger().debug(`TokenMarket: Fetched and cached data for ${cacheKey} (chainId: ${chainId})`)
    return marketData
  } catch (error) {
    getLogger().error(
      `TokenMarket: Error fetching market data for ${chain} (chainId: ${chainId}):${lowerAddress}:`,
      error,
    )

    return {
      id: `${chain}:${lowerAddress}:${currency}`,
      price: null,
      totalValueLocked: null,
      fullyDilutedValuation: undefined,
      token,
      priceSource: PriceSourceEnum.SubgraphV3,
    }
  }
}

/**
 * Options for getTokenVolume to avoid redundant getLocalToken when token is already loaded.
 */
export interface GetTokenVolumeOptions {
  /** Pre-resolved local token; when set, skips getLocalTokenWithVariants in fetchVolume (reduces ~1s per request). */
  localToken?: LocalTokenDataSource | null
}

/**
 * Get volume for a specific duration
 * When options.localToken is provided, skips getLocalToken lookup to avoid slow merge of data sources.
 */
export async function getTokenVolume(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  options?: GetTokenVolumeOptions,
): Promise<Amount | null> {
  const lowerAddress = tokenAddress.toLowerCase()
  const chainId = getChainId(chain)

  try {
    // Validate chain ID (with chain parameter for accurate validation)
    if (!isValidChainId(chainId, chain)) {
      getLogger().warn(
        `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch volume`,
      )
      return null
    }

    // ✅ 统一使用本地数据源获取交易量（不再查询 subgraph）
    const volumeAmount = await fetchVolume(
      chain,
      lowerAddress,
      duration,
      currency,
      options?.localToken ?? undefined,
    )
    const volume = volumeAmount?.value ?? null

    // Validate volume is a valid number (not NaN or Infinity)
    if (volume !== null && !isNaN(volume) && isFinite(volume) && volume >= 0) {
      const amount = createAmountSafe(
        volume,
        currency,
        `${chain}:${tokenAddress}:volume:${duration}`,
      )
      if (!amount) {
        getLogger().debug(
          `TokenMarket: Failed to create Amount object for volume ${volume} (${currency})`,
        )
        return null
      }
      return amount
    }

    getLogger().debug(
      `TokenMarket: No volume data available for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
    )
    return null
  } catch (error) {
    getLogger().error(
      `TokenMarket: Error fetching volume for ${chain} (chainId: ${chainId}):${tokenAddress}:`,
      error,
    )
    return null
  }
}

/**
 * Options for getTokenPricePercentChange to avoid redundant getLocalToken when token is already loaded.
 */
export interface GetTokenPricePercentChangeOptions {
  /** Pre-resolved local token; when set, skips getLocalTokenWithVariants (reduces ~1s per request). */
  localToken?: LocalTokenDataSource | null
}

/**
 * Get price percent change for a specific duration
 * When options.localToken is provided, skips getLocalTokenWithVariants in all code paths.
 */
export async function getTokenPricePercentChange(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Maybe<Currency> | Currency = CurrencyEnum.Usd,
  options?: GetTokenPricePercentChangeOptions,
): Promise<Amount | null> {
  // For Solana, don't lowercase the address (it's Base58, case-sensitive)
  const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()
  const chainId = getChainId(chain)
  const localTokenPreloaded = options?.localToken

  try {
    // Validate chain ID (with chain parameter for accurate validation)
    if (!isValidChainId(chainId, chain)) {
      getLogger().warn(
        `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch price percent change`,
      )
      return null
    }

    const localTokenSnapshot =
      localTokenPreloaded ??
      getLocalTokenForLookup(chain, chain === ChainEnum.Solana ? tokenAddress : lowerAddress)
    const materializedPercent = extractMaterializedPricePercentChange(localTokenSnapshot, duration)
    if (materializedPercent !== null) {
      const materializedAmount = createAmountSafe(
        materializedPercent,
        currency,
        `${chain}:${lowerAddress}:percentChange:${duration}:materialized`,
      )
      if (materializedAmount) {
        getLogger().debug(
          `TokenMarket: Using materialized price percent change ${materializedPercent}% for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
        )
        prefetchUpstreamPriceHistoryForPercentChange(chain, tokenAddress, duration)
        return materializedAmount
      }
    }

    const rootPercentEarly = extractRootPriceChangePercent(localTokenSnapshot, duration)
    if (rootPercentEarly !== null) {
      const rootAmount = createAmountSafe(
        rootPercentEarly,
        currency,
        `${chain}:${lowerAddress}:percentChange:${duration}:rootEarly`,
      )
      if (rootAmount) {
        getLogger().debug(
          `TokenMarket: Using root priceChange ${rootPercentEarly}% for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
        )
        prefetchUpstreamPriceHistoryForPercentChange(chain, tokenAddress, duration)
        return rootAmount
      }
    }

    // Solana: same TokenPrice gateway path as apps/web (no synthetic 0% fallback)
    if (chain === ChainEnum.Solana) {
      let currentPrice = await fetchPriceFromLocalData(
        chain,
        tokenAddress,
        currency,
        localTokenPreloaded,
      )
      if (currentPrice === null) {
        const { getSolanaTokenPrice } = await import('./solanaService.js')
        const priceValue = await getSolanaTokenPrice(tokenAddress)
        if (priceValue != null && isFinite(priceValue) && priceValue > 0) {
          currentPrice = createAmountSafe(priceValue, currency, `${chain}:${tokenAddress}:price`)
        }
      }
      if (currentPrice === null) {
        getLogger().debug(
          `TokenMarket: No current price for Solana token ${tokenAddress}, cannot calculate percent change`,
        )
        return null
      }

      const priceHistory = await resolvePriceHistoryForPercentChange(
        chain,
        tokenAddress,
        duration,
        localTokenPreloaded,
        currentPrice,
      )
      if (priceHistory.length < 2) {
        getLogger().debug(
          `TokenMarket: Insufficient Solana price history for percent change ${tokenAddress} over ${duration}`,
        )
        return null
      }

      const percentChange = calculatePricePercentChange(priceHistory, currentPrice)
      if (percentChange === null || isNaN(percentChange.value) || !isFinite(percentChange.value)) {
        return null
      }
      const amount = createAmountSafe(
        percentChange.value,
        (percentChange.currency || currency) as Currency,
        `${chain}:${tokenAddress}:percentChange:${duration}`,
      )
      return amount ?? null
    }

    // 1. Current spot from local unified data (subgraph-enriched market.price)
    let currentPrice = await fetchPriceFromLocalData(
      chain,
      lowerAddress,
      currency,
      localTokenPreloaded,
    )

    // 2. 若本地无价格，尝试从本地数据源其他字段获取（market.price.value、root.price 等）
    if (currentPrice === null && currency === CurrencyEnum.Usd) {
      try {
        const localToken =
          localTokenPreloaded ??
          (await getLocalTokenWithVariants(chain, lowerAddress, 'percent change'))

        // Try to get current price from local data source
        // Check multiple possible field paths in priority order using optional chaining and logical OR
        let priceValue: string | number | null | undefined = undefined
        let priceSource: string = 'unknown'

        // Priority 1: Check root level price field
        if (
          localToken?.price !== null &&
          localToken?.price !== undefined &&
          typeof localToken.price === 'number'
        ) {
          priceValue = localToken.price
          priceSource = 'root.price'
        }
        // Priority 2: Check market.price.value (nested structure)
        else if (
          localToken?.market?.price?.value !== null &&
          localToken?.market?.price?.value !== undefined
        ) {
          const marketPriceValue = localToken.market.price.value
          if (
            typeof marketPriceValue === 'number' ||
            (typeof marketPriceValue === 'string' && marketPriceValue !== '')
          ) {
            priceValue = marketPriceValue
            priceSource = 'market.price.value'
          }
        }

        if (
          priceValue !== null &&
          priceValue !== undefined &&
          (typeof priceValue === 'number' || (typeof priceValue === 'string' && priceValue !== ''))
        ) {
          const parsedPrice = typeof priceValue === 'string' ? parseFloat(priceValue) : priceValue
          if (!isNaN(parsedPrice) && isFinite(parsedPrice) && parsedPrice > 0) {
            const amount = createAmountSafe(
              parsedPrice,
              CurrencyEnum.Usd,
              `${chain}:${lowerAddress}:price`,
            )
            if (amount) {
              currentPrice = amount
              getLogger().debug(
                `TokenMarket: Using local data price fallback for percent change calculation: ${chain} (chainId: ${chainId}):${lowerAddress} (source: ${priceSource}, value: ${parsedPrice})`,
              )
            } else {
              getLogger().debug(
                `TokenMarket: Failed to create Amount object for price fallback: ${chain} (chainId: ${chainId}):${lowerAddress} (source: ${priceSource}, value: ${parsedPrice})`,
              )
            }
          } else {
            getLogger().debug(
              `TokenMarket: Invalid price value from local data source for percent change: ${chain} (chainId: ${chainId}):${lowerAddress} (source: ${priceSource}, value: ${priceValue})`,
            )
          }
        }
      } catch (error) {
        getLogger().debug(
          `TokenMarket: Local data price fallback failed for percent change: ${chain} (chainId: ${chainId}):${lowerAddress}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
      }
    }

    if (currentPrice === null) {
      getLogger().debug(
        `TokenMarket: No current price available from any source for ${chain} (chainId: ${chainId}):${lowerAddress}, cannot calculate percent change`,
      )
      return null
    }

    // 2. Price history: local → official interface TokenPrice → root priceChange24h (same stack as charts)
    const priceHistory = await resolvePriceHistoryForPercentChange(
      chain,
      lowerAddress,
      duration,
      localTokenPreloaded,
      currentPrice,
    )

    if (priceHistory.length < 2) {
      const rootFallback = extractRootPriceChangePercent(localTokenSnapshot, duration)
      if (rootFallback !== null) {
        const fallbackAmount = createAmountSafe(
          rootFallback,
          currency,
          `${chain}:${lowerAddress}:percentChange:${duration}:rootFallback`,
        )
        if (fallbackAmount) {
          getLogger().debug(
            `TokenMarket: Using root priceChange fallback ${rootFallback}% for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration} (insufficient history)`,
          )
          return fallbackAmount
        }
      }
      if (currentPrice !== null) {
        getLogger().debug(
          `TokenMarket: Have current price (${currentPrice.value}) but insufficient price history for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
        )
      } else {
        getLogger().debug(
          `TokenMarket: No price history data available for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
        )
      }
      return null
    }

    const percentChange = calculatePricePercentChange(priceHistory, currentPrice)

    if (percentChange === null) {
      const rootFallback = extractRootPriceChangePercent(localTokenSnapshot, duration)
      if (rootFallback !== null) {
        const fallbackAmount = createAmountSafe(
          rootFallback,
          currency,
          `${chain}:${lowerAddress}:percentChange:${duration}:rootFallback`,
        )
        if (fallbackAmount) {
          getLogger().debug(
            `TokenMarket: Using root priceChange fallback ${rootFallback}% for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration} after history calc failed`,
          )
          return fallbackAmount
        }
      }
      getLogger().debug(
        `TokenMarket: Calculated invalid percent change for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}, returning null`,
      )
      return null
    }

    if (isNaN(percentChange.value) || !isFinite(percentChange.value)) {
      const rootFallback = extractRootPriceChangePercent(localTokenSnapshot, duration)
      if (rootFallback !== null) {
        const fallbackAmount = createAmountSafe(
          rootFallback,
          currency,
          `${chain}:${lowerAddress}:percentChange:${duration}:rootFallback`,
        )
        if (fallbackAmount) {
          getLogger().debug(
            `TokenMarket: Using root priceChange fallback ${rootFallback}% for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration} after invalid history calc`,
          )
          return fallbackAmount
        }
      }
      getLogger().debug(
        `TokenMarket: Calculated invalid percent change (${percentChange.value}) for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}, returning null`,
      )
      return null
    }

    getLogger().debug(
      `TokenMarket: Calculated price percent change ${percentChange.value}% for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
    )
    const amount = createAmountSafe(
      percentChange.value,
      (percentChange.currency || currency) as Currency,
      `${chain}:${lowerAddress}:percentChange:${duration}`,
    )
    if (!amount) {
      getLogger().debug(
        `TokenMarket: Failed to create Amount object for calculated percent change: ${chain} (chainId: ${chainId}):${lowerAddress}`,
      )
      return null
    }
    return amount
  } catch (error) {
    getLogger().error(
      `TokenMarket: Error fetching price percent change for ${chain} (chainId: ${chainId}):${tokenAddress}:`,
      error,
    )
    return null
  }
}

/**
 * Try to fetch historical volume from local data source
 * For historical data, we can only provide a single data point (current 24h volume estimate)
 * ✅ 统一使用本地数据源获取历史交易量
 */
async function fetchHistoricalVolumeFromLocalData(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
): Promise<Array<{ id?: string; timestamp: number; value: number; currency: Currency }>> {
  // FIVE_MINUTE and HOUR are not supported for historical data
  if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
    return []
  }

  try {
    // ✅ 优先级 1: 从 historicalVolume.json 文件读取历史交易量数据（支持所有 duration）
    const { getLocalHistoricalVolume } = await import('./localDataService.js')
    const historicalVolumeData = getLocalHistoricalVolume(chain, tokenAddress)

    if (
      historicalVolumeData &&
      Array.isArray(historicalVolumeData) &&
      historicalVolumeData.length > 0
    ) {
      const days = durationToDays(duration)
      const now = Math.floor(getCurrentTimestamp() / 1000)
      const cutoffTimestamp = now - days * 86400 // Get data within the requested duration (seconds)

      // Normalize timestamps and filter data points within the requested duration
      // Note: historicalVolume.json may store timestamps in milliseconds or seconds, need to normalize
      const normalizeTimestamp = (ts: number): number => {
        // If timestamp > 1e12, it's in milliseconds, convert to seconds
        return ts > 1e12 ? Math.floor(ts / 1000) : ts
      }

      const normalizeCurrency = (
        curr: Currency | string | undefined,
        defaultCurrency: Currency,
      ): Currency => {
        if (!curr) {
          return defaultCurrency
        }
        if (typeof curr === 'string') {
          // Try to match string to Currency enum
          const upperCurr = curr.toUpperCase()
          if (
            upperCurr === 'USD' ||
            upperCurr === NativeCurrencyName.ETHER ||
            upperCurr === 'BTC'
          ) {
            return upperCurr as Currency
          }
        }
        return defaultCurrency
      }

      const filteredData = historicalVolumeData
        .map((item) => ({
          ...item,
          timestamp: normalizeTimestamp(item.timestamp), // Normalize timestamp to seconds
        }))
        .filter((item) => item.timestamp >= cutoffTimestamp)

      if (filteredData.length > 0) {
        // Convert to the expected format for frontend (TimestampedAmount)
        const chainId = getChainId(chain)
        const lowerAddress = tokenAddress.toLowerCase()

        const dataPoints = filteredData.map((item, index) => ({
          id: `volume_history_local_${chainId}_${lowerAddress}_${item.timestamp}_${index}`,
          timestamp: item.timestamp, // Now in seconds (normalized)
          value: item.value,
          currency: normalizeCurrency(item.currency as Currency | string | undefined, currency), // Validate and convert currency
        }))

        // Ensure at least 3 data points for frontend (duplicate last point if needed)
        while (dataPoints.length < 3 && dataPoints.length > 0) {
          const lastPoint = dataPoints[dataPoints.length - 1]
          dataPoints.push({
            ...lastPoint,
            id: `${lastPoint.id}_dup`,
          })
        }

        getLogger().debug(
          `TokenMarket: Fetched ${dataPoints.length} historical volume data points from historicalVolume.json for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}`,
        )
        return dataPoints
      }
    }

    // ✅ 优先级 2: 从 localToken 的 market 字段获取 24h volume（仅支持 DAY duration）
    // Only try local token data source for DAY duration (we only have 24h volume data)
    if (duration === HistoryDurationEnum.Day) {
      // ✅ 使用统一的辅助函数处理原生代币地址变体
      const localToken = await getLocalTokenWithVariants(chain, tokenAddress, 'historical volume')

      // Try to get volume from local data source (check multiple possible fields)
      // Check market.volume24H.value, market.volume.value, market.volume24H, market.volumeUSD, volumeUSD
      // Use standard TokenMarket structure: market.volume24H.value or market.volume.value
      const volumeValue = localToken?.market?.volume24H?.value || localToken?.market?.volume?.value

      // Check if volume value exists and is not empty/null/undefined
      if (volumeValue !== null && volumeValue !== undefined && typeof volumeValue === 'number') {
        const volume = safeParseFloat(volumeValue) ?? 0

        // For historical data, we can only provide a single data point (current 24h volume)
        // Use current timestamp and the 24h volume value
        const now = Math.floor(getCurrentTimestamp() / 1000) // Current timestamp in seconds
        const chainId = getChainId(chain)

        getLogger().debug(
          `TokenMarket: Fetched historical volume ${volume} from local token data source for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}`,
        )

        return [
          {
            id: `volume_history_local_${chainId}_${tokenAddress.toLowerCase()}_${now}`,
            timestamp: now,
            value: volume,
            currency,
          },
        ]
      }
    }
  } catch (localError) {
    getLogger().debug(
      `TokenMarket: Local data source fallback failed for historical volume: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
  }

  return []
}

/**
 * Get token historical volume as TimestampedAmount array
 * ✅ 统一使用本地数据源，不再查询 subgraph
 */
export async function getTokenHistoricalVolume(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
): Promise<Array<{ id?: string; timestamp: number; value: number; currency: Currency }>> {
  try {
    const chainId = getChainId(chain)
    const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()

    // FIVE_MINUTE and HOUR are not supported for historical data fields
    // These durations are too short for meaningful historical volume data
    // Historical data is typically available at daily granularity from local data sources
    if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
      getLogger().debug(
        `TokenMarket: Duration ${duration} is not supported for historical volume (only DAY, WEEK, MONTH, YEAR, MAX are supported)`,
      )
      return []
    }

    // For Solana, return empty array (not supported yet)
    if (chain === ChainEnum.Solana) {
      getLogger().debug(
        `TokenMarket: Solana historical volume not fully implemented for ${tokenAddress}`,
      )
      return []
    }

    // Validate chain ID
    if (!isValidChainId(chainId, chain)) {
      getLogger().warn(
        `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch historical volume`,
      )
      return []
    }

    // ✅ 统一使用本地数据源，不再查询 subgraph
    const localHistoricalVolume = await fetchHistoricalVolumeFromLocalData(
      chain,
      lowerAddress,
      duration,
      currency,
    )
    if (localHistoricalVolume.length > 0) {
      return localHistoricalVolume
    }
    return []
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().debug(
      `TokenMarket: Error fetching historical volume for ${chain} (chainId: ${chainId}):${tokenAddress}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    return []
  }
}

/**
 * Try to fetch historical TVL from local data source
 * For historical data, we can only provide a single data point (current TVL estimate)
 * ✅ 统一使用本地数据源获取历史 TVL
 */
async function fetchHistoricalTVLFromLocalData(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
): Promise<Array<{ id?: string; timestamp: number; value: number; currency: Currency }>> {
  // FIVE_MINUTE and HOUR are not supported for historical data
  if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
    return []
  }

  // Support all durations (DAY, WEEK, MONTH, YEAR, MAX)
  // First try to get historical data from historicalTVL.json if available
  // Otherwise, fall back to generating data points using current TVL value

  try {
    const { getLocalHistoricalTVL } = await import('./localDataService.js')

    // Direct match by (chain, tokenAddress)
    const historicalData = getLocalHistoricalTVL(chain, tokenAddress)

    if (historicalData && historicalData.length > 0) {
      const days = durationToDays(duration)
      const now = Math.floor(getCurrentTimestamp() / 1000)
      const cutoffTimestamp = now - days * 86400 // Get data within the requested duration (seconds)

      // Normalize timestamps and filter data points within the requested duration
      // Note: historicalTVL.json stores timestamps in milliseconds, need to convert to seconds
      const filteredData = historicalData
        .map((item: HistoricalTVLDataPointStructure) => ({
          ...item,
          timestamp: normalizeTimestampToSeconds(item.timestamp), // Convert milliseconds to seconds
        }))
        .filter(
          (item: { timestamp: number | null }) =>
            item.timestamp !== null && item.timestamp >= cutoffTimestamp,
        )

      if (filteredData.length > 0) {
        // Convert to the expected format for frontend (TimestampedAmount)
        const chainId = getChainId(chain)
        const lowerAddress = tokenAddress.toLowerCase()

        const dataPoints = filteredData.map(
          (
            item: {
              timestamp: number | null
              value: number
              currency?: Currency | string | undefined
            },
            index: number,
          ) => ({
            id: `tvl_history_local_${chainId}_${lowerAddress}_${(
              item.timestamp ?? 0
            ).toString()}_${(index ?? 0).toString()}`,
            timestamp: Number((item.timestamp ?? 0).toString()), // Now in seconds (normalized)
            value: item.value,
            currency: normalizeCurrency(item.currency as Currency | string | undefined, currency), // Validate and convert currency
          }),
        )

        // Ensure at least 3 data points for frontend (duplicate last point if needed)
        while (dataPoints.length < 3 && dataPoints.length > 0) {
          const lastPoint = dataPoints[dataPoints.length - 1]
          dataPoints.push({
            ...lastPoint,
            id: `${(lastPoint.id ?? '').toString()}_dup`,
          })
        }

        getLogger().debug(
          `TokenMarket: Fetched ${dataPoints.length} historical TVL data points from historicalTVL.json for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration}`,
        )
        return dataPoints
      }
    }

    // ✅ 使用统一的辅助函数处理原生代币地址变体（用于获取当前 TVL）
    const localToken = await getLocalTokenWithVariants(chain, tokenAddress, 'historical TVL')
    const market = localToken?.market as
      | {
          totalValueLocked?: { value?: number | string }
          totalValueLockedUSD?: { value?: number | string } | number
        }
      | undefined

    // 与 fetchTVLFromLocalData 一致：支持 totalValueLocked.value、totalValueLockedUSD.value、以及字符串数值
    let rawTvl: number | string | null | undefined = market?.totalValueLocked?.value ?? undefined
    if (rawTvl === undefined && market?.totalValueLockedUSD !== undefined) {
      rawTvl =
        typeof market.totalValueLockedUSD === 'object' && market.totalValueLockedUSD !== null
          ? (market.totalValueLockedUSD as { value?: number | string }).value
          : typeof market.totalValueLockedUSD === 'number'
          ? market.totalValueLockedUSD
          : undefined
    }

    if (rawTvl !== null && rawTvl !== undefined) {
      const tvl = typeof rawTvl === 'number' ? rawTvl : safeParseFloat(rawTvl) ?? NaN

      // Validate that the parsed value is a valid number (not NaN or Infinity)
      if (tvl === null || tvl === undefined || isNaN(tvl) || !isFinite(tvl)) {
        getLogger().debug(
          `TokenMarket: Invalid TVL value in local data source for ${chain} (chainId: ${getChainId(
            chain,
          )}):${tokenAddress}: ${tvl}`,
        )
        return []
      }

      // For historical data, we need to provide data points matching historical data format
      // Historical data typically has one data point per day, so we generate the same number of data points
      // Since we only have current TVL, we'll use the same value for all data points
      // Frontend requires at least 3 data points to display the chart
      const now = Math.floor(getCurrentTimestamp() / 1000) // Current timestamp in seconds
      const chainId = getChainId(chain)

      // Get the number of days for this duration (matching historical data format)
      const days = durationToDays(duration)
      // Frontend requires at least 3 data points to display the chart
      // For DAY duration (1 day), we need at least 3 points, so generate 3 data points
      // For other durations, use the actual number of days (WEEK=7, MONTH=30, YEAR=365, all >= 3)
      const numDataPoints = duration === HistoryDurationEnum.Day ? 3 : days

      const dataPoints: Array<{
        id?: string
        timestamp: number
        value: number
        currency: Currency
      }> = []

      // Generate one data point per day, going backwards from now
      // Each data point represents the start of a day (midnight UTC)
      for (let i = numDataPoints - 1; i >= 0; i--) {
        // Calculate timestamp for i days ago at midnight UTC
        const daysAgo = i
        const timestamp = now - daysAgo * 86400 // 86400 seconds = 1 day
        // Round down to start of day (midnight UTC) for consistency with historical data format
        const dayStart = Math.floor(timestamp / 86400) * 86400

        dataPoints.push({
          id: `tvl_history_local_${chainId}_${tokenAddress.toLowerCase()}_${dayStart}`,
          timestamp: dayStart, // Unix timestamp in seconds (required by GraphQL schema)
          value: tvl, // TVL value in USD (required by GraphQL schema)
          currency, // Currency code (USD, ETH, etc.) - optional but recommended
        })
      }

      // Ensure data points are sorted by timestamp (ascending order: past to present)
      // This is critical for frontend chart rendering - frontend expects chronological order
      dataPoints.sort((a, b) => a.timestamp - b.timestamp)

      getLogger().debug(
        `TokenMarket: Fetched historical TVL ${tvl} from local data source for ${chain} (chainId: ${chainId}):${tokenAddress} over ${duration} (generated ${dataPoints.length} data points matching ${days} days)`,
      )

      return dataPoints
    }
  } catch (localError) {
    getLogger().debug(
      `TokenMarket: Local data source fallback failed for historical TVL: ${
        localError instanceof Error ? localError.message : String(localError)
      }`,
    )
  }

  return []
}

/**
 * Get token historical TVL as TimestampedAmount array
 * ✅ 统一使用本地数据源，不再查询 subgraph
 */
export async function getTokenHistoricalTVL(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
): Promise<Array<{ id?: string; timestamp: number; value: number; currency: Currency }>> {
  try {
    const chainId = getChainId(chain)
    // FIVE_MINUTE and HOUR are not supported for historical data fields
    // These durations are too short for meaningful historical TVL data
    // Historical data is typically available at daily granularity from local data sources
    if (duration === HistoryDurationEnum.FiveMinute || duration === HistoryDurationEnum.Hour) {
      getLogger().debug(
        `TokenMarket: Duration ${duration} is not supported for historical TVL (only DAY, WEEK, MONTH, YEAR, MAX are supported)`,
      )
      return []
    }

    // For Solana, return empty array (not supported yet)
    if (chain === ChainEnum.Solana) {
      getLogger().debug(
        `TokenMarket: Solana historical TVL not fully implemented for ${tokenAddress}`,
      )
      return []
    }

    // Validate chain ID
    if (!isValidChainId(chainId, chain)) {
      getLogger().warn(
        `TokenMarket: Invalid chain ID ${chainId} for chain ${chain}, cannot fetch historical TVL`,
      )
      return []
    }

    // ✅ 统一使用本地数据源，不再查询 subgraph
    const localHistoricalTVL = await fetchHistoricalTVLFromLocalData(
      chain,
      tokenAddress,
      duration,
      currency,
    )
    if (localHistoricalTVL.length > 0) {
      return localHistoricalTVL
    }
    return []
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().debug(
      `TokenMarket: Error fetching historical TVL for ${chain} (chainId: ${chainId}):${tokenAddress}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    return []
  }
}

/**
 * When local historicalPrice rows are fewer than minPoints, try interface GraphQL (same as apps/web).
 */
async function fetchUpstreamPriceHistoryWithCoalesce(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  upstreamCacheKey: string,
  localArr: HistoricalPriceDataPointStructure[],
  withinWindow: number,
): Promise<HistoricalPriceDataPointStructure[]> {
  const inflight = upstreamPriceHistoryInflight.get(upstreamCacheKey)
  if (inflight) {
    getLogger().debug(
      `TokenMarket: upstream gateway inflight coalesce ${chain}:${tokenAddress} ${duration}`,
    )
    return inflight
  }

  const { fallbackEnabled, graphqlUrl, origin, timeoutMs } = readTokenMarketUpstreamEnv()
  if (!fallbackEnabled || !graphqlUrl) {
    return localArr
  }

  const task = (async (): Promise<HistoricalPriceDataPointStructure[]> => {
    try {
      const raw = await fetchPriceHistoryPointsFromUpstreamGateway({
        graphqlUrl,
        origin,
        chain,
        tokenAddress,
        duration,
        timeoutMs,
      })
      if (raw && raw.length > 0) {
        const upstreamMapped = raw.map((p) => ({
          timestamp: p.timestamp,
          price: p.price,
          currency: CurrencyEnum.Usd,
        }))
        const upstreamWithin = filterPriceHistoryWithinDuration(upstreamMapped, duration).length
        if (raw.length > localArr.length || upstreamWithin > withinWindow) {
          const chainId = getChainId(chain)
          const addr = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()
          getLogger().debug(
            `TokenMarket: upstream gateway price history ${chain} (chainId: ${chainId}):${addr} ${duration} (${raw.length} pts, local ${localArr.length}, withinWindow local ${withinWindow} upstream ${upstreamWithin})`,
          )
          setCached(upstreamCacheKey, upstreamMapped, getTTLByKeySync(upstreamCacheKey))
          persistUpstreamHistoricalPricePoints({
            chain,
            tokenAddress,
            points: upstreamMapped,
          })
          return upstreamMapped
        }
      }
    } catch (e) {
      getLogger().debug(
        `TokenMarket: upstream gateway enrich failed ${chain}:${tokenAddress} ${duration}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
    }
    return localArr
  })()

  upstreamPriceHistoryInflight.set(upstreamCacheKey, task)
  try {
    return await task
  } finally {
    if (upstreamPriceHistoryInflight.get(upstreamCacheKey) === task) {
      upstreamPriceHistoryInflight.delete(upstreamCacheKey)
    }
  }
}

/** Fire-and-forget upstream cache fill after a fast local snapshot response (stale-while-revalidate). */
export function prefetchUpstreamPriceHistoryForPercentChange(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
): void {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.JEST_WORKER_ID != null ||
    process.env.VITEST === 'true'
  ) {
    return
  }
  const { fallbackEnabled, graphqlUrl } = readTokenMarketUpstreamEnv()
  if (!fallbackEnabled || !graphqlUrl) {
    return
  }
  const upstreamCacheKey = `${CacheKeys.tokenMarketPriceHistory({
    chain,
    address: tokenAddress,
    currency: CurrencyEnum.Usd,
    duration,
  })}:upstreamGateway`
  if (getCached<HistoricalPriceDataPointStructure[]>(upstreamCacheKey)?.length) {
    return
  }
  if (upstreamPriceHistoryInflight.has(upstreamCacheKey)) {
    return
  }
  void fetchUpstreamPriceHistoryWithCoalesce(
    chain,
    tokenAddress,
    duration,
    upstreamCacheKey,
    [],
    0,
  ).catch(() => undefined)
}

async function maybeEnrichPriceHistoryFromUpstream(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  local: HistoricalPriceDataPointStructure[] | null | undefined,
): Promise<HistoricalPriceDataPointStructure[]> {
  const localArr = Array.isArray(local) ? local : []
  const { fallbackEnabled, graphqlUrl, minPoints } = readTokenMarketUpstreamEnv()
  if (!fallbackEnabled || !graphqlUrl) {
    return localArr
  }
  const withinWindow = filterPriceHistoryWithinDuration(localArr, duration).length
  const needsUpstream = localArr.length < minPoints || withinWindow < 2
  if (!needsUpstream) {
    return localArr
  }

  const upstreamCacheKey = `${CacheKeys.tokenMarketPriceHistory({
    chain,
    address: tokenAddress,
    currency: CurrencyEnum.Usd,
    duration,
  })}:upstreamGateway`
  const cachedUpstream = getCached<HistoricalPriceDataPointStructure[]>(upstreamCacheKey)
  if (cachedUpstream && cachedUpstream.length > 0) {
    return cachedUpstream
  }

  // Always SWR: never block interactive GraphQL on official TokenPrice history
  // (local 0 used to await ≤5s → Token.market ~4s). Prefetch fills cache/persist for later.
  prefetchUpstreamPriceHistoryForPercentChange(chain, tokenAddress, duration)
  return localArr
}

/**
 * Production-aligned price history for percent change: local → root priceChange synthetic → upstream → root retry.
 */
async function resolvePriceHistoryForPercentChange(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  localTokenPreloaded?: LocalTokenDataSource | null,
  currentPrice?: Amount | null,
): Promise<Array<HistoricalPriceDataPointStructure>> {
  const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()

  const localHistory = await fetchPriceHistoryFromLocalData(
    chain,
    tokenAddress,
    duration,
    localTokenPreloaded,
    { forPercentChange: true },
  )
  const localWindowed = filterPriceHistoryWithinDuration(localHistory ?? [], duration)
  if (isPriceHistoryUsableForPercentChange(localWindowed)) {
    return localWindowed
  }

  if (currentPrice != null && currentPrice.value > 0) {
    const localToken =
      localTokenPreloaded ?? (await getLocalTokenWithVariants(chain, lowerAddress, 'price history'))
    const synthetic = tryBuildSyntheticPriceHistoryFromRootChange(
      chain,
      lowerAddress,
      duration,
      currentPrice,
      localToken,
    )
    if (synthetic) {
      return synthetic
    }
  }

  const enriched = await maybeEnrichPriceHistoryFromUpstream(
    chain,
    tokenAddress,
    duration,
    localHistory ?? undefined,
  )
  const windowed = filterPriceHistoryWithinDuration(enriched, duration)
  if (isPriceHistoryUsableForPercentChange(windowed)) {
    return windowed
  }

  if (currentPrice != null && currentPrice.value > 0) {
    const localToken =
      localTokenPreloaded ?? (await getLocalTokenWithVariants(chain, lowerAddress, 'price history'))
    const synthetic = tryBuildSyntheticPriceHistoryFromRootChange(
      chain,
      lowerAddress,
      duration,
      currentPrice,
      localToken,
    )
    if (synthetic) {
      return synthetic
    }
  }

  return windowed
}

/**
 * Options for getTokenPriceHistory (e.g. explore stats GraphQL fallback when local is empty).
 */
export interface GetTokenPriceHistoryOptions {
  /** When true and local data is empty, caller allows upstream gateway / CoinGecko fallback (may be slower). Default: external fallbacks allowed. */
  allowGraphQLFallback?: boolean
}

function allowsExternalPriceHistoryFallback(options?: GetTokenPriceHistoryOptions): boolean {
  return options?.allowGraphQLFallback !== false
}

/**
 * Get token price history as TimestampedAmount array
 */
export async function getTokenPriceHistory(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  options?: GetTokenPriceHistoryOptions,
): Promise<Array<{ id?: string; timestamp: number; value: number; currency: Currency }>> {
  try {
    const chainId = getChainId(chain)
    const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()

    // 1) Local data (historicalPrice.json + localTokens fallback); Solana supported via fetchPriceHistoryFromLocalData
    let priceHistory = await fetchPriceHistoryFromLocalData(chain, tokenAddress, duration)
    if (allowsExternalPriceHistoryFallback(options)) {
      const mergedUpstream = await maybeEnrichPriceHistoryFromUpstream(
        chain,
        tokenAddress,
        duration,
        priceHistory ?? undefined,
      )
      if (mergedUpstream.length > 0) {
        priceHistory = mergedUpstream
      }
    }

    // 2) When local is empty and external fallback allowed, try CoinGecko
    if (
      (!priceHistory || priceHistory.length === 0) &&
      allowsExternalPriceHistoryFallback(options)
    ) {
      try {
        const fallbackHistory = await fetchPriceHistoryFromCoinGecko(chain, tokenAddress, duration)
        if (fallbackHistory && fallbackHistory.length > 0) {
          priceHistory = fallbackHistory
          getLogger().debug(
            `TokenMarket: Using CoinGecko fallback for price history ${chain}:${lowerAddress} over ${duration} (${fallbackHistory.length} points)`,
          )
        }
      } catch (fallbackError) {
        getLogger().debug(
          `TokenMarket: Price history fallback failed for ${chain}:${lowerAddress}: ${
            fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
          }`,
        )
      }
    }

    if (!priceHistory || priceHistory.length === 0) {
      getLogger().warn(
        `TokenMarket: No price history data for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration} - this will cause chart to show "Missing chart data"`,
      )
      return []
    }

    getLogger().debug(
      `TokenMarket: Returning ${priceHistory.length} price history data points for ${chain} (chainId: ${chainId}):${lowerAddress} over ${duration}`,
    )

    // Convert to TimestampedAmount format
    return priceHistory.map((item, index) => ({
      id: `price_history_${chainId}_${lowerAddress}_${item.timestamp}_${index}`,
      timestamp: item.timestamp,
      value: item.price,
      currency,
    }))
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().debug(
      `TokenMarket: Error fetching price history for ${chain} (chainId: ${chainId}):${tokenAddress}: ${
        error instanceof Error ? error.message : String(error)
      }, trying fallbacks`,
    )

    let fallbackHistory: Array<{ timestamp: number; price: number }> | null =
      await fetchPriceHistoryFromLocalData(chain, tokenAddress, duration)
    if (allowsExternalPriceHistoryFallback(options)) {
      const mergedCatch = await maybeEnrichPriceHistoryFromUpstream(
        chain,
        tokenAddress,
        duration,
        fallbackHistory ?? undefined,
      )
      if (mergedCatch.length > 0) {
        fallbackHistory = mergedCatch
      }
    }
    if (
      (!fallbackHistory || fallbackHistory.length === 0) &&
      allowsExternalPriceHistoryFallback(options)
    ) {
      try {
        fallbackHistory = await fetchPriceHistoryFromCoinGecko(chain, tokenAddress, duration)
      } catch {
        // ignore
      }
    }
    if (fallbackHistory && fallbackHistory.length > 0) {
      return fallbackHistory.map((item, index) => ({
        id: `price_history_fallback_${chainId}_${tokenAddress.toLowerCase()}_${
          item.timestamp
        }_${index}`,
        timestamp: item.timestamp,
        value: item.price,
        currency,
      }))
    }

    return []
  }
}

/**
 * Options for getTokenOHLC to avoid redundant getLocalToken when token is already loaded.
 */
export interface GetTokenOHLCOptions {
  /** Pre-resolved local token; when set, skips getLocalToken in fetchPriceHistoryFromLocalData fallback (reduces ~1s per request). */
  localToken?: LocalTokenDataSource | null
}

/**
 * Get token OHLC (Open, High, Low, Close) data
 * Groups price history into OHLC candles based on duration
 * When options.localToken is provided, skips getLocalToken in price history fallback.
 */
export async function getTokenOHLC(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  options?: GetTokenOHLCOptions,
): Promise<
  Array<{
    id?: string
    timestamp: number
    open: { id: string; value: number; currency: Currency }
    high: { id: string; value: number; currency: Currency }
    low: { id: string; value: number; currency: Currency }
    close: { id: string; value: number; currency: Currency }
    currency: Currency
  }>
> {
  try {
    const chainId = getChainId(chain)
    const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()

    // 本地价史；不足时可选上游 interface GraphQL（与 getTokenPriceHistory 一致）
    let priceHistory = await fetchPriceHistoryFromLocalData(
      chain,
      tokenAddress,
      duration,
      options?.localToken ?? undefined,
    )
    const mergedOhlc = await maybeEnrichPriceHistoryFromUpstream(
      chain,
      tokenAddress,
      duration,
      priceHistory ?? undefined,
    )
    if (mergedOhlc.length > 0) {
      priceHistory = mergedOhlc
    }

    if (!priceHistory || priceHistory.length === 0) {
      getLogger().debug(
        `TokenMarket: No price history data for OHLC calculation for ${chain} (chainId: ${chainId}):${lowerAddress}`,
      )
      return []
    }

    // Determine candle interval based on duration
    let candleIntervalSeconds: number
    switch (duration) {
      case HistoryDurationEnum.FiveMinute:
        candleIntervalSeconds = Number((5 * 60).toFixed(0)) // 5 minutes
        break
      case HistoryDurationEnum.Hour:
        candleIntervalSeconds = Number((60 * 60).toFixed(0)) // 1 hour
        break
      case HistoryDurationEnum.Day:
        candleIntervalSeconds = Number((24 * 60 * 60).toFixed(0)) // 1 day
        break
      case HistoryDurationEnum.Week:
        candleIntervalSeconds = Number((24 * 60 * 60).toFixed(0)) // 1 day candles for week view
        break
      case HistoryDurationEnum.Month:
        candleIntervalSeconds = Number((24 * 60 * 60).toFixed(0)) // 1 day candles for month view
        break
      case HistoryDurationEnum.Year:
        candleIntervalSeconds = Number((7 * 24 * 60 * 60).toFixed(0)) // 1 week candles for year view
        break
      case HistoryDurationEnum.Max:
        candleIntervalSeconds = Number((7 * 24 * 60 * 60).toFixed(0)) // 1 week candles for max view
        break
      default:
        candleIntervalSeconds = Number((24 * 60 * 60).toFixed(0)) // Default to 1 day
    }

    // Group price history into candles
    const candles: Array<{
      timestamp: number
      open: number
      high: number
      low: number
      close: number
    }> = []
    const sortedHistory = [...priceHistory].sort((a, b) => a.timestamp - b.timestamp)

    if (sortedHistory.length === 0) {
      return []
    }

    // Group prices into candles
    let currentCandleStart =
      Math.floor(sortedHistory[0].timestamp / candleIntervalSeconds) * candleIntervalSeconds
    let currentCandle: {
      timestamp: number
      open: number
      high: number
      low: number
      close: number
    } | null = null

    for (const item of sortedHistory) {
      const candleStart = Math.floor(item.timestamp / candleIntervalSeconds) * candleIntervalSeconds

      // New candle
      if (candleStart !== currentCandleStart) {
        // Save previous candle
        if (currentCandle) {
          candles.push({
            timestamp: Number(currentCandle.timestamp.toFixed(0)),
            open: roundPriceForOhlcField(currentCandle.open),
            high: roundPriceForOhlcField(currentCandle.high),
            low: roundPriceForOhlcField(currentCandle.low),
            close: roundPriceForOhlcField(currentCandle.close),
          })
        }

        // Start new candle
        currentCandleStart = candleStart
        const p0 = roundPriceForOhlcField(item.price)
        currentCandle = {
          timestamp: Number(candleStart.toFixed(0)),
          open: p0,
          high: p0,
          low: p0,
          close: p0,
        }
      } else {
        // Update current candle
        if (currentCandle) {
          currentCandle.high = Math.max(currentCandle.high, item.price)
          currentCandle.low = Math.min(currentCandle.low, item.price)
          currentCandle.close = item.price
        } else {
          // Initialize candle if somehow null
          const p1 = roundPriceForOhlcField(item.price)
          currentCandle = {
            timestamp: Number(candleStart.toFixed(0)),
            open: p1,
            high: p1,
            low: p1,
            close: p1,
          }
        }
      }
    }

    // Add last candle
    if (currentCandle) {
      candles.push({
        timestamp: Number(currentCandle.timestamp.toFixed(0)),
        open: roundPriceForOhlcField(currentCandle.open),
        high: roundPriceForOhlcField(currentCandle.high),
        low: roundPriceForOhlcField(currentCandle.low),
        close: roundPriceForOhlcField(currentCandle.close),
      })
    }

    forwardFillZeroOhlcCandles(candles)

    // Convert to OHLC format: schema TimestampedOhlc { id!, timestamp!, open: Amount!, high!, low!, close! }
    return candles.map((candle, index) => {
      const toAmount = (
        value: number,
        key: string,
      ): { id: string; value: number; currency: Currency } => ({
        id: `ohlc_${key}_${chainId}_${lowerAddress}_${candle.timestamp}_${index}`,
        value: roundPriceForOhlcField(value),
        currency: currency as Currency,
      })
      return {
        id: `ohlc_${chainId}_${lowerAddress}_${candle.timestamp}_${index}`,
        timestamp: candle.timestamp,
        open: toAmount(candle.open, 'open'),
        high: toAmount(candle.high, 'high'),
        low: toAmount(candle.low, 'low'),
        close: toAmount(candle.close, 'close'),
        currency,
      }
    })
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().error(
      `TokenMarket: Error fetching OHLC for ${chain} (chainId: ${chainId}):${tokenAddress}:`,
      error,
    )
    return []
  }
}

/**
 * Options for getTokenPriceHighLow to avoid redundant getLocalToken when token is already loaded (e.g. from TokenMarket resolver parent).
 */
export interface GetTokenPriceHighLowOptions {
  /** Pre-resolved local token; when set, skips getLocalToken() for priceHigh52W/priceLow52W (reduces ~1s per request). */
  localToken?: LocalTokenDataSource | null
}

/**
 * Get token price high/low range for a given duration
 * ✅ 优先使用本地数据源：1) token.market.priceHigh52W/priceLow52W  2) historicalPrice.json  3) 当前价生成  4) CoinGecko(可选)
 * When options.localToken is provided (e.g. from TokenMarket resolver), skips getLocalToken() to avoid slow merge of 4 data sources.
 */
export async function getTokenPriceHighLow(
  chain: Chain,
  tokenAddress: string,
  duration: HistoryDuration,
  currency: Currency = CurrencyEnum.Usd,
  options?: GetTokenPriceHighLowOptions,
): Promise<{ high: Amount | null; low: Amount | null } | null> {
  try {
    const chainId = getChainId(chain)
    const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()

    // Solana: use same path as EVM (fetchPriceHistoryFromLocalData supports Solana)
    // Priority 1: Use local token market.priceHigh52W / priceLow52W (reuse pre-loaded token when provided to avoid getLocalToken)
    const { getLocalTokenForLookup } = await import('./localDataService.js')
    const localToken = options?.localToken ?? getLocalTokenForLookup(chain, tokenAddress)
    const market = localToken?.market
    const highVal = market?.priceHigh52W?.value
    const lowVal = market?.priceLow52W?.value
    if (highVal != null && lowVal != null) {
      const highNum = typeof highVal === 'number' ? highVal : safeParseFloat(highVal)
      const lowNum = typeof lowVal === 'number' ? lowVal : safeParseFloat(lowVal)
      const marketCurrency = (market?.priceHigh52W?.currency ||
        market?.priceLow52W?.currency ||
        currency) as Currency
      if (
        highNum != null &&
        lowNum != null &&
        !isNaN(highNum) &&
        !isNaN(lowNum) &&
        isFinite(highNum) &&
        isFinite(lowNum)
      ) {
        const highAmount = createAmountSafe(
          highNum,
          marketCurrency,
          market?.priceHigh52W?.id || `${chain}:${lowerAddress}:high:${duration}`,
        )
        const lowAmount = createAmountSafe(
          lowNum,
          marketCurrency,
          market?.priceLow52W?.id || `${chain}:${lowerAddress}:low:${duration}`,
        )
        if (highAmount && lowAmount) {
          getLogger().debug(
            `TokenMarket: Using price high/low from local data source (market.priceHigh52W/priceLow52W) for ${chain} (chainId: ${chainId}):${lowerAddress}`,
          )
          return { high: highAmount, low: lowAmount }
        }
      }
    }

    // 仅从本地数据源获取价格历史
    const priceHistory = await fetchPriceHistoryFromLocalData(chain, tokenAddress, duration)

    if (!priceHistory || priceHistory.length === 0) {
      getLogger().debug(
        `TokenMarket: No price history data for high/low calculation for ${chain} (chainId: ${chainId}):${lowerAddress}`,
      )
      return { high: null, low: null }
    }

    // Find high and low prices
    let high = Number(priceHistory[0].price.toFixed(2))
    let low = Number(priceHistory[0].price.toFixed(2))

    for (const item of priceHistory) {
      if (Number(item.price.toFixed(2)) > high) {
        high = Number(item.price.toFixed(2))
      }
      if (Number(item.price.toFixed(2)) < low) {
        low = Number(item.price.toFixed(2))
      }
    }

    const highAmount = createAmountSafe(high, currency, `${chain}:${lowerAddress}:high:${duration}`)
    const lowAmount = createAmountSafe(low, currency, `${chain}:${lowerAddress}:low:${duration}`)
    if (!highAmount || !lowAmount) {
      getLogger().debug(
        `TokenMarket: Failed to create Amount object for high/low prices: ${chain} (chainId: ${chainId}):${lowerAddress}`,
      )
      return { high: null, low: null }
    }
    return {
      high: highAmount,
      low: lowAmount,
    }
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().error(
      `TokenMarket: Error fetching price high/low for ${chain} (chainId: ${chainId}):${tokenAddress}:`,
      error,
    )
    return { high: null, low: null }
  }
}

/**
 * Get token market cap from local data source (priority) or CoinGecko API (fallback, only if explicitly enabled)
 * ✅ 优先使用本地数据源，默认禁用 CoinGecko API
 */
export async function getTokenMarketCap(
  chain: Chain,
  tokenAddress: string,
  currency: Currency = CurrencyEnum.Usd,
): Promise<Amount | null> {
  try {
    const chainId = getChainId(chain)
    const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()
    const cacheKey = `marketcap_${chain}_${lowerAddress}_${currency}`

    // For Solana, return null (not supported yet)
    if (chain === ChainEnum.Solana) {
      getLogger().debug(`TokenMarket: Solana market cap not fully implemented for ${tokenAddress}`)
      return null
    }

    // ✅ Priority 1: Check local data source first (from localTokens.json)
    // This avoids hitting CoinGecko API rate limits and improves performance
    try {
      const { getLocalTokenForLookup } = await import('./localDataService.js')
      const localToken = getLocalTokenForLookup(chain, tokenAddress)
      if (localToken?.market?.marketCap) {
        const marketCap = localToken.market.marketCap
        const numValue =
          typeof marketCap.value === 'number'
            ? marketCap.value
            : safeParseFloat(String(marketCap.value || 0))
        if (
          numValue !== null &&
          numValue !== undefined &&
          !isNaN(numValue) &&
          isFinite(numValue) &&
          numValue > 0
        ) {
          // Check if currency matches
          const marketCapCurrency = (marketCap.currency || currency) as Currency
          if (marketCapCurrency === currency) {
            getLogger().debug(
              `TokenMarket: Market cap from local data source (priority 1) for ${chain} (chainId: ${chainId}):${lowerAddress}`,
            )
            const result = createAmountSafe(numValue, currency, marketCap.id || cacheKey)
            if (!result) {
              getLogger().debug(
                `TokenMarket: Failed to create Amount object for market cap ${numValue} from local data source`,
              )
              return null
            }
            // Cache the result for future use
            marketCapCache.set(cacheKey, {
              data: result,
              timestamp: getCurrentTimestamp(),
            })
            return result
          }
        }
      }
    } catch {
      // If local data fetch fails, continue to cache/API fallback
      getLogger().debug(
        `TokenMarket: Failed to fetch market cap from local data for ${chain} (chainId: ${chainId}):${lowerAddress}, continuing to cache/API`,
      )
    }

    // ✅ Priority 2: Check cache (fresh cache)
    const cached = marketCapCache.get(cacheKey)
    if (cached) {
      const age = getCurrentTimestamp() - cached.timestamp
      if (age < CACHE_TTL.TOKEN_MARKET) {
        getLogger().debug(`TokenMarket: Market cap cache HIT (fresh) for ${cacheKey}`)
        // Ensure value is valid and not null/undefined/NaN
        const value =
          typeof cached.data.value === 'number'
            ? cached.data.value
            : parseFloat(String(cached.data.value))
        if (
          value !== null &&
          value !== undefined &&
          !isNaN(value) &&
          isFinite(value) &&
          value > 0
        ) {
          const amount = createAmountSafe(
            value,
            (cached.data.currency || currency) as Currency,
            cached.data.id || cacheKey,
          )
          if (!amount) {
            getLogger().debug(
              `TokenMarket: Failed to create Amount object for cached market cap value ${value}`,
            )
            return null
          }
          return amount
        }
        // If cached value is invalid, clear cache and continue to fetch fresh data
        getLogger().debug(
          `TokenMarket: Invalid cached market cap value for ${cacheKey}, clearing cache`,
        )
        marketCapCache.delete(cacheKey)
      }
      // Cache exists but is stale - use as fallback (仅本地数据源，不请求外部 API)
      getLogger().debug(
        `TokenMarket: Market cap cache exists but stale (age: ${Math.round(
          age / 1000,
        )}s) for ${cacheKey}, will use as fallback`,
      )
    }

    // ✅ 仅使用本地数据源，不请求 CoinGecko；无本地 market cap 时使用过期缓存或返回 null
    if (cached) {
      const age = getCurrentTimestamp() - cached.timestamp
      if (age < CACHE_TTL.TOKEN_MARKET_STALE) {
        getLogger().debug(
          `TokenMarket: Using stale market cap cache (age: ${Math.round(
            age / 1000,
          )}s) for ${cacheKey}`,
        )
        return cached.data
      }
    }
    return null
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().debug(
      `TokenMarket: Unexpected error in getTokenMarketCap for ${chain} (chainId: ${chainId}):${tokenAddress}: ${String(
        error,
      )}`,
    )
    return null
  }
}

/**
 * Get token fully diluted valuation from CoinGecko API
 */
export async function getTokenFullyDilutedValuation(
  chain: Chain,
  tokenAddress: string,
  currency: Currency = CurrencyEnum.Usd,
): Promise<Amount | null> {
  try {
    const chainId = getChainId(chain)
    const lowerAddress = chain === ChainEnum.Solana ? tokenAddress : tokenAddress.toLowerCase()
    const cacheKey = `fdv_${chain}_${lowerAddress}_${currency}`

    // For Solana, return null (not supported yet)
    if (chain === ChainEnum.Solana) {
      getLogger().debug(
        `TokenMarket: Solana fully diluted valuation not fully implemented for ${tokenAddress}`,
      )
      return null
    }

    // Priority 1: Check local data source first (from localTokens.json)
    // This avoids hitting CoinGecko API rate limits
    try {
      const { getLocalTokenForLookup } = await import('./localDataService.js')
      const localToken = getLocalTokenForLookup(chain, tokenAddress)
      if (localToken?.market?.fullyDilutedValuation) {
        const fdv = localToken.market.fullyDilutedValuation
        const numValue =
          typeof fdv.value === 'number' ? fdv.value : safeParseFloat(String(fdv.value || 0))
        if (
          numValue !== null &&
          numValue !== undefined &&
          !isNaN(numValue) &&
          isFinite(numValue) &&
          numValue > 0
        ) {
          // Check if currency matches
          const fdvCurrency = (fdv.currency || currency) as Currency
          if (fdvCurrency === currency) {
            getLogger().debug(
              `TokenMarket: FDV from local data source (priority 1) for ${chain} (chainId: ${chainId}):${lowerAddress}`,
            )
            const result = createAmountSafe(numValue, currency, fdv.id || cacheKey)
            if (!result) {
              getLogger().debug(
                `TokenMarket: Failed to create Amount object for FDV ${numValue} from local data source`,
              )
              return null
            }
            // Cache the result for future use
            fdvCache.set(cacheKey, {
              data: result,
              timestamp: getCurrentTimestamp(),
            })
            return result
          }
        }
      }
    } catch {
      // If local data fetch fails, continue to cache/API fallback
      getLogger().debug(
        `TokenMarket: Failed to fetch FDV from local data for ${chain} (chainId: ${chainId}):${lowerAddress}, continuing to cache/API`,
      )
    }

    // ✅ Priority 2: Check cache (fresh cache)
    const cached = fdvCache.get(cacheKey)
    if (cached) {
      const age = getCurrentTimestamp() - cached.timestamp
      if (age < CACHE_TTL.TOKEN_MARKET) {
        getLogger().debug(`TokenMarket: FDV cache HIT (fresh) for ${cacheKey}`)
        // Ensure value is valid and not null/undefined/NaN
        const value =
          typeof cached.data.value === 'number'
            ? cached.data.value
            : safeParseFloat(String(cached.data.value))
        if (
          value !== null &&
          value !== undefined &&
          !isNaN(value) &&
          isFinite(value) &&
          value > 0
        ) {
          const amount = createAmountSafe(
            value,
            (cached.data.currency || currency) as Currency,
            cached.data.id || cacheKey,
          )
          if (!amount) {
            getLogger().debug(
              `TokenMarket: Failed to create Amount object for cached FDV value ${value}`,
            )
            return null
          }
          return amount
        }
        // If cached value is invalid, clear cache and continue to fetch fresh data
        getLogger().debug(`TokenMarket: Invalid cached FDV value for ${cacheKey}, clearing cache`)
        fdvCache.delete(cacheKey)
      }
      // Cache exists but is stale - we'll use it as fallback if API fails
      getLogger().debug(
        `TokenMarket: FDV cache exists but stale (age: ${Math.round(
          age / 1000,
        )}s) for ${cacheKey}, will use as fallback if API fails`,
      )
    }

    // ✅ 仅使用本地数据源，不请求 CoinGecko；无本地 FDV 时使用过期缓存或返回 null
    if (cached) {
      const age = getCurrentTimestamp() - cached.timestamp
      if (age < CACHE_TTL.TOKEN_MARKET_STALE) {
        getLogger().debug(
          `TokenMarket: Using stale FDV cache (age: ${Math.round(age / 1000)}s) for ${cacheKey}`,
        )
        return cached.data
      }
    }
    return null
  } catch (error) {
    const chainId = getChainId(chain)
    getLogger().debug(
      `TokenMarket: Unexpected error in getTokenFullyDilutedValuation for ${chain} (chainId: ${chainId}):${tokenAddress}: ${String(
        error,
      )}`,
    )
    return null
  }
}

/**
 * Clear expired cache entries
 */
export function cleanupMarketCache(): void {
  const now = getCurrentTimestamp()
  for (const [key, value] of marketCache.entries()) {
    if (now - value.timestamp > CACHE_TTL.TOKEN_MARKET) {
      marketCache.delete(key)
    }
  }
  for (const [key, value] of marketCapCache.entries()) {
    if (now - value.timestamp > CACHE_TTL.TOKEN_MARKET) {
      marketCapCache.delete(key)
    }
  }
  for (const [key, value] of fdvCache.entries()) {
    if (now - value.timestamp > CACHE_TTL.TOKEN_MARKET) {
      fdvCache.delete(key)
    }
  }
}

/**
 * Clear expired price history cache entries
 * Exported for CacheCleanupManager to register and run on schedule.
 */
export function cleanupPriceHistoryCache(): void {
  const now = getCurrentTimestamp()
  for (const [key, value] of priceHistoryCache.entries()) {
    if (now - value.timestamp > CACHE_TTL.TOKEN_PRICE_HISTORY) {
      priceHistoryCache.delete(key)
    }
  }
}

/**
 * Clear expired price cache entries
 * Exported for CacheCleanupManager to register and run on schedule.
 */
export function cleanupPriceCache(): void {
  const now = getCurrentTimestamp()
  const ttlMs = CACHE_TTL.TOKEN_PRICE // 毫秒，与 CacheTTL 统一
  for (const [key, value] of priceCache.entries()) {
    if (now - value.timestamp > ttlMs) {
      priceCache.delete(key)
    }
  }
}

/**
 * Token Market 清理策略已统一注册到 CacheCleanupManager。
 * 在 initializeDefaultCleanupStrategies() 中通过 tokenServiceInternalCaches 合并策略注册并启动。
 * 本模块仅导出清理函数供 CacheCleanupManager 调用。
 */
