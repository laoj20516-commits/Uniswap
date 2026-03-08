/**
 * ConnectRPC Service
 *
 * Service layer for ConnectRPC v2 endpoints
 * Implements business logic for all ConnectRPC endpoints
 *
 * ✅ chainId 与「全部网络」约定：
 * - ExploreStats / ProtocolStats / TokenRankings 入口均使用 normalizeChainIdForRest(getChainIdFromRequest(request))，
 *   未传/空 → 返回 'ALL_NETWORKS'（constants/enabledChains ALL_NETWORKS_ARG），再传入各底层 service。
 * - 底层 exploreStatsService / protocolStatsService / tokenRankingsService 将 chainId 传给 localDataService，
 *   由 localDataService 识别 'ALL_NETWORKS' 并返回全量数据。
 */

import logger from '../utils/logger.js'

/** 从请求中取 chainId，兼容 camelCase (chainId) 与 snake_case (chain_id)，供 normalizeChainIdForRest 使用 */
function getChainIdFromRequest(request: Record<string, unknown> | undefined): string | number | null | undefined {
  if (!request) return undefined
  const v = request.chainId ?? request.chain_id
  return v as string | number | null | undefined
}
import { getExploreStats } from './exploreStatsService.js'
import { getTokenRankings } from './tokenRankingsService.js'
import { getProtocolStats } from './protocolStatsService.js'
import { getSearchTokens } from './searchTokensService.js'
import { getPair } from './getPairService.js'
import { validateExploreStatsResponseLightweight } from './exploreStatsValidation.js'
import { loadExploreStatsConfig, type ExploreStatsConfig } from './config/exploreStatsConfig.js'
import { normalizeChainIdForRest } from '../constants/enabledChains.js'
import { CHAIN_TO_CHAIN_ID } from '../graphql/client.js'
import { Chain } from '../types/chain.js'
import type { ChainId } from '@uniswap/sdk-core'
import type { LocalTokenData } from './exploreStatsService.types.js'
import { getMultipleTokenProjectData, type TokenProjectData } from '../graphql/services/tokenProjectService.js'
import { getProxiedImageUrl } from '../utils/getTokenProject.js'
import { getTokenFullyDilutedValuation } from '../graphql/services/tokenMarketService.js'
import { Currency } from '../types/graphql.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { getLocalToken } from '../graphql/services/localDataService.js'
import { RankingType, loadTokenRankingsConfig, type TokenRankingsConfig } from './config/tokenRankingsConfig.js'
// Import ConnectRPC request types from centralized type definitions (for type annotations)
// Response types are imported below with Type suffix for consistency
import type {
  ExploreStatsRequest,
  ProtocolStatsRequest,
  TokenRankingsRequest,
  GetPairRequest,
  GetPositionRequest,
  GetRewardsRequest,
  ListPoolsRequest,
  ListPositionsRequest,
  SearchTokensRequest,
  ProxyRequest,
} from '../types/connectrpc.js'

// Import runtime classes directly from protobuf packages (needed for constructors)
// These are used as values (new TokenRankingsStat(), etc.), not just types
import {
  TokenRankingsStat,
  TokenRankingsList,
  TokenRankingsResponse,
  FeeData as FeeDataProtobuf,
  ProtectionInfo as ProtectionInfoProtobuf,
  ExploreStatsResponse as ExploreStatsResponseProtobuf,
  ProtocolStatsResponse as ProtocolStatsResponseProtobuf,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb.js'
// SearchTokensResponse, SearchToken, and FeeData are now only used in searchTokensService.ts
// We keep SearchTokensResponse import for type compatibility

// Import response types for type annotations (using type aliases for consistency)
// Note: ExploreStatsResponse and ProtocolStatsResponse are already imported above from connectrpc.ts
// We create type aliases for consistency with other response types
import type {
  ExploreStatsResponse as ExploreStatsResponseType,
  ProtocolStatsResponse as ProtocolStatsResponseType,
  TokenRankingsResponse as TokenRankingsResponseType,
  GetPairResponse as GetPairResponseType,
  GetPositionResponse as GetPositionResponseType,
  GetRewardsResponse as GetRewardsResponseType,
  ListPoolsResponse as ListPoolsResponseType,
  ListPositionsResponse as ListPositionsResponseType,
  SearchTokensResponse as SearchTokensResponseType,
  ProxyResponse as ProxyResponseType,
} from '../types/connectrpc.js'
import type { PartialMessageCompat } from '../utils/protobufTypes.js'
import type { ExploreStatsResponse as ExploreStatsResponseForValidation } from './exploreStatsService.types.js'

// ============================================================================
// Helper Functions for Type-Safe Conversions
// ============================================================================

/**
 * Type guard to check if an object matches ExploreStatsResponseForValidation structure
 * More strict validation to avoid type assertions
 */
function isExploreStatsResponseForValidation(
  value: unknown
): value is ExploreStatsResponseForValidation {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const obj = value as Record<string, unknown>

  // Check for stats property
  if (!('stats' in obj) || typeof obj.stats !== 'object' || obj.stats === null) {
    return false
  }

  const stats = obj.stats as Record<string, unknown>

  // Check for required stats properties (at least one should exist)
  const hasPoolStats =
    (Array.isArray(stats.poolStats) && stats.poolStats.length > 0) ||
    (Array.isArray(stats.poolStatsV2) && stats.poolStatsV2.length > 0) ||
    (Array.isArray(stats.poolStatsV3) && stats.poolStatsV3.length > 0) ||
    (Array.isArray(stats.poolStatsV4) && stats.poolStatsV4.length > 0) ||
    (Array.isArray(stats.tokenStats) && stats.tokenStats.length > 0)

  return hasPoolStats
}

/**
 * Type-safe helper to convert protobuf response to validation format
 * Uses strict type guards to avoid type assertions
 */
function toValidationFormat(
  response: ExploreStatsResponseProtobuf | { stats: unknown }
): ExploreStatsResponseForValidation {
  // If it's a protobuf object, convert to JSON first
  if (typeof (response as ExploreStatsResponseProtobuf).toJson === 'function') {
    const protobufResponse = response as ExploreStatsResponseProtobuf
    const jsonResponse = protobufResponse.toJson()

    // Use strict type guard - if it fails, the structure doesn't match
    if (isExploreStatsResponseForValidation(jsonResponse)) {
      return jsonResponse
    }

    // If type guard fails, log error and create a valid structure
    logger.warn('toValidationFormat: JSON response does not match expected structure, creating fallback')
    // Create a minimal valid structure
    // Extract tokenStats if available, otherwise use empty array
    let tokenStats: LocalTokenData[] = []
    if (typeof jsonResponse === 'object' && jsonResponse !== null && 'stats' in jsonResponse) {
      const statsObj = (jsonResponse as { stats?: { tokenStats?: unknown[] } }).stats
      if (statsObj && Array.isArray(statsObj.tokenStats)) {
        // Filter to ensure only valid LocalTokenData objects are included
        tokenStats = statsObj.tokenStats.filter((item): item is LocalTokenData =>
          typeof item === 'object' && item !== null
        ) as LocalTokenData[]
      }
    }

    return {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats,
      },
    }
  }

  // Otherwise, it's already a plain object matching the validation format
  if (isExploreStatsResponseForValidation(response)) {
    return response
  }

  // If validation fails, create a minimal valid structure
  logger.warn('toValidationFormat: Response does not match expected structure, creating fallback')
  return {
    stats: {
      poolStats: [],
      poolStatsV2: [],
      poolStatsV3: [],
      poolStatsV4: [],
      tokenStats: [],
    },
  }
}

