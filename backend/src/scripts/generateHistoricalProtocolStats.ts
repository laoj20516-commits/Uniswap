/**
 * Script to generate historical protocol statistics from local pools data
 *
 * This script aggregates protocol-level historical TVL and volume data from localPools.json
 * based on pool update timestamps, and saves it to historicalProtocolStats.json.
 *
 * Features:
 * - Aggregates TVL and volume by protocol version (V2, V3, V4)
 * - Groups data by chain and date
 * - Creates time series data for protocol statistics
 * - Incremental updates based on pool update timestamps
 *
 * Usage:
 *   npm run generate-historical-protocol-stats
 *   or
 *   tsx server/src/scripts/generateHistoricalProtocolStats.ts
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { ApolloQueryResult } from '@apollo/client'
import { createChainApolloClient, getChainId } from '../graphql/client.js'
import { resolveGraphqlChainFromTokenFields } from '../graphql/utils/validation.js'
import {
  GET_V2_PROTOCOL_STATS_QUERY,
  GET_V3_PROTOCOL_STATS_QUERY,
  GET_V4_PROTOCOL_STATS_QUERY,
} from '../graphql/queries/protocolQueries.js'
import {
  DEFAULT_PROTOCOL_STATS_CONFIG as DEFAULT_PROTOCOL_STATS_CONFIG_SERVICE_FILE,
} from '../services/config/protocolStatsConfig.js'
import type { Chain } from '../types/chain.js'
import type { ProtocolVersion } from '../types/graphql.js'
import { getLogger } from '../utils/logger.js'
import type { LocalPoolDataSource, HistoricalProtocolStatsDataPointStructure, LocalTokenDataSource } from '../types/dataSource.types.js'
import { getLocalTokens } from '../graphql/services/localDataService.js'
import { normalizeTimestampToUnix, getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { getBackendWebDir, getBackendScriptsDir } from '../utils/runtimePaths.js'

// Try to import cli-progress, fallback to simple logging if not available
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress not installed, will use simple logging
}

// File paths
const WEB_DATA_DIR = getBackendWebDir()
const LOCAL_POOLS_PATH = path.join(WEB_DATA_DIR, 'localPools.json')
const HISTORICAL_PROTOCOL_STATS_PATH = path.join(WEB_DATA_DIR, 'historicalProtocolStats.json')
const CONFIG_PATH = path.join(getBackendScriptsDir(), 'generateHistoricalProtocolStats.config.json')

// Constants
const SECONDS_PER_DAY = 86400


/**
 * Configuration interface for the historical protocol stats generation script
 */
interface Config {
  incrementalUpdate: boolean
  useTokenDataAsFallback?: boolean // Use token data as fallback when pool data is insufficient
  fetchFromSubgraph?: boolean // Fetch historical data directly from subgraph
  batchSize?: number // Batch size for processing chains
  delayBetweenBatches?: number // Delay between batches (ms)
  maxDays?: number // Maximum days of historical data to fetch from subgraph
  chains?: Record<string, boolean | { enabled: boolean; priority?: number }>
  protocolVersions?: {
    V2?: boolean
    V3?: boolean
    V4?: boolean
  }
  minDataPointsPerChain?: number
  maxTVLValue?: number
  maxVolumeValue?: number
}

const DEFAULT_CONFIG: Config = {
  incrementalUpdate: true,
  useTokenDataAsFallback: false, // Disabled by default - pool data is more accurate
  fetchFromSubgraph: false, // Disabled by default - use local pool data aggregation
  batchSize: 3, // Process chains in batches
  delayBetweenBatches: 2000, // 2 seconds delay between batches
  maxDays: 365, // Maximum days of historical data
  protocolVersions: {
    V2: true,
    V3: true,
    V4: true,
  },
  minDataPointsPerChain: 1,
  maxTVLValue: DEFAULT_PROTOCOL_STATS_CONFIG_SERVICE_FILE.maxSafeTvlValue, // Match frontend expectations from protocolStatsService
  maxVolumeValue: DEFAULT_PROTOCOL_STATS_CONFIG_SERVICE_FILE.maxSafeVolumeValue, // Match frontend expectations from protocolStatsService
}

/**
 * Load configuration from file or use defaults
 */
function loadConfig(): Config {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const configContent = fs.readFileSync(CONFIG_PATH, 'utf-8')
      const fileConfig = JSON.parse(configContent) as Partial<Config>
      return { ...DEFAULT_CONFIG, ...fileConfig }
    }
  } catch (error) {
    getLogger().warn(`Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}, using defaults`)
  }
  return DEFAULT_CONFIG
}

/**
 * Local pool data format (matches localPools.json structure)
 */


/**
 * Load local pools data
 */
