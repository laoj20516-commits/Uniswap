/**
 * Get Position Service Configuration
 *
 * Configuration for get position service including caching, validation,
 * data source options, and API query settings.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * Get Position Configuration
 */
export interface GetPositionConfig {
  /** Enable caching of position data */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Filter out testnet chains */
  filterTestnets: boolean
  /** Use external API as primary data source */
  useExternalAPI: boolean
  /** Fallback to local data if API fails */
  fallbackToLocalData: boolean
  /** Use subgraph as primary data source */
  useSubgraph: boolean
  /** Timeout for API requests (milliseconds) */
  apiTimeout: number
  /** Timeout for subgraph queries (milliseconds) */
  subgraphTimeout: number
  /** Maximum retry attempts for API requests */
  maxRetries: number
  /** Retry delay in milliseconds */
  retryDelay: number
  /** External API URL */
  apiUrl: string
  /** Enable external API */
  apiEnabled: boolean
  /**
   * When local pool/subgraph/API miss, synthesize a minimal V2 position for the canonical
   * Ethereum USDC–WETH pair (fixture/demo). Off by default; local `.env.defaults` sets true.
   */
  v2SyntheticDemo: boolean
}

/**
 * Default get position configuration
 */
export const DEFAULT_GET_POSITION_CONFIG: GetPositionConfig = {
  enableCache: true,
  cacheTTL: CACHE_TTL.GET_POSITION,
  enableValidation: true,
  enableDetailedLogging: true,
  filterTestnets: true,
  useExternalAPI: true,
  fallbackToLocalData: true,
  useSubgraph: true,
  apiTimeout: 10000, // 10 seconds
  subgraphTimeout: 15000, // 15 seconds
  maxRetries: 2,
  retryDelay: 1000, // 1 second
  apiUrl: 'https://api.uniswap.org/v2',
  apiEnabled: true,
  v2SyntheticDemo: false,
}

/**
 * Load get position configuration from environment variables
 * Uses DEFAULT_GET_POSITION_CONFIG as base and overrides with environment variables
 */
export function loadGetPositionConfig(): GetPositionConfig {
  return {
    enableCache: parseServiceEnvBool('GET_POSITION_ENABLE_CACHE', DEFAULT_GET_POSITION_CONFIG.enableCache),
    cacheTTL: process.env.GET_POSITION_CACHE_TTL
      ? parseInt(process.env.GET_POSITION_CACHE_TTL, 10)
      : CACHE_TTL.GET_POSITION,
    enableValidation: parseServiceEnvBool('GET_POSITION_ENABLE_VALIDATION', DEFAULT_GET_POSITION_CONFIG.enableValidation),
    enableDetailedLogging: parseServiceEnvBool(
      'GET_POSITION_ENABLE_DETAILED_LOGGING',
      DEFAULT_GET_POSITION_CONFIG.enableDetailedLogging
    ),
    filterTestnets: parseServiceEnvBool('GET_POSITION_FILTER_TESTNETS', DEFAULT_GET_POSITION_CONFIG.filterTestnets),
    useExternalAPI: parseServiceEnvBool('GET_POSITION_USE_EXTERNAL_API', DEFAULT_GET_POSITION_CONFIG.useExternalAPI),
    fallbackToLocalData: parseServiceEnvBool(
      'GET_POSITION_FALLBACK_TO_LOCAL_DATA',
      DEFAULT_GET_POSITION_CONFIG.fallbackToLocalData
    ),
    useSubgraph: parseServiceEnvBool('GET_POSITION_USE_SUBGRAPH', DEFAULT_GET_POSITION_CONFIG.useSubgraph),
    apiTimeout: process.env.GET_POSITION_API_TIMEOUT
      ? parseInt(process.env.GET_POSITION_API_TIMEOUT, 10)
      : DEFAULT_GET_POSITION_CONFIG.apiTimeout,
    subgraphTimeout: process.env.GET_POSITION_SUBGRAPH_TIMEOUT
      ? parseInt(process.env.GET_POSITION_SUBGRAPH_TIMEOUT, 10)
      : DEFAULT_GET_POSITION_CONFIG.subgraphTimeout,
    maxRetries: process.env.GET_POSITION_MAX_RETRIES
      ? parseInt(process.env.GET_POSITION_MAX_RETRIES, 10)
      : DEFAULT_GET_POSITION_CONFIG.maxRetries,
    retryDelay: process.env.GET_POSITION_RETRY_DELAY
      ? parseInt(process.env.GET_POSITION_RETRY_DELAY, 10)
      : DEFAULT_GET_POSITION_CONFIG.retryDelay,
    apiUrl: process.env.GET_POSITION_API_URL || DEFAULT_GET_POSITION_CONFIG.apiUrl,
    apiEnabled: parseServiceEnvBool('GET_POSITION_API_ENABLED', DEFAULT_GET_POSITION_CONFIG.apiEnabled),
    v2SyntheticDemo: parseServiceEnvBool(
      'GET_POSITION_V2_SYNTHETIC_DEMO',
      DEFAULT_GET_POSITION_CONFIG.v2SyntheticDemo
    ),
  }
}