/**
 * Helper function to safely convert Amount value from string to number
 * Protobuf Amount.value expects number, but our PoolStats uses string
 */
function convertAmountValue(value: string | number | unknown): number {
  if (typeof value === 'number') {
    return isNaN(value) || !isFinite(value) ? 0 : value
  }
  if (typeof value === 'string') {
    const numValue = parseFloat(value)
    return isNaN(numValue) || !isFinite(numValue) ? 0 : numValue
  }
  return 0
}

/**
 * Helper function to safely convert numeric value to number
 * Handles string, number, or unknown types
 */
function convertNumericValue(value: string | number | unknown): number {
  if (typeof value === 'number') {
    return isNaN(value) || !isFinite(value) ? 0 : Math.max(0, Math.floor(value))
  }
  if (typeof value === 'string') {
    const numValue = parseFloat(value)
    return isNaN(numValue) || !isFinite(numValue) ? 0 : Math.max(0, Math.floor(numValue))
  }
  return 0
}

/**
 * Helper function to convert token object for protobuf compatibility
 * Ensures decimals is a number (protobuf expects integer)
 */
function convertTokenForProtobuf(token: unknown): Record<string, unknown> | null {
  if (!token || typeof token !== 'object') {
    return null
  }

  const tokenObj = token as Record<string, unknown>
  const converted: Record<string, unknown> = { ...tokenObj }

  // Convert decimals to number (protobuf expects integer, 0-255 range)
  if ('decimals' in converted) {
    const decimalsValue = convertNumericValue(converted.decimals)
    // Ensure decimals is within valid range (0-255)
    converted.decimals = Math.max(0, Math.min(255, decimalsValue))
  }

  return converted
}

/**
 * Convert PoolStats Amount value from string to number for protobuf compatibility
 * Protobuf Amount.value expects number, but our PoolStats uses string
 * Also ensures txCount is a number (protobuf expects integer)
 * Converts token0 and token1 decimals fields to numbers
 */
function convertPoolStatsForProtobuf(poolStats: Array<{ totalLiquidity?: { value: string | number }; volume1Day?: { value: string | number } | undefined; volume30Day?: { value: string | number } | undefined; txCount?: string | number | unknown; token0?: unknown; token1?: unknown; [key: string]: unknown }>): Array<Record<string, unknown>> {
  return poolStats.map((pool) => {
    const converted: Record<string, unknown> = { ...pool }

    // Convert totalLiquidity.value from string to number
    if (converted.totalLiquidity && typeof converted.totalLiquidity === 'object' && converted.totalLiquidity !== null && 'value' in converted.totalLiquidity) {
      const amountObj = converted.totalLiquidity as { value: string | number | unknown; [key: string]: unknown }
      converted.totalLiquidity = {
        ...amountObj,
        value: convertAmountValue(amountObj.value),
      }
    }

    // Convert volume1Day.value from string to number
    if (converted.volume1Day && typeof converted.volume1Day === 'object' && converted.volume1Day !== null && 'value' in converted.volume1Day) {
      const amountObj = converted.volume1Day as { value: string | number | unknown; [key: string]: unknown }
      converted.volume1Day = {
        ...amountObj,
        value: convertAmountValue(amountObj.value),
      }
    }

    // Convert volume30Day.value from string to number
    if (converted.volume30Day && typeof converted.volume30Day === 'object' && converted.volume30Day !== null && 'value' in converted.volume30Day) {
      const amountObj = converted.volume30Day as { value: string | number | unknown; [key: string]: unknown }
      converted.volume30Day = {
        ...amountObj,
        value: convertAmountValue(amountObj.value),
      }
    }

    // Convert txCount to number (protobuf expects integer)
    // Handle both camelCase (txCount) and snake_case (tx_count) field names
    if ('txCount' in converted) {
      converted.txCount = convertNumericValue(converted.txCount)
    }
    if ('tx_count' in converted) {
      converted.tx_count = convertNumericValue(converted.tx_count)
    }

    // Convert token0 decimals to number
    if ('token0' in converted && converted.token0 !== null && converted.token0 !== undefined) {
      converted.token0 = convertTokenForProtobuf(converted.token0)
    }

    // Convert token1 decimals to number
    if ('token1' in converted && converted.token1 !== null && converted.token1 !== undefined) {
      converted.token1 = convertTokenForProtobuf(converted.token1)
    }

    return converted
  })
}

/**
 * Type-safe helper to create protobuf message from data
 * Uses structural typing to avoid 'as any' while maintaining type safety
 * Converts PoolStats Amount values from string to number for protobuf compatibility
 */
function createExploreStatsResponseProtobuf(
  data: { stats: unknown }
): ExploreStatsResponseProtobuf {
  // Convert PoolStats Amount values from string to number for protobuf compatibility
  const stats = data.stats as Record<string, unknown>
  const convertedStats: Record<string, unknown> = { ...stats }

  // Convert all poolStats arrays
  if (Array.isArray(convertedStats.poolStats)) {
    convertedStats.poolStats = convertPoolStatsForProtobuf(convertedStats.poolStats as Array<{ totalLiquidity?: { value: string | number }; volume1Day?: { value: string | number } | undefined; volume30Day?: { value: string | number } | undefined; [key: string]: unknown }>)
  }
  if (Array.isArray(convertedStats.poolStatsV2)) {
    convertedStats.poolStatsV2 = convertPoolStatsForProtobuf(convertedStats.poolStatsV2 as Array<{ totalLiquidity?: { value: string | number }; volume1Day?: { value: string | number } | undefined; volume30Day?: { value: string | number } | undefined; [key: string]: unknown }>)
  }
  if (Array.isArray(convertedStats.poolStatsV3)) {
    convertedStats.poolStatsV3 = convertPoolStatsForProtobuf(convertedStats.poolStatsV3 as Array<{ totalLiquidity?: { value: string | number }; volume1Day?: { value: string | number } | undefined; volume30Day?: { value: string | number } | undefined; [key: string]: unknown }>)
  }
  if (Array.isArray(convertedStats.poolStatsV4)) {
    convertedStats.poolStatsV4 = convertPoolStatsForProtobuf(convertedStats.poolStatsV4 as Array<{ totalLiquidity?: { value: string | number }; volume1Day?: { value: string | number } | undefined; volume30Day?: { value: string | number } | undefined; [key: string]: unknown }>)
  }

  // Protobuf constructor accepts PartialMessage, which allows partial data
  // We use structural typing: the data structure matches at runtime
  // The converted stats structure matches protobuf ExplorerStats at runtime
  // We've converted Amount.value from string to number, so the structure is compatible
  // Use two-step type conversion for safety (Record -> unknown -> PartialMessageCompat)
  const protobufData = {
    stats: convertedStats,
  } as unknown as PartialMessageCompat<ExploreStatsResponseProtobuf>
  return new ExploreStatsResponseProtobuf(protobufData)
}