function loadLocalPools(): LocalPoolDataSource[] {
  try {
    if (fs.existsSync(LOCAL_POOLS_PATH)) {
      const dataContent = fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
      return JSON.parse(dataContent) as LocalPoolDataSource[]
    }
  } catch (error) {
    getLogger().error(`Failed to load local pools data from ${LOCAL_POOLS_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return []
}


/**
 * Load existing historical protocol stats data
 * Format: { [chainId: string]: HistoricalProtocolStatsDataPointStructure[] }
 */
function loadExistingData(): Record<string, HistoricalProtocolStatsDataPointStructure[]> {
  try {
    if (fs.existsSync(HISTORICAL_PROTOCOL_STATS_PATH)) {
      const dataContent = fs.readFileSync(HISTORICAL_PROTOCOL_STATS_PATH, 'utf-8')
      return JSON.parse(dataContent) as Record<string, HistoricalProtocolStatsDataPointStructure[]>
    }
  } catch (error) {
    getLogger().warn(`Failed to load existing data from ${HISTORICAL_PROTOCOL_STATS_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return {}
}

/**
 * Extract numeric value from pool data
 * This function matches the logic in protocolStatsService.ts for consistency
 */
function extractTVLValue(pool: LocalPoolDataSource, maxTVLValue: number): number {
  let tvlValue = 0
  if (typeof pool.totalValueLockedUSD === 'object' && pool.totalValueLockedUSD && typeof pool.totalValueLockedUSD.value === 'number') {
    tvlValue = isFinite(pool.totalValueLockedUSD.value) ? pool.totalValueLockedUSD.value : 0
  } else if (typeof pool.totalValueLockedUSD === 'string') {
    const parsed = parseFloat(pool.totalValueLockedUSD)
    tvlValue = isFinite(parsed) ? parsed : 0
  } else if (typeof pool.totalValueLockedUSD === 'number') {
    tvlValue = isFinite(pool.totalValueLockedUSD) ? pool.totalValueLockedUSD : 0
  } else if (typeof pool.totalLiquidity === 'string') {
    const parsed = parseFloat(pool.totalLiquidity)
    tvlValue = isFinite(parsed) ? parsed : 0
  }

  // Validate tvlValue is reasonable (not NaN, Infinity, or abnormally large)
  if (isNaN(tvlValue) || !isFinite(tvlValue) || tvlValue > maxTVLValue) {
    getLogger().debug('extractTVLValue: Skipping pool TVL due to invalid or excessively large value', {
      poolId: pool.id,
      version: pool.protocolVersion,
      tvlValue,
      maxTVLValue,
      originalValue: pool.totalValueLockedUSD,
    })
    return 0
  }

  return tvlValue
}

/**
 * Extract volume value from pool data
 * This function matches the logic in protocolStatsService.ts for consistency
 */
function extractVolumeValue(pool: LocalPoolDataSource, maxVolumeValue: number): number {
  let volumeValue = 0
  if (typeof pool.volumeUSD === 'object' && pool.volumeUSD && typeof pool.volumeUSD.value === 'number') {
    volumeValue = isFinite(pool.volumeUSD.value) ? pool.volumeUSD.value : 0
  } else if (typeof pool.volumeUSD === 'string') {
    const parsed = parseFloat(pool.volumeUSD)
    volumeValue = isFinite(parsed) ? parsed : 0
  } else if (typeof pool.volumeUSD === 'number') {
    volumeValue = isFinite(pool.volumeUSD) ? pool.volumeUSD : 0
  }

  // Validate volumeValue is reasonable
  if (isNaN(volumeValue) || !isFinite(volumeValue) || volumeValue > maxVolumeValue) {
    getLogger().debug('extractVolumeValue: Skipping pool volume due to invalid or excessively large value', {
      poolId: pool.id,
      version: pool.protocolVersion,
      volumeValue,
      maxVolumeValue,
      originalValue: pool.volumeUSD,
    })
    return 0
  }

  return volumeValue
}

/**
 * Get date key from timestamp (start of day in seconds)
 */
function getDateKey(timestamp: number): number {
  return Math.floor(timestamp / SECONDS_PER_DAY) * SECONDS_PER_DAY
}

/**
 * Fetch protocol stats from subgraph for a specific chain and version
 */
async function fetchProtocolStatsFromSubgraph(
  chain: Chain,
  version: 'V2' | 'V3' | 'V4',
  days: number,
  maxTVLValue: number,
  maxVolumeValue: number
): Promise<HistoricalProtocolStatsDataPointStructure[] | undefined> {
  try {
    const chainClient = createChainApolloClient(chain, version as ProtocolVersion)

    // Select the appropriate query based on protocol version
    const query =
      version === 'V2'
        ? GET_V2_PROTOCOL_STATS_QUERY
        : version === 'V3'
        ? GET_V3_PROTOCOL_STATS_QUERY
        : GET_V4_PROTOCOL_STATS_QUERY

      const result: ApolloQueryResult<any> = await chainClient.query<any>({
      query,
      variables: { days },
      fetchPolicy: 'network-only',
    })

    // Extract uniswapDayDatas array from result.data
    // The query returns { data: { uniswapDayDatas: [...] } }
    const dayDatas = result.data?.uniswapDayDatas || []

    // Validate that dayDatas is an array
    if (!Array.isArray(dayDatas)) {
      getLogger().warn(`Protocol stats query returned non-array data for ${chain} ${version}: ${typeof dayDatas}`, {
        chain,
        version,
        dataType: typeof dayDatas,
        dataKeys: result.data ? Object.keys(result.data) : [],
      })
      return undefined
    }

    if (dayDatas.length === 0) {
      getLogger().debug(`No protocol stats data from subgraph for ${chain} ${version}`)
      return undefined
    }

    // Convert to ProtocolStatsPoint format
    // Note: uniswapDayDatas are ordered desc, so we reverse to get chronological order
    const statsPoints: HistoricalProtocolStatsDataPointStructure[] = [...dayDatas]
      .reverse()
      .map((dayData: any) => {
        // Extract volume
        const volumeUSD =
          dayData.dailyVolumeUSD || dayData.volumeUSD || '0' // V2 uses dailyVolumeUSD, V3/V4 use volumeUSD
        const volumeValue = parseFloat(volumeUSD.toString())

        // Extract TVL
        const tvlUSD = dayData.tvlUSD || '0'
        const tvlValue = parseFloat(tvlUSD.toString())

        // Validate values
        const validVolume = !isNaN(volumeValue) && isFinite(volumeValue) && volumeValue >= 0 && volumeValue <= maxVolumeValue
        const validTVL = !isNaN(tvlValue) && isFinite(tvlValue) && tvlValue >= 0 && tvlValue <= maxTVLValue

        // Normalize dayData.date to Unix timestamp (seconds) using time-helpers utility
        // This function automatically detects and converts different timestamp formats:
        // - Microseconds (> 1e12): divides by 1,000,000
        // - Milliseconds (> 1e9): divides by 1,000
        // - Days since epoch (< 1e6): multiplies by SECONDS_PER_DAY
        // - Seconds: uses as is
        // GraphQL Int! type is a 32-bit signed integer, max value is 2,147,483,647
        const timestamp = normalizeTimestampToUnix(dayData.date, {
          secondsPerDay: SECONDS_PER_DAY,
        })

        // If timestamp normalization failed (null), skip this data point
        if (timestamp === null) {
          const dateValue = typeof dayData.date === 'number' ? dayData.date : parseInt(String(dayData.date), 10)
          getLogger().warn(`Failed to normalize timestamp from date ${dateValue} for protocol stats ${chain} ${version}, skipping this data point`)
          return null
        }

        // Return stats point with only the relevant protocol version
        const stats: HistoricalProtocolStatsDataPointStructure = {
          timestamp,
          tvl: { v2: 0, v3: 0, v4: 0 },
          volume: { v2: 0, v3: 0, v4: 0 },
          currency: 'USD',
        }

        if (version === 'V2') {
          stats.tvl.v2 = validTVL ? tvlValue : 0
          stats.volume.v2 = validVolume ? volumeValue : 0
        } else if (version === 'V3') {
          stats.tvl.v3 = validTVL ? tvlValue : 0
          stats.volume.v3 = validVolume ? volumeValue : 0
        } else if (version === 'V4') {
          stats.tvl.v4 = validTVL ? tvlValue : 0
          stats.volume.v4 = validVolume ? volumeValue : 0
        }

        return stats
      })
      .filter((point): point is HistoricalProtocolStatsDataPointStructure =>
        point !== null &&
        (point.tvl.v2 > 0 || point.tvl.v3 > 0 || point.tvl.v4 > 0 || point.volume.v2 > 0 || point.volume.v3 > 0 || point.volume.v4 > 0)
      ) // Filter out null entries and empty data points

    getLogger().debug(`Fetched ${statsPoints.length} protocol stats data points from subgraph for ${chain} ${version}`)
    return statsPoints.length > 0 ? statsPoints : undefined
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    const errorDetails = error instanceof Error && error.stack ? error.stack : String(error)

    // Log detailed error information for debugging
    getLogger().warn(`Failed to fetch protocol stats from subgraph for ${chain} ${version}: ${errorMessage}`, {
      chain,
      version,
      error: errorDetails,
    })

    // Return undefined to indicate failure (caller can handle fallback)
    return undefined
  }
}

/**
 * Merge protocol stats points from multiple versions by timestamp
 */
function mergeProtocolStatsByTimestamp(
  statsPointsByVersion: Map<'V2' | 'V3' | 'V4', HistoricalProtocolStatsDataPointStructure[]>
): HistoricalProtocolStatsDataPointStructure[] {
  // Create a map of stats by timestamp
  const statsByTimestamp = new Map<number, HistoricalProtocolStatsDataPointStructure>()

  // Merge stats from all versions
  for (const [, points] of statsPointsByVersion.entries()) {
    for (const point of points) {
      const existing = statsByTimestamp.get(point.timestamp)
      if (existing) {
        // Merge with existing stats
        existing.tvl.v2 += point.tvl.v2
        existing.tvl.v3 += point.tvl.v3
        existing.tvl.v4 += point.tvl.v4
        existing.volume.v2 += point.volume.v2
        existing.volume.v3 += point.volume.v3
        existing.volume.v4 += point.volume.v4
      } else {
        // Add new stats point
        statsByTimestamp.set(point.timestamp, {
          ...point,
        })
      }
    }
  }

  // Convert back to array and sort chronologically
  return Array.from(statsByTimestamp.values()).sort((a, b) => a.timestamp - b.timestamp)
}

/**
 * Aggregate protocol stats from pools by date
 */
function aggregateStatsByDate(
  pools: LocalPoolDataSource[],
  protocolVersions: { V2?: boolean; V3?: boolean; V4?: boolean },
  maxTVLValue: number,
  maxVolumeValue: number
): Map<number, HistoricalProtocolStatsDataPointStructure> {
  const statsByDate = new Map<number, HistoricalProtocolStatsDataPointStructure>()

  for (const pool of pools) {
    const version = pool.protocolVersion

    // Skip invalid or disabled protocol versions
    if (version === 'V2' && protocolVersions.V2 === false) {
      continue
    }
    if (version === 'V3' && protocolVersions.V3 === false) {
      continue
    }
    if (version === 'V4' && protocolVersions.V4 === false) {
      continue
    }
    if (version !== 'V2' && version !== 'V3' && version !== 'V4') {
      continue
    }

    // Use updatedAt as the timestamp for when this data point is valid
    // Normalize timestamp to ensure it's in seconds and valid
    const rawTimestamp = pool.updatedAt || pool.createdAt || getCurrentUnixTimestamp()
    const updateTimestamp = normalizeTimestampToUnix(rawTimestamp, {
      secondsPerDay: SECONDS_PER_DAY,
    }) || getCurrentUnixTimestamp() // Fallback to current timestamp if normalization fails

    const dateKey = getDateKey(updateTimestamp)

    // Initialize stats for this date if not exists
    if (!statsByDate.has(dateKey)) {
      statsByDate.set(dateKey, {
        timestamp: 0,
        tvl: { v2: 0, v3: 0, v4: 0 },
        volume: { v2: 0, v3: 0, v4: 0 },
        currency: 'USD',
      })
    }

    const stats = statsByDate.get(dateKey)!

    // Aggregate TVL and volume
    const tvlValue = extractTVLValue(pool, maxTVLValue)
    const volumeValue = extractVolumeValue(pool, maxVolumeValue)

    if (version === 'V2') {
      stats.tvl.v2 += tvlValue
      stats.volume.v2 += volumeValue
    } else if (version === 'V3') {
      stats.tvl.v3 += tvlValue
      stats.volume.v3 += volumeValue
    } else if (version === 'V4') {
      stats.tvl.v4 += tvlValue
      stats.volume.v4 += volumeValue
    }
  }

  // Validate and sanitize final aggregated stats for each date
  // Ensure all values are within safe bounds for frontend rendering
  for (const [_, stats] of statsByDate.entries()) {
    // Validate TVL values
    stats.tvl.v2 = isFinite(stats.tvl.v2) && stats.tvl.v2 <= maxTVLValue ? stats.tvl.v2 : 0
    stats.tvl.v3 = isFinite(stats.tvl.v3) && stats.tvl.v3 <= maxTVLValue ? stats.tvl.v3 : 0
    stats.tvl.v4 = isFinite(stats.tvl.v4) && stats.tvl.v4 <= maxTVLValue ? stats.tvl.v4 : 0

    // Validate volume values
    stats.volume.v2 = isFinite(stats.volume.v2) && stats.volume.v2 <= maxVolumeValue ? stats.volume.v2 : 0
    stats.volume.v3 = isFinite(stats.volume.v3) && stats.volume.v3 <= maxVolumeValue ? stats.volume.v3 : 0
    stats.volume.v4 = isFinite(stats.volume.v4) && stats.volume.v4 <= maxVolumeValue ? stats.volume.v4 : 0
  }

  return statsByDate
}

/**
 * Generate historical protocol stats data
 */
async function generateHistoricalProtocolStats(): Promise<void> {
  const config = loadConfig()
  getLogger().info('Starting historical protocol statistics generation...')
  getLogger().info(`Configuration: incrementalUpdate=${config.incrementalUpdate}, fetchFromSubgraph=${config.fetchFromSubgraph}, protocolVersions: V2=${config.protocolVersions?.V2 !== false}, V3=${config.protocolVersions?.V3 !== false}, V4=${config.protocolVersions?.V4 !== false}`)

  if (config.fetchFromSubgraph) {
    getLogger().info(`Data source: External subgraph (will fallback to local pool aggregation if subgraph fails)`)
  } else {
    getLogger().info(`Data source: Local pool aggregation`)
  }

  // Load local pools data
  const pools = loadLocalPools()
  if (pools.length === 0) {
    getLogger().error('No pools data found in localPools.json')
    throw new Error('No pools data found in localPools.json')
  }

  getLogger().info(`Loaded ${pools.length} pools from localPools.json`)

  // Load existing historical stats
  const existingData = config.incrementalUpdate ? loadExistingData() : {}

  if (config.incrementalUpdate) {
    const existingChains = Object.keys(existingData).length
    const existingTotalPoints = Object.values(existingData).reduce((sum: number, points) => sum + (Array.isArray(points) ? points.length : 0), 0)
    if (existingChains > 0) {
      getLogger().info(`Loaded existing data: ${existingChains} chains, ${existingTotalPoints} total data points`)
      getLogger().debug(`Existing chain IDs: ${Object.keys(existingData).join(', ')}`)
    } else {
      getLogger().info('No existing data found, will create new file')
    }
  }

  // Filter pools by chain configuration if provided
  let filteredPools = pools
  if (config.chains && Object.keys(config.chains).length > 0) {
    filteredPools = pools.filter((pool) => {
      const chainName = pool.chain
      const chainIdStr = String(pool.chainId)

      // Check chain configuration
      const chainConfig = config.chains![chainName] || config.chains![chainIdStr]
      if (chainConfig === false) {
        return false
      }
      if (typeof chainConfig === 'object' && chainConfig.enabled === false) {
        return false
      }
      return true
    })

    getLogger().info(`Filtered to ${filteredPools.length} pools after applying chain filters`)
  }

  // Group pools by chain
  const poolsByChain = new Map<number, LocalPoolDataSource[]>()
  for (const pool of filteredPools) {
    const chainId = pool.chainId
    if (!poolsByChain.has(chainId)) {
      poolsByChain.set(chainId, [])
    }
    poolsByChain.get(chainId)!.push(pool)
  }

  // Generate stats for each chain
  // If incremental update is enabled, start with existing data to preserve all chains
  const historicalStats: Record<string, HistoricalProtocolStatsDataPointStructure[]> = config.incrementalUpdate
    ? { ...existingData }
    : {}

  // Get enabled chains from config or use all chains from pools
  const enabledChains = new Set<number>()
  if (config.chains && Object.keys(config.chains).length > 0) {
    for (const pool of filteredPools) {
      const chainName = pool.chain
      const chainIdStr = String(pool.chainId)
      const chainConfig = config.chains[chainName] || config.chains[chainIdStr]
      if (chainConfig === false || (typeof chainConfig === 'object' && chainConfig.enabled === false)) {
        continue
      }
      enabledChains.add(pool.chainId)
    }
  } else {
    for (const pool of filteredPools) {
      enabledChains.add(pool.chainId)
    }
  }

  // Sort chains by priority if config is provided
  const sortedChainIds = Array.from(enabledChains).sort((a, b) => {
    if (!config.chains) {
      return 0
    }
    const configA = config.chains[a] || config.chains[String(a)]
    const configB = config.chains[b] || config.chains[String(b)]
    const priorityA = typeof configA === 'object' && configA.priority !== undefined ? configA.priority : 999
    const priorityB = typeof configB === 'object' && configB.priority !== undefined ? configB.priority : 999
    return priorityA - priorityB
  })

  // Process chains in batches
  const batchSize = config.batchSize || DEFAULT_CONFIG.batchSize!
  const delayBetweenBatches = config.delayBetweenBatches || DEFAULT_CONFIG.delayBetweenBatches!

  // Initialize progress bar if available
  let progressBar: any = null
  if (cliProgress) {
    progressBar = new cliProgress.SingleBar(
      {
        format: 'Progress |{bar}| {percentage}% | {value}/{total} chains | ETA: {eta}s | {chainName}',
        barCompleteChar: '\u2588',
        barIncompleteChar: '\u2591',
        hideCursor: true,
      },
      cliProgress.Presets.shades_classic
    )
    progressBar.start(sortedChainIds.length, 0, { chainName: 'Starting...' })
  }

  for (let i = 0; i < sortedChainIds.length; i += batchSize) {
    const batch = sortedChainIds.slice(i, i + batchSize)
    const batchNumber = Math.floor(i / batchSize) + 1
    const totalBatches = Math.ceil(sortedChainIds.length / batchSize)

    if (!progressBar) {
      getLogger().info(`Processing batch ${batchNumber}/${totalBatches} (${batch.length} chains)`)
    }

    const batchPromises = batch.map(async (chainId) => {
      try {
        // Find chain pools from chainId
        const chainPools = poolsByChain.get(chainId) || []
        const chainName = chainPools[0]?.chain
        if (!chainName) {
          return
        }

        if (!progressBar) {
          getLogger().info(`Processing chain ${chainId} (${chainName}) with ${chainPools.length} pools`)
        } else {
          const currentIndex = sortedChainIds.indexOf(chainId) + 1
          progressBar.update(currentIndex, { chainName: `${chainName} (${chainId})` })
        }

        let chainStats: HistoricalProtocolStatsDataPointStructure[] = []

        // If fetchFromSubgraph is enabled, query subgraph first
        if (config.fetchFromSubgraph) {
          getLogger().info(`Fetching protocol stats from subgraph for chain ${chainId} (${chainName})`)

          const statsByVersion = new Map<'V2' | 'V3' | 'V4', HistoricalProtocolStatsDataPointStructure[]>()
          const maxDays = config.maxDays || DEFAULT_CONFIG.maxDays!
          const maxTVLValue = config.maxTVLValue || DEFAULT_CONFIG.maxTVLValue!
          const maxVolumeValue = config.maxVolumeValue || DEFAULT_CONFIG.maxVolumeValue!

          // Fetch stats for each enabled protocol version
          const protocolVersions = config.protocolVersions || DEFAULT_CONFIG.protocolVersions!
          if (protocolVersions.V2 !== false) {
            const v2Stats = await fetchProtocolStatsFromSubgraph(
              chainName as Chain,
              'V2',
              maxDays,
              maxTVLValue,
              maxVolumeValue
            )
            if (v2Stats && v2Stats.length > 0) {
              statsByVersion.set('V2', v2Stats)
            }
          }

          if (protocolVersions.V3 !== false) {
            const v3Stats = await fetchProtocolStatsFromSubgraph(
              chainName as Chain,
              'V3',
              maxDays,
              maxTVLValue,
              maxVolumeValue
            )
            if (v3Stats && v3Stats.length > 0) {
              statsByVersion.set('V3', v3Stats)
            }
          }

          if (protocolVersions.V4 !== false) {
            const v4Stats = await fetchProtocolStatsFromSubgraph(
              chainName as Chain,
              'V4',
              maxDays,
              maxTVLValue,
              maxVolumeValue
            )
            if (v4Stats && v4Stats.length > 0) {
              statsByVersion.set('V4', v4Stats)
            }
          }

          // Merge stats from all versions
          if (statsByVersion.size > 0) {
            chainStats = mergeProtocolStatsByTimestamp(statsByVersion)
            getLogger().info(`Fetched ${chainStats.length} data points from subgraph for chain ${chainId}`)
          }
        }

        // If no subgraph data or fetchFromSubgraph is disabled, use pool aggregation
        if (chainStats.length === 0) {
          // Aggregate stats by date from pools
          const statsByDate = aggregateStatsByDate(
            chainPools,
            config.protocolVersions || DEFAULT_CONFIG.protocolVersions!,
            config.maxTVLValue || DEFAULT_CONFIG.maxTVLValue!,
            config.maxVolumeValue || DEFAULT_CONFIG.maxVolumeValue!
          )

      // If no stats from pools and useTokenDataAsFallback is enabled, try to use token data as fallback
      if (statsByDate.size === 0 && config.useTokenDataAsFallback) {
        getLogger().info(`No pool stats for chain ${chainId}, attempting to use token data as fallback`)
          try {
            // Use getLocalTokens() to get LocalTokenDataSource which has market data
            const localTokens = getLocalTokens()
            const chainTokens = localTokens.filter((t: LocalTokenDataSource) => {
              const tokenChainId =
                t.chainId ||
                (() => {
                  const resolved = resolveGraphqlChainFromTokenFields(t.chain, t.chainId)
                  return resolved ? getChainId(resolved) : null
                })()
              return tokenChainId === chainId
            })

            if (chainTokens.length > 0) {
              getLogger().info(`Found ${chainTokens.length} tokens for chain ${chainId}, aggregating token market data`)
              // Note: Token TVL is per-token, not per-protocol, so we can only estimate protocol stats
              // This is less accurate than pool data but better than nothing
              // Use normalized current timestamp
              const now = normalizeTimestampToUnix(getCurrentUnixTimestamp(), {
                secondsPerDay: SECONDS_PER_DAY,
              }) || getCurrentUnixTimestamp() // Fallback if normalization fails
              const dateKey = getDateKey(now)

              const estimatedTVL = { v2: 0, v3: 0, v4: 0 }
              const estimatedVolume = { v2: 0, v3: 0, v4: 0 }

              // Aggregate token market data
              // Note: This is an approximation - token TVL includes all protocols, not separated by version
              for (const token of chainTokens) {
                // Extract TVL from market.totalValueLocked
                const tvlAmount = token.market?.totalValueLocked
                const tvl = typeof tvlAmount === 'object' && tvlAmount?.value ? Number(tvlAmount.value) : 0

                // Extract volume from market.volume24H or market.volume
                const volumeAmount = token.market?.volume24H || token.market?.volume
                const volume = typeof volumeAmount === 'object' && volumeAmount?.value ? Number(volumeAmount.value) : 0

              // Since we can't determine protocol version from token data alone,
              // we distribute evenly or use a heuristic
              // For now, we'll estimate based on typical protocol distribution
              // V3 is usually the largest, followed by V2, then V4
              if (tvl > 0 && tvl < (config.maxTVLValue || DEFAULT_CONFIG.maxTVLValue!)) {
                estimatedTVL.v3 += tvl * 0.6 // Estimate 60% V3
                estimatedTVL.v2 += tvl * 0.3 // Estimate 30% V2
                estimatedTVL.v4 += tvl * 0.1 // Estimate 10% V4
              }

              if (volume > 0 && volume < (config.maxVolumeValue || DEFAULT_CONFIG.maxVolumeValue!)) {
                estimatedVolume.v3 += volume * 0.6
                estimatedVolume.v2 += volume * 0.3
                estimatedVolume.v4 += volume * 0.1
              }
            }

            if (estimatedTVL.v2 > 0 || estimatedTVL.v3 > 0 || estimatedTVL.v4 > 0) {
              statsByDate.set(dateKey, {
                timestamp: now,
                tvl: estimatedTVL,
                volume: estimatedVolume,
                currency: 'USD',
              })
              getLogger().info(`Generated fallback stats for chain ${chainId} from token data`)
            }
          }
          } catch (error) {
            getLogger().warn(`Failed to use token data fallback for chain ${chainId}: ${error instanceof Error ? error.message : String(error)}`)
          }
          }

          if (statsByDate.size === 0) {
            getLogger().warn(`No stats generated for chain ${chainId} - all pools may have invalid data or filtered out`)
            return
          }

          // Check minimum data points requirement
          if (statsByDate.size < (config.minDataPointsPerChain || DEFAULT_CONFIG.minDataPointsPerChain!)) {
            getLogger().warn(`Chain ${chainId} has only ${statsByDate.size} data points, which is below the minimum (${config.minDataPointsPerChain || DEFAULT_CONFIG.minDataPointsPerChain})`)
          }

          // Convert to array of ProtocolStatsPoint and validate aggregated values
          chainStats = Array.from(statsByDate.entries())
            .map(([timestamp, stats]) => {
              // Validate aggregated values - clamp to reasonable maximums
              const maxTVL = config.maxTVLValue || DEFAULT_CONFIG.maxTVLValue!
              const maxVolume = config.maxVolumeValue || DEFAULT_CONFIG.maxVolumeValue!

              const cleanStats = {
                tvl: {
                  v2: stats.tvl.v2 > maxTVL ? 0 : stats.tvl.v2,
                  v3: stats.tvl.v3 > maxTVL ? 0 : stats.tvl.v3,
                  v4: stats.tvl.v4 > maxTVL ? 0 : stats.tvl.v4,
                },
                volume: {
                  v2: stats.volume.v2 > maxVolume ? 0 : stats.volume.v2,
                  v3: stats.volume.v3 > maxVolume ? 0 : stats.volume.v3,
                  v4: stats.volume.v4 > maxVolume ? 0 : stats.volume.v4,
                },
              }

              // Log warning if aggregated values exceed thresholds (before cleaning)
              // This helps identify data quality issues
              const exceededTVL: string[] = []
              const exceededVolume: string[] = []

              if (stats.tvl.v2 > maxTVL) {exceededTVL.push(`V2: ${stats.tvl.v2.toExponential(2)}`)}
              if (stats.tvl.v3 > maxTVL) {exceededTVL.push(`V3: ${stats.tvl.v3.toExponential(2)}`)}
              if (stats.tvl.v4 > maxTVL) {exceededTVL.push(`V4: ${stats.tvl.v4.toExponential(2)}`)}

              if (stats.volume.v2 > maxVolume) {exceededVolume.push(`V2: ${stats.volume.v2.toExponential(2)}`)}
              if (stats.volume.v3 > maxVolume) {exceededVolume.push(`V3: ${stats.volume.v3.toExponential(2)}`)}
              if (stats.volume.v4 > maxVolume) {exceededVolume.push(`V4: ${stats.volume.v4.toExponential(2)}`)}

              if (exceededTVL.length > 0) {
                getLogger().warn(`Chain ${chainId} timestamp ${timestamp}: Aggregated TVL exceeds threshold (will be clamped to 0)`, {
                  exceeded: exceededTVL,
                  maxTVL,
                  note: 'These values will be set to 0 in the final output'
                })
              }

              if (exceededVolume.length > 0) {
                getLogger().warn(`Chain ${chainId} timestamp ${timestamp}: Aggregated volume exceeds threshold (will be clamped to 0)`, {
                  exceeded: exceededVolume,
                  maxVolume,
                  note: 'These values will be set to 0 in the final output'
                })
              }

              return {
                timestamp,
                tvl: cleanStats.tvl,
                volume: cleanStats.volume,
                currency: 'USD',
              }
            })
            .sort((a, b) => a.timestamp - b.timestamp)
        }

        // Merge with existing data if available and incremental update is enabled
        const chainIdStr = String(chainId)
        const existingChainData = config.incrementalUpdate ? (existingData[chainIdStr] || null) : null

        if (chainStats.length > 0) {
          if (config.incrementalUpdate && existingChainData && Array.isArray(existingChainData) && existingChainData.length > 0) {
            // Create a map of existing data by timestamp
            const existingMap = new Map<number, HistoricalProtocolStatsDataPointStructure>()
            existingChainData.forEach((point) => {
              existingMap.set(point.timestamp, point)
            })

            // Add or update with new data (newer data overrides same timestamp)
            let inserted = 0
            let updated = 0
            chainStats.forEach((point) => {
              if (existingMap.has(point.timestamp)) {
                updated++
              } else {
                inserted++
              }
              existingMap.set(point.timestamp, point)
            })

            // Convert back to array and sort
            historicalStats[chainIdStr] = Array.from(existingMap.values()).sort((a, b) => a.timestamp - b.timestamp)

            const finalCount = historicalStats[chainIdStr].length
            getLogger().info(
              `Generated protocol stats for chain ${chainId}: inserted=${inserted}, updated=${updated}, finalCount=${finalCount}`
            )
          } else {
            historicalStats[chainIdStr] = chainStats
            const inserted = chainStats.length
            const updated = 0
            const finalCount = chainStats.length
            getLogger().info(
              `Generated protocol stats for chain ${chainId}: inserted=${inserted}, updated=${updated}, finalCount=${finalCount}`
            )
          }
        } else if (config.incrementalUpdate && existingChainData && Array.isArray(existingChainData) && existingChainData.length > 0) {
          // Keep existing data even if no new stats were generated
          historicalStats[chainIdStr] = existingChainData
          getLogger().info(
            `Generated protocol stats for chain ${chainId}: inserted=0, updated=0, finalCount=${existingChainData.length} (no new data generated)`
          )
        }
      } catch (error) {
        getLogger().error(`Error processing chain ${chainId}: ${error instanceof Error ? error.message : String(error)}`)
      }
    })

    // Wait for all chains in batch to complete
    await Promise.all(batchPromises)

    // Add delay between batches to avoid overwhelming subgraphs
    if (i + batchSize < sortedChainIds.length) {
      if (!progressBar) {
        getLogger().debug(`Waiting ${delayBetweenBatches}ms before next batch...`)
      }
      await new Promise((resolve) => setTimeout(resolve, delayBetweenBatches))
    }
  }

  // Stop progress bar if it was initialized
  if (progressBar) {
    progressBar.stop()
    console.log('') // New line after progress bar
  }

  // Final validation and cleanup before saving
  // This ensures all data points are within safe bounds, even if they came from existing data
  const maxTVL = config.maxTVLValue || DEFAULT_CONFIG.maxTVLValue!
  const maxVolume = config.maxVolumeValue || DEFAULT_CONFIG.maxVolumeValue!
  let cleanedDataPoints = 0
  let removedDataPoints = 0

  for (const chainId in historicalStats) {
    const originalLength = historicalStats[chainId].length
    historicalStats[chainId] = historicalStats[chainId]
      .map((point: HistoricalProtocolStatsDataPointStructure) => {
        // Validate and clean excessive values
        const originalTvl = { ...point.tvl }
        const originalVolume = { ...point.volume }

        const cleanPoint: HistoricalProtocolStatsDataPointStructure = {
          ...point,
          tvl: {
            v2: point.tvl.v2 > maxTVL ? 0 : point.tvl.v2,
            v3: point.tvl.v3 > maxTVL ? 0 : point.tvl.v3,
            v4: point.tvl.v4 > maxTVL ? 0 : point.tvl.v4,
          },
          volume: {
            v2: point.volume.v2 > maxVolume ? 0 : point.volume.v2,
            v3: point.volume.v3 > maxVolume ? 0 : point.volume.v3,
            v4: point.volume.v4 > maxVolume ? 0 : point.volume.v4,
          },
        }

        // Check if any value was cleaned
        if (
          originalTvl.v2 > maxTVL || originalTvl.v3 > maxTVL || originalTvl.v4 > maxTVL ||
          originalVolume.v2 > maxVolume || originalVolume.v3 > maxVolume || originalVolume.v4 > maxVolume
        ) {
          cleanedDataPoints++
          getLogger().warn(`Chain ${chainId} timestamp ${point.timestamp}: Cleaned excessive values`, {
            original: {
              tvl: originalTvl,
              volume: originalVolume,
            },
            cleaned: {
              tvl: cleanPoint.tvl,
              volume: cleanPoint.volume,
            },
            maxTVL,
            maxVolume,
          })
        }

        return cleanPoint
      })
      .filter((point: HistoricalProtocolStatsDataPointStructure) => {
        // Filter out completely empty data points
        const hasTvl = point.tvl.v2 > 0 || point.tvl.v3 > 0 || point.tvl.v4 > 0
        const hasVolume = point.volume.v2 > 0 || point.volume.v3 > 0 || point.volume.v4 > 0

        if (!hasTvl && !hasVolume) {
          removedDataPoints++
          return false
        }
        return true
      })

    const newLength = historicalStats[chainId].length
    if (newLength !== originalLength) {
      getLogger().info(`Chain ${chainId}: Cleaned ${originalLength - newLength} invalid/empty data points`)
    }
  }

  if (cleanedDataPoints > 0) {
    getLogger().warn(`Total: Cleaned ${cleanedDataPoints} data points with excessive values`)
  }
  if (removedDataPoints > 0) {
    getLogger().info(`Total: Removed ${removedDataPoints} completely empty data points`)
  }

  // Save to file
  try {
    // Ensure the directory exists
    const dir = path.dirname(HISTORICAL_PROTOCOL_STATS_PATH)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
      getLogger().debug(`Created directory: ${dir}`)
    }

    fs.writeFileSync(HISTORICAL_PROTOCOL_STATS_PATH, JSON.stringify(historicalStats, null, 2), 'utf-8')
    getLogger().info(`Successfully saved historical protocol stats to ${HISTORICAL_PROTOCOL_STATS_PATH}`)

    // Log statistics
    let totalChains = 0
    let totalDataPoints = 0
    for (const chainId in historicalStats) {
      totalChains++
      totalDataPoints += historicalStats[chainId].length
      getLogger().info(`Chain ${chainId}: ${historicalStats[chainId].length} data points`)
    }

    getLogger().info(`Total: ${totalChains} chains, ${totalDataPoints} data points`)
  } catch (error) {
    getLogger().error(`Error saving historical protocol stats: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  getLogger().info('Historical protocol statistics generation completed!')
}

// Run the script if executed directly
if (import.meta.url === pathToFileURL(process.argv[1]).href || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  generateHistoricalProtocolStats()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      getLogger().error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

