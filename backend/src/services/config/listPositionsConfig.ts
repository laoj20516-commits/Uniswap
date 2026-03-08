/**
 * List Positions Service Configuration
 *
 * Configuration for list positions service including pagination,
 * filtering, caching, and data source options.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'

/**
 * List Positions Configuration
 */
export interface ListPositionsConfig {
  /** Default page size for pagination */
  defaultPageSize: number
  /** Maximum page size for pagination */
  maxPageSize: number
  /** Enable caching of positions */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Filter out testnet chains */
  filterTestnets: boolean
  /** Include hidden positions by default */
  includeHiddenByDefault: boolean
  /** Use subgraph as fallback when local data returns empty (default false = local first) */
  useSubgraph: boolean
  /** Fallback to local data if subgraph fails (when useSubgraph is true) */
  fallbackToLocalData: boolean
  /** Timeout for subgraph queries (milliseconds) */
  subgraphTimeout: number
  /** Maximum number of positions to fetch per chain */
  maxPositionsPerChain: number
}

/**
 * Default list positions configuration
 */
export const DEFAULT_LIST_POSITIONS_CONFIG: ListPositionsConfig = {
  defaultPageSize: 50,
  maxPageSize: 200,
  enableCache: true,
  cacheTTL: CACHE_TTL.LIST_POSITIONS,
  enableValidation: true,
  enableDetailedLogging: false,
  filterTestnets: true,
  includeHiddenByDefault: false,
  useSubgraph: false,
  fallbackToLocalData: true,
  subgraphTimeout: 10000, // 10 seconds
  maxPositionsPerChain: 1000,
}

/**
 * Load list positions configuration from environment variables
 */
export function loadListPositionsConfig(): ListPositionsConfig {
  return {
    defaultPageSize: parseInt(process.env.LIST_POSITIONS_DEFAULT_PAGE_SIZE || '50', 10),
    maxPageSize: parseInt(process.env.LIST_POSITIONS_MAX_PAGE_SIZE || '200', 10),
    enableCache: process.env.LIST_POSITIONS_ENABLE_CACHE !== 'false',
    cacheTTL: process.env.LIST_POSITIONS_CACHE_TTL ? parseInt(process.env.LIST_POSITIONS_CACHE_TTL, 10) : CACHE_TTL.LIST_POSITIONS,
    enableValidation: process.env.LIST_POSITIONS_ENABLE_VALIDATION !== 'false',
    enableDetailedLogging: process.env.LIST_POSITIONS_ENABLE_DETAILED_LOGGING === 'true',
    filterTestnets: process.env.LIST_POSITIONS_FILTER_TESTNETS !== 'false',
    includeHiddenByDefault: process.env.LIST_POSITIONS_INCLUDE_HIDDEN_BY_DEFAULT === 'true',
    useSubgraph: process.env.LIST_POSITIONS_USE_SUBGRAPH === 'true',
    fallbackToLocalData: process.env.LIST_POSITIONS_FALLBACK_TO_LOCAL_DATA !== 'false',
    subgraphTimeout: parseInt(process.env.LIST_POSITIONS_SUBGRAPH_TIMEOUT || '10000', 10),
    maxPositionsPerChain: parseInt(process.env.LIST_POSITIONS_MAX_POSITIONS_PER_CHAIN || '1000', 10),
  }
}