/**
 * Type guard to check if an object can be used as ExploreStatsResponseType
 * This checks the structure matches what ConnectRPC expects
 */
function isValidExploreStatsResponseStructure(
  value: unknown
): value is { stats: { poolStats?: unknown[]; poolStatsV2?: unknown[]; poolStatsV3?: unknown[]; poolStatsV4?: unknown[]; tokenStats?: unknown[] } } {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const obj = value as Record<string, unknown>

  // Check for stats property
  if (!('stats' in obj) || typeof obj.stats !== 'object' || obj.stats === null) {
    return false
  }

  const stats = obj.stats as Record<string, unknown>

  // Check that stats has at least one of the expected properties
  return (
    'poolStats' in stats ||
    'poolStatsV2' in stats ||
    'poolStatsV3' in stats ||
    'poolStatsV4' in stats ||
    'tokenStats' in stats
  )
}

/**
 * Type-safe helper to convert plain response to ExploreStatsResponseType
 * Used in fallback scenarios when protobuf creation fails
 *
 * Note: This function creates a protobuf instance from the plain object.
 * The route layer will handle serialization correctly using toJson().
 *
 * We use a type guard to ensure the structure is valid, then create a protobuf instance.
 * The constructor accepts PartialMessage which allows partial data, so we can safely pass
 * the response structure directly.
 */
function toExploreStatsResponseType(
  response: { stats: unknown }
): ExploreStatsResponseType {
  // Validate structure using type guard
  if (!isValidExploreStatsResponseStructure(response)) {
    logger.warn('toExploreStatsResponseType: Response structure invalid, creating minimal response')
    // Create a minimal valid structure - protobuf constructor accepts partial messages
    const minimalResponse = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [],
      },
    }
    // Create protobuf instance - constructor accepts PartialMessage (any object with matching structure)
    return createExploreStatsResponseProtobuf(minimalResponse)
  }

  // Structure is valid, create protobuf instance using the same helper
  // The response structure matches what protobuf expects at runtime
  return createExploreStatsResponseProtobuf(response)
}

// ============================================================================
// Explore Stats Service
// ============================================================================

/**
 * Get explore statistics
 *
 * Uses PartialMessage from @bufbuild/protobuf for proper type safety.
 * The PartialMessageCompat helper type works around ESM/CJS module incompatibility.
 *
 * @param request ExploreStatsRequest (partial message)
 * @returns ExploreStatsResponse (from @uniswap/client-explore protobuf)
 */
export async function getExploreStatsService(
  request?: PartialMessageCompat<ExploreStatsRequest>,
  configOverride?: Partial<ExploreStatsConfig>
): Promise<ExploreStatsResponseType> {
  try {
    // Load configuration (can be overridden by env and by request via configOverride from route)
    const config: ExploreStatsConfig = { ...loadExploreStatsConfig(), ...configOverride }

    // 与前端约定一致：chainId 为 string（数字链 ID 或 'ALL_NETWORKS'）；未传/空 → 全部网络聚合
    const chainId = normalizeChainIdForRest(getChainIdFromRequest(request as Record<string, unknown>))

    if (config.enableDetailedLogging) {
      logger.debug('getExploreStatsService: Request received', {
        chainId,
        hasRequest: !!request,
        config: {
          poolLimit: config.defaultPoolLimit,
          tokenLimit: config.defaultTokenLimit,
          enableCache: config.enableCache,
          enableValidation: config.enableValidation,
        },
      })
    }

    const stats = await getExploreStats(chainId, config)

    if (!stats) {
      throw new Error('Failed to fetch explore stats')
    }

    // Convert to ConnectRPC protobuf format
    // Protobuf ExplorerStats only supports: poolStats, poolStatsV2, poolStatsV3, poolStatsV4, tokenStats
    // Remove unsupported fields: tokenStatsV2, tokenStatsV3, tokenStatsV4
    // Keep all required tokenStats fields since we're returning plain JSON (not protobuf)
    const cleanTokenStats = Array.isArray(stats.stats.tokenStats)
      ? stats.stats.tokenStats.map((token: LocalTokenData) => {
          // Return token with all fields intact since we're using JSON encoding
          // Frontend expects these fields: chain, address, symbol, name, decimals, price,
          // volume1Day, volume1Hour, volume1Week, volume1Month, volume1Year,
          // pricePercentChange1Day, pricePercentChange1Hour, fullyDilutedValuation, logo, project
          return {
            ...token,
            // Ensure pricePercentChange1Day exists (frontend expects this field name)
            pricePercentChange1Day: token.pricePercentChange1Day ?? token.pricePercentChange24H,
          }
        })
      : []

    const cleanStatsData = {
      poolStats: Array.isArray(stats.stats.poolStats) ? stats.stats.poolStats : [],
      poolStatsV2: Array.isArray(stats.stats.poolStatsV2) ? stats.stats.poolStatsV2 : [],
      poolStatsV3: Array.isArray(stats.stats.poolStatsV3) ? stats.stats.poolStatsV3 : [],
      poolStatsV4: Array.isArray(stats.stats.poolStatsV4) ? stats.stats.poolStatsV4 : [],
      tokenStats: cleanTokenStats,
    }

    // Create protobuf message instance for better type safety and validation
    // Protobuf provides:
    // 1. Type safety: Validates field types at runtime
    // 2. Automatic validation: Checks required fields
    // 3. Better serialization: toJson() method handles all edge cases
    // 4. Backward compatibility: Supports field versioning
    // Note: We use PartialMessageCompat to create protobuf objects without 'as any'
    // LocalTokenData structure matches protobuf TokenStats at runtime, so this is safe
    try {
      // Use type-safe helper to create protobuf message
      // The cleanStatsData structure matches the protobuf ExplorerStats structure at runtime
      const explorerStatsResponse = createExploreStatsResponseProtobuf({
        stats: cleanStatsData,
      })

      // Validate response (lightweight validation for production)
      // Convert protobuf to plain object for validation using type-safe helper
      const plainResponseForValidation = toValidationFormat(explorerStatsResponse)
      const explorerStatsResponseValidation = validateExploreStatsResponseLightweight(plainResponseForValidation);
      if (!explorerStatsResponseValidation.valid) {
        logger.warn('getExploreStatsService: Response validation failed', {
          error: explorerStatsResponseValidation.error,
          tokenStatsCount: cleanTokenStats.length,
          poolStatsCount: cleanStatsData.poolStats.length,
        })
      }

      logger.info('getExploreStatsService: Returning protobuf message object', {
        tokenStatsCount: cleanTokenStats.length,
        poolStatsCount: cleanStatsData.poolStats.length,
        validationPassed: explorerStatsResponseValidation.valid,
        hasToJson: typeof explorerStatsResponse.toJson === 'function',
        sampleToken: cleanTokenStats[0] ? {
          chain: cleanTokenStats[0].chain,
          address: cleanTokenStats[0].address,
          symbol: cleanTokenStats[0].symbol,
          name: cleanTokenStats[0].name,
          hasPrice: !!cleanTokenStats[0].price,
          hasVolume1Day: !!cleanTokenStats[0].volume1Day,
          hasPricePercentChange1Day: !!cleanTokenStats[0].pricePercentChange1Day,
          hasFullyDilutedValuation: !!cleanTokenStats[0].fullyDilutedValuation,
        } : null,
      })

      // Return protobuf message object
      // ConnectRPC route layer will call toJson() if needed for JSON encoding
      return explorerStatsResponse as ExploreStatsResponseType
    } catch (error) {
      // Fallback to plain object if protobuf creation fails (e.g., unknown fields)
      logger.warn('getExploreStatsService: Failed to create protobuf message, falling back to plain object', {
        error: error instanceof Error ? error.message : String(error),
        tokenStatsCount: cleanTokenStats.length,
        poolStatsCount: cleanStatsData.poolStats.length,
      })

      const plainResponse = {
        stats: cleanStatsData,
      }

      // Validate response (lightweight validation for production)
      const explorerStatsResponseValidation = validateExploreStatsResponseLightweight(plainResponse);
      if (!explorerStatsResponseValidation.valid) {
        logger.warn('getExploreStatsService: Response validation failed', {
          error: explorerStatsResponseValidation.error,
        })
      }

      // Return plain object as fallback using type-safe helper
      return toExploreStatsResponseType(plainResponse)
    }

  } catch (error) {
    logger.error('Error in getExploreStatsService:', error)
    throw error
  }
}

