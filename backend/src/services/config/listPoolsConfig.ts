/**
 * List Pools Service Configuration
 *
 * Configuration for list pools service including pagination,
 * filtering, caching, and data source options.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { isLocalDataOnlyMode } from '../../config/localDataPreference.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * List Pools Configuration
 */
export interface ListPoolsConfig {
  /** Default page size for pagination */
  defaultPageSize: number
  /** Maximum page size for pagination */
  maxPageSize: number
  /** Enable caching of pools */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Filter out testnet chains */
  filterTestnets: boolean
  /** Use subgraph as fallback when local data returns empty (default false = local only) */
  useSubgraph: boolean
  /** Fallback to local data if subgraph fails (when useSubgraph is true) */
  fallbackToLocalData: boolean
  /** Timeout for subgraph queries (milliseconds) */
  subgraphTimeout: number
  /** Maximum retry attempts for subgraph queries */
  maxRetries: number
  /** Retry delay in milliseconds */
  retryDelay: number
  /** Maximum number of pools to fetch per chain */
  maxPoolsPerChain: number
  /** Exclude pools whose token symbol/name is placeholder unknown text */
  excludeUnknownTokenPools: boolean
  /** Minimum TVL (USD) required for a pool to be returned (0 disables) */
  minTvlUsd: number
  /** Maximum TVL (USD) allowed for a pool to be returned (0 disables) */
  maxTvlUsd: number
}

/**
 * Default list pools configuration
 */
export const DEFAULT_LIST_POOLS_CONFIG: ListPoolsConfig = {
  defaultPageSize: 50,
  maxPageSize: 200,
  enableCache: true,
  cacheTTL: CACHE_TTL.LIST_POOLS,
  enableValidation: true,
  enableDetailedLogging: true,
  filterTestnets: true,
  useSubgraph: true,
  fallbackToLocalData: true,
  subgraphTimeout: 10000, // 10 seconds
  maxRetries: 3,
  retryDelay: 1000, // 1 second
  maxPoolsPerChain: 1000,
  excludeUnknownTokenPools: true,
  minTvlUsd: 1,
  maxTvlUsd: 10_000_000_000_000,
}

/**
 * Load list pools configuration from environment variables
 * Uses DEFAULT_LIST_POOLS_CONFIG as base and overrides with environment variables
 */
export function loadListPoolsConfig(): ListPoolsConfig {
  return {
    defaultPageSize: process.env.LIST_POOLS_DEFAULT_PAGE_SIZE
      ? parseInt(process.env.LIST_POOLS_DEFAULT_PAGE_SIZE, 10)
      : DEFAULT_LIST_POOLS_CONFIG.defaultPageSize,
    maxPageSize: process.env.LIST_POOLS_MAX_PAGE_SIZE
      ? parseInt(process.env.LIST_POOLS_MAX_PAGE_SIZE, 10)
      : DEFAULT_LIST_POOLS_CONFIG.maxPageSize,
    enableCache: process.env.LIST_POOLS_ENABLE_CACHE !== undefined
      ? process.env.LIST_POOLS_ENABLE_CACHE !== 'true'
      : DEFAULT_LIST_POOLS_CONFIG.enableCache,
    cacheTTL: process.env.LIST_POOLS_CACHE_TTL
      ? parseInt(process.env.LIST_POOLS_CACHE_TTL, 10)
      : CACHE_TTL.LIST_POOLS,
    enableValidation: parseServiceEnvBool('LIST_POOLS_ENABLE_VALIDATION', DEFAULT_LIST_POOLS_CONFIG.enableValidation),
    enableDetailedLogging: parseServiceEnvBool(
      'LIST_POOLS_ENABLE_DETAILED_LOGGING',
      DEFAULT_LIST_POOLS_CONFIG.enableDetailedLogging
    ),
    filterTestnets: parseServiceEnvBool('LIST_POOLS_FILTER_TESTNETS', DEFAULT_LIST_POOLS_CONFIG.filterTestnets),
    useSubgraph: (() => {
      const raw = process.env.LIST_POOLS_USE_SUBGRAPH
      if (raw !== undefined && raw !== '') {
        return parseServiceEnvBool('LIST_POOLS_USE_SUBGRAPH', DEFAULT_LIST_POOLS_CONFIG.useSubgraph)
      }
      if (isLocalDataOnlyMode()) {return false}
      return DEFAULT_LIST_POOLS_CONFIG.useSubgraph
    })(),
    fallbackToLocalData: parseServiceEnvBool(
      'LIST_POOLS_FALLBACK_TO_LOCAL_DATA',
      DEFAULT_LIST_POOLS_CONFIG.fallbackToLocalData
    ),
    subgraphTimeout: process.env.LIST_POOLS_SUBGRAPH_TIMEOUT
      ? parseInt(process.env.LIST_POOLS_SUBGRAPH_TIMEOUT, 10)
      : DEFAULT_LIST_POOLS_CONFIG.subgraphTimeout,
    maxRetries: process.env.LIST_POOLS_MAX_RETRIES
      ? parseInt(process.env.LIST_POOLS_MAX_RETRIES, 10)
      : DEFAULT_LIST_POOLS_CONFIG.maxRetries,
    retryDelay: process.env.LIST_POOLS_RETRY_DELAY
      ? parseInt(process.env.LIST_POOLS_RETRY_DELAY, 10)
      : DEFAULT_LIST_POOLS_CONFIG.retryDelay,
    maxPoolsPerChain: process.env.LIST_POOLS_MAX_POOLS_PER_CHAIN
      ? parseInt(process.env.LIST_POOLS_MAX_POOLS_PER_CHAIN, 10)
      : DEFAULT_LIST_POOLS_CONFIG.maxPoolsPerChain,
    excludeUnknownTokenPools: parseServiceEnvBool(
      'LIST_POOLS_EXCLUDE_UNKNOWN_TOKEN_POOLS',
      DEFAULT_LIST_POOLS_CONFIG.excludeUnknownTokenPools
    ),
    minTvlUsd: process.env.LIST_POOLS_MIN_TVL_USD
      ? parseFloat(process.env.LIST_POOLS_MIN_TVL_USD)
      : DEFAULT_LIST_POOLS_CONFIG.minTvlUsd,
    maxTvlUsd: process.env.LIST_POOLS_MAX_TVL_USD
      ? parseFloat(process.env.LIST_POOLS_MAX_TVL_USD)
      : DEFAULT_LIST_POOLS_CONFIG.maxTvlUsd,
  }
}

