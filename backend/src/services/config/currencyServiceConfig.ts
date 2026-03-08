/**
 * Currency Service Configuration
 *
 * ✅ 完整的货币服务配置
 * ✅ 支持本地数据源自动计算、缓存策略、API 配置等
 *
 * Configuration for currency conversion service including:
 * - Local data source priority and automatic calculation
 * - Caching strategies and TTL settings
 * - API settings (CoinGecko)
 * - Retry logic and fallback strategies
 * - Rate limiting protection
 *
 * 前端使用情况：
 * - 使用 PollingInterval.Slow (5分钟) 轮询货币转换
 * - 查询格式: convert(fromAmount: { currency: USD, value: 1.0 }, toCurrency: EUR)
 * - 主要用于法币转换显示
 */

import { CACHE_TTL, TTL_PRESETS } from '../../graphql/utils/CacheTTL.js'
import { TIME_INTERVALS } from '../time-helpers/index.js'
import { Currency } from '../../types/graphql.js'

/** 加密货币（从 Currency 枚举派生，与 supportedCryptoCurrencies 一致） */
const SUPPORTED_CRYPTO_CURRENCIES: string[] = [Currency.Eth, Currency.Matic]

/** 法币 + USD（从 Currency 枚举派生，排除 ETH/MATIC，与 schema enum 一致） */
const SUPPORTED_FIAT_CURRENCIES: string[] = (Object.values(Currency) as Currency[]).filter(
  (c) => c !== Currency.Eth && c !== Currency.Matic
)

/**
 * Currency Service Configuration Interface
 * 货币服务配置接口
 */
export interface CurrencyServiceConfig {
  // ============================================
  // 缓存配置 (Cache Configuration)
  // ============================================

  /** Enable caching of exchange rates */
  enableCache: boolean

  /** Cache TTL in milliseconds */
  /** 缓存 TTL（毫秒）
   * 默认: 1小时 (3600000ms)
   * 汇率变化频率较低，使用较长的 TTL
   * 前端轮询间隔: 5分钟 (PollingInterval.Slow)
   */
  cacheTTL: number

  /** Enable detailed logging for debugging */
  enableDetailedLogging: boolean

  /** Use expired cache as fallback if API fails */
  /** 当 API 失败时，使用过期的缓存作为回退
   * 这对于汇率数据很有用，因为过期的汇率通常仍然可用
   */
  useExpiredCacheFallback: boolean

  /** Maximum age of expired cache to use as fallback (milliseconds) */
  /** 过期缓存的最大使用年龄（毫秒）
   * 默认: 24小时
   * 超过此时间的过期缓存将不再使用
   */
  maxExpiredCacheAge: number

  // ============================================
  // 本地数据源配置 (Local Data Source Configuration)
  // ============================================

  /** Enable local data source priority */
  /** 启用本地数据源优先级
   * 如果启用，系统会优先从本地数据源（localTokens.json）获取加密货币价格
   * 然后自动计算汇率，减少 API 调用
   */
  enableLocalDataPriority: boolean

  /** Enable automatic fiat exchange rate calculation */
  /** 启用法币汇率自动计算
   * 如果启用，系统会通过 USD 中转自动计算法币汇率
   * 支持递归调用以获取缺失的汇率
   */
  enableAutomaticFiatCalculation: boolean

  /** Maximum recursion depth for automatic calculation */
  /** 自动计算的最大递归深度
   * 防止无限递归，默认: 2
   * 例如: EUR -> GBP 可能需要 EUR -> USD -> GBP (深度 2)
   */
  maxRecursionDepth: number

  // ============================================
  // API 配置 (API Configuration)
  // ============================================

  /** CoinGecko API timeout (milliseconds) */
  /** CoinGecko API 超时时间（毫秒）
   * 默认: 5秒
   * 如果 API 响应时间超过此值，将触发重试或回退
   */
  apiTimeout: number

  /** Maximum retry attempts for API calls */
  /** API 调用的最大重试次数
   * 默认: 3次
   * 每次重试都会增加延迟时间（指数退避）
   */
  maxRetryAttempts: number

  /** Initial retry delay (milliseconds) */
  /** 初始重试延迟（毫秒）
   * 默认: 200ms
   * 第一次重试的延迟时间
   */
  retryInitialDelay: number

  /** Maximum retry delay (milliseconds) */
  /** 最大重试延迟（毫秒）
   * 默认: 5秒
   * 重试延迟不会超过此值（即使使用指数退避）
   */
  retryMaxDelay: number

  /** CoinGecko API key (optional) */
  /** CoinGecko API 密钥（可选）
   * 如果提供，将使用 API 密钥以提高速率限制
   * 环境变量: COINGECKO_API_KEY
   */
  apiKey?: string

  // ============================================
  // 速率限制保护 (Rate Limiting Protection)
  // ============================================

  /** Enable rate limiting protection */
  /** 启用速率限制保护
   * 如果启用，系统会在 API 调用之间添加最小间隔
   * 防止超过 CoinGecko API 的速率限制
   */
  enableRateLimitProtection: boolean