/**
 * Get protocol statistics
 * @param request ProtocolStatsRequest
 * @returns ProtocolStatsResponse
 */
export async function getProtocolStatsService(
  request: Partial<ProtocolStatsRequest>,
  configOverride?: Partial<import('./config/protocolStatsConfig.js').ProtocolStatsConfig>
): Promise<ProtocolStatsResponseType> {
  try {
    const chainId = normalizeChainIdForRest(getChainIdFromRequest(request as Record<string, unknown>))

    // Load configuration (can be overridden by request via configOverride from route)
    const { loadProtocolStatsConfig } = await import('./config/protocolStatsConfig.js')
    const config = { ...loadProtocolStatsConfig(), ...configOverride }

    // Get aggregated protocol stats from local pools data
    const stats = await getProtocolStats(chainId, config)

    // Ensure all required fields exist and have correct structure
    // Frontend expects: { dailyProtocolTvl: { v2, v3, v4 }, historicalProtocolVolume: { Month: { v2, v3, v4 } } }
    const dailyProtocolTvl = {
      v2: Array.isArray(stats.dailyProtocolTvl?.v2) ? stats.dailyProtocolTvl.v2 : [],
      v3: Array.isArray(stats.dailyProtocolTvl?.v3) ? stats.dailyProtocolTvl.v3 : [],
      v4: Array.isArray(stats.dailyProtocolTvl?.v4) ? stats.dailyProtocolTvl.v4 : [],
    }

    const historicalProtocolVolume = {
      Month: {
        v2: Array.isArray(stats.historicalProtocolVolume?.Month?.v2) ? stats.historicalProtocolVolume.Month.v2 : [],
        v3: Array.isArray(stats.historicalProtocolVolume?.Month?.v3) ? stats.historicalProtocolVolume.Month.v3 : [],
        v4: Array.isArray(stats.historicalProtocolVolume?.Month?.v4) ? stats.historicalProtocolVolume.Month.v4 : [],
      },
    }

    // Validate that timestamp and value are numbers (not strings)
    interface TimestampedAmount {
      timestamp?: number | string
      value?: number | string
    }
    const validateTimestampedAmount = (item: TimestampedAmount): boolean => {
      return (
        typeof item.timestamp === 'number' &&
        typeof item.value === 'number' &&
        !isNaN(item.timestamp) &&
        !isNaN(item.value) &&
        isFinite(item.timestamp) &&
        isFinite(item.value)
      )
    }

    // Validate all arrays
    const validateArray = (arr: TimestampedAmount[]): boolean => {
      return arr.every(validateTimestampedAmount)
    }

    const isValid =
      validateArray(dailyProtocolTvl.v2) &&
      validateArray(dailyProtocolTvl.v3) &&
      validateArray(dailyProtocolTvl.v4) &&
      validateArray(historicalProtocolVolume.Month.v2) &&
      validateArray(historicalProtocolVolume.Month.v3) &&
      validateArray(historicalProtocolVolume.Month.v4)

    if (!isValid && config.enableDetailedLogging) {
      logger.warn('getProtocolStatsService: Invalid data types detected in response', {
        chainId,
        sampleTvlV2: dailyProtocolTvl.v2[0],
        sampleVolumeV2: historicalProtocolVolume.Month.v2[0],
      })
    }

    if (config.enableDetailedLogging) {
      logger.info('getProtocolStatsService: Protocol stats returned', {
        chainId,
        tvlV2Count: dailyProtocolTvl.v2.length,
        tvlV3Count: dailyProtocolTvl.v3.length,
        tvlV4Count: dailyProtocolTvl.v4.length,
        volumeV2Count: historicalProtocolVolume.Month.v2.length,
        volumeV3Count: historicalProtocolVolume.Month.v3.length,
        volumeV4Count: historicalProtocolVolume.Month.v4.length,
        isValid,
        sampleTvlV2: dailyProtocolTvl.v2[0] || null,
        sampleVolumeV2: historicalProtocolVolume.Month.v2[0] || null,
      })
    }

    // Create protobuf message instance for better type safety and validation
    // Protobuf provides automatic validation and better serialization
    try {
      const response = new ProtocolStatsResponseProtobuf({
        dailyProtocolTvl,
        historicalProtocolVolume,
      })

      return response as ProtocolStatsResponseType
    } catch (error) {
      // Fallback to plain object if protobuf creation fails
      logger.warn('getProtocolStatsService: Failed to create protobuf message, falling back to plain object', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
      })

      const plainResponse = {
        dailyProtocolTvl,
        historicalProtocolVolume,
      }

      return plainResponse as ProtocolStatsResponseType
    }
  } catch (error) {
    logger.error('Error in getProtocolStatsService:', error)
    throw error
  }
}

