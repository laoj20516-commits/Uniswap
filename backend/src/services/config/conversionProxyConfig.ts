/**
 * Conversion Proxy Service Configuration
 *
 * Configuration for conversion proxy service: external URL proxying (Twitter, Reddit, Google Ads)
 * and internal currency conversion (requestType === 'currency_conversion' / 'convert').
 *
 * 货币换算数据来源（本配置不包含）：
 * - 内部换算由 convertDataApiService.convertUsingDerivedETHAndBundle（行情层）提供
 * - 其内部使用 currencyService 的 getBundle、getPriceInUsdFromChainAndAddress、getFiatUsdPerUnit
 * - 详见 conversionProxyService.handleCurrencyConversion 与 currencyServiceConfig
 *
 * 缓存策略：与 graphql/utils/CacheTTL 统一，默认 TTL 来自 CACHE_TTL.CONVERSION_PROXY，env 可覆盖。
 * 预热：货币换算依赖的汇率与 currencyService.getExchangeRate 共用缓存，由 cacheWarmup.warmupExchangeRateCache 预热（与 getExchangeRate 实现一致）。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * Conversion Proxy Configuration
 */
export interface ConversionProxyConfig {
  /** Enable caching of proxy responses (external URL only; currency conversion is not cached here) */
  enableCache: boolean
  /** Cache TTL in milliseconds (used when enableCache is true)；默认与 CACHE_TTL.CONVERSION_PROXY 一致 */
  cacheTTL: number
  /** Enable validation of request data (body, fromAmount/toCurrency for currency conversion) */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Timeout for proxy requests (milliseconds) */
  requestTimeout: number
  /** Maximum retry attempts for proxy requests */
  maxRetries: number
  /** Retry delay in milliseconds */
  retryDelay: number
  /** Maximum request body size (bytes); also applies to currency conversion JSON body */
  maxBodySize: number
  /** Allowed request methods */
  allowedMethods: string[]
  /** Allowed target URL patterns (regex) */
  allowedUrlPatterns: string[]
  /** Blocked target URL patterns (regex) */
  blockedUrlPatterns: string[]
  /** Enable CORS headers in response */
  enableCors: boolean
  /** Maximum number of headers */
  maxHeaders: number
}

/**
 * Default conversion proxy configuration
 * 缓存 TTL 与 CacheTTL.CONVERSION_PROXY 统一（毫秒）
 */
export const DEFAULT_CONVERSION_PROXY_CONFIG: ConversionProxyConfig = {
  enableCache: true, // Proxy requests should not be cached by default
  cacheTTL: CACHE_TTL.CONVERSION_PROXY, // 与统一缓存策略一致，enableCache 为 true 时生效
  enableValidation: true,
  enableDetailedLogging: true,
  requestTimeout: 30000, // 30 seconds
  maxRetries: 2,
  retryDelay: 1000, // 1 second
  maxBodySize: 1024 * 1024, // 1 MB
  allowedMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedUrlPatterns: [
    // Twitter conversion API
    '^https://ads-api\\.x\\.com/.*',
    // Reddit conversion API
    '^https://ads-api\\.reddit\\.com/.*',
    // Google conversion API
    '^https://googleads\\.googleapis\\.com/.*',
  ],
  blockedUrlPatterns: [
    // Block localhost and private IPs
    '^https?://localhost.*',
    '^https?://127\\.0\\.0\\.1.*',
    '^https?://192\\.168\\..*',
    '^https?://10\\..*',
    '^https?://172\\.(1[6-9]|2[0-9]|3[0-1])\\..*',
  ],
  enableCors: true,
  maxHeaders: 50,
}

/**
 * Parse positive integer from env; returns undefined if missing/invalid so caller can keep default.
 */
function parseIntEnv(value: string | undefined, radix = 10): number | undefined {
  if (value === undefined || value === '') {return undefined}
  const n = parseInt(value, radix)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

/**
 * Load conversion proxy configuration from environment variables
 * Uses DEFAULT_CONVERSION_PROXY_CONFIG as base and overrides with environment variables
 */
export function loadConversionProxyConfig(): ConversionProxyConfig {
  const config = { ...DEFAULT_CONVERSION_PROXY_CONFIG }

  config.enableCache = parseServiceEnvBool('CONVERSION_PROXY_ENABLE_CACHE', DEFAULT_CONVERSION_PROXY_CONFIG.enableCache)

  const cacheTTL = parseIntEnv(process.env.CONVERSION_PROXY_CACHE_TTL)
  if (cacheTTL !== undefined) {config.cacheTTL = cacheTTL}

  config.enableValidation = parseServiceEnvBool(
    'CONVERSION_PROXY_ENABLE_VALIDATION',
    DEFAULT_CONVERSION_PROXY_CONFIG.enableValidation
  )
  config.enableDetailedLogging = parseServiceEnvBool(
    'CONVERSION_PROXY_ENABLE_DETAILED_LOGGING',
    DEFAULT_CONVERSION_PROXY_CONFIG.enableDetailedLogging
  )

  const requestTimeout = parseIntEnv(process.env.CONVERSION_PROXY_REQUEST_TIMEOUT)
  if (requestTimeout !== undefined) {config.requestTimeout = requestTimeout}

  const maxRetries = parseIntEnv(process.env.CONVERSION_PROXY_MAX_RETRIES)
  if (maxRetries !== undefined) {config.maxRetries = maxRetries}

  const retryDelay = parseIntEnv(process.env.CONVERSION_PROXY_RETRY_DELAY)
  if (retryDelay !== undefined) {config.retryDelay = retryDelay}

  const maxBodySize = parseIntEnv(process.env.CONVERSION_PROXY_MAX_BODY_SIZE)
  if (maxBodySize !== undefined) {config.maxBodySize = maxBodySize}

  if (process.env.CONVERSION_PROXY_ALLOWED_METHODS) {
    config.allowedMethods = process.env.CONVERSION_PROXY_ALLOWED_METHODS.split(',').map((m) => m.trim().toUpperCase())
  }

  if (process.env.CONVERSION_PROXY_ALLOWED_URL_PATTERNS) {
    config.allowedUrlPatterns = process.env.CONVERSION_PROXY_ALLOWED_URL_PATTERNS.split(',').map((p) => p.trim())
  }

  if (process.env.CONVERSION_PROXY_BLOCKED_URL_PATTERNS) {
    config.blockedUrlPatterns = process.env.CONVERSION_PROXY_BLOCKED_URL_PATTERNS.split(',').map((p) => p.trim())
  }

  config.enableCors = parseServiceEnvBool('CONVERSION_PROXY_ENABLE_CORS', DEFAULT_CONVERSION_PROXY_CONFIG.enableCors)

  const maxHeaders = parseIntEnv(process.env.CONVERSION_PROXY_MAX_HEADERS)
  if (maxHeaders !== undefined) {config.maxHeaders = maxHeaders}

  return config
}