  /** Minimum time between API calls (milliseconds) */
  /** API 调用之间的最小时间间隔（毫秒）
   * 默认: 100ms
   * 确保不会过于频繁地调用 API
   */
  minApiCallInterval: number

  // ============================================
  // 支持的货币配置（与 graphql Currency 枚举一致）
  // 数据源: server/src/types/graphql.ts enum Currency、currencyService.ts
  // ============================================

  /** 加密货币（与 Currency.Eth、Currency.Matic 对应） */
  supportedCryptoCurrencies: string[]

  /** 法币 + USD（与 Currency 枚举除 ETH/MATIC 外一致，顺序与 enum 相同） */
  supportedFiatCurrencies: string[]

  /** Bundle (ETH price) cache TTL in milliseconds */
  /** bundle（ETH 价格）缓存 TTL（毫秒），与 getBundle 使用；默认 5 分钟，与前端 PollingInterval.Slow 对齐 */
  bundleCacheTTLMs: number

  /** Delay before first currency cache cleanup run (milliseconds) */
  /** 首次执行货币缓存清理前的延迟（毫秒） */
  cleanupInitialDelayMs: number
}

/**
 * Default currency service configuration
 * 默认货币服务配置
 *
 * 基于前端实际使用情况：
 * - 前端轮询间隔: 5分钟 (PollingInterval.Slow)
 * - 缓存 TTL: 1小时（确保前端轮询时能够命中缓存）
 * - 汇率变化频率: 低（法币汇率通常每小时更新一次）
 */
export const DEFAULT_CURRENCY_SERVICE_CONFIG: CurrencyServiceConfig = {
  // 缓存配置
  enableCache: true,
  cacheTTL: TTL_PRESETS.LONG, // 1 hour (汇率变化频率较低)
  enableDetailedLogging: false,
  useExpiredCacheFallback: true,
  maxExpiredCacheAge: TTL_PRESETS.VERY_LONG, // 24 hours

  // 本地数据源配置
  enableLocalDataPriority: true, // ✅ 优先使用本地数据源
  enableAutomaticFiatCalculation: true, // ✅ 启用法币汇率自动计算
  maxRecursionDepth: 2, // 最大递归深度: 2 (例如: EUR -> USD -> GBP)

  // API 配置
  apiTimeout: 5 * TIME_INTERVALS.SECOND, // 5 seconds
  maxRetryAttempts: 3,
  retryInitialDelay: 200, // 200ms
  retryMaxDelay: 5 * TIME_INTERVALS.SECOND, // 5 seconds
  apiKey: undefined, // 从环境变量读取

  // 速率限制保护
  enableRateLimitProtection: true,
  minApiCallInterval: 100, // 100ms between API calls

  // 支持的货币（从 Currency 枚举派生，与 types/graphql.ts 一致）
  supportedCryptoCurrencies: SUPPORTED_CRYPTO_CURRENCIES,
  supportedFiatCurrencies: SUPPORTED_FIAT_CURRENCIES,

  bundleCacheTTLMs: CACHE_TTL.BUNDLE, // 来自 CacheTTL 统一配置，env 可覆盖
  cleanupInitialDelayMs: 2 * TIME_INTERVALS.SECOND, // 首次清理延迟 2s
}

/**
 * Load currency service configuration from environment variables
 * 从环境变量加载货币服务配置
 *
 * 环境变量命名规范: CURRENCY_SERVICE_<CONFIG_KEY>
 *
 * 示例:
 * - CURRENCY_SERVICE_ENABLE_CACHE=false
 * - CURRENCY_SERVICE_CACHE_TTL=1800000 (30分钟)
 * - CURRENCY_SERVICE_ENABLE_DETAILED_LOGGING=true
 * - COINGECKO_API_KEY=your_api_key_here
 *
 * @returns CurrencyServiceConfig 配置对象
 */
function parseEnvInt(key: string, defaultVal: number): number {
  const raw = process.env[key]
  if (raw === undefined || raw === '') return defaultVal
  const n = parseInt(raw, 10)
  return Number.isNaN(n) ? defaultVal : n
}

