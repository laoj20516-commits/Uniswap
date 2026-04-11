/**
 * Script to generate historical price data from subgraph
 *
 * This script fetches historical price data from subgraph for all tokens in localTokens.json
 * and saves it to historicalPrice.json for use as a fallback data source.
 *
 * Features:
 * - Progress bar display
 * - Incremental updates (only updates missing data)
 * - Configurable batch size, delays, and other settings
 * - Schema capability caching (checks if subgraph supports priceUSD field)
 *
 * Usage:
 *   npm run generate-historical-price
 *   or
 *   tsx server/src/scripts/generateHistoricalPriceData.ts
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { ApolloClient, NormalizedCacheObject, ApolloQueryResult } from '@apollo/client'
import { createChainApolloClient } from '../graphql/client.js'
import { getChainId } from '../graphql/client.js'
import { Chain } from '../types/chain.js'
import { HistoryDuration } from '../types/graphql.js'
import type { LocalTokenDataSource, HistoricalPriceDataPointStructure } from '../types/dataSource.types.js'
import { getLogger } from '../utils/logger.js'
import { getLocalTokens } from '../graphql/services/localDataService.js'
import { fetchPriceHistoryFromCoinGecko } from '../graphql/services/tokenMarketService.js'
import { isNativeTokenAddress, getPriceFetchAddress, getNativeAddress } from '../graphql/utils/validation.js'
import { normalizeTimestampToUnix, getCurrentUnixTimestamp } from '../services/time-helpers/index.js'
import { GET_TOKEN_DAY_DATA_QUERY as GET_TOKEN_DAY_DATA_QUERY_V2, GET_TOKEN_DAY_DATA_SIMPLE_QUERY as GET_TOKEN_DAY_DATA_SIMPLE_QUERY_V2, GET_TOKEN_EXISTS_QUERY as GET_TOKEN_EXISTS_QUERY_V2, GET_TOKEN_TVL_QUERY as GET_TOKEN_TVL_QUERY_V2 } from '../graphql/queries/tokenQueries.js'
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
const chainIdMismatchWarned = new Set<string>()

function getCanonicalChainId(chain: Chain): number {
  return getChainId(chain)
}

function warnChainIdMismatchOnce(chain: Chain, rawChainId: number | string | undefined, tokenAddress: string): void {
  if (rawChainId == null) return
  const canonicalChainId = getCanonicalChainId(chain)
  const rawChainIdNumber = Number(rawChainId)
  if (!Number.isFinite(rawChainIdNumber) || rawChainIdNumber !== canonicalChainId) {
    const key = `${chain}:${tokenAddress.toLowerCase()}:${String(rawChainId)}->${canonicalChainId}`
    if (chainIdMismatchWarned.has(key)) return
    chainIdMismatchWarned.add(key)
    getLogger().warn(
      `Token chainId mismatch detected for ${chain}:${tokenAddress.substring(0, 8)}... (raw=${String(
        rawChainId
      )}, canonical=${canonicalChainId}). Using canonical chainId.`
    )
  }
}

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

// File paths
const WEB_DATA_DIR = getBackendWebDir()
const HISTORICAL_PRICE_PATH = path.join(WEB_DATA_DIR, 'historicalPrice.json')
const CONFIG_PATH = path.join(getBackendScriptsDir(), 'generateHistoricalPriceData.config.json')

// Constants
const SECONDS_PER_DAY = 86400
const DAYS_PER_WEEK = 7
const MAX_DAYS_TO_FETCH = 365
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
interface FetchResult {
  data: HistoricalPriceDataPointStructure[]
  error?: {
    type: 'NOT_FOUND' | 'SUBGRAPH_ERROR' | 'NETWORK_ERROR' | 'UNKNOWN'
    message: string
  }
}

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
 * Find token ID in subgraph
 * Returns the token ID format used by the subgraph
 *
 * Note: This function only needs to check if token exists and get its ID.
 * It doesn't need priceUSD, so we prefer GET_TOKEN_EXISTS_QUERY for efficiency.
 * However, we still try GET_TOKEN_TVL_QUERY first to cache schema capabilities.
 */