/**
 * Helper function to find Chain from chainId without type assertions
 * @param chainId - Chain ID number
 * @returns Chain enum value or null if not found
 */
function findChainFromChainId(chainId: number): Chain | null {
  for (const [chain, id] of Object.entries(CHAIN_TO_CHAIN_ID) as Array<[Chain, ChainId]>) {
    if (id === chainId) {
      return chain
    }
  }
  return null
}

/**
 * Type guard to check if a value is a valid Chain enum
 */
function isValidChain(value: unknown): value is Chain {
  return typeof value === 'string' && value in CHAIN_TO_CHAIN_ID
}

/**
 * Convert server Chain enum to protobuf Chain enum string
 * Protobuf Chain enum values match GraphQL Chain enum values (uppercase strings)
 *
 * @param chain - Chain enum value or string (case-insensitive)
 * @returns Valid Chain enum string in uppercase format
 * @throws Error if chain is invalid or cannot be converted
 */
function toProtobufChain(chain: string | Chain | null | undefined): Chain {
  // Handle null/undefined
  if (!chain) {
    throw new Error('toProtobufChain: Chain cannot be null or undefined')
  }

  // If already a Chain enum value, validate and return
  if (typeof chain === 'string') {
    // Convert to uppercase to match enum values
    const chainUpper = chain.toUpperCase() as Chain

    // Validate that it's a valid Chain enum value
    const validChains: Chain[] = [
      Chain.Arbitrum,
      Chain.ArbitrumSepolia,
      Chain.AstrochainSepolia,
      Chain.Avalanche,
      Chain.Base,
      Chain.BaseSepolia,
      Chain.Blast,
      Chain.Bnb,
      Chain.Celo,
      Chain.Ethereum,
      Chain.EthereumGoerli,
      Chain.EthereumSepolia,
      Chain.MonadTestnet,
      Chain.Optimism,
      Chain.Polygon,
      Chain.Soneium,
      Chain.Unichain,
      Chain.UnknownChain,
      Chain.Worldchain,
      Chain.Zksync,
      Chain.Zora,
      Chain.Solana,
    ]

    if (!validChains.includes(chainUpper)) {
      throw new Error(
        `toProtobufChain: Invalid chain "${chain}". Must be one of: ${validChains.join(', ')}`
      )
    }

    return chainUpper
  }

  // If it's already a Chain enum (shouldn't happen with current types, but handle for safety)
  return chain as Chain
}

/**
 * Get token rankings
 * @param request TokenRankingsRequest
 * @returns TokenRankingsResponse
 */
