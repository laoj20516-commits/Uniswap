/**
 * Search Tokens Service Configuration
 *
 * Configuration for search tokens service including search options,
 * pagination, filtering, caching, and data source options.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'

/**
 * Search Tokens Configuration
 */
export interface SearchTokensConfig {
  /** Default page size for pagination */
  defaultPageSize: number
  /** Maximum page size for pagination */
  maxPageSize: number
  /** Default page number */
  defaultPage: number
  /** Enable caching of search results */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Filter out testnet chains */
  filterTestnets: boolean
  /** Minimum search query length to perform search */
  minSearchQueryLength: number
  /** Maximum search query length */
  maxSearchQueryLength: number
  /** Enable fuzzy matching for search */
  enableFuzzyMatching: boolean
  /** Sort results by relevance (TVL, volume, etc.) */
  sortByRelevance: boolean
  /** Maximum number of results to return per search */
  maxResults: number
}

/**
 * Default search tokens configuration
 */
export const DEFAULT_SEARCH_TOKENS_CONFIG: SearchTokensConfig = {
  defaultPageSize: 50,
  maxPageSize: 200,
  defaultPage: 1,
  enableCache: true,
  cacheTTL: CACHE_TTL.SEARCH_TOKENS,
  enableValidation: true,
  enableDetailedLogging: true,
  filterTestnets: true,
  minSearchQueryLength: 0, // Allow empty query to return all tokens
  maxSearchQueryLength: 100,
  enableFuzzyMatching: true,
  sortByRelevance: true,
  maxResults: 1000,
}

/**
 * Load search tokens configuration from environment variables
 * Uses DEFAULT_SEARCH_TOKENS_CONFIG as base and overrides with environment variables
 */
export function loadSearchTokensConfig(): SearchTokensConfig {
  return {
    defaultPageSize: process.env.SEARCH_TOKENS_DEFAULT_PAGE_SIZE
      ? parseInt(process.env.SEARCH_TOKENS_DEFAULT_PAGE_SIZE, 10)
      : DEFAULT_SEARCH_TOKENS_CONFIG.defaultPageSize,
    maxPageSize: process.env.SEARCH_TOKENS_MAX_PAGE_SIZE
      ? parseInt(process.env.SEARCH_TOKENS_MAX_PAGE_SIZE, 10)
      : DEFAULT_SEARCH_TOKENS_CONFIG.maxPageSize,
    defaultPage: process.env.SEARCH_TOKENS_DEFAULT_PAGE
      ? parseInt(process.env.SEARCH_TOKENS_DEFAULT_PAGE, 10)
      : DEFAULT_SEARCH_TOKENS_CONFIG.defaultPage,
    enableCache: process.env.SEARCH_TOKENS_ENABLE_CACHE !== undefined
      ? process.env.SEARCH_TOKENS_ENABLE_CACHE !== 'false'
      : DEFAULT_SEARCH_TOKENS_CONFIG.enableCache,
    cacheTTL: process.env.SEARCH_TOKENS_CACHE_TTL
      ? parseInt(process.env.SEARCH_TOKENS_CACHE_TTL, 10)
      : CACHE_TTL.SEARCH_TOKENS,
    enableValidation: process.env.SEARCH_TOKENS_ENABLE_VALIDATION !== undefined
      ? process.env.SEARCH_TOKENS_ENABLE_VALIDATION !== 'false'
      : DEFAULT_SEARCH_TOKENS_CONFIG.enableValidation,
    enableDetailedLogging: process.env.SEARCH_TOKENS_ENABLE_DETAILED_LOGGING === 'true',
    filterTestnets: process.env.SEARCH_TOKENS_FILTER_TESTNETS !== undefined
      ? process.env.SEARCH_TOKENS_FILTER_TESTNETS !== 'false'
      : DEFAULT_SEARCH_TOKENS_CONFIG.filterTestnets,
    minSearchQueryLength: process.env.SEARCH_TOKENS_MIN_QUERY_LENGTH
      ? parseInt(process.env.SEARCH_TOKENS_MIN_QUERY_LENGTH, 10)
      : DEFAULT_SEARCH_TOKENS_CONFIG.minSearchQueryLength,
    maxSearchQueryLength: process.env.SEARCH_TOKENS_MAX_QUERY_LENGTH
      ? parseInt(process.env.SEARCH_TOKENS_MAX_QUERY_LENGTH, 10)
      : DEFAULT_SEARCH_TOKENS_CONFIG.maxSearchQueryLength,
    enableFuzzyMatching: process.env.SEARCH_TOKENS_ENABLE_FUZZY_MATCHING === 'true',
    sortByRelevance: process.env.SEARCH_TOKENS_SORT_BY_RELEVANCE !== undefined
      ? process.env.SEARCH_TOKENS_SORT_BY_RELEVANCE !== 'false'
      : DEFAULT_SEARCH_TOKENS_CONFIG.sortByRelevance,
    maxResults: process.env.SEARCH_TOKENS_MAX_RESULTS
      ? parseInt(process.env.SEARCH_TOKENS_MAX_RESULTS, 10)
      : DEFAULT_SEARCH_TOKENS_CONFIG.maxResults,
  }
}