async function findTokenId(
  chainClient: ApolloClient<NormalizedCacheObject>,
  chainId: number,
  lowerAddress: string,
  chain: Chain,
  tokenAddress: string
): Promise<{ found: boolean; tokenId?: string; errorType?: string; errorMessage?: string }> {
  // Check cache first
  const cachedSupportsPriceUSD = getSubgraphSupportsPriceUSD(chain)
  const useSimplifiedQuery = cachedSupportsPriceUSD === false

  // First try with GET_TOKEN_TVL_QUERY (includes priceUSD) to cache schema capabilities,
  // fallback to GET_TOKEN_EXISTS_QUERY if priceUSD is not supported
  // Note: We don't actually need priceUSD here, but checking helps cache schema info
  let queryToUse = useSimplifiedQuery ? GET_TOKEN_EXISTS_QUERY_V2 : GET_TOKEN_TVL_QUERY_V2
  let retryWithSimplifiedQuery = false

  try {
    const result = await chainClient.query<any>({
      query: queryToUse,
      variables: { tokenId: lowerAddress },
      fetchPolicy: 'network-only',
    })

    // Check for GraphQL errors first
    if (result.errors && result.errors.length > 0) {
      const errorMessagesText = result.errors.map(e => e.message).join(' ')
      if (errorMessagesText.includes('has no field') && errorMessagesText.includes('priceUSD')) {
        if (cachedSupportsPriceUSD === null) {
          setSubgraphSchemaCache(chain, false, getSubgraphSupportsPriceUSDInDayData(chain) ?? false)
          getLogger().debug(`[Schema Cache] Cached: ${chain} does NOT support priceUSD in Token`)
        }
        retryWithSimplifiedQuery = true
      } else {
        getLogger().debug(`GraphQL error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${errorMessagesText}`)
        return {
          found: false,
          errorType: 'SUBGRAPH_ERROR',
          errorMessage: `GraphQL error: ${errorMessagesText}`,
        }
      }
    } else if (result.data?.token?.id) {
      if (cachedSupportsPriceUSD === null) {
        setSubgraphSchemaCache(chain, true, getSubgraphSupportsPriceUSDInDayData(chain) ?? false)
        getLogger().debug(`[Schema Cache] Cached: ${chain} supports priceUSD in Token`)
      }
      getLogger().debug(`Token found for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
      return {
        found: true,
        tokenId: result.data.token.id,
      }
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    if (errorMessage.includes('has no field') && errorMessage.includes('priceUSD')) {
      if (cachedSupportsPriceUSD === null) {
        setSubgraphSchemaCache(chain, false, getSubgraphSupportsPriceUSDInDayData(chain) ?? false)
        getLogger().debug(`[Schema Cache] Cached: ${chain} does NOT support priceUSD in Token`)
      }
      retryWithSimplifiedQuery = true
    } else {
      getLogger().debug(`Error querying token ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${errorMessage}`)
      return {
        found: false,
        errorType: 'NETWORK_ERROR',
        errorMessage: errorMessage,
      }
    }
  }

  // Retry with simplified query if needed
  if (retryWithSimplifiedQuery) {
    try {
      getLogger().debug(`Retrying with GET_TOKEN_EXISTS_QUERY (without priceUSD) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
      const result = await chainClient.query({
        query: GET_TOKEN_EXISTS_QUERY_V2,
        variables: { tokenId: lowerAddress },
        fetchPolicy: 'network-only',
      })

      if (result.errors && result.errors.length > 0) {
        getLogger().debug(`GraphQL error in simplified query for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${result.errors.map(e => e.message).join('; ')}`)
        return {
          found: false,
          errorType: 'SUBGRAPH_ERROR',
          errorMessage: `GraphQL error: ${result.errors.map(e => e.message).join('; ')}`,
        }
      }

      if (result.data?.token?.id) {
        getLogger().debug(`Token found (using simplified query) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... (tokenId: ${result.data.token.id})`)
        return {
          found: true,
          tokenId: result.data.token.id,
        }
      }
    } catch (error) {
      getLogger().debug(`Error in simplified query for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${error instanceof Error ? error.message : String(error)}`)
      return {
        found: false,
        errorType: 'NETWORK_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
      }
    }
  }

  getLogger().debug(`Token not found in subgraph for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
  return {
    found: false,
    errorType: 'NOT_FOUND',
    errorMessage: 'Token not found in subgraph',
  }
}

/**
 * Fetch historical price data for a token from subgraph
 *
 * This function:
 * 1. Finds the correct token ID format
 * 2. Queries tokenDayDatas from the subgraph
 * 3. Converts the data to HistoricalPriceData format (extracting priceUSD)
 *
 * @param chain - Chain enum value
 * @param tokenAddress - Token contract address
 * @param days - Number of days of historical data to fetch (max 365)
 * @returns Result with data and error information
 */
async function fetchTokenHistoricalPrice(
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

    // First, find the correct token ID format by querying the token
    // Use wrapped address for native tokens, original address for others
    const tokenIdResult = await findTokenId(chainClient, chainId, queryAddress.toLowerCase(), chain, isNative ? queryAddress : tokenAddress)
    if (!tokenIdResult.found) {
      const errorType: 'NOT_FOUND' | 'SUBGRAPH_ERROR' | 'NETWORK_ERROR' | 'UNKNOWN' =
        (tokenIdResult.errorType === 'SUBGRAPH_ERROR' ||
         tokenIdResult.errorType === 'NETWORK_ERROR' ||
         tokenIdResult.errorType === 'NOT_FOUND')
        ? tokenIdResult.errorType
        : 'NOT_FOUND'
      return {
        data: [],
        error: {
          type: errorType,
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
    let result: ApolloQueryResult<any> | null = null
    let dayData: any[] = []
    let shouldRetryWithSimple = false

    try {
      result = await chainClient.query<any>({
        query: useSimpleQuery ? GET_TOKEN_DAY_DATA_SIMPLE_QUERY_V2 : GET_TOKEN_DAY_DATA_QUERY_V2,
        variables: {
          tokenId: tokenId,
          days: Math.min(days, MAX_DAYS_TO_FETCH),
        },
        fetchPolicy: 'network-only',
      })
      dayData = result.data?.tokenDayDatas || []
      getLogger().debug(`Query tokenDayDatas for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... returned ${dayData.length} records`)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      if (errorMessage.includes('has no field') && errorMessage.includes('priceUSD')) {
        if (cachedSupportsPriceUSDInDayData === null) {
          setSubgraphSchemaCache(chain, getSubgraphSupportsPriceUSD(chain) ?? false, false)
          getLogger().debug(`[Schema Cache] Cached: ${chain} does NOT support priceUSD in tokenDayDatas`)
        }
        shouldRetryWithSimple = true
      } else {
        throw error
      }
    }

    // If we need to retry with simplified query (priceUSD not supported), do it now
    if (shouldRetryWithSimple) {
      try {
        if (cachedSupportsPriceUSDInDayData === null) {
          getLogger().debug(`Retrying tokenDayDatas with GET_TOKEN_DAY_DATA_SIMPLE_QUERY (without priceUSD) for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
        }
        result = await chainClient.query<any>({
          query: GET_TOKEN_DAY_DATA_SIMPLE_QUERY_V2,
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
      return {
        data: [],
        error: {
          type: 'NOT_FOUND',
          message: 'Token exists but has no historical price data',
        },
      }
    }

    // Convert to historical price format
    // Note: tokenDayDatas are ordered desc, so we reverse to get chronological order
    // Create a copy of the array before reversing to avoid modifying the read-only array from Apollo
    const historicalPrice: HistoricalPriceDataPointStructure[] = [...dayData]
      .reverse()
      .map((day: any): HistoricalPriceDataPointStructure | null => {
        // Extract priceUSD from tokenDayData
        const priceUSD = day.priceUSD || '0'
        const price = parseFloat(priceUSD.toString())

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
          price: !isNaN(price) && isFinite(price) && price > 0 ? price : 0,
        }
      })
      .filter((item): item is HistoricalPriceDataPointStructure => item !== null && item.price > 0) // Filter out null entries and zero prices

    // If no valid prices found, check if we used simplified query (without priceUSD)
    if (historicalPrice.length === 0) {
      const usedSimpleQuery = useSimpleQuery || shouldRetryWithSimple
      if (usedSimpleQuery) {
        getLogger().debug(`Subgraph for ${chain} (chainId: ${chainId}) does not support priceUSD field in tokenDayDatas. Query returned ${dayData.length} records but no priceUSD data available. Falling back to CoinGecko API (free tier: 30 calls/minute)...`)

        // Fallback to CoinGecko API (free tier: 30 calls/minute, 10,000 calls/month)
        try {
          const coinGeckoPriceHistory = await fetchPriceHistoryFromCoinGecko(chain, tokenAddress, HistoryDuration.Max)
          if (coinGeckoPriceHistory && coinGeckoPriceHistory.length > 0) {
            // Filter to match requested days
            const requestedDays = Math.min(days, MAX_DAYS_TO_FETCH)
            const cutoffTimestamp = getCurrentUnixTimestamp() - (requestedDays * SECONDS_PER_DAY)
            const filteredHistory = coinGeckoPriceHistory
              .filter(item => item.timestamp >= cutoffTimestamp)
              .slice(0, requestedDays) // Limit to requested days

            if (filteredHistory.length > 0) {
              getLogger().debug(`Successfully fetched ${filteredHistory.length} price data points from CoinGecko for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
              return {
                data: filteredHistory,
              }
            }
          }
          getLogger().debug(`CoinGecko API returned no data for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)
        } catch (coinGeckoError) {
          getLogger().debug(`CoinGecko API fallback failed for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...: ${coinGeckoError instanceof Error ? coinGeckoError.message : String(coinGeckoError)}`)
        }

        return {
          data: [],
          error: {
            type: 'NOT_FOUND',
            message: 'Subgraph does not support priceUSD field in tokenDayDatas, and CoinGecko fallback failed or returned no data',
          },
        }
      } else {
        getLogger().debug(`Query returned ${dayData.length} records for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}... but all priceUSD values are null, zero, or invalid`)
        return {
          data: [],
          error: {
            type: 'NOT_FOUND',
            message: 'Subgraph returned data but all prices are zero or invalid',
          },
        }
      }
    }

    getLogger().debug(`Successfully extracted ${historicalPrice.length} valid price data points from ${dayData.length} tokenDayDatas for ${chain} (chainId: ${chainId}):${tokenAddress.substring(0, 8)}...`)

    return {
      data: historicalPrice,
    }
  } catch (error) {
    const chainId = getChainId(chain)
    const apolloError = error as any

    if (apolloError?.graphQLErrors || apolloError?.networkError) {
      const graphQLErrors = apolloError.graphQLErrors?.map((e: any) => e.message || String(e)).join('; ') || ''
      const networkError = apolloError.networkError ? apolloError.networkError.message || String(apolloError.networkError) : ''

      let errorType: 'NOT_FOUND' | 'SUBGRAPH_ERROR' | 'NETWORK_ERROR' | 'UNKNOWN' = 'UNKNOWN'
      let errorMessage = apolloError.message || String(error)

      if (apolloError.graphQLErrors && apolloError.graphQLErrors.length > 0) {
        errorType = 'SUBGRAPH_ERROR'
        errorMessage = `GraphQL error: ${graphQLErrors}`
        getLogger().debug(`GraphQL error fetching historical price for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      } else if (apolloError.networkError) {
        const networkErrorMsg = networkError
        if (networkErrorMsg.includes('timeout') || networkErrorMsg.includes('ECONNREFUSED') || networkErrorMsg.includes('ENOTFOUND')) {
          errorType = 'NETWORK_ERROR'
          errorMessage = `Subgraph unavailable: ${networkErrorMsg}`
          getLogger().debug(`Subgraph unavailable for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
        } else {
          errorType = 'NETWORK_ERROR'
          errorMessage = `Network error: ${networkErrorMsg}`
          getLogger().debug(`Network error fetching historical price for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
        }
      }

      return {
        data: [],
        error: {
          type: errorType,
          message: errorMessage,
        },
      }
    } else {
      const errorMessage = error instanceof Error ? error.message : String(error)
      let errorType: 'NOT_FOUND' | 'SUBGRAPH_ERROR' | 'NETWORK_ERROR' | 'UNKNOWN' = 'UNKNOWN'
      if (errorMessage.includes('timeout') || errorMessage.includes('ECONNREFUSED') || errorMessage.includes('ENOTFOUND')) {
        errorType = 'NETWORK_ERROR'
        getLogger().debug(`Subgraph unavailable for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      } else if (errorMessage.includes('GraphQL') || errorMessage.includes('query')) {
        errorType = 'SUBGRAPH_ERROR'
        getLogger().debug(`GraphQL error fetching historical price for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
      } else {
        getLogger().debug(`Error fetching historical price for ${chain} (chainId: ${chainId}):${tokenAddress}: ${errorMessage}`)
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
async function generateHistoricalPriceData(): Promise<void> {
  const config = loadConfig()
  getLogger().info('Starting historical price data generation...')
  getLogger().info(`Configuration: batchSize=${config.batchSize}, delay=${config.delayBetweenBatches}ms, incremental=${config.incrementalUpdate}`)

  // Load existing data if incremental update is enabled
  const existingData = config.incrementalUpdate ? loadExistingData() : {}
  const historicalPriceData: Record<string, Record<string, HistoricalPriceDataPointStructure[]>> = config.incrementalUpdate ? { ...existingData } : {}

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

    if (config.chains) {
      const chain = token.chain as Chain
      const chainId = getCanonicalChainId(chain)
      const chainIdStr = String(chainId)
      const chainName = chain

      const chainConfig = config.chains[chainIdStr] || config.chains[chainName]
      if (chainConfig === false) {
        return false
      }
      if (typeof chainConfig === 'object' && chainConfig.enabled === false) {
        return false
      }
    }

    return true
  })

  // Filter tokens that need update (incremental mode)
  let tokensNeedingUpdate = config.incrementalUpdate
    ? filteredTokens.filter((token: LocalTokenDataSource) => {
        const chain = token.chain as Chain
        const address = token.address
        const chainId = getCanonicalChainId(chain)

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
      const chainIdA = String(getCanonicalChainId(chainA))
      const chainIdB = String(getCanonicalChainId(chainB))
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
  let notFoundCount = 0
  let subgraphErrorCount = 0
  let firstErrorSample: { chain: string; address: string; error: any; errorType: string } | null = null

  // Process tokens in batches
  for (let i = 0; i < tokensNeedingUpdate.length; i += config.batchSize) {
    const batch = tokensNeedingUpdate.slice(i, i + config.batchSize)
    const batchNumber = Math.floor(i / config.batchSize) + 1
    const totalBatches = Math.ceil(tokensNeedingUpdate.length / config.batchSize)

    if (!config.progressBar || !progressBar) {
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
          const result = await fetchPriceHistoryFromCoinGecko(chain, address, HistoryDuration.Day)
          if (result === null || result.length === 0) {
            fetchError = {
              type: 'NOT_FOUND',
              message: 'No price history data available',
            }
          } else {
            historicalData = result
          }
        } catch (error) {
          fetchError = {
            type: 'NETWORK_ERROR',
            message: error instanceof Error ? error.message : String(error),
          }
        }

        // Store first error sample for debugging
        if (fetchError !== null && !firstErrorSample) {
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
          if (config.incrementalUpdate && existingData[chainIdStr]?.[storageAddress]) {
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
        if (config.progressBar && progressBar) {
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
        if (config.progressBar && progressBar) {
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

    // Delay between batches to avoid rate limiting
    if (i + config.batchSize < tokensNeedingUpdate.length) {
      await new Promise(resolve => setTimeout(resolve, config.delayBetweenBatches))
    }
  }

  // Stop progress bar
  if (config.progressBar && progressBar) {
    progressBar.stop()
  }

  // Save historical price data to file
  try {
    const dir = path.dirname(HISTORICAL_PRICE_PATH)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
      getLogger().debug(`Created directory: ${dir}`)
    }

    const mirrorResult = mirrorNativeTokenTimeSeriesToWrappedInPlace(
      historicalPriceData as unknown as Record<string, Record<string, unknown[]>>,
    )
    if (mirrorResult.keysWritten > 0) {
      getLogger().info(
        `Mirrored native historical price to wrapped-native keys: ${mirrorResult.keysWritten} chain(s) updated`,
      )
    }

    fs.writeFileSync(
      HISTORICAL_PRICE_PATH,
      JSON.stringify(historicalPriceData, null, 2),
      'utf-8'
    )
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

