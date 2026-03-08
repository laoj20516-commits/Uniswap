/**
 * Get Rewards Service Configuration
 *
 * Configuration for get rewards service including caching, validation,
 * data source options, and API query settings.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'

/**
 * Get Rewards Configuration
 */
export interface GetRewardsConfig {
  /** Enable caching of rewards data */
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
  /** Timeout for API requests (milliseconds) */
  apiTimeout: number
  /** Maximum retry attempts for API requests */
  maxRetries: number
  /** Retry delay in milliseconds */
  retryDelay: number
  /** External API URL */
  apiUrl: string
  /** Enable external API */
  apiEnabled: boolean
}

/**
 * Default get rewards configuration
 */
export const DEFAULT_GET_REWARDS_CONFIG: GetRewardsConfig = {
  enableCache: true,
  cacheTTL: CACHE_TTL.GET_REWARDS,
  enableValidation: true,
  enableDetailedLogging: false,
  filterTestnets: true,
  useExternalAPI: true,
  fallbackToLocalData: true,
  apiTimeout: 10000, // 10 seconds
  maxRetries: 2,
  retryDelay: 1000, // 1 second
  apiUrl: 'https://api.uniswap.org/v2',
  apiEnabled: true,
}

/**
 * Load get rewards configuration from environment variables
 * Uses DEFAULT_GET_REWARDS_CONFIG as base and overrides with environment variables
 */
export function loadGetRewardsConfig(): GetRewardsConfig {
  return {
    enableCache: process.env.GET_REWARDS_ENABLE_CACHE !== undefined
      ? process.env.GET_REWARDS_ENABLE_CACHE !== 'false'
      : DEFAULT_GET_REWARDS_CONFIG.enableCache,
    cacheTTL: process.env.GET_REWARDS_CACHE_TTL
      ? parseInt(process.env.GET_REWARDS_CACHE_TTL, 10)
      : CACHE_TTL.GET_REWARDS,
    enableValidation: process.env.GET_REWARDS_ENABLE_VALIDATION !== undefined
      ? process.env.GET_REWARDS_ENABLE_VALIDATION !== 'false'
      : DEFAULT_GET_REWARDS_CONFIG.enableValidation,
    enableDetailedLogging: process.env.GET_REWARDS_ENABLE_DETAILED_LOGGING === 'true',
    filterTestnets: process.env.GET_REWARDS_FILTER_TESTNETS !== undefined
      ? process.env.GET_REWARDS_FILTER_TESTNETS !== 'false'
      : DEFAULT_GET_REWARDS_CONFIG.filterTestnets,
    useExternalAPI: process.env.GET_REWARDS_USE_EXTERNAL_API !== undefined
      ? process.env.GET_REWARDS_USE_EXTERNAL_API !== 'false'
      : DEFAULT_GET_REWARDS_CONFIG.useExternalAPI,
    fallbackToLocalData: process.env.GET_REWARDS_FALLBACK_TO_LOCAL_DATA !== undefined
      ? process.env.GET_REWARDS_FALLBACK_TO_LOCAL_DATA !== 'false'
      : DEFAULT_GET_REWARDS_CONFIG.fallbackToLocalData,
    apiTimeout: process.env.GET_REWARDS_API_TIMEOUT
      ? parseInt(process.env.GET_REWARDS_API_TIMEOUT, 10)
      : process.env.REWARDS_API_TIMEOUT
      ? parseInt(process.env.REWARDS_API_TIMEOUT, 10)
      : DEFAULT_GET_REWARDS_CONFIG.apiTimeout,
    maxRetries: process.env.GET_REWARDS_MAX_RETRIES
      ? parseInt(process.env.GET_REWARDS_MAX_RETRIES, 10)
      : DEFAULT_GET_REWARDS_CONFIG.maxRetries,
    retryDelay: process.env.GET_REWARDS_RETRY_DELAY
      ? parseInt(process.env.GET_REWARDS_RETRY_DELAY, 10)
      : DEFAULT_GET_REWARDS_CONFIG.retryDelay,
    apiUrl: process.env.GET_REWARDS_API_URL || process.env.REWARDS_API_URL || DEFAULT_GET_REWARDS_CONFIG.apiUrl,
    apiEnabled: process.env.GET_REWARDS_API_ENABLED !== undefined
      ? process.env.GET_REWARDS_API_ENABLED !== 'false'
      : process.env.REWARDS_API_ENABLED !== undefined
      ? process.env.REWARDS_API_ENABLED !== 'false'
      : DEFAULT_GET_REWARDS_CONFIG.apiEnabled,
  }
}