export async function getTokenRankingsService(
  request: Partial<TokenRankingsRequest>,
  configOverride?: Partial<TokenRankingsConfig>
): Promise<TokenRankingsResponseType> {
  try {
    // Config can be overridden by request (route builds configOverride from request body)
    const config: TokenRankingsConfig = { ...loadTokenRankingsConfig(), ...configOverride }
    const chainId = normalizeChainIdForRest(getChainIdFromRequest(request as Record<string, unknown>))
    const limit = Math.min(config.defaultLimit, config.maxLimit)

    logger.info('getTokenRankingsService: Starting', {
      chainId,
      limit,
      fromRequest: !!configOverride?.defaultLimit,
    })

    // Fetch token rankings from service (with caching support)
    const tokens = await getTokenRankings(chainId, limit, config)

    // Prepare token contract list for batch fetching project data (for logos)
    const tokenContractList = tokens
      .filter((token) => token.id && token.symbol && token.name && token.decimals !== null)
      .map((token) => {
        const tokenIdParts: string[] = token.id?.split(':') || [];
        // Use type guard to safely check if token.chain is a valid Chain
        let chain: Chain = (token.chain && isValidChain(token.chain)) ? token.chain : Chain.Ethereum; // Default to Ethereum
        let address: string = '';

        if (tokenIdParts.length > 1) {
          // Format: "chainId:address"
          const chainIdStr: string = tokenIdParts[0];
          const chainIdNum: number = parseInt(chainIdStr, 10);
          address = tokenIdParts[1]?.toLowerCase() || '';
          if (!Number.isNaN(chainIdNum)) {
            const foundChain = findChainFromChainId(chainIdNum);
            if (foundChain) {
              chain = foundChain;
            }
          }
        } else {
          // Format: just "address"
          address = token.id?.toLowerCase() || '';
        }

        // Validate and normalize chain using toProtobufChain
        try {
          chain = toProtobufChain(chain);
        } catch (error) {
          // If chain validation fails, use default
          logger.warn('getTokenRankingsService: Invalid chain, using Ethereum as default', {
            originalChain: chain,
            tokenId: token.id,
            error: error instanceof Error ? error.message : String(error),
          });
          chain = Chain.Ethereum;
        }

        return { chain, address };
      })

    // Batch fetch token project data for logos
    const projectDataMap = await getMultipleTokenProjectData(tokenContractList)

    // Convert tokens to TokenRankingsStat protobuf messages
    // First, fetch all FDV data in parallel for better performance
    const tokenStatsWithFdv = await Promise.all(
      tokens
        .filter((token) => {
          // Filter out tokens with missing required fields
          return token.id && token.symbol && token.name && token.decimals !== null
        })
        .map(async (token) => {
        // Extract chain and address from token data
        // Token ID format from subgraph: "chainId:address" or just "address"
        const tokenIdParts: string[] = token.id?.split(':') || [];
        // Use type guard to safely check if token.chain is a valid Chain
        let chain: Chain = (token.chain && isValidChain(token.chain)) ? token.chain : Chain.Ethereum; // Default to Ethereum
        let address: string = '';

        if (tokenIdParts.length > 1) {
          // Format: "chainId:address"
          const chainIdStr: string = tokenIdParts[0];
          const chainIdNum: number = parseInt(chainIdStr, 10);
          address = tokenIdParts[1]?.toLowerCase() || '';
          if (!Number.isNaN(chainIdNum)) {
            // Find chain by chainId using helper function (no type assertion needed)
            const foundChain = findChainFromChainId(chainIdNum);
            if (foundChain) {
              chain = foundChain;
            }
          }
        } else {
          // Format: just "address"
          address = token.id?.toLowerCase() || '';
        }

        // Validate and normalize chain using toProtobufChain before creating protobuf message
        try {
          chain = toProtobufChain(chain);
        } catch (error) {
          // If chain validation fails, use default
          logger.warn('getTokenRankingsService: Invalid chain, using Ethereum as default', {
            originalChain: chain,
            tokenId: token.id,
            error: error instanceof Error ? error.message : String(error),
          });
          chain = Chain.Ethereum;
        }

      // Get project data for logo
      const key = `${chain}:${address}`;
      const projectData: TokenProjectData | null | undefined = projectDataMap.get(key) ?? null;
      const logoUrl: string | null | undefined = projectData?.logo?.url || undefined;
      const proxiedLogoUrl: string | null | undefined = logoUrl ? getProxiedImageUrl(logoUrl) : undefined;

      // Get local token data for feeData and protectionInfo
      // 仅 chain 时只传 chain，否则传 (chain, address)
      const localToken = AddressValidator.isChainOnlyForLookup(address) ? getLocalToken(chain) : getLocalToken(chain, address);

      // Parse numeric values from token data
      // TokenData from tokenRankingsService only has basic fields (priceUSD, volumeUSD, totalValueLockedUSD)
      const priceUSD = token.priceUSD ? parseFloat(token.priceUSD.toString()) : null
      const volumeUSD = token.volumeUSD ? parseFloat(token.volumeUSD.toString()) : null
      const totalValueLockedUSD = token.totalValueLockedUSD ? parseFloat(token.totalValueLockedUSD.toString()) : null
      const txCount = token.txCount ? parseFloat(token.txCount.toString()) : 0

      // Fetch fullyDilutedValuation from tokenMarketService (with caching)
      // This will use CoinGecko API or cached data
      let fullyDilutedValuationUSD: number | null = null
      try {
        const fdv = await getTokenFullyDilutedValuation(chain, address, Currency.Usd as Currency)
        if (fdv && fdv.value !== null && fdv.value !== undefined) {
          fullyDilutedValuationUSD = typeof fdv.value === 'number' ? fdv.value : parseFloat(String(fdv.value))
          if (isNaN(fullyDilutedValuationUSD) || !isFinite(fullyDilutedValuationUSD) || fullyDilutedValuationUSD < 0) {
            fullyDilutedValuationUSD = null
          }
        }
      } catch (error) {
        logger.debug('getTokenRankingsService: Failed to fetch FDV', {
          chain,
          address,
          error: error instanceof Error ? error.message : String(error),
        })
        // Continue without FDV - it's optional
      }

      return {
        token,
        chain,
        address,
        priceUSD,
        volumeUSD,
        totalValueLockedUSD,
        fullyDilutedValuationUSD,
        txCount,
        projectData,
        proxiedLogoUrl,
        localToken,
      }
      })
    )

    // Now convert to TokenRankingsStat
    const tokenStats: TokenRankingsStat[] = tokenStatsWithFdv.map(
      ({ token, chain, address, priceUSD, volumeUSD, totalValueLockedUSD, fullyDilutedValuationUSD, proxiedLogoUrl, projectData, localToken }) => {
        // Use already parsed numeric values from previous step (no need to re-parse)
        // Note: txCount is not included in TokenRankingsStat, but is used later for popularity ranking

      // Create Amount objects for protobuf (if values are valid)
      // Protobuf Amount type structure: { value: number, currency: string }
      interface AmountProtobuf {
        value: number
        currency: string
      }

      const createAmount = (value: number | null): AmountProtobuf | undefined => {
        if (value !== null && !isNaN(value) && isFinite(value) && value >= 0) {
          return { value, currency: 'USD' }
        }
        return undefined
      }

      const price = createAmount(priceUSD)
      const volume1Day = createAmount(volumeUSD)
      const totalValueLocked = createAmount(totalValueLockedUSD)
      const fullyDilutedValuation = createAmount(fullyDilutedValuationUSD)

      // Validate and normalize chain using toProtobufChain before creating protobuf message
      // Note: chain is already validated above, but we validate again here for safety
      let protobufChain: Chain;
      try {
        protobufChain = toProtobufChain(chain);
      } catch (error) {
        // If chain validation fails, use default
        logger.warn('getTokenRankingsService: Invalid chain in stat creation, using Ethereum as default', {
          originalChain: chain,
          tokenId: token.id,
          error: error instanceof Error ? error.message : String(error),
        });
        protobufChain = Chain.Ethereum;
      }

      // Extract safetyLevel from projectData (frontend expects this field)
      // Protobuf SafetyLevel is a string enum: 'VERIFIED' | 'MEDIUM_WARNING' | 'STRONG_WARNING' | 'BLOCKED'
      // GraphQL SafetyLevel matches these values exactly
      const safetyLevel: string | undefined = projectData?.safetyLevel || undefined

      // Extract feeData from localToken if available (optional field)
      // Protobuf FeeData structure: { buyFeeBps?: string, sellFeeBps?: string }
      // Note: Protobuf FeeData uses string type for fee values (as seen in searchTokensService.ts)
      let feeData: FeeDataProtobuf | undefined = undefined
      if (localToken?.feeData) {
        const buyFeeBps = localToken.feeData.buyFeeBps ? Number(localToken.feeData.buyFeeBps) : undefined
        const sellFeeBps = localToken.feeData.sellFeeBps ? Number(localToken.feeData.sellFeeBps) : undefined

        // Only create FeeData if at least one field is valid
        if (buyFeeBps !== undefined || sellFeeBps !== undefined) {
          feeData = new FeeDataProtobuf()
          if (buyFeeBps !== undefined) {
            feeData.buyFeeBps = String(buyFeeBps)
          }
          if (sellFeeBps !== undefined) {
            feeData.sellFeeBps = String(sellFeeBps)
          }
        }
      }

      // Extract protectionInfo from localToken if available (optional field)
      // Protobuf ProtectionInfo structure: { result: string, attackTypes: string[] }
      // Note: Protobuf uses string enums (capitalized) instead of strict enum types
      let protectionInfo: ProtectionInfoProtobuf | undefined = undefined
      if (localToken?.protectionInfo) {
        const localProtectionInfo = localToken.protectionInfo
        protectionInfo = new ProtectionInfoProtobuf()

        // Convert ProtectionResult enum to uppercase string (protobuf expects capitalized string)
        if (localProtectionInfo.result) {
          protectionInfo.result = localProtectionInfo.result.toUpperCase()
        }

        // Convert ProtectionAttackType[] to string[] (protobuf expects capitalized strings)
        if (localProtectionInfo.attackTypes && Array.isArray(localProtectionInfo.attackTypes)) {
          protectionInfo.attackTypes = localProtectionInfo.attackTypes.map((at) =>
            typeof at === 'string' ? at.toUpperCase() : String(at).toUpperCase()
          )
        }
      }

      // Create TokenRankingsStat with all available fields
      const stat = new TokenRankingsStat({
        chain: protobufChain,
        address,
        symbol: token.symbol || '',
        name: token.name || '',
        decimals: token.decimals || 18,
        logo: proxiedLogoUrl || undefined,
        price,
        volume1Day,
        totalValueLocked,
        fullyDilutedValuation,
        safetyLevel,
        feeData,
        protectionInfo,
      })

      return stat
    })

    // Sort tokens by different criteria for different ranking types
    // Create separate lists for each ranking type
    const volumeSorted = [...tokenStats].sort((a, b) => {
      const volumeA = a.volume1Day?.value || 0
      const volumeB = b.volume1Day?.value || 0
      return volumeB - volumeA
    })

    const marketCapSorted = [...tokenStats].sort((a, b) => {
      const marketCapA = a.fullyDilutedValuation?.value || 0
      const marketCapB = b.fullyDilutedValuation?.value || 0
      return marketCapB - marketCapA
    })

    const tvlSorted = [...tokenStats].sort((a, b) => {
      const tvlA = a.totalValueLocked?.value || 0
      const tvlB = b.totalValueLocked?.value || 0
      return tvlB - tvlA
    })

    // Popularity ranking: weighted combination of transaction count, volume, and TVL
    // Combine tokenStats and txCount from tokenStatsWithFdv
    // Note: tokenStats and tokenStatsWithFdv have the same length and order (both created via map),
    // so using index to match them is safe and correct
    const tokenStatsWithTxCount = tokenStatsWithFdv.map((item, index) => {
      const stat = tokenStats[index]
      const txCount = item.txCount
      return { stat, txCount }
    })

    const popularitySorted = [...tokenStatsWithTxCount].sort((a, b) => {
      const { stat: statA, txCount: txCountA } = a
      const { stat: statB, txCount: txCountB } = b

      // Calculate popularity score using weighted combination
      const volumeA = statA.volume1Day?.value || 0
      const volumeB = statB.volume1Day?.value || 0
      const tvlA = statA.totalValueLocked?.value || 0
      const tvlB = statB.totalValueLocked?.value || 0

      // Normalize values (use log scale for large numbers to prevent overflow)
      const normalizeValue = (value: number) => (value > 0 ? Math.log10(value + 1) : 0)

      const scoreA =
        config.popularityWeights.transactionCount * normalizeValue(txCountA) +
        config.popularityWeights.volume * normalizeValue(volumeA) +
        (1 - config.popularityWeights.transactionCount - config.popularityWeights.volume) * normalizeValue(tvlA)

      const scoreB =
        config.popularityWeights.transactionCount * normalizeValue(txCountB) +
        config.popularityWeights.volume * normalizeValue(volumeB) +
        (1 - config.popularityWeights.transactionCount - config.popularityWeights.volume) * normalizeValue(tvlB)

      return scoreB - scoreA
    }).map(({ stat }) => stat)

    // Create TokenRankingsList for each ranking type
    // Frontend expects: VOLUME, MARKET_CAP, TOTAL_VALUE_LOCKED, POPULARITY, TRENDING
    const volumeList = new TokenRankingsList({ tokens: volumeSorted })
    const marketCapList = new TokenRankingsList({ tokens: marketCapSorted })
    const tvlList = new TokenRankingsList({ tokens: tvlSorted })
    const popularityList = new TokenRankingsList({ tokens: popularitySorted })

    // Create multiple ranking lists for different sort options
    // Frontend will use the appropriate one based on user's selected orderBy
    const tokenRankingsMap: Record<string, TokenRankingsList> = {
      [RankingType.Volume]: volumeList, // Sorted by volume (default)
      [RankingType.MarketCap]: marketCapList, // Sorted by market cap
      [RankingType.TotalValueLocked]: tvlList, // Sorted by TVL
      [RankingType.Popularity]: popularityList, // Sorted by popularity (weighted score)
      [RankingType.Trending]: volumeList, // Also provide as TRENDING for compatibility (uses volume sort)
    }

    // Create TokenRankingsResponse
    const response = new TokenRankingsResponse({
      tokenRankings: tokenRankingsMap,
    })

    logger.info(`getTokenRankingsService: Returning ${tokenStats.length} tokens for chainId ${chainId}`, {
      chainId,
      totalTokens: tokens.length,
      filteredTokens: tokenStats.length,
      tokenRankingsKeys: Object.keys(tokenRankingsMap),
      tokenRankingsCounts: Object.fromEntries(
        Object.entries(tokenRankingsMap).map(([key, list]) => [key, list.tokens?.length || 0])
      ),
      sampleToken: tokenStats[0] ? {
        chain: tokenStats[0].chain,
        address: tokenStats[0].address,
        symbol: tokenStats[0].symbol,
        name: tokenStats[0].name,
        price: tokenStats[0].price?.value,
        volume1Day: tokenStats[0].volume1Day?.value,
        totalValueLocked: tokenStats[0].totalValueLocked?.value,
        fullyDilutedValuation: tokenStats[0].fullyDilutedValuation?.value,
        logo: tokenStats[0].logo ? 'present' : 'missing',
      } : null,
    })

    return response
  } catch (error) {
    logger.error('Error in getTokenRankingsService:', error)
    throw error
  }
}

