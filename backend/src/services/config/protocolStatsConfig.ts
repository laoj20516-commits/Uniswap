/**
 * Protocol Stats Service Configuration
 *
 * Configuration for protocol stats service including caching,
 * validation, and data source options.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { TIME_INTERVALS } from '../time-helpers/index.js'

/**
 * Protocol Stats Configuration
 */
export interface ProtocolStatsConfig {
  /** Enable caching of protocol stats */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable validation of response data */
  enableValidation: boolean
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Maximum safe TVL value (USD) - values exceeding this will be filtered */
  maxSafeTvlValue: number
  /** Maximum safe volume value (USD) - values exceeding this will be filtered */
  maxSafeVolumeValue: number
  /** Use historical data from historicalProtocolStats.json */
  useHistoricalData: boolean
  /** Historical data timestamp tolerance (seconds) - how close to target timestamp to accept */
  historicalDataTolerance: number
  /** Filter out testnet chains */
  filterTestnets: boolean
}

/**
 * Default protocol stats configuration
 */
export const DEFAULT_PROTOCOL_STATS_CONFIG: ProtocolStatsConfig = {
  enableCache: true,
  cacheTTL: CACHE_TTL.PROTOCOL_STATS,
  enableValidation: true,
  enableDetailedLogging: false,
  maxSafeTvlValue: 1e15, // 1 quadrillion USD
  maxSafeVolumeValue: 1e15, // 1 quadrillion USD
  useHistoricalData: true,
  historicalDataTolerance: 3 * (TIME_INTERVALS.DAY / 1000), // 3 days in seconds
  filterTestnets: true,
}

/**
 * Load protocol stats configuration from environment variables
 */
export function loadProtocolStatsConfig(): ProtocolStatsConfig {
  return {
    enableCache: process.env.PROTOCOL_STATS_ENABLE_CACHE !== 'false',
    cacheTTL: process.env.PROTOCOL_STATS_CACHE_TTL ? parseInt(process.env.PROTOCOL_STATS_CACHE_TTL, 10) : CACHE_TTL.PROTOCOL_STATS,
    enableValidation: process.env.PROTOCOL_STATS_ENABLE_VALIDATION !== 'false',
    enableDetailedLogging: process.env.PROTOCOL_STATS_ENABLE_DETAILED_LOGGING === 'true',
    maxSafeTvlValue: parseFloat(process.env.PROTOCOL_STATS_MAX_SAFE_TVL_VALUE || '1e15'),
    maxSafeVolumeValue: parseFloat(process.env.PROTOCOL_STATS_MAX_SAFE_VOLUME_VALUE || '1e15'),
    useHistoricalData: process.env.PROTOCOL_STATS_USE_HISTORICAL_DATA !== 'false',
    historicalDataTolerance: parseInt(
      process.env.PROTOCOL_STATS_HISTORICAL_DATA_TOLERANCE || String(3 * (TIME_INTERVALS.DAY / 1000)),
      10
    ),
    filterTestnets: process.env.PROTOCOL_STATS_FILTER_TESTNETS !== 'false',
  }
}

