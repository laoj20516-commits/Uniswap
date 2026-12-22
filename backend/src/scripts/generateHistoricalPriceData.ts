/**
 * Generate historical price data for historicalPrice.json.
 *
 * **Production-aligned (default tier C):** when TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true,
 * fetches via official interface GraphQL TokenPrice — same path as runtime
 * `upstreamTokenPriceGateway` / apps/web TDP charts.
 *
 * **Legacy fallback:** when upstream is disabled (tier A/B), uses CoinGecko market_chart
 * (NOT production-aligned; charts may differ from app.uniswap.org).
 *
 * Usage:
 *   yarn generate:historical-price-data
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { config as envConfig } from '../config/env.js'
import { getChainId } from '../graphql/client.js'
import { Chain } from '../types/chain.js'
import { HistoryDuration } from '../types/graphql.js'
import type { LocalTokenDataSource, HistoricalPriceDataPointStructure } from '../types/dataSource.types.js'
import { getLogger } from '../utils/logger.js'
import { getLocalTokens } from '../graphql/services/localDataService.js'
import { fetchPriceHistoryFromCoinGecko } from '../graphql/services/tokenMarketService.js'
import { isNativeTokenAddress, getNativeAddress } from '../graphql/utils/validation.js'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { getBackendWebDir, getBackendScriptsDir } from '../utils/runtimePaths.js'
import {
  assertUpstreamBackfillEnv,
  defaultUpstreamBackfillDurations,
  fetchUpstreamHistoricalPointsForToken,
  saveHistoricalPriceFile,
  upstreamDurationsForMaxDays,
} from './historicalPriceUpstreamBackfillCore.js'
import { getTokenChartWarmupTargets } from '../graphql/services/tokenChartWarmupCatalog.js'

// Try to import cli-progress, fallback to simple logging if not available
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress not installed, will use simple logging
}

/**
 * Track unique errors to avoid logging duplicates
 * Key: error message pattern, Value: count
 */
const errorCounts = new Map<string, number>()
let firstErrorLogged = false
const chainIdMismatchWarned = new Set<string>()

function getCanonicalChainId(chain: Chain): number {
  return getChainId(chain)
}

function warnChainIdMismatchOnce(chain: Chain, rawChainId: number | string | undefined, tokenAddress: string): void {
  if (rawChainId == null) {return}
  const canonicalChainId = getCanonicalChainId(chain)
  const rawChainIdNumber = Number(rawChainId)
  if (!Number.isFinite(rawChainIdNumber) || rawChainIdNumber !== canonicalChainId) {
    const key = `${chain}:${tokenAddress.toLowerCase()}:${String(rawChainId)}->${canonicalChainId}`
    if (chainIdMismatchWarned.has(key)) {return}
    chainIdMismatchWarned.add(key)
    getLogger().warn(
      `Token chainId mismatch detected for ${chain}:${tokenAddress.substring(0, 8)}... (raw=${String(
        rawChainId
      )}, canonical=${canonicalChainId}). Using canonical chainId.`
    )
  }
}

// File paths
const WEB_DATA_DIR = getBackendWebDir()
const HISTORICAL_PRICE_PATH = path.join(WEB_DATA_DIR, 'historicalPrice.json')
const CONFIG_PATH = path.join(getBackendScriptsDir(), 'generateHistoricalPriceData.config.json')

// Constants
const SECONDS_PER_DAY = 86400
const DAYS_PER_WEEK = 7
const STALE_DATA_THRESHOLD_DAYS = DAYS_PER_WEEK // Data is considered stale after 1 week

/**
 * Configuration interface for the historical price data generation script
 */
interface Config {
  batchSize: number
  delayBetweenBatches: number
  maxDays: number
  incrementalUpdate: boolean
  minDataPointsRequired: number
  progressBar: boolean
  chains?: Record<string, boolean | { enabled: boolean; priority?: number }>
}

const DEFAULT_CONFIG: Config = {
  batchSize: 10,
  delayBetweenBatches: 2000,
  maxDays: 365,
  incrementalUpdate: true,
  minDataPointsRequired: 3,
  progressBar: true,
}

/**
 * Historical price data format
 * { "chainId": { "tokenAddress": [HistoricalPriceDataPointStructure] } }
 */

/**
 * Load configuration from file or use defaults
 */