// ============================================================================
// Pools Service
// ============================================================================

/**
 * Get pair information
 * @param request GetPairRequest
 * @returns GetPairResponse
 */
export async function getPairService(request: Partial<GetPairRequest>): Promise<GetPairResponseType> {
  try {
    const { loadGetPairConfig } = await import('./config/getPairConfig.js')
    const config = loadGetPairConfig()
    const response = await getPair(request, config)

    if (config.enableDetailedLogging) {
      logger.info('getPairService: Pair returned', {
        chainId: request.chainId,
        pairAddress: 'pairAddress' in request ? String(request.pairAddress) : undefined,
        token0Address: 'token0Address' in request ? String(request.token0Address) : undefined,
        token1Address: 'token1Address' in request ? String(request.token1Address) : undefined,
        hasPair: !!response.pair,
      })
    }

    return response as GetPairResponseType
  } catch (error) {
    logger.error('Error in getPairService:', error)
    throw error
  }
}

/**
 * Get position information
 * @param request GetPositionRequest
 * @returns GetPositionResponse
 */
export async function getPositionService(
  request: Partial<GetPositionRequest>
): Promise<GetPositionResponseType> {
  try {
    const { getPosition } = await import('./getPositionService.js')
    const { loadGetPositionConfig } = await import('./config/getPositionConfig.js')
    const config = loadGetPositionConfig()

    if (config.enableDetailedLogging) {
      logger.debug('getPositionService: Calling getPosition', {
        chainId: request.chainId,
        owner: 'owner' in request ? request.owner : undefined,
        positionId: 'positionId' in request ? request.positionId : undefined,
      })
    }

    return await getPosition(request, config)
  } catch (error) {
    logger.error('Error in getPositionService:', error)
    throw error
  }
}

