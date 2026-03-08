/**
 * Explore Stats Service Configuration
 *
 * Configuration for explore stats service including limits,
 * sorting options, and caching strategies.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'

/**
 * Explore Stats Configuration
 *
 * Configuration options to match frontend requirements:
 * - PoolStats: All fields fully supported ✅
 * - TokenStats: Base fields supported ✅, priceHistory optional ⚠️
 */
export interface ExploreStatsConfig {
  /** Default limit for number of pools to return per version */
  defaultPoolLimit: number
  /** Maximum limit for number of pools to return per version */
  maxPoolLimit: number
  /** Default limit for number of tokens to return */
  defaultTokenLimit: number
  /** Maximum limit for number of tokens to return */
  maxTokenLimit: number
  /** Enable caching of explore stats */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Sort pools by TVL (true) or volume (false) */
  sortPoolsByTvl: boolean
  /** Sort tokens by volume (true) or market cap (false) */
  sortTokensByVolume: boolean
  /** Include token stats in response */
  includeTokenStats: boolean
  /** Include pool stats in response */
  includePoolStats: boolean
  /** Filter out testnet chains */
  filterTestnets: boolean
  /** Filter out spam tokens */
  filterSpamTokens: boolean
  /** Include price history data in token stats (frontend expects: priceHistoryHour/Day/Week/Month/Year) */
  includePriceHistory: boolean
  /** Fetch price history from GraphQL/subgraph if local data unavailable (may be slower) */
  fetchPriceHistoryFromGraphQL: boolean
  /** Include multi-period volume data (volume1Hour/Week/Month/Year) - currently returns 0 if not available */
  includeMultiPeriodVolume: boolean
  /** Include boosted APR (Reward APR) from rewards service - may be slower if enabled */
  includeBoostedApr: boolean
}

/**
 * Default explore stats configuration
 *
 * Matches frontend requirements:
 * - PoolStats: ✅ Fully supported (all fields)
 * - TokenStats: ✅ Base fields + priceHistory + multi-period volume; boosted APR per pool when enabled.
 */
export const DEFAULT_EXPLORE_STATS_CONFIG: ExploreStatsConfig = {
  defaultPoolLimit: 50,
  maxPoolLimit: 200,
  defaultTokenLimit: 100,
  maxTokenLimit: 500,
  enableCache: true,
  cacheTTL: CACHE_TTL.EXPLORE_STATS,
  enableValidation: true,
  enableDetailedLogging: false,
  sortPoolsByTvl: true,
  sortTokensByVolume: true,
  includeTokenStats: true,
  includePoolStats: true,
  filterTestnets: true,
  filterSpamTokens: true,
  includePriceHistory: true,
  fetchPriceHistoryFromGraphQL: true,
  includeMultiPeriodVolume: true,
  includeBoostedApr: true,
}

/**
 * Whether to include price history in token stats (frontend expects). Default true.
 */
export function isPriceHistoryEnabled(config: ExploreStatsConfig): boolean {
  return config.includePriceHistory
}

/**
 * Whether to fetch price history from external/GraphQL when local data is unavailable (may be slower).
 * Only effective when includePriceHistory is true; default true.
 */
export function isPriceHistoryGraphQLFallbackEnabled(config: ExploreStatsConfig): boolean {
  return config.includePriceHistory && config.fetchPriceHistoryFromGraphQL
}

/**
 * Whether to include multi-period volume fields (volume1Hour/Week/Month/Year).
 * When true, returns 0 for periods where data is unavailable; default true.
 */
export function isMultiPeriodVolumeIncluded(config: ExploreStatsConfig): boolean {
  return config.includeMultiPeriodVolume
}

/**
 * Whether to include boosted APR (reward APR) from rewards service per pool. Default true.
 * May be slower when enabled (requires fetching rewards for each pool).
 */
export function isBoostedAprIncluded(config: ExploreStatsConfig): boolean {
  return config.includeBoostedApr
}

/**
 * Normalize config so dependent options are consistent (e.g. fetchPriceHistoryFromGraphQL
 * has no effect when includePriceHistory is false).
 */
export function normalizeExploreStatsConfig(config: ExploreStatsConfig): ExploreStatsConfig {
  return {
    ...config,
    fetchPriceHistoryFromGraphQL: config.includePriceHistory ? config.fetchPriceHistoryFromGraphQL : false,
  }
}

/**
 * Load explore stats configuration from environment variables
 *
 * Environment variables match frontend requirements:
 * - All PoolStats fields: ✅ Fully configurable
 * - TokenStats base fields: ✅ Fully configurable
 * - TokenStats priceHistory: ⚠️ Optional (controlled by EXPLORE_STATS_INCLUDE_PRICE_HISTORY)
 */
export function loadExploreStatsConfig(): ExploreStatsConfig {
  const raw: ExploreStatsConfig = {
    defaultPoolLimit: parseInt(process.env.EXPLORE_STATS_DEFAULT_POOL_LIMIT || '50', 10),
    maxPoolLimit: parseInt(process.env.EXPLORE_STATS_MAX_POOL_LIMIT || '200', 10),
    defaultTokenLimit: parseInt(process.env.EXPLORE_STATS_DEFAULT_TOKEN_LIMIT || '100', 10),
    maxTokenLimit: parseInt(process.env.EXPLORE_STATS_MAX_TOKEN_LIMIT || '500', 10),
    enableCache: process.env.EXPLORE_STATS_ENABLE_CACHE !== 'false',
    cacheTTL: process.env.EXPLORE_STATS_CACHE_TTL ? parseInt(process.env.EXPLORE_STATS_CACHE_TTL, 10) : CACHE_TTL.EXPLORE_STATS,
    enableValidation: process.env.EXPLORE_STATS_ENABLE_VALIDATION !== 'false',
    enableDetailedLogging: process.env.EXPLORE_STATS_ENABLE_DETAILED_LOGGING === 'true',
    sortPoolsByTvl: process.env.EXPLORE_STATS_SORT_POOLS_BY_TVL !== 'false',
    sortTokensByVolume: process.env.EXPLORE_STATS_SORT_TOKENS_BY_VOLUME !== 'false',
    includeTokenStats: process.env.EXPLORE_STATS_INCLUDE_TOKEN_STATS !== 'false',
    includePoolStats: process.env.EXPLORE_STATS_INCLUDE_POOL_STATS !== 'false',
    filterTestnets: process.env.EXPLORE_STATS_FILTER_TESTNETS !== 'false',
    filterSpamTokens: process.env.EXPLORE_STATS_FILTER_SPAM_TOKENS !== 'false',
    includePriceHistory: process.env.EXPLORE_STATS_INCLUDE_PRICE_HISTORY !== 'false',
    fetchPriceHistoryFromGraphQL: process.env.EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL !== 'false',
    includeMultiPeriodVolume: process.env.EXPLORE_STATS_INCLUDE_MULTI_PERIOD_VOLUME !== 'false',
    includeBoostedApr: process.env.EXPLORE_STATS_INCLUDE_BOOSTED_APR !== 'false',
  }
  return normalizeExploreStatsConfig(raw)
}

