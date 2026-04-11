/**
 * Script to generate historical volume data from subgraph
 *
 * This script fetches historical volume data from subgraph for all tokens in localTokens.json
 * and saves it to historicalVolume.json for use as a fallback data source.
 *
 * Features:
 * - Progress bar display
 * - Incremental updates (only updates missing data)
 * - Configurable batch size, delays, and other settings
 *
 * Usage (from `backend/`):
 *   yarn generate:historical-volume-data
 *   or: yarn exec tsx src/scripts/generateHistoricalVolumeData.ts
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { ApolloClient, NormalizedCacheObject, ApolloQueryResult } from '@apollo/client'
import { createChainApolloClient } from '../graphql/client.js'
import { GET_TOKEN_DAY_DATA_QUERY, GET_TOKEN_DAY_DATA_SIMPLE_QUERY, GET_TOKEN_TVL_QUERY, GET_TOKEN_EXISTS_QUERY } from '../graphql/queries/tokenQueries.js'
import { GET_SUBGRAPH_META_QUERY } from '../graphql/queries/poolQueries.js'
import { getChainId } from '../graphql/client.js'
import type {
  TokenDayData,
  GetTokenDayDataQuery,
  GetTokenTVLQuery,
  ScriptStatistics,
  ChainStatistics,
} from '../graphql/types.js'
import type { Chain } from '../types/chain.js'
import { Currency } from '../types/graphql.js'
import type { LocalTokenDataSource, HistoricalVolumeDataPointStructure } from '../types/dataSource.types.js'
import { getLogger } from '../utils/logger.js'
import { getLocalTokens } from '../graphql/services/localDataService.js'
import { normalizeTimestampToUnix, getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { isNativeTokenAddress, getPriceFetchAddress, getNativeAddress } from '../graphql/utils/validation.js'
import { getBackendWebDir, getBackendScriptsDir } from '../utils/runtimePaths.js'
import { mirrorNativeTokenTimeSeriesToWrappedInPlace } from './mirrorHistoricalTokenSeriesNativeToWrapped.js'

// Try to import cli-progress, fallback to simple logging if not available
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress not installed, will use simple logging
}

/**
 * Cache for V3 subgraph probe (per chain). If false, skip heavy queries for that chain.
 */
const v3ProbeCache = new Map<Chain, boolean>()

/**
 * Cache for subgraph schema capabilities to avoid repeated checks
 * Key: chain name, Value: { supportsPriceUSD: boolean, supportsPriceUSDInDayData: boolean }
 */
const subgraphSchemaCache = new Map<Chain, { supportsPriceUSD: boolean; supportsPriceUSDInDayData: boolean }>()

/**
 * Track unique errors to avoid logging duplicates
 * Key: error message pattern, Value: count
 */
const errorCounts = new Map<string, number>()
let firstErrorLogged = false

// Runtime negative cache: avoid querying clearly invalid/no-data tokens repeatedly in one run
const tokenNegativeCache = new Map<string, 'NOT_FOUND' | 'NO_DATA' | 'SUBGRAPH_UNAVAILABLE'>()

// Chain-level circuit breaker for noisy subgraph failures
const CHAIN_BREAKER_WINDOW_MS = 60_000
const CHAIN_BREAKER_FAIL_THRESHOLD = 25
const CHAIN_BREAKER_COOLDOWN_MS = 120_000
const chainFailureTimestamps = new Map<string, number[]>()
const chainCircuitOpenUntil = new Map<string, number>()

/**
 * Check if subgraph supports priceUSD field (cached)
 */
function getSubgraphSupportsPriceUSD(chain: Chain): boolean | null {
  const cached = subgraphSchemaCache.get(chain)
  return cached ? cached.supportsPriceUSD : null
}

/**
 * Check if subgraph supports priceUSD in tokenDayDatas (cached)
 */
function getSubgraphSupportsPriceUSDInDayData(chain: Chain): boolean | null {
  const cached = subgraphSchemaCache.get(chain)
  return cached ? cached.supportsPriceUSDInDayData : null
}

/**
 * Cache subgraph schema capabilities
 */
function setSubgraphSchemaCache(chain: Chain, supportsPriceUSD: boolean, supportsPriceUSDInDayData: boolean): void {
  subgraphSchemaCache.set(chain, { supportsPriceUSD, supportsPriceUSDInDayData })
}

function tokenCacheKey(chainId: number | string, address: string): string {
  return `${chainId}:${address.toLowerCase()}`
}

function isChainCircuitOpen(chainId: number | string): boolean {
  const now = Date.now()
  const until = chainCircuitOpenUntil.get(String(chainId)) ?? 0
  return until > now
}

function recordChainFailure(chainId: number | string): void {
  const key = String(chainId)
  const now = Date.now()
  const list = chainFailureTimestamps.get(key) ?? []
  const pruned = list.filter((ts) => now - ts <= CHAIN_BREAKER_WINDOW_MS)
  pruned.push(now)
  chainFailureTimestamps.set(key, pruned)
  if (pruned.length >= CHAIN_BREAKER_FAIL_THRESHOLD) {
    const openUntil = now + CHAIN_BREAKER_COOLDOWN_MS
    const prevOpenUntil = chainCircuitOpenUntil.get(key) ?? 0
    chainCircuitOpenUntil.set(key, Math.max(prevOpenUntil, openUntil))
  }
}

function getTokenNegativeCacheReason(chainId: number | string, address: string): string | null {
  const reason = tokenNegativeCache.get(tokenCacheKey(chainId, address))
  return reason ?? null
}

function setTokenNegativeCache(
  chainId: number | string,
  address: string,
  reason: 'NOT_FOUND' | 'NO_DATA' | 'SUBGRAPH_UNAVAILABLE'
): void {
  tokenNegativeCache.set(tokenCacheKey(chainId, address), reason)
}

// File paths
// Note: Script is in backend/src/scripts, so ../web points to backend/src/web
// This matches the path used in localDataService.ts
const WEB_DATA_DIR = getBackendWebDir()
const HISTORICAL_VOLUME_PATH = path.join(WEB_DATA_DIR, 'historicalVolume.json')
const CONFIG_PATH = path.join(getBackendScriptsDir(), 'generateHistoricalVolumeData.config.json')

// Constants
const SECONDS_PER_DAY = 86400
const DAYS_PER_WEEK = 7
const MAX_DAYS_TO_FETCH = 365
const STALE_DATA_THRESHOLD_DAYS = DAYS_PER_WEEK // Data is considered stale after 1 week

/**
 * Configuration interface for the historical volume data generation script
 */