/**
 * Get rewards information
 * @param request GetRewardsRequest
 * @returns GetRewardsResponse
 */
export async function getRewardsService(
  request: Partial<GetRewardsRequest>
): Promise<GetRewardsResponseType> {
  try {
    const { getRewards } = await import('./getRewardsService.js')
    const { loadGetRewardsConfig } = await import('./config/getRewardsConfig.js')
    const config = loadGetRewardsConfig()

    if (config.enableDetailedLogging) {
      logger.debug('GetRewards: Processing request', {
        walletAddress: 'walletAddress' in request ? request.walletAddress : undefined,
        chainIds: 'chainIds' in request ? request.chainIds : undefined,
        reload: 'reload' in request ? request.reload : undefined,
      })
    }

    return await getRewards(request)
  } catch (error) {
    logger.error('Error in getRewardsService:', error)
    throw error
  }
}

/**
 * List pools
 * @param request ListPoolsRequest
 * @returns ListPoolsResponse
 */
export async function listPoolsService(
  request: Partial<ListPoolsRequest>
): Promise<ListPoolsResponseType> {
  try {
    // Load configuration
    const { loadListPoolsConfig } = await import('./config/listPoolsConfig.js')
    const config = loadListPoolsConfig()

    // Get pools using service
    const { getListPools } = await import('./listPoolsService.js')
    const response = await getListPools(request, config)

    if (config.enableDetailedLogging) {
      // ListPoolsRequest may have 'token0' or 'token0Address' field
      const token0 = ('token0' in request ? String(request.token0) : undefined) ||
                     ('token0Address' in request ? String(request.token0Address) : undefined)
      const token1 = ('token1' in request ? String(request.token1) : undefined) ||
                     ('token1Address' in request ? String(request.token1Address) : undefined)
      const pools = Array.isArray(response.pools) ? response.pools : []
      logger.info('listPoolsService: Pools returned', {
        token0,
        token1,
        chainId: 'chainId' in request ? request.chainId : undefined,
        poolCount: pools.length,
        hasNextPage: 'nextPageToken' in response ? response.nextPageToken !== '' : false,
      })
    }

    return response
  } catch (error) {
    logger.error('Error in listPoolsService:', error)
    throw error
  }
}

/**
 * List positions
 * @param request ListPositionsRequest
 * @returns ListPositionsResponse
 */
export async function listPositionsService(
  request: Partial<ListPositionsRequest>
): Promise<ListPositionsResponseType> {
  try {
    // Load configuration
    const { loadListPositionsConfig } = await import('./config/listPositionsConfig.js')
    const config = loadListPositionsConfig()

    // Get positions using service
    const { getListPositions } = await import('./listPositionsService.js')
    const response = await getListPositions(request, config)

    if (config.enableDetailedLogging) {
      // ListPositionsRequest may have 'owner' or 'address' field
      const owner = ('owner' in request ? String(request.owner) : undefined) ||
                    ('address' in request ? String(request.address) : undefined)
      logger.info('listPositionsService: Positions returned', {
        owner,
        chainIds: request.chainIds,
        positionCount: response.positions.length,
        hasNextPage: response.nextPageToken !== '',
      })
    }

    return response as ListPositionsResponseType
  } catch (error) {
    // MissingOwnerAddressError is an expected business error (user hasn't connected wallet)
    // Don't log it as an error, just rethrow it for the route handler to handle properly
    if (error instanceof Error && (error.name === 'MissingOwnerAddressError' || (error as { code?: string }).code === 'INVALID_ARGUMENT')) {
      // Use debug level for expected business errors
      logger.debug('listPositionsService: Missing owner address', {
        message: error.message,
      })
      throw error
    }

    // Log actual errors at error level
    logger.error('Error in listPositionsService:', error)
    throw error
  }
}

// ============================================================================
// Search Service
// ============================================================================

/**
 * Search tokens
 * @param request SearchTokensRequest
 * @returns SearchTokensResponse
 */
export async function searchTokensService(
  request: Partial<SearchTokensRequest>
): Promise<SearchTokensResponseType> {
  try {
    const { loadSearchTokensConfig } = await import('./config/searchTokensConfig.js')
    const config = loadSearchTokensConfig()
    const response = await getSearchTokens(request, config)

    if (config.enableDetailedLogging) {
      logger.info('searchTokensService: Tokens returned', {
        searchQuery: request.searchQuery,
        chainIds: request.chainIds,
        page: request.page,
        size: request.size,
        tokenCount: response.tokens?.length || 0,
      })
    }

    return response as SearchTokensResponseType
  } catch (error) {
    logger.error('Error in searchTokensService:', error)
    throw error
  }
}

// ============================================================================
// Conversion Proxy Service
// ============================================================================

/**
 * Conversion proxy service
 * @param request ProxyRequest
 * @returns ProxyResponse
 */
export async function conversionProxyService(
  request: Partial<ProxyRequest>
): Promise<ProxyResponseType> {
  try {
    // Load configuration
    const { loadConversionProxyConfig } = await import('./config/conversionProxyConfig.js')
    const config = loadConversionProxyConfig()

    // Get proxy response using service
    const { getConversionProxy } = await import('./conversionProxyService.js')
    const response = await getConversionProxy(request, config)

    if (config.enableDetailedLogging) {
      logger.info('conversionProxyService: Proxy request completed', {
        requestType: 'requestType' in request ? String(request.requestType) : undefined,
        targetUrl: 'to' in request ? String(request.to) : undefined,
        method: 'method' in request ? String(request.method) : undefined,
        status: 'status' in response ? response.status : undefined,
        statusText: 'statusText' in response ? String(response.statusText) : undefined,
      })
    }

    return response as ProxyResponseType
  } catch (error) {
    logger.error('Error in conversionProxyService:', error)
    throw error
  }
}

