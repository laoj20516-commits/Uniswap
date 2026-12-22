/**
 * Get Pair Service Configuration
 *
 * Configuration for get pair service including caching, validation,
 * data source options, and subgraph query settings.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { isLocalDataOnlyMode } from '../../config/localDataPreference.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * Get Pair Configuration
 */
export interface GetPairConfig {
  /** Enable caching of pair data */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Filter out testnet chains */
  filterTestnets: boolean
  /** Use subgraph as primary data source */
  useSubgraph: boolean
  /** Fallback to local data if subgraph fails */
  fallbackToLocalData: boolean
  /** Timeout for subgraph queries (milliseconds) */
  subgraphTimeout: number
  /** Maximum retry attempts for subgraph queries */
  maxRetries: number
  /** Retry delay in milliseconds */
  retryDelay: number
}

/**
 * Default get pair configuration
 */
export const DEFAULT_GET_PAIR_CONFIG: GetPairConfig = {
  enableCache: true,
  cacheTTL: CACHE_TTL.GET_PAIR,
  enableValidation: true,
  enableDetailedLogging: true,
  filterTestnets: true,
  useSubgraph: true,
  fallbackToLocalData: true,
  subgraphTimeout: 10000, // 10 seconds
  maxRetries: 3,
  retryDelay: 1000, // 1 second
}

/**
 * Load get pair configuration from environment variables
 * Uses DEFAULT_GET_PAIR_CONFIG as base and overrides with environment variables
 */
export function loadGetPairConfig(): GetPairConfig {
  return {
    enableCache: parseServiceEnvBool('GET_PAIR_ENABLE_CACHE', DEFAULT_GET_PAIR_CONFIG.enableCache),
    cacheTTL: process.env.GET_PAIR_CACHE_TTL
      ? parseInt(process.env.GET_PAIR_CACHE_TTL, 10)
      : CACHE_TTL.GET_PAIR,
    enableValidation: parseServiceEnvBool('GET_PAIR_ENABLE_VALIDATION', DEFAULT_GET_PAIR_CONFIG.enableValidation),
    enableDetailedLogging: parseServiceEnvBool(
      'GET_PAIR_ENABLE_DETAILED_LOGGING',
      DEFAULT_GET_PAIR_CONFIG.enableDetailedLogging
    ),
    filterTestnets: parseServiceEnvBool('GET_PAIR_FILTER_TESTNETS', DEFAULT_GET_PAIR_CONFIG.filterTestnets),
    useSubgraph: (() => {
      const raw = process.env.GET_PAIR_USE_SUBGRAPH
      if (raw !== undefined && raw !== '') {
        return parseServiceEnvBool('GET_PAIR_USE_SUBGRAPH', DEFAULT_GET_PAIR_CONFIG.useSubgraph)
      }
      if (isLocalDataOnlyMode()) {return false}
      return DEFAULT_GET_PAIR_CONFIG.useSubgraph
    })(),
    fallbackToLocalData: parseServiceEnvBool(
      'GET_PAIR_FALLBACK_TO_LOCAL_DATA',
      DEFAULT_GET_PAIR_CONFIG.fallbackToLocalData
    ),
    subgraphTimeout: process.env.GET_PAIR_SUBGRAPH_TIMEOUT
      ? parseInt(process.env.GET_PAIR_SUBGRAPH_TIMEOUT, 10)
      : DEFAULT_GET_PAIR_CONFIG.subgraphTimeout,
    maxRetries: process.env.GET_PAIR_MAX_RETRIES
      ? parseInt(process.env.GET_PAIR_MAX_RETRIES, 10)
      : DEFAULT_GET_PAIR_CONFIG.maxRetries,
    retryDelay: process.env.GET_PAIR_RETRY_DELAY
      ? parseInt(process.env.GET_PAIR_RETRY_DELAY, 10)
      : DEFAULT_GET_PAIR_CONFIG.retryDelay,
  }
}