function loadConfig(): Config {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const configContent = fs.readFileSync(CONFIG_PATH, 'utf-8')
      const fileConfig = JSON.parse(configContent) as Partial<Config>

      // Validate and merge with defaults
      const mergedConfig: Config = { ...DEFAULT_CONFIG, ...fileConfig }

      // Validate numeric fields
      if (mergedConfig.batchSize <= 0) {
        getLogger().warn(`Invalid batchSize in config: ${mergedConfig.batchSize}, using default: ${DEFAULT_CONFIG.batchSize}`)
        mergedConfig.batchSize = DEFAULT_CONFIG.batchSize
      }
      if (mergedConfig.delayBetweenBatches < 0) {
        getLogger().warn(`Invalid delayBetweenBatches in config: ${mergedConfig.delayBetweenBatches}, using default: ${DEFAULT_CONFIG.delayBetweenBatches}`)
        mergedConfig.delayBetweenBatches = DEFAULT_CONFIG.delayBetweenBatches
      }
      if (mergedConfig.maxDays <= 0 || mergedConfig.maxDays > 365) {
        getLogger().warn(`Invalid maxDays in config: ${mergedConfig.maxDays}, using default: ${DEFAULT_CONFIG.maxDays}`)
        mergedConfig.maxDays = DEFAULT_CONFIG.maxDays
      }
      if (mergedConfig.minDataPointsRequired < 0) {
        getLogger().warn(`Invalid minDataPointsRequired in config: ${mergedConfig.minDataPointsRequired}, using default: ${DEFAULT_CONFIG.minDataPointsRequired}`)
        mergedConfig.minDataPointsRequired = DEFAULT_CONFIG.minDataPointsRequired
      }

      return mergedConfig
    }
  } catch (error) {
    getLogger().warn(`Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}, using defaults`)
  }

  return DEFAULT_CONFIG
}

/**
 * Load existing historical price data
 */