export function loadCurrencyServiceConfig(): CurrencyServiceConfig {
  const D = DEFAULT_CURRENCY_SERVICE_CONFIG
  const config: CurrencyServiceConfig = {
    // 缓存配置
    enableCache: process.env.CURRENCY_SERVICE_ENABLE_CACHE !== undefined
      ? process.env.CURRENCY_SERVICE_ENABLE_CACHE !== 'false'
      : D.enableCache,

    cacheTTL: parseEnvInt('CURRENCY_SERVICE_CACHE_TTL', D.cacheTTL),

    enableDetailedLogging: process.env.CURRENCY_SERVICE_ENABLE_DETAILED_LOGGING === 'true',

    useExpiredCacheFallback: process.env.CURRENCY_SERVICE_USE_EXPIRED_CACHE_FALLBACK !== undefined
      ? process.env.CURRENCY_SERVICE_USE_EXPIRED_CACHE_FALLBACK !== 'false'
      : D.useExpiredCacheFallback,

    maxExpiredCacheAge: parseEnvInt('CURRENCY_SERVICE_MAX_EXPIRED_CACHE_AGE', D.maxExpiredCacheAge),

    // 本地数据源配置
    enableLocalDataPriority: process.env.CURRENCY_SERVICE_ENABLE_LOCAL_DATA_PRIORITY !== undefined
      ? process.env.CURRENCY_SERVICE_ENABLE_LOCAL_DATA_PRIORITY !== 'false'
      : D.enableLocalDataPriority,

    enableAutomaticFiatCalculation: process.env.CURRENCY_SERVICE_ENABLE_AUTOMATIC_FIAT_CALCULATION !== undefined
      ? process.env.CURRENCY_SERVICE_ENABLE_AUTOMATIC_FIAT_CALCULATION !== 'false'
      : D.enableAutomaticFiatCalculation,

    maxRecursionDepth: parseEnvInt('CURRENCY_SERVICE_MAX_RECURSION_DEPTH', D.maxRecursionDepth),

    // API 配置
    apiTimeout: parseEnvInt('CURRENCY_SERVICE_API_TIMEOUT', D.apiTimeout),
    maxRetryAttempts: parseEnvInt('CURRENCY_SERVICE_MAX_RETRY_ATTEMPTS', D.maxRetryAttempts),
    retryInitialDelay: parseEnvInt('CURRENCY_SERVICE_RETRY_INITIAL_DELAY', D.retryInitialDelay),
    retryMaxDelay: parseEnvInt('CURRENCY_SERVICE_RETRY_MAX_DELAY', D.retryMaxDelay),
    apiKey: process.env.COINGECKO_API_KEY || D.apiKey,

    // 速率限制保护
    enableRateLimitProtection: process.env.CURRENCY_SERVICE_ENABLE_RATE_LIMIT_PROTECTION !== undefined
      ? process.env.CURRENCY_SERVICE_ENABLE_RATE_LIMIT_PROTECTION !== 'false'
      : D.enableRateLimitProtection,

    minApiCallInterval: parseEnvInt('CURRENCY_SERVICE_MIN_API_CALL_INTERVAL', D.minApiCallInterval),

    supportedCryptoCurrencies: D.supportedCryptoCurrencies,
    supportedFiatCurrencies: D.supportedFiatCurrencies,
    bundleCacheTTLMs: parseEnvInt('CURRENCY_SERVICE_BUNDLE_CACHE_TTL_MS', D.bundleCacheTTLMs),
    cleanupInitialDelayMs: parseEnvInt('CURRENCY_SERVICE_CLEANUP_INITIAL_DELAY_MS', D.cleanupInitialDelayMs),
  }

  return config
}

/**
 * Validate currency service configuration
 * 验证货币服务配置
 *
 * @param config - Configuration to validate
 * @returns true if valid, throws error if invalid
 */
export function validateCurrencyServiceConfig(config: CurrencyServiceConfig): boolean {
  if (config.cacheTTL <= 0) {
    throw new Error('CURRENCY_SERVICE_CACHE_TTL must be greater than 0')
  }

  if (config.apiTimeout <= 0) {
    throw new Error('CURRENCY_SERVICE_API_TIMEOUT must be greater than 0')
  }

  if (config.maxRetryAttempts < 0) {
    throw new Error('CURRENCY_SERVICE_MAX_RETRY_ATTEMPTS must be non-negative')
  }

  if (config.retryInitialDelay < 0) {
    throw new Error('CURRENCY_SERVICE_RETRY_INITIAL_DELAY must be non-negative')
  }

  if (config.retryMaxDelay < config.retryInitialDelay) {
    throw new Error('CURRENCY_SERVICE_RETRY_MAX_DELAY must be greater than or equal to CURRENCY_SERVICE_RETRY_INITIAL_DELAY')
  }

  if (config.minApiCallInterval < 0) {
    throw new Error('CURRENCY_SERVICE_MIN_API_CALL_INTERVAL must be non-negative')
  }

  if (config.maxRecursionDepth < 1 || config.maxRecursionDepth > 5) {
    throw new Error('CURRENCY_SERVICE_MAX_RECURSION_DEPTH must be between 1 and 5')
  }

  if (config.maxExpiredCacheAge <= 0) {
    throw new Error('CURRENCY_SERVICE_MAX_EXPIRED_CACHE_AGE must be greater than 0')
  }

  if (config.bundleCacheTTLMs <= 0) {
    throw new Error('CURRENCY_SERVICE_BUNDLE_CACHE_TTL_MS must be greater than 0')
  }

  if (config.cleanupInitialDelayMs < 0) {
    throw new Error('CURRENCY_SERVICE_CLEANUP_INITIAL_DELAY_MS must be non-negative')
  }

  return true
}