interface Config {
  batchSize: number
  delayBetweenBatches: number
  maxDays: number
  incrementalUpdate: boolean
  minDataPointsRequired: number
  progressBar: boolean
  chains?: Record<string, { enabled: boolean; priority: number } | boolean>
}

/**
 * Load configuration from JSON file
 */
function loadConfig(): Config {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const configContent = fs.readFileSync(CONFIG_PATH, 'utf-8')
      return JSON.parse(configContent) as Config
    }
  } catch (error) {
    getLogger().warn(`Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Default configuration
  return {
    batchSize: 10,
    delayBetweenBatches: 2000,
    maxDays: 365,
    incrementalUpdate: true,
    minDataPointsRequired: 3,
    progressBar: true,
  }
}

/**
 * Load existing historical volume data from file
 * Format: { "chainId": { "tokenAddress": [HistoricalVolumeDataPointStructure] } }
 */
function loadExistingData(): Record<string, Record<string, HistoricalVolumeDataPointStructure[]>> {
  try {
    if (fs.existsSync(HISTORICAL_VOLUME_PATH)) {
      const dataContent = fs.readFileSync(HISTORICAL_VOLUME_PATH, 'utf-8')
      return JSON.parse(dataContent) as Record<string, Record<string, HistoricalVolumeDataPointStructure[]>>
    }
  } catch (error) {
    getLogger().warn(`Failed to load existing data from ${HISTORICAL_VOLUME_PATH}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return {}
}

/**
 * Check if token data needs update (incremental mode)
 */
function needsUpdate(
  existingData: Record<string, Record<string, HistoricalVolumeDataPointStructure[]>>,
  chainId: number | string,
  tokenAddress: string,
  minDataPoints: number,
  chain?: Chain
): boolean {
  const chainIdStr = String(chainId)
  const chainData = existingData[chainIdStr]
  if (!chainData) {
    return true // No data for this chain, needs update
  }

  // For native tokens, use frontend format address (DEFAULT_NATIVE_ADDRESS) as key, not wrapped address
  // This ensures consistency with how data is stored
  const isNative = chain ? isNativeTokenAddress(tokenAddress, chain) : false
  const storageAddress = isNative && chain ? getNativeAddress(chain).toLowerCase() : tokenAddress.toLowerCase()
  const existingPoints = chainData[storageAddress]
  if (!existingPoints || existingPoints.length < minDataPoints) {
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
 * Calculate script execution statistics
 */
function calculateStatistics(
  historicalVolumeData: Record<string, Record<string, HistoricalVolumeDataPointStructure[]>>,
  processedCount: number,
  updatedCount: number,
  skippedCount: number,
  errorCount: number,
  notFoundCount: number,
  subgraphErrorCount: number
): ScriptStatistics {
  let totalTokens = 0
  let totalDataPoints = 0
  const chainStats: Record<string, ChainStatistics> = {}

  for (const chainId in historicalVolumeData) {
    chainStats[chainId] = {
      tokens: 0,
      dataPoints: 0,
      volumeUSD: { value: 0, currency: Currency.Usd },
      volume24h: { value: 0, currency: Currency.Usd },
      volume30d: { value: 0, currency: Currency.Usd },
      volume1h: { value: 0, currency: Currency.Usd },
      volume1d: { value: 0, currency: Currency.Usd },
      volume1w: { value: 0, currency: Currency.Usd },
      volume1m: { value: 0, currency: Currency.Usd },
      volume1y: { value: 0, currency: Currency.Usd },
    }
    for (const address in historicalVolumeData[chainId]) {
      totalTokens++
      const points = historicalVolumeData[chainId][address].length
      totalDataPoints += points
      chainStats[chainId].tokens++
      chainStats[chainId].dataPoints += points
    }
  }

  return {
    processed: processedCount,
    updated: updatedCount,
    skipped: skippedCount,
    errors: errorCount,
    notFound: notFoundCount,
    subgraphErrors: subgraphErrorCount,
    totalTokens,
    totalDataPoints,
    averageDataPoints: totalTokens > 0 ? Math.round(totalDataPoints / totalTokens) : 0,
    chainStats,
  }
}

/**
 * Log script execution statistics
 */
function logStatistics(stats: ScriptStatistics): void {
  getLogger().info(`Statistics:`)
  getLogger().info(`  - Processed: ${stats.processed} tokens`)
  getLogger().info(`  - Updated: ${stats.updated} tokens`)
  getLogger().info(`  - Skipped: ${stats.skipped} tokens`)
  getLogger().info(`  - Errors: ${stats.errors} tokens`)
  if (stats.notFound !== undefined) {
    getLogger().info(`  - Not found in subgraph: ${stats.notFound} tokens`)
  }
  if (stats.subgraphErrors !== undefined) {
    getLogger().info(`  - Subgraph errors: ${stats.subgraphErrors} tokens`)
  }
  getLogger().info(`  - Total tokens with historical data: ${stats.totalTokens}`)
  getLogger().info(`  - Total data points: ${stats.totalDataPoints}`)
  getLogger().info(`  - Average data points per token: ${stats.averageDataPoints}`)

  // Log error summary if there are repeated errors
  if (errorCounts.size > 0) {
    getLogger().info(`  - Error summary:`)
    const sortedErrors = Array.from(errorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5) // Show top 5 most common errors
    for (const [errorKey, count] of sortedErrors) {
      getLogger().info(`    ${errorKey.substring(0, 80)}... (${count}x)`)
    }
  }

  // Show chain-specific statistics
  if (Object.keys(stats.chainStats).length > 0) {
    getLogger().info(`  - Data by chain:`)
    for (const chainId in stats.chainStats) {
      const chainStat = stats.chainStats[chainId]
      if (chainStat.tokens > 0) {
        getLogger().info(`    Chain ${chainId}: ${chainStat.tokens} tokens, ${chainStat.dataPoints} data points`)
      }
    }
  } else {
    getLogger().warn(`  - No data was fetched. Possible reasons:`)
    getLogger().warn(`    1. The Graph API may require payment/subscription (check for "payment required" or "auth error" messages)`)
    getLogger().warn(`    2. Subgraph services may be unavailable`)
    getLogger().warn(`    3. Tokens may not have historical volume data in subgraph`)
    getLogger().warn(`    4. Check subgraph URLs in configuration`)
    getLogger().warn(`    5. GraphQL query format may be incorrect`)
    getLogger().warn(`    Note: Many chains (BNB, AVALANCHE, CELO, etc.) use localhost:8000 which may not be running`)
    getLogger().warn(`    Note: If you see many SUBGRAPH_ERROR, check the GraphQL error messages in debug logs above`)
    getLogger().warn(`    Note: "auth error: payment required" indicates The Graph API quota exceeded - upgrade subscription or wait for quota reset`)
    getLogger().warn(`    Note: First error sample was logged above with console.error for detailed debugging (only once)`)
    getLogger().warn(`    Note: Repeated error patterns were logged above with console.info for error summary (only once)`)
  }
}

/**
 * Merge new data with existing data (incremental mode)
 */
function mergeData(
  existing: HistoricalVolumeDataPointStructure[],
  newData: HistoricalVolumeDataPointStructure[]
): HistoricalVolumeDataPointStructure[] {
  // Create a map of existing data by timestamp
  const existingMap = new Map<number, HistoricalVolumeDataPointStructure>()
  existing.forEach(point => {
    existingMap.set(point.timestamp, point)
  })

  // Add or update with new data
  newData.forEach(point => {
    existingMap.set(point.timestamp, point)
  })

  // Convert back to array and sort by timestamp
  return Array.from(existingMap.values()).sort((a, b) => a.timestamp - b.timestamp)
}

/**
 * Error types for token fetching
 */
interface FetchError {
  type: 'NOT_FOUND' | 'SUBGRAPH_ERROR' | 'NETWORK_ERROR' | 'UNKNOWN'
  message: string
}

/**
 * Result of finding token ID
 */
interface FindTokenIdResult {
  found: boolean
  tokenId?: string
  errorType?: FetchError['type']
  errorMessage?: string
}

/**
 * Find the correct token ID format by querying the token first
 *
 * Uniswap V3 subgraph typically uses just the address (lowercase) as token ID,
 * not "chainId:address" format. This function tries both formats to ensure compatibility.
 *
 * Note: This function only needs to check if token exists and get its ID.
 * It doesn't need priceUSD, so we prefer GET_TOKEN_EXISTS_QUERY for efficiency.
 * However, we still try GET_TOKEN_TVL_QUERY first to cache schema capabilities.
 *
 * @param chainClient - Apollo Client for the specific chain
 * @param chainId - Numeric chain ID
 * @param lowerAddress - Token address in lowercase
 * @param chain - Chain enum value
 * @param tokenAddress - Original token address (for logging)
 * @returns Result with token ID and error information
 */
async function findTokenId(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chainId: number,
  lowerAddress: string,
  chain: Chain,
  tokenAddress: string
): Promise<FindTokenIdResult> {
  // Check cache first to avoid repeated schema checks
  const cachedSupportsPriceUSD = getSubgraphSupportsPriceUSD(chain)
  const useSimplifiedQuery = cachedSupportsPriceUSD === false

  // Try without chainId prefix first (Uniswap V3 subgraph standard format)
  // First try with GET_TOKEN_TVL_QUERY (includes priceUSD) to cache schema capabilities,
  // fallback to GET_TOKEN_EXISTS_QUERY if priceUSD is not supported
  // Note: We don't actually need priceUSD here, but checking helps cache schema info
  let queryToUse = useSimplifiedQuery ? GET_TOKEN_EXISTS_QUERY : GET_TOKEN_TVL_QUERY
  let retryWithSimplifiedQuery = false

  try {
    const result = await chainClient.query<GetTokenTVLQuery>({
      query: queryToUse,
      variables: { tokenId: lowerAddress },
      fetchPolicy: 'network-only',
    })

    // Check for GraphQL errors first - these indicate subgraph issues
    if (result.errors && result.errors.length > 0) {
      const errorDetails = result.errors.map((e) => ({
        message: e.message || String(e),
        path: e.path || null,
        extensions: e.extensions || null,
      }))

      // Check if this is a "field not found" error (e.g., priceUSD not supported)
      const errorMessagesText = errorDetails.map(e => e.message).join(' ')
      if (errorMessagesText.includes('has no field') && errorMessagesText.includes('priceUSD')) {
        // Subgraph doesn't support priceUSD field, cache this and retry with simplified query
        if (cachedSupportsPriceUSD === null) {
          setSubgraphSchemaCache(chain, false, getSubgraphSupportsPriceUSDInDayData(chain) ?? false)
          getLogger().debug(`[Schema Cache] Cached: ${chain} does NOT support priceUSD in Token`)
        }
        retryWithSimplifiedQuery = true
      } else {
        // Log with structured format to avoid truncation
        getLogger().debug(`GraphQL error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`, {
          tokenAddress: tokenAddress.substring(0, 8) + '...',
          tokenId: lowerAddress,
          errors: errorDetails,
          errorCount: result.errors.length,
        })

        // Create error message (limit length to avoid issues)
        const errorMessages = errorDetails.map((e) => {
          const msg = e.message || 'Unknown error'
          const pathStr = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
          // Limit message length to 200 chars
          const truncatedMsg = msg.length > 200 ? msg.substring(0, 200) + '...' : msg
          return `${truncatedMsg}${pathStr}`
        }).join('; ')

        // Check if this is a payment/authentication error from The Graph API
        const errorMessagesText = errorDetails.map(e => e.message).join(' ')
        if (errorMessagesText.includes('payment required') || errorMessagesText.includes('auth error')) {
          getLogger().debug(`The Graph API payment required for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... - API quota exceeded or subscription required`)
        }

        // GraphQL errors indicate subgraph issues, not just token not found
        return {
          found: false,
          errorType: 'SUBGRAPH_ERROR',
          errorMessage: `GraphQL error: ${errorMessages}`,
        }
      }
    }

    // If no errors or retry needed, check if token was found
    if (!retryWithSimplifiedQuery && result.data?.token?.id) {
      // Cache that this subgraph supports priceUSD if we successfully queried with it
      if (cachedSupportsPriceUSD === null && queryToUse === GET_TOKEN_TVL_QUERY) {
        setSubgraphSchemaCache(chain, true, getSubgraphSupportsPriceUSDInDayData(chain) ?? true)
        getLogger().debug(`[Schema Cache] Cached: ${chain} supports priceUSD in Token`)
      }
      getLogger().debug(`Token found for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
      return {
        found: true,
        tokenId: result.data.token.id,
      }
    } else if (!retryWithSimplifiedQuery && result.data?.token === null) {
      // Query succeeded but token doesn't exist (this is normal - token may not have any V3 pools)
      getLogger().debug(`Token query succeeded but token is null for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${lowerAddress}) - token may not exist in V3 subgraph`)
    }
  } catch (error) {
    // Check if error is about missing priceUSD field
    const errorMessage = error instanceof Error ? error.message : String(error)
    if (errorMessage.includes('has no field') && errorMessage.includes('priceUSD')) {
      // Cache that this subgraph doesn't support priceUSD
      if (cachedSupportsPriceUSD === null) {
        setSubgraphSchemaCache(chain, false, getSubgraphSupportsPriceUSDInDayData(chain) ?? false)
        getLogger().debug(`[Schema Cache] Cached: ${chain} does NOT support priceUSD in Token`)
      }
      retryWithSimplifiedQuery = true
    } else {
      // Check if error has Apollo Client's structured error properties
      const apolloError = error as any
      if (apolloError?.graphQLErrors || apolloError?.networkError) {
        const graphQLErrors = apolloError.graphQLErrors?.map((e: any) => {
          const message = e.message || String(e)
          const path = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
          const extensions = e.extensions ? ` (extensions: ${JSON.stringify(e.extensions)})` : ''
          return `${message}${path}${extensions}`
        }).join('; ') || ''

        // Log with structured format to avoid truncation
        getLogger().debug(`Apollo error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`, {
          tokenAddress: tokenAddress.substring(0, 8) + '...',
          tokenId: lowerAddress,
          graphQLErrors: apolloError.graphQLErrors?.map((e: any) => ({
            message: (e.message || String(e)).substring(0, 200),
            path: e.path || null,
            extensions: e.extensions || null,
          })) || null,
          networkError: apolloError.networkError ? {
            message: (apolloError.networkError.message || String(apolloError.networkError)).substring(0, 200),
            name: apolloError.networkError.name || null,
          } : null,
        })

        // Return structured error information
        if (apolloError.graphQLErrors && apolloError.graphQLErrors.length > 0) {
          return {
            found: false,
            errorType: 'SUBGRAPH_ERROR',
            errorMessage: `GraphQL error: ${graphQLErrors}`,
          }
        }
        if (apolloError.networkError) {
          const networkErrorMsg = apolloError.networkError.message || String(apolloError.networkError)
          if (networkErrorMsg.includes('timeout') || networkErrorMsg.includes('ECONNREFUSED') || networkErrorMsg.includes('ENOTFOUND')) {
            return {
              found: false,
              errorType: 'NETWORK_ERROR',
              errorMessage: `Subgraph unavailable: ${networkErrorMsg}`,
            }
          }
          return {
            found: false,
            errorType: 'NETWORK_ERROR',
            errorMessage: `Network error: ${networkErrorMsg}`,
          }
        }
      } else {
        getLogger().debug(`Error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... with ${lowerAddress}: ${errorMessage}`)
        // Return error for non-Apollo errors
        return {
          found: false,
          errorType: 'UNKNOWN',
          errorMessage: errorMessage,
        }
      }
    }
    // Continue to try with chainId prefix or retry with simplified query
  }

  // If we need to retry with simplified query (priceUSD not supported), do it now
  if (retryWithSimplifiedQuery) {
    try {
      // Only log if not using cached info (to reduce log noise)
      if (cachedSupportsPriceUSD === null) {
        getLogger().debug(`Retrying with GET_TOKEN_EXISTS_QUERY (without priceUSD) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
      }
      const result = await chainClient.query({
        query: GET_TOKEN_EXISTS_QUERY,
        variables: { tokenId: lowerAddress },
        fetchPolicy: 'network-only',
      })

      if (result.errors && result.errors.length > 0) {
        const errorDetails = result.errors.map((e) => ({
          message: e.message || String(e),
          path: e.path || null,
          extensions: e.extensions || null,
        }))
        const errorMessages = errorDetails.map((e) => {
          const msg = e.message || 'Unknown error'
          const pathStr = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
          const truncatedMsg = msg.length > 200 ? msg.substring(0, 200) + '...' : msg
          return `${truncatedMsg}${pathStr}`
        }).join('; ')

        return {
          found: false,
          errorType: 'SUBGRAPH_ERROR',
          errorMessage: `GraphQL error: ${errorMessages}`,
        }
      }

      if (result.data?.token?.id) {
        getLogger().debug(`Token found (using simplified query) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
        return {
          found: true,
          tokenId: result.data.token.id,
        }
      } else if (result.data?.token === null) {
        getLogger().debug(`Token query succeeded but token is null (using simplified query) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${lowerAddress})`)
        // Token not found, continue to try with chainId prefix
      }
    } catch (retryError) {
      const errorMessage = retryError instanceof Error ? retryError.message : String(retryError)
      getLogger().debug(`Retry with simplified query also failed for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${errorMessage}`)
      return {
        found: false,
        errorType: 'SUBGRAPH_ERROR',
        errorMessage: `GraphQL error: ${errorMessage}`,
      }
    }
  }

  // Try with chainId prefix (fallback for some subgraphs)
  try {
    const tokenIdWithChain = `${chainId}:${lowerAddress}`
    const result = await chainClient.query<GetTokenTVLQuery>({
      query: GET_TOKEN_TVL_QUERY,
      variables: { tokenId: tokenIdWithChain },
      fetchPolicy: 'network-only',
    })

    // Check for GraphQL errors first - these indicate subgraph issues
    if (result.errors && result.errors.length > 0) {
      const errorMessages = result.errors.map((e) => {
        const message = e.message || String(e)
        const path = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
        const extensions = e.extensions ? ` (extensions: ${JSON.stringify(e.extensions)})` : ''
        return `${message}${path}${extensions}`
      }).join('; ')
      getLogger().debug(`GraphQL error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... with ${tokenIdWithChain}: ${errorMessages}`)
      // GraphQL errors indicate subgraph issues, not just token not found
      return {
        found: false,
        errorType: 'SUBGRAPH_ERROR',
        errorMessage: `GraphQL error: ${errorMessages}`,
      }
    }

    if (result.data?.token?.id) {
      getLogger().debug(`Token found with chainId prefix for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
      return {
        found: true,
        tokenId: result.data.token.id,
      }
    } else if (result.data?.token === null) {
      getLogger().debug(`Token query succeeded but token is null for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${tokenIdWithChain}) - token may not exist in V3 subgraph`)
    }
  } catch (error) {
    // Check if error has Apollo Client's structured error properties
    const apolloError = error as any
    if (apolloError?.graphQLErrors || apolloError?.networkError) {
      const graphQLErrors = apolloError.graphQLErrors?.map((e: any) => {
        const message = e.message || String(e)
        const path = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
        const extensions = e.extensions ? ` (extensions: ${JSON.stringify(e.extensions)})` : ''
        return `${message}${path}${extensions}`
      }).join('; ') || ''

      // Log with structured format to avoid truncation
      getLogger().debug(`Apollo error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`, {
        tokenAddress: tokenAddress.substring(0, 8) + '...',
        tokenId: `${chainId}:${lowerAddress}`,
        graphQLErrors: apolloError.graphQLErrors?.map((e: any) => ({
          message: (e.message || String(e)).substring(0, 200),
          path: e.path || null,
          extensions: e.extensions || null,
        })) || null,
        networkError: apolloError.networkError ? {
          message: (apolloError.networkError.message || String(apolloError.networkError)).substring(0, 200),
          name: apolloError.networkError.name || null,
        } : null,
      })

      // Return structured error information
      if (apolloError.graphQLErrors && apolloError.graphQLErrors.length > 0) {
        return {
          found: false,
          errorType: 'SUBGRAPH_ERROR',
          errorMessage: `GraphQL error: ${graphQLErrors}`,
        }
      }
      if (apolloError.networkError) {
        const networkErrorMsg = apolloError.networkError.message || String(apolloError.networkError)
        if (networkErrorMsg.includes('timeout') || networkErrorMsg.includes('ECONNREFUSED') || networkErrorMsg.includes('ENOTFOUND')) {
          return {
            found: false,
            errorType: 'NETWORK_ERROR',
            errorMessage: `Subgraph unavailable: ${networkErrorMsg}`,
          }
        }
        return {
          found: false,
          errorType: 'NETWORK_ERROR',
          errorMessage: `Network error: ${networkErrorMsg}`,
        }
      }
    } else {
      const errorMessage = error instanceof Error ? error.message : String(error)
      getLogger().debug(`Error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... with ${chainId}:${lowerAddress}: ${errorMessage}`)

      // Fallback error classification for non-ApolloError
      if (errorMessage.includes('timeout') || errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ENOTFOUND')) {
        return {
          found: false,
          errorType: 'NETWORK_ERROR',
          errorMessage: `Subgraph unavailable: ${errorMessage}`,
        }
      }
      if (errorMessage.includes('GraphQL') || errorMessage.includes('query')) {
        return {
          found: false,
          errorType: 'SUBGRAPH_ERROR',
          errorMessage: `GraphQL error: ${errorMessage}`,
        }
      }
    }
  }

  getLogger().debug(`Token not found in subgraph for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tried: ${lowerAddress} and ${chainId}:${lowerAddress}). Note: Token may not exist in Uniswap V3 subgraph if it has no V3 pools.`)
  return {
    found: false,
    errorType: 'NOT_FOUND',
    errorMessage: 'Token not found in subgraph (may not have V3 pools)',
  }
}

/**
 * Error types for token fetching
 */
interface FetchError {
  type: 'NOT_FOUND' | 'SUBGRAPH_ERROR' | 'NETWORK_ERROR' | 'UNKNOWN'
  message: string
}

/**
 * Result of fetching historical volume data
 */
interface FetchResult {
  data: HistoricalVolumeDataPointStructure[]
  error?: FetchError
}

/**
 * Fetch historical volume data from subgraph for a single token
 *
 * This function:
 * 1. Finds the correct token ID format by querying the token
 * 2. Queries tokenDayDatas from the subgraph
 * 3. Converts the data to HistoricalVolumeDataPointStructure format (extracting volumeUSD)
 *
 * @param chain - Chain enum value
 * @param tokenAddress - Token contract address
 * @param days - Number of days of historical data to fetch (max 365)
 * @returns Result with data and error information
 */
async function fetchTokenHistoricalVolume(
  chain: Chain,
  tokenAddress: string,
  days: number
): Promise<FetchResult> {
  try {
    // Skip Solana for now
    if (chain === ('SOLANA' as Chain)) {
      return {
        data: [],
        error: {
          type: 'NOT_FOUND',
          message: 'Solana not supported yet',
        },
      }
    }

    // Normalize address for processing
    const lowerAddress = chain === ('SOLANA' as Chain) ? tokenAddress : tokenAddress.toLowerCase()

    // Handle native token addresses: convert to wrapped native address for subgraph queries
    // Native tokens (DEFAULT_NATIVE_ADDRESS, 0x0000..., etc.) don't exist in subgraph, but their wrapped versions do
    // Example: ETH (DEFAULT_NATIVE_ADDRESS) -> WETH (0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2)
    const isNative = isNativeTokenAddress(tokenAddress, chain)
    const queryAddress = isNative ? getPriceFetchAddress(chain, tokenAddress) : lowerAddress

    if (!queryAddress) {
      return {
        data: [],
        error: {
          type: 'NOT_FOUND',
          message: `No wrapped native address available for ${chain}`,
        },
      }
    }

    // Use chain-specific Apollo Client
    const chainClient = createChainApolloClient(chain)
    const chainId = getChainId(chain)

    // V3 subgraph probe (once per chain): skip heavy queries if subgraph is down
    let probeOk = v3ProbeCache.get(chain)
    if (probeOk === undefined) {
      try {
        await chainClient.query({ query: GET_SUBGRAPH_META_QUERY, fetchPolicy: 'network-only' })
        probeOk = true
      } catch {
        probeOk = false
        getLogger().debug(`V3 subgraph probe failed for ${chain} (chainId: ${chainId})`)
      }
      v3ProbeCache.set(chain, probeOk)
    }
    if (!probeOk) {
      return {
        data: [],
        error: {
          type: 'SUBGRAPH_ERROR',
          message: `V3 subgraph probe failed for ${chain}`,
        },
      }
    }

    // First, find the correct token ID format by querying the token
    // Use wrapped address for native tokens, original address for others
    const tokenIdResult = await findTokenId(chainClient, chainId, queryAddress.toLowerCase(), chain, isNative ? queryAddress : tokenAddress)
    if (!tokenIdResult.found) {
      // Token doesn't exist in subgraph
      return {
        data: [],
        error: {
          type: tokenIdResult.errorType || 'NOT_FOUND',
          message: tokenIdResult.errorMessage || 'Token not found in subgraph',
        },
      }
    }
    const tokenId = tokenIdResult.tokenId!

    // Now query tokenDayDatas using the correct token ID
    // Check cache first to avoid repeated schema checks
    const cachedSupportsPriceUSDInDayData = getSubgraphSupportsPriceUSDInDayData(chain)
    const useSimpleQuery = cachedSupportsPriceUSDInDayData === false

    // First try with GET_TOKEN_DAY_DATA_QUERY (includes priceUSD), fallback to GET_TOKEN_DAY_DATA_SIMPLE_QUERY if priceUSD is not supported
    // Note: Both queries include volumeUSD, which is what we need
    let result: ApolloQueryResult<GetTokenDayDataQuery> | null = null
    let dayData: TokenDayData[] = []
    let shouldRetryWithSimple = false

    try {
      result = await chainClient.query<GetTokenDayDataQuery>({
        query: useSimpleQuery ? GET_TOKEN_DAY_DATA_SIMPLE_QUERY : GET_TOKEN_DAY_DATA_QUERY,
        variables: {
          tokenId: tokenId,
          days: Math.min(days, MAX_DAYS_TO_FETCH),
        },
        fetchPolicy: 'network-only',
      })
      dayData = result.data?.tokenDayDatas || []
      getLogger().debug(`Query tokenDayDatas for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... returned ${dayData.length} records`)
    } catch (error) {
      // Check if error is about missing priceUSD field
      const errorMessage = error instanceof Error ? error.message : String(error)
      const apolloError = error as any

      if (errorMessage.includes('has no field') && errorMessage.includes('priceUSD')) {
        // Subgraph doesn't support priceUSD field, cache this and retry with simplified query
        if (cachedSupportsPriceUSDInDayData === null) {
          setSubgraphSchemaCache(chain, getSubgraphSupportsPriceUSD(chain) ?? false, false)
          getLogger().debug(`[Schema Cache] Cached: ${chain} does NOT support priceUSD in tokenDayDatas`)
        }
        shouldRetryWithSimple = true
      } else {
        // Check if error has Apollo Client's structured error properties
        if (apolloError?.graphQLErrors || apolloError?.networkError) {
          const graphQLErrors = apolloError.graphQLErrors?.map((e: any) => {
            const message = e.message || String(e)
            const path = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
            const extensions = e.extensions ? ` (extensions: ${JSON.stringify(e.extensions)})` : ''
            return `${message}${path}${extensions}`
          }).join('; ') || ''

          const networkError = apolloError.networkError ? `Network error: ${apolloError.networkError.message || String(apolloError.networkError)}` : ''
          const errorDetails = [graphQLErrors, networkError].filter(Boolean).join('; ') || apolloError.message

          getLogger().debug(`Apollo error querying tokenDayDatas for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... with tokenId ${tokenId}: ${errorDetails}`)
        } else {
          getLogger().debug(`Error querying tokenDayDatas for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... with tokenId ${tokenId}: ${errorMessage}`)
        }
        // Query failed with non-priceUSD error
        throw error
      }
    }

    // If we need to retry with simplified query (priceUSD not supported), do it now
    if (shouldRetryWithSimple) {
      try {
        // Only log if not using cached info (to reduce log noise)
        if (cachedSupportsPriceUSDInDayData === null) {
          getLogger().debug(`Retrying tokenDayDatas with GET_TOKEN_DAY_DATA_SIMPLE_QUERY (without priceUSD) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
        }
        result = await chainClient.query<GetTokenDayDataQuery>({
          query: GET_TOKEN_DAY_DATA_SIMPLE_QUERY,
          variables: {
            tokenId: tokenId,
            days: Math.min(days, MAX_DAYS_TO_FETCH),
          },
          fetchPolicy: 'network-only',
        })
        dayData = result.data?.tokenDayDatas || []
        getLogger().debug(`Query tokenDayDatas (simplified) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... returned ${dayData.length} records`)
      } catch (retryError) {
        const errorMessage = retryError instanceof Error ? retryError.message : String(retryError)
        getLogger().debug(`Retry with simplified query also failed for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${errorMessage}`)
        throw retryError
      }
    } else if (!useSimpleQuery && dayData.length > 0) {
      // Cache that this subgraph supports priceUSD in tokenDayDatas if we successfully queried with it
      if (cachedSupportsPriceUSDInDayData === null) {
        setSubgraphSchemaCache(chain, getSubgraphSupportsPriceUSD(chain) ?? true, true)
        getLogger().debug(`[Schema Cache] Cached: ${chain} supports priceUSD in tokenDayDatas`)
      }
    }

    if (dayData.length === 0) {
      // Token exists but has no historical volume data
      getLogger().debug(`Token exists but has no tokenDayDatas for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${tokenId})`)
      return {
        data: [],
        error: {
          type: 'NOT_FOUND',
          message: 'Token exists but has no historical volume data',
        },
      }
    }

    // Convert to HistoricalVolumeDataPointStructure format
    // Note: tokenDayDatas are ordered desc, so we reverse to get chronological order
    // Create a copy of the array before reversing to avoid modifying the read-only array from Apollo
    const historicalVolume = [...dayData]
      .reverse()
      .map((day: TokenDayData) => {
        // Extract volumeUSD from tokenDayData
        const volumeUSD = day.volumeUSD || '0'
        const volume = parseFloat(volumeUSD.toString())

        // Normalize day.date to Unix timestamp (seconds) using time-helpers utility
        // This function automatically detects and converts different timestamp formats:
        // - Microseconds (> 1e12): divides by 1,000,000
        // - Milliseconds (> 1e9): divides by 1,000
        // - Days since epoch (< 1e6): multiplies by SECONDS_PER_DAY
        // - Seconds: uses as is
        // GraphQL Int! type is a 32-bit signed integer, max value is 2,147,483,647
        const timestamp = normalizeTimestampToUnix(day.date, {
          secondsPerDay: SECONDS_PER_DAY,
        })

        // If timestamp normalization failed (null), skip this data point
        if (timestamp === null) {
          const dateValue = typeof day.date === 'number' ? day.date : parseInt(String(day.date), 10)
          getLogger().warn(`Failed to normalize timestamp from date ${dateValue} for token ${tokenAddress}, skipping this data point`)
          return null
        }

        return {
          timestamp,
          value: !isNaN(volume) && isFinite(volume) && volume > 0 ? volume : 0,
          currency: 'USD',
        } as HistoricalVolumeDataPointStructure
      })
      .filter((item): item is HistoricalVolumeDataPointStructure => item !== null && item.value > 0) // Filter out null entries and zero volume

    return {
      data: historicalVolume,
    }
  } catch (error) {
    const chainId = getChainId(chain)

    // Check if error has Apollo Client's structured error properties
    const apolloError = error as any
    if (apolloError?.graphQLErrors || apolloError?.networkError) {
      const graphQLErrors = apolloError.graphQLErrors?.map((e: any) => {
        const message = e.message || String(e)
        const path = e.path ? ` (path: ${JSON.stringify(e.path)})` : ''
        const extensions = e.extensions ? ` (extensions: ${JSON.stringify(e.extensions)})` : ''
        return `${message}${path}${extensions}`
      }).join('; ') || ''

      const networkError = apolloError.networkError ? apolloError.networkError.message || String(apolloError.networkError) : ''

      // Determine error type from Apollo error
      let errorType: FetchError['type'] = 'UNKNOWN'
      let errorMessage = apolloError.message || String(error)

      if (apolloError.graphQLErrors && apolloError.graphQLErrors.length > 0) {
        errorType = 'SUBGRAPH_ERROR'
        errorMessage = `GraphQL error: ${graphQLErrors}`
        getLogger().debug(`GraphQL error fetching historical volume for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      } else if (apolloError.networkError) {
        const networkErrorMsg = networkError
        if (networkErrorMsg.includes('timeout') || networkErrorMsg.includes('ECONNREFUSED') || networkErrorMsg.includes('ENOTFOUND')) {
          errorType = 'NETWORK_ERROR'
          errorMessage = `Subgraph unavailable: ${networkErrorMsg}`
          getLogger().debug(`Subgraph unavailable for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
        } else {
          errorType = 'NETWORK_ERROR'
          errorMessage = `Network error: ${networkErrorMsg}`
          getLogger().debug(`Network error fetching historical volume for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
        }
      } else {
        getLogger().debug(`Error fetching historical volume for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      }

      return {
        data: [],
        error: {
          type: errorType,
          message: errorMessage,
        },
      }
    } else {
      // Fallback for non-Apollo error
      const errorMessage = error instanceof Error ? error.message : String(error)

      // Determine error type
      let errorType: FetchError['type'] = 'UNKNOWN'
      if (errorMessage.includes('timeout') || errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ENOTFOUND')) {
        errorType = 'NETWORK_ERROR'
        getLogger().debug(`Subgraph unavailable for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      } else if (errorMessage.includes('GraphQL') || errorMessage.includes('query')) {
        errorType = 'SUBGRAPH_ERROR'
        getLogger().debug(`GraphQL error fetching historical volume for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      } else {
        getLogger().debug(`Error fetching historical volume for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      }

      return {
        data: [],
        error: {
          type: errorType,
          message: errorMessage,
        },
      }
    }
  }
}

/**
 * Main function to generate historical volume data
 *
 * This function:
 * 1. Loads configuration and existing data
 * 2. Filters tokens based on configuration
 * 3. Processes tokens in batches with rate limiting
 * 4. Saves results to historicalVolume.json
 * 5. Displays statistics
 */
async function generateHistoricalVolumeData(): Promise<void> {
  const config = loadConfig()
  getLogger().info('Starting historical volume data generation...')
  getLogger().info(`Configuration: batchSize=${config.batchSize}, delay=${config.delayBetweenBatches}ms, incremental=${config.incrementalUpdate}`)

  // Load existing data if incremental update is enabled
  const existingData = config.incrementalUpdate ? loadExistingData() : {}
  const historicalVolumeData: Record<string, Record<string, HistoricalVolumeDataPointStructure[]>> = config.incrementalUpdate ? { ...existingData } : {}

  // Load local tokens
  const tokens = getLocalTokens()
  if (tokens.length === 0) {
    getLogger().error('No tokens found in localTokens.json')
    process.exit(1)
  }

  // Filter tokens based on config.chains
  const filteredTokens = tokens.filter((token: LocalTokenDataSource) => {
    if (!token.chain || !token.address) {
      return false
    }

    // Check chain configuration (if chains config is provided)
    if (config.chains) {
      const chain = token.chain as Chain
      const chainId = token.chainId || getChainId(chain)
      const chainIdStr = String(chainId)
      const chainName = chain // Use chain name as key (ETHEREUM, POLYGON, etc.)

      // Check if chain is disabled in config
      const chainConfig = config.chains[chainIdStr] || config.chains[chainName]
      if (chainConfig === false) {
        return false
      }
      if (typeof chainConfig === 'object' && chainConfig.enabled === false) {
        return false
      }
      // If chain is not in config or enabled, include it
    }

    return true
  })

  // Filter tokens that need update (incremental mode)
  let tokensNeedingUpdate = config.incrementalUpdate
    ? filteredTokens.filter((token: LocalTokenDataSource) => {
        const chain = token.chain as Chain
        const address = token.address
        const chainId = token.chainId || getChainId(chain)

        if (!chain || !address || !chainId) {
          return false
        }

        return needsUpdate(existingData, chainId, address, config.minDataPointsRequired, chain)
      })
    : filteredTokens

  // Sort tokens by priority if chains config is provided
  if (config.chains && tokensNeedingUpdate.length > 0) {
    tokensNeedingUpdate = tokensNeedingUpdate.sort((a: LocalTokenDataSource, b: LocalTokenDataSource) => {
      const chainA = a.chain as Chain
      const chainB = b.chain as Chain
      const chainIdA = String(a.chainId || getChainId(chainA))
      const chainIdB = String(b.chainId || getChainId(chainB))
      const chainNameA = chainA
      const chainNameB = chainB

      const configA = config.chains![chainIdA] || config.chains![chainNameA]
      const configB = config.chains![chainIdB] || config.chains![chainNameB]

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
  if (config.progressBar && cliProgress) {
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
  let notFoundCount = 0 // Tokens not found in subgraph
  let subgraphErrorCount = 0 // Subgraph query errors
  let skippedByTokenBlacklistCount = 0
  let skippedByChainBreakerCount = 0
  let firstErrorSample: { chain: string; address: string; error: any; errorType: string } | null = null // Store first error for debugging

  // Process tokens in batches
  for (let i = 0; i < tokensNeedingUpdate.length; i += config.batchSize) {
    const batch = tokensNeedingUpdate.slice(i, i + config.batchSize)
    const batchNumber = Math.floor(i / config.batchSize) + 1
    const totalBatches = Math.ceil(tokensNeedingUpdate.length / config.batchSize)

    if (!config.progressBar || !progressBar) {
      getLogger().info(`Processing batch ${batchNumber}/${totalBatches} (${batch.length} tokens)`)
    }

    const batchPromises = batch.map(async (token: LocalTokenDataSource) => {
      try {
        const chain = token.chain as Chain
        const address = token.address
        const chainId = token.chainId || getChainId(chain)

        if (!chain || !address || !chainId) {
          skippedCount++
          return
        }

        if (isChainCircuitOpen(chainId)) {
          skippedCount++
          skippedByChainBreakerCount++
          getLogger().debug(`Skip token due to chain circuit breaker: ${chain} (chainId: ${chainId}) ${address.substring(0, 8)}...`)
          return
        }

        const negativeCacheReason = getTokenNegativeCacheReason(chainId, address)
        if (negativeCacheReason) {
          skippedCount++
          skippedByTokenBlacklistCount++
          getLogger().debug(
            `Skip token due to negative cache (${negativeCacheReason}): ${chain} (chainId: ${chainId}) ${address.substring(0, 8)}...`
          )
          return
        }

        // Fetch historical volume data
        const result = await fetchTokenHistoricalVolume(chain, address, config.maxDays)
        const historicalData = result.data
        const fetchError = result.error

        // Store first error sample for debugging
        if (fetchError && !firstErrorSample) {
          firstErrorSample = {
            chain,
            address,
            error: fetchError,
            errorType: fetchError.type || 'UNKNOWN',
          }
          // Log first error with full details using console.error to ensure visibility (only once)
          if (!firstErrorLogged) {
            console.error('\n=== FIRST ERROR SAMPLE (for debugging) ===')
            console.error(`Chain: ${chain} (chainId: ${chainId})`)
            console.error(`Address: ${address}`)
            console.error(`Error Type: ${fetchError.type || 'UNKNOWN'}`)
            console.error(`Error Message: ${fetchError.message || 'N/A'}`)
            console.error(`Full Error:`, JSON.stringify(fetchError, null, 2))
            console.error('==========================================\n')
            firstErrorLogged = true
          } else {
            // Track error patterns for summary
            const errorKey = `${fetchError.type}:${fetchError.message?.substring(0, 100) || 'N/A'}`
            errorCounts.set(errorKey, (errorCounts.get(errorKey) || 0) + 1)
          }
        }

        // Track different types of failures
        if (fetchError) {
          if (fetchError.type === 'NOT_FOUND') {
            notFoundCount++
            setTokenNegativeCache(chainId, address, 'NOT_FOUND')
          } else if (fetchError.type === 'SUBGRAPH_ERROR') {
            subgraphErrorCount++
            recordChainFailure(chainId)
            if (fetchError.message?.includes('Subgraph unavailable')) {
              setTokenNegativeCache(chainId, address, 'SUBGRAPH_UNAVAILABLE')
            }
          } else {
            errorCount++
            if (fetchError.type === 'NETWORK_ERROR') {
              recordChainFailure(chainId)
              setTokenNegativeCache(chainId, address, 'SUBGRAPH_UNAVAILABLE')
            }
          }
        }

        if (historicalData.length > 0) {
          // Initialize chain data if not exists
          // Note: HistoricalVolumeData uses string keys in JSON, but type definition uses number
          const chainIdStr = String(chainId)
          if (!historicalVolumeData[chainIdStr]) {
            historicalVolumeData[chainIdStr] = {}
          }

          // Store or merge historical data
          // For native tokens, use frontend format address (DEFAULT_NATIVE_ADDRESS) as key, not wrapped address
          // This ensures consistency with how the frontend expects native token data
          const isNative = isNativeTokenAddress(address, chain)
          const storageAddress = isNative ? getNativeAddress(chain).toLowerCase() : address.toLowerCase()
          const existingChainData = existingData[chainIdStr]
          if (config.incrementalUpdate && existingChainData?.[storageAddress]) {
            // Merge with existing data
            historicalVolumeData[chainIdStr]![storageAddress] = mergeData(
              existingChainData[storageAddress]!,
              historicalData
            )
          } else {
            // Store new data
            historicalVolumeData[chainIdStr]![storageAddress] = historicalData
          }

          updatedCount++
          getLogger().debug(`Successfully fetched ${historicalData.length} data points for ${chain} (chainId: ${chainId}):${address.substring(0, 8)}...`)
        } else {
          skippedCount++
          setTokenNegativeCache(chainId, address, 'NO_DATA')
          // Log why it was skipped (no data from subgraph)
          getLogger().debug(`No historical volume data available for ${chain} (chainId: ${chainId}):${address.substring(0, 8)}...`)
        }

        processedCount++

        // Update progress bar
        if (config.progressBar && progressBar) {
          progressBar.update(processedCount, { token: `${chain}:${address.substring(0, 8)}...` })
        }
      } catch (error) {
        errorCount++
        getLogger().warn(`Error processing token ${token.address}: ${error instanceof Error ? error.message : String(error)}`)

        processedCount++
        if (config.progressBar && progressBar) {
          progressBar.update(processedCount, { token: `Error: ${token.address?.substring(0, 8)}...` })
        }
      }
    })

    await Promise.all(batchPromises)

    // Delay between batches to avoid rate limiting
    if (i + config.batchSize < tokensNeedingUpdate.length) {
      await new Promise(resolve => setTimeout(resolve, config.delayBetweenBatches))
    }
  }

  // Stop progress bar
  if (config.progressBar && progressBar) {
    progressBar.stop()
  }

  // Save historical volume data to file
  try {
    // Ensure the directory exists before writing
    const dir = path.dirname(HISTORICAL_VOLUME_PATH)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
      getLogger().debug(`Created directory: ${dir}`)
    }

    const mirrorResult = mirrorNativeTokenTimeSeriesToWrappedInPlace(
      historicalVolumeData as Record<string, Record<string, unknown[]>>,
    )
    if (mirrorResult.keysWritten > 0) {
      getLogger().info(
        `Mirrored native historical volume to wrapped-native keys: ${mirrorResult.keysWritten} chain(s) updated`,
      )
    }

    fs.writeFileSync(
      HISTORICAL_VOLUME_PATH,
      JSON.stringify(historicalVolumeData, null, 2),
      'utf-8'
    )
    getLogger().info(`Successfully saved historical volume data to ${HISTORICAL_VOLUME_PATH}`)

    // Calculate statistics
    const stats = calculateStatistics(
      historicalVolumeData,
      processedCount,
      updatedCount,
      skippedCount,
      errorCount,
      notFoundCount,
      subgraphErrorCount
    )

    // Log statistics
    logStatistics(stats)
  getLogger().info(`  - Skipped by token blacklist: ${skippedByTokenBlacklistCount} tokens`)
  getLogger().info(`  - Skipped by chain circuit breaker: ${skippedByChainBreakerCount} tokens`)
  } catch (error) {
    getLogger().error(`Error saving historical volume data: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }

  getLogger().info('Historical volume data generation completed!')
}

// Run the script if executed directly
if (import.meta.url === pathToFileURL(process.argv[1]).href || import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  generateHistoricalVolumeData()
    .then(() => {
      process.exit(0)
    })
    .catch((error) => {
      getLogger().error(`Script failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exit(1)
    })
}