function loadExistingData(): Record<string, Record<string, HistoricalPriceDataPointStructure[]>> {
  try {
    if (fs.existsSync(HISTORICAL_PRICE_PATH)) {
      const dataContent = fs.readFileSync(HISTORICAL_PRICE_PATH, 'utf-8')
      return JSON.parse(dataContent) as Record<string, Record<string, HistoricalPriceDataPointStructure[]>>
    }
  } catch (error) {
    getLogger().warn(`Failed to load existing data from ${HISTORICAL_PRICE_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return {}
}

/**
 * Check if token needs update (incremental mode)
 */
function needsUpdate(
  existingData: Record<string, Record<string, HistoricalPriceDataPointStructure[]>>,
  chainId: number | string,
  tokenAddress: string,
  minDataPoints: number,
  chain?: Chain
): boolean {
  const chainIdStr = String(chainId)

  // For native tokens, use frontend format address (DEFAULT_NATIVE_ADDRESS) as key, not wrapped address
  // This ensures consistency with how data is stored
  const isNative = chain ? isNativeTokenAddress(tokenAddress, chain) : false
  const storageAddress = isNative && chain ? getNativeAddress(chain).toLowerCase() : tokenAddress.toLowerCase()

  // Check if token exists in existing data
  if (!existingData[chainIdStr] || !existingData[chainIdStr][storageAddress]) {
    return true // Token not in existing data, needs update
  }

  const existingPoints = existingData[chainIdStr][storageAddress]
  if (existingPoints.length < minDataPoints) {
    return true // Not enough data points, needs update
  }

  // Check if data is recent (within threshold days)
  const now = getCurrentUnixTimestamp()
  const thresholdTimestamp = now - (STALE_DATA_THRESHOLD_DAYS * SECONDS_PER_DAY)
  const latestTimestamp = existingPoints.length > 0
    ? Math.max(...existingPoints.map(p => p.timestamp))
    : 0

  if (latestTimestamp < thresholdTimestamp) {
    return true // Data is stale, needs update
  }

  return false // Data is recent and sufficient
}

/**
 * Merge existing data with new data, removing duplicates
 */
function mergeData(
  existing: HistoricalPriceDataPointStructure[],
  newData: HistoricalPriceDataPointStructure[]
): HistoricalPriceDataPointStructure[] {
  // Create a map of existing data by timestamp
  const existingMap = new Map<number, HistoricalPriceDataPointStructure>()
  for (const point of existing) {
    existingMap.set(point.timestamp, point)
  }

  // Add new data points (overwrite if timestamp exists)
  for (const point of newData) {
    existingMap.set(point.timestamp, point)
  }

  // Convert back to array and sort by timestamp
  return Array.from(existingMap.values()).sort((a, b) => a.timestamp - b.timestamp)
}

/**
 * Calculate statistics
 */
interface Statistics {
  totalTokens: number
  tokensWithData: number
  tokensWithoutData: number
  totalDataPoints: number
  errors: number
  notFound: number
  subgraphErrors: number
  chains: Record<string, { tokens: number; dataPoints: number }>
}

function calculateStatistics(
  historicalPriceData: Record<string, Record<string, HistoricalPriceDataPointStructure[]>>,
  processedCount: number,
  updatedCount: number,
  skippedCount: number,
  errorCount: number,
  notFoundCount: number,
  subgraphErrorCount: number
): Statistics {
  let totalDataPoints = 0
  const chains: Record<string, { tokens: number; dataPoints: number }> = {}

  for (const [chainId, chainData] of Object.entries(historicalPriceData)) {
    let chainDataPoints = 0
    let chainTokens = 0

    for (const data of Object.values(chainData)) {
      if (data && data.length > 0) {
        chainDataPoints += data.length
        chainTokens++
      }
    }

    totalDataPoints += chainDataPoints
    if (chainTokens > 0) {
      chains[chainId] = { tokens: chainTokens, dataPoints: chainDataPoints }
    }
  }

  return {
    totalTokens: processedCount,
    tokensWithData: updatedCount,
    tokensWithoutData: skippedCount + notFoundCount,
    totalDataPoints,
    errors: errorCount,
    notFound: notFoundCount,
    subgraphErrors: subgraphErrorCount,
    chains,
  }
}

/**
 * Log statistics
 */
function logStatistics(stats: Statistics): void {
  getLogger().info('\n=== Statistics ===')
  getLogger().info(`Total tokens processed: ${stats.totalTokens}`)
  getLogger().info(`Tokens with data: ${stats.tokensWithData}`)
  getLogger().info(`Tokens without data: ${stats.tokensWithoutData}`)
  getLogger().info(`Total data points: ${stats.totalDataPoints}`)
  if (stats.errors > 0) {
    getLogger().info(`Errors: ${stats.errors}`)
  }
  if (stats.notFound > 0) {
    getLogger().info(`Not found in subgraph: ${stats.notFound}`)
  }
  if (stats.subgraphErrors > 0) {
    getLogger().info(`Subgraph errors: ${stats.subgraphErrors}`)
  }
  getLogger().info('\nBy chain:')
  for (const [chainId, chainStats] of Object.entries(stats.chains)) {
    getLogger().info(`  Chain ${chainId}: ${chainStats.tokens} tokens, ${chainStats.dataPoints} data points`)
  }
  getLogger().info('==================\n')
}

/**
 * Main function to generate historical price data
 */
const UPSTREAM_CHECKPOINT_EVERY = 50

async function generateHistoricalPriceData(): Promise<void> {
  const scriptConfig = loadConfig()
  const warmupOnly = process.argv.includes('--warmup-only')
  const useUpstream =
    envConfig.tokenMarketUpstream.fallbackEnabled &&
    Boolean(envConfig.tokenMarketUpstream.graphqlUrl?.trim())

  if (useUpstream) {
    process.env.TOKEN_MARKET_UPSTREAM_MAX_CONCURRENT = '1'
    assertUpstreamBackfillEnv()
    getLogger().info(
      'Upstream mode: official interface GraphQL TokenPrice (production-aligned with app.uniswap.org)',
    )
  } else {
    getLogger().warn(
      'Legacy mode: CoinGecko market_chart — NOT production-aligned. ' +
        'Set TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true (tier C / .env.defaults) for official charts.',
    )
  }

  const effectiveBatchSize = useUpstream ? 1 : scriptConfig.batchSize
  const effectiveDelayBetweenBatches = useUpstream
    ? Math.max(scriptConfig.delayBetweenBatches, 2000)
    : scriptConfig.delayBetweenBatches
  // TDP-aligned DAY/WEEK/MONTH; add YEAR only when maxDays requests full-year coverage.
  const upstreamDurations = useUpstream
    ? scriptConfig.maxDays >= 365
      ? [...defaultUpstreamBackfillDurations(), HistoryDuration.Year]
      : upstreamDurationsForMaxDays(scriptConfig.maxDays)
    : []

  getLogger().info('Starting historical price data generation...')
  getLogger().info(
    `Configuration: batchSize=${effectiveBatchSize}, delay=${effectiveDelayBetweenBatches}ms, incremental=${scriptConfig.incrementalUpdate}, upstream=${useUpstream}, warmupOnly=${warmupOnly}, durations=${upstreamDurations.join(',')}`,
  )

  if (useUpstream && !scriptConfig.incrementalUpdate) {
    getLogger().warn(
      'incrementalUpdate=false will refetch every token (~hours + gateway 429 risk). ' +
        'Prefer incrementalUpdate=true, --warmup-only, or yarn backfill:historical-price-upstream for TDP tokens.',
    )
  }

  // Load existing data if incremental update is enabled
  const existingData = scriptConfig.incrementalUpdate ? loadExistingData() : {}
  const historicalPriceData: Record<string, Record<string, HistoricalPriceDataPointStructure[]>> = scriptConfig.incrementalUpdate ? { ...existingData } : {}

  // Load local tokens
  const tokens = getLocalTokens()
  if (tokens.length === 0) {
    getLogger().error('No tokens found in localTokens.json')
    process.exit(1)
  }

  // Filter tokens based on scriptConfig.chains
  let filteredTokens = tokens.filter((token: LocalTokenDataSource) => {
    if (!token.chain || !token.address) {
      return false
    }

    if (scriptConfig.chains) {
      const chain = token.chain as Chain
      const chainId = getCanonicalChainId(chain)
      const chainIdStr = String(chainId)
      const chainName = chain

      const chainConfig = scriptConfig.chains[chainIdStr] || scriptConfig.chains[chainName]
      if (chainConfig === false) {
        return false
      }
      if (typeof chainConfig === 'object' && chainConfig.enabled === false) {
        return false
      }
    }

    return true
  })

  if (warmupOnly && useUpstream) {
    const warmupAddresses = new Set<string>()
    const chainsInFilter = new Set(
      filteredTokens.map((t) => t.chain as Chain).filter(Boolean),
    )
    for (const chain of chainsInFilter) {
      for (const target of getTokenChartWarmupTargets(chain, 40)) {
        warmupAddresses.add(`${chain}:${target.address.toLowerCase()}`)
      }
    }
    const before = filteredTokens.length
    const warmupFiltered = filteredTokens.filter((token) => {
      const chain = token.chain as Chain
      const address = token.address?.toLowerCase()
      return chain && address && warmupAddresses.has(`${chain}:${address}`)
    })
    getLogger().info(
      `warmup-only: ${warmupFiltered.length} chart targets (from ${before} filtered tokens)`,
    )
    if (warmupFiltered.length === 0) {
      getLogger().error('No warmup targets matched local tokens — check chain filters in config.')
      process.exit(1)
    }
    filteredTokens = warmupFiltered
  }

  // Filter tokens that need update (incremental mode)
  let tokensNeedingUpdate = scriptConfig.incrementalUpdate
    ? filteredTokens.filter((token: LocalTokenDataSource) => {
        const chain = token.chain as Chain
        const address = token.address
        const chainId = getCanonicalChainId(chain)

        if (!chain || !address || !chainId) {
          return false
        }

        return needsUpdate(existingData, chainId, address, scriptConfig.minDataPointsRequired, chain)
      })
    : filteredTokens

  // Sort tokens by priority if chains config is provided
  if (scriptConfig.chains && tokensNeedingUpdate.length > 0) {
    tokensNeedingUpdate = tokensNeedingUpdate.sort((a: LocalTokenDataSource, b: LocalTokenDataSource) => {
      const chainA = a.chain as Chain
      const chainB = b.chain as Chain
      const chainIdA = String(getCanonicalChainId(chainA))
      const chainIdB = String(getCanonicalChainId(chainB))
      const chainNameA = chainA
      const chainNameB = chainB

      const configA = scriptConfig.chains![chainIdA] || scriptConfig.chains![chainNameA]
      const configB = scriptConfig.chains![chainIdB] || scriptConfig.chains![chainNameB]

      const priorityA = typeof configA === 'object' && configA.priority !== undefined ? configA.priority : 999
      const priorityB = typeof configB === 'object' && configB.priority !== undefined ? configB.priority : 999

      return priorityA - priorityB
    })
  }

  getLogger().info(
    `Found ${tokens.length} total tokens, ${filteredTokens.length} after filtering, ${tokensNeedingUpdate.length} need update`
  )

  if (tokensNeedingUpdate.length === 0) {
    getLogger().info('No tokens need updating. Exiting.')
    return
  }

  // Initialize progress bar
  type ProgressBar = {
    start: (total: number, startValue: number, payload: { token: string }) => void
    update: (value: number, payload: { token: string }) => void
    stop: () => void
  }
  let progressBar: ProgressBar | null = null
  if (scriptConfig.progressBar && cliProgress) {
    progressBar = new cliProgress.SingleBar({
      format: 'Progress |{bar}| {percentage}% | {value}/{total} tokens | ETA: {eta}s | {token}',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    }) as ProgressBar
    progressBar.start(tokensNeedingUpdate.length, 0, { token: 'Starting...' })
  }

  let processedCount = 0
  let updatedCount = 0
  let skippedCount = 0
  let errorCount = 0
  let notFoundCount = 0
  const subgraphErrorCount = 0
  let firstErrorSample: { chain: string; address: string; error: any; errorType: string } | null = null

  // Process tokens in batches
  for (let i = 0; i < tokensNeedingUpdate.length; i += effectiveBatchSize) {
    const batch = tokensNeedingUpdate.slice(i, i + effectiveBatchSize)
    const batchNumber = Math.floor(i / effectiveBatchSize) + 1
    const totalBatches = Math.ceil(tokensNeedingUpdate.length / effectiveBatchSize)

    if (!scriptConfig.progressBar || !progressBar) {
      getLogger().info(`Processing batch ${batchNumber}/${totalBatches} (${batch.length} tokens)`)
    }

    const batchPromises = batch.map(async (token: LocalTokenDataSource): Promise<{ historicalData: HistoricalPriceDataPointStructure[]; fetchError: { type: 'NETWORK_ERROR' | 'UNKNOWN' | 'NOT_FOUND'; message: string } | null } | undefined> => {
      try {
        const chain = token.chain as Chain
        const address = token.address
        const chainId = getCanonicalChainId(chain)

        if (!chain || !address || !chainId) {
          return { historicalData: [], fetchError: { type: 'NOT_FOUND', message: 'Token not found' } }
        }
        warnChainIdMismatchOnce(chain, token.chainId, address)

        // Fetch historical price data
        let historicalData: HistoricalPriceDataPointStructure[] = []
        let fetchError: { type: 'NETWORK_ERROR' | 'UNKNOWN' | 'NOT_FOUND'; message: string } | null = null

        try {
          if (useUpstream) {
            const result = await fetchUpstreamHistoricalPointsForToken(chain, address, upstreamDurations, {
              delayBetweenDurationsMs: 2000,
              delayAfterRequestMs: 1000,
              durationRetryDelayMs: 10_000,
            })
            if (result.length === 0) {
              fetchError = {
                type: 'NOT_FOUND',
                message: 'No upstream TokenPrice history available',
              }
            } else {
              historicalData = result
            }
          } else {
            const result = await fetchPriceHistoryFromCoinGecko(chain, address, HistoryDuration.Year)
            if (result === null || result.length === 0) {
              fetchError = {
                type: 'NOT_FOUND',
                message: 'No price history data available',
              }
            } else {
              historicalData = result
            }
          }
        } catch (error) {
          fetchError = {
            type: 'NETWORK_ERROR',
            message: error instanceof Error ? error.message : String(error),
          }
        }

        // Store first error sample for debugging (skip expected NOT_FOUND on long-tail tokens)
        if (fetchError !== null && fetchError.type !== 'NOT_FOUND' && !firstErrorSample) {
          firstErrorSample = {
            chain,
            address,
            error: fetchError,
            errorType: fetchError.type,
          }
          if (!firstErrorLogged) {
            console.error('\n=== FIRST ERROR SAMPLE (for debugging) ===')
            console.error(`Chain: ${chain} (chainId: ${chainId})`)
            console.error(`Address: ${address}`)
            console.error(`Error Type: ${fetchError.type}`)
            console.error(`Error Message: ${fetchError.message || 'N/A'}`)
            console.error(`Full Error:`, JSON.stringify(fetchError, null, 2))
            console.error('==========================================\n')
            firstErrorLogged = true
          } else {
            const errorKey = `${fetchError.type}:${fetchError.message?.substring(0, 100) || 'N/A'}`
            errorCounts.set(errorKey, (errorCounts.get(errorKey) || 0) + 1)
          }
        }

        // Track different types of failures
        if (fetchError) {
          if (fetchError.type === 'NOT_FOUND') {
            notFoundCount++
          } else if (fetchError.type === 'NETWORK_ERROR') {
            errorCount++
          } else {
            errorCount++
          }
        }

        if (historicalData.length > 0) {
          // Initialize chain data if not exists
          const chainIdStr = String(chainId)
          if (!historicalPriceData[chainIdStr]) {
            historicalPriceData[chainIdStr] = {}
          }

          // Store or merge historical data
          // For native tokens, use frontend format address (DEFAULT_NATIVE_ADDRESS) as key, not wrapped address
          // This ensures consistency with how the frontend expects native token data
          const isNative = isNativeTokenAddress(address, chain)
          const storageAddress = isNative ? getNativeAddress(chain).toLowerCase() : address.toLowerCase()
          if (scriptConfig.incrementalUpdate && existingData[chainIdStr]?.[storageAddress]) {
            // Merge with existing data
            historicalPriceData[chainIdStr][storageAddress] = mergeData(
              existingData[chainIdStr][storageAddress],
              historicalData
            )
          } else {
            // Store new data
            historicalPriceData[chainIdStr][storageAddress] = historicalData
          }

          updatedCount++
          getLogger().debug(`Successfully fetched ${historicalData.length} price data points for ${chain} (chainId: ${chainId}):${address.substring(0, 8)}...`)
        } else {
          skippedCount++
          getLogger().debug(`No historical price data available for ${chain} (chainId: ${chainId}):${address.substring(0, 8)}...`)
        }

        processedCount++

        // Update progress bar
        if (scriptConfig.progressBar && progressBar) {
          progressBar.update(processedCount, { token: `${chain}:${address.substring(0, 8)}...` })
        }

        return {
          historicalData,
          fetchError,
        }
      } catch (error) {
        errorCount++
        getLogger().warn(`Error processing token ${token.address}: ${error instanceof Error ? error.message : String(error)}`)

        processedCount++
        if (scriptConfig.progressBar && progressBar) {
          progressBar.update(processedCount, { token: `Error: ${token.address?.substring(0, 8)}...` })
        }

        return {
          historicalData: [],
          fetchError: {
            type: 'NETWORK_ERROR' as const,
            message: error instanceof Error ? error.message : String(error),
          },
        }
      }
    })

    await Promise.all(batchPromises)

    if (useUpstream && updatedCount > 0 && processedCount % UPSTREAM_CHECKPOINT_EVERY === 0) {
      try {
        saveHistoricalPriceFile(historicalPriceData, { backupSuffix: `checkpoint-${processedCount}` })
        getLogger().info(`Checkpoint saved after ${processedCount} tokens (${updatedCount} with data)`)
      } catch (checkpointError) {
        getLogger().warn(
          `Checkpoint save failed: ${checkpointError instanceof Error ? checkpointError.message : String(checkpointError)}`,
        )
      }
    }

    // Delay between batches to avoid rate limiting
    if (i + effectiveBatchSize < tokensNeedingUpdate.length) {
      await new Promise(resolve => setTimeout(resolve, effectiveDelayBetweenBatches))
    }
  }

  // Stop progress bar
  if (scriptConfig.progressBar && progressBar) {
    progressBar.stop()
  }

  // Save historical price data to file
  try {
    saveHistoricalPriceFile(historicalPriceData, { backupSuffix: useUpstream ? 'upstream' : 'legacy' })
    getLogger().info(`Successfully saved historical price data to ${HISTORICAL_PRICE_PATH}`)

    // Calculate statistics
    const stats = calculateStatistics(
      historicalPriceData,
      processedCount,
      updatedCount,
      skippedCount,
      errorCount,
      notFoundCount,
      subgraphErrorCount
    )

    // Log statistics
    logStatistics(stats)

    // Log error summary if there were errors
    if (errorCounts.size > 0) {
      getLogger().info('\n=== Error Summary ===')
      const sortedErrors = Array.from(errorCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10) // Top 10 most common errors
      for (const [errorKey, count] of sortedErrors) {
        getLogger().info(`  ${errorKey}: ${count} occurrences`)
      }
      getLogger().info('====================\n')
    }
  } catch (error) {
    getLogger().error(`Error saving historical price data: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  getLogger().info('Historical price data generation completed!')
}

// Run the script if executed directly
if (import.meta.url === pathToFileURL(process.argv[1]).href || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  generateHistoricalPriceData()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      getLogger().error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

