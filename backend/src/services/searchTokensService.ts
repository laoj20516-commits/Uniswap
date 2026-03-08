/**
 * Search Tokens Service
 *
 * Service for searching tokens by query string, chain IDs, and other filters
 * with pagination, caching, and relevance sorting support.
 */

import logger from '../utils/logger.js'
import { SearchTokensConfig, loadSearchTokensConfig } from './config/searchTokensConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getSearchTokensTTLMs } from './routeCacheTTL.js'
import { getLocalTokens } from '../graphql/services/localDataService.js'
import { CHAIN_TO_CHAIN_ID, getChainId } from '../graphql/client.js'
import { isTestnetChainId } from '../constants/chainAddresses.js'
import { Chain } from '../types/chain.js'
import { getProxiedImageUrl } from '../utils/getTokenProject.js'
import type { SearchTokensRequest } from '../types/connectrpc.js'
import type { LocalTokenDataSource, Amount } from '../types/dataSource.types.js'
import {
  SearchTokensResponse,
  Token as SearchToken,
  FeeData,
} from '@uniswap/client-search/dist/search/v1/api_pb.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'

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
    const chainUpper = chain.toUpperCase() as Chain
    const validChains = Object.keys(CHAIN_TO_CHAIN_ID) as Chain[]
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
 * Extract numeric value from various formats
 */
function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    return value.toString()
  }
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

/**
 * Extract TVL value for sorting
 */
function extractTVL(token: LocalTokenDataSource): number {
  // Try multiple possible fields for TVL
  const tvlValue =
    (token.market?.totalValueLocked?.value as string | number | undefined) ||
    (token.market?.totalValueLocked as Amount | string | number | undefined) ||
    (token as { totalValueLockedUSD?: string | number | Amount }).totalValueLockedUSD ||
    '0'
  const tvlStr = extractNumericValue(tvlValue)
  return parseFloat(tvlStr)
}

/**
 * Extract volume value for sorting
 */
function extractVolume(token: LocalTokenDataSource): number {
  // Try multiple possible fields for volume
  const volumeValue =
    (token.market?.volume?.value as string | number | undefined) ||
    (token.market?.volume24H?.value as string | number | undefined) ||
    (token.market?.volume as Amount | string | number | undefined) ||
    (token.market?.volume24H as Amount | string | number | undefined) ||
    (token as { volumeUSD?: string | number | Amount }).volumeUSD ||
    '0'
  const volumeStr = extractNumericValue(volumeValue)
  return parseFloat(volumeStr)
}

/**
 * Validate and normalize request parameters
 */
function validateRequest(
  request: Partial<SearchTokensRequest>,
  config: SearchTokensConfig
): {
  searchQuery: string
  chainIds: number[]
  page: number
  size: number
} {
  const searchQuery = (request.searchQuery || '').trim()
  const chainIds = request.chainIds || []
  const page = Math.max(1, request.page || config.defaultPage)
  const size = Math.min(
    Math.max(1, request.size || config.defaultPageSize),
    config.maxPageSize
  )

  // Validate search query length
  if (searchQuery.length > config.maxSearchQueryLength) {
    logger.warn('SearchTokens: Search query too long, truncating', {
      originalLength: searchQuery.length,
      maxLength: config.maxSearchQueryLength,
    })
  }

  return {
    searchQuery: searchQuery.substring(0, config.maxSearchQueryLength),
    chainIds,
    page,
    size,
  }
}

/**
 * Filter tokens by chain IDs
 */
function filterByChainIds(
  tokens: LocalTokenDataSource[],
  chainIds: number[],
  filterTestnets: boolean,
  config?: SearchTokensConfig
): LocalTokenDataSource[] {
  if (chainIds.length === 0) {
    return tokens
  }

  return tokens.filter((token: LocalTokenDataSource) => {
    let tokenChainId: number | null = null

    if (token.chainId) {
      // Use chainId directly if available
      tokenChainId = token.chainId
    } else if (token.chain) {
      // Validate and normalize chain before converting to chainId
      try {
        const validatedChain = toProtobufChain(token.chain)
        tokenChainId = getChainId(validatedChain)
      } catch (error) {
        // Invalid chain, skip this token
        if (config?.enableDetailedLogging) {
          logger.debug('SearchTokens: Invalid chain in filterByChainIds', {
            tokenId: token.id,
            chain: token.chain,
            error: error instanceof Error ? error.message : String(error),
          })
        }
        return false
      }
    }

    if (!tokenChainId) {
      return false
    }

    if (filterTestnets && isTestnetChainId(tokenChainId)) {
      return false
    }

    return chainIds.includes(tokenChainId)
  })
}

/**
 * Filter tokens by search query
 */
function filterBySearchQuery(
  tokens: LocalTokenDataSource[],
  searchQuery: string,
  minQueryLength: number
): LocalTokenDataSource[] {
  if (!searchQuery || searchQuery.length < minQueryLength) {
    return tokens
  }

  const lowerQuery = searchQuery.toLowerCase()
  return tokens.filter((token: LocalTokenDataSource) => {
    const symbol = (token.symbol || '').toLowerCase()
    const name = (token.name || '').toLowerCase()
    const address = (token.address || '').toLowerCase()
    const tokenId = (token.id || '').toLowerCase()

    // Match by symbol, name, address, or tokenId
    return (
      symbol.includes(lowerQuery) ||
      name.includes(lowerQuery) ||
      address.includes(lowerQuery) ||
      tokenId.includes(lowerQuery)
    )
  })
}

/**
 * Sort tokens by relevance (TVL, volume, etc.)
 */
function sortByRelevance(tokens: LocalTokenDataSource[]): LocalTokenDataSource[] {
  return [...tokens].sort((a, b) => {
    // Primary sort: TVL
    const aTVL = extractTVL(a)
    const bTVL = extractTVL(b)
    if (bTVL !== aTVL) {
      return bTVL - aTVL
    }

    // Secondary sort: Volume
    const aVolume = extractVolume(a)
    const bVolume = extractVolume(b)
    return bVolume - aVolume
  })
}

/**
 * Convert local token data to SearchToken protobuf message
 */
function convertToSearchToken(
  token: LocalTokenDataSource,
  config?: SearchTokensConfig
): SearchToken | null {
  let tokenChainId: number | null = null

  if (token.chainId) {
    // Use chainId directly if available
    tokenChainId = token.chainId
  } else if (token.chain) {
    // Validate and normalize chain before converting to chainId
    try {
      const validatedChain = toProtobufChain(token.chain)
      tokenChainId = getChainId(validatedChain)
    } catch (error) {
      // Invalid chain, return null
      if (config?.enableDetailedLogging) {
        logger.debug('SearchTokens: Invalid chain in convertToSearchToken', {
          tokenId: token.id,
          chain: token.chain,
          error: error instanceof Error ? error.message : String(error),
        })
      }
      return null
    }
  }

  if (!tokenChainId) {
    return null
  }

  // Extract address from token
  let tokenAddress = token.address
  if (!tokenAddress && token.id) {
    // Extract address from "chainId:address" format
    const parts = token.id.split(':')
    if (parts.length === 2) {
      tokenAddress = parts[1]
    } else {
      tokenAddress = token.id
    }
  }

  if (!tokenAddress) {
    return null
  }

  // Get logo URL
  const logoURI = token.project?.logoURI || token.logoURI
  const proxiedLogoUrl = logoURI ? getProxiedImageUrl(logoURI) : null
  const logoUrl = proxiedLogoUrl || undefined

  // Create SearchToken
  const searchToken = new SearchToken({
    chainId: tokenChainId,
    address: tokenAddress.toLowerCase(),
    symbol: token.symbol || '',
    name: token.name || '',
    decimals: token.decimals || 18,
    logoUrl,
  })

  // Add safety level if available
  if (token.project?.safetyLevel || token.protectionInfo?.result) {
    const safetyLevel = token.project?.safetyLevel || token.protectionInfo?.result
    // Map safety level string to SafetyLevel enum string
    if (safetyLevel === 'VERIFIED' || safetyLevel === 'BENIGN') {
      searchToken.safetyLevel = 'VERIFIED'
    } else if (safetyLevel === 'SPAM' || safetyLevel === 'BLOCKED' || safetyLevel === 'MALICIOUS') {
      searchToken.safetyLevel = 'SPAM'
    } else if (safetyLevel === 'UNKNOWN' || safetyLevel === 'WARNING' || safetyLevel === 'MEDIUM_WARNING' || safetyLevel === 'STRONG_WARNING') {
      searchToken.safetyLevel = 'UNKNOWN'
    }
  }

  // Add fee data if available
  const blockaidFees = token.protectionInfo?.blockaidFees
  const hasFeeData = token.feeData || blockaidFees

  if (hasFeeData) {
    const searchFeeData = new FeeData()

    // Use feeData if available, otherwise use blockaidFees
    if (token.feeData?.buyFeeBps !== undefined) {
      searchFeeData.buyFeeBps = String(token.feeData.buyFeeBps)
    } else if (blockaidFees?.buy !== undefined) {
      searchFeeData.buyFeeBps = String(blockaidFees.buy)
    }

    if (token.feeData?.sellFeeBps !== undefined) {
      searchFeeData.sellFeeBps = String(token.feeData.sellFeeBps)
    } else if (blockaidFees?.sell !== undefined) {
      searchFeeData.sellFeeBps = String(blockaidFees.sell)
    }

    if (searchFeeData.buyFeeBps !== undefined || searchFeeData.sellFeeBps !== undefined) {
      searchToken.feeData = searchFeeData
    }
  }

  return searchToken
}

/**
 * Search tokens with caching and filtering support
 * @param request SearchTokensRequest
 * @param config Optional configuration override
 * @returns SearchTokensResponse
 */
export async function getSearchTokens(
  request: Partial<SearchTokensRequest>,
  config?: Partial<SearchTokensConfig>
): Promise<SearchTokensResponse> {
  try {
    // Load configuration
    const fullConfig = config ? { ...loadSearchTokensConfig(), ...config } : loadSearchTokensConfig()

    // Validate and normalize request
    const { searchQuery, chainIds, page, size } = validateRequest(request, fullConfig)

    // Build cache key
    const cacheKey = CacheKeys.searchTokens({
      searchQuery,
      chainIds: chainIds.length > 0 ? chainIds : undefined,
      page,
      size,
    })

    // Check cache
    if (fullConfig.enableCache) {
      const cached = getCached<SearchTokensResponse>(cacheKey)
      if (cached) {
        if (fullConfig.enableDetailedLogging) {
          logger.debug('SearchTokens: Cache HIT', {
            cacheKey,
            searchQuery,
            chainIds,
            page,
            size,
            tokenCount: cached.tokens?.length || 0,
          })
        }
        return cached
      }
    }

    if (fullConfig.enableDetailedLogging) {
      logger.debug('SearchTokens: Cache MISS, fetching tokens', {
        cacheKey,
        searchQuery,
        chainIds,
        page,
        size,
      })
    }

    // Get all local tokens
    const allLocalTokens = getLocalTokens()

    if (allLocalTokens.length === 0) {
      logger.warn('SearchTokens: No local tokens available for search')
      return new SearchTokensResponse()
    }

    // Filter tokens by chain IDs
    let filteredTokens = filterByChainIds(allLocalTokens, chainIds, fullConfig.filterTestnets, fullConfig)

    // Filter tokens by search query
    filteredTokens = filterBySearchQuery(filteredTokens, searchQuery, fullConfig.minSearchQueryLength)

    // Sort by relevance if enabled
    if (fullConfig.sortByRelevance) {
      filteredTokens = sortByRelevance(filteredTokens)
    }

    // Limit results
    if (filteredTokens.length > fullConfig.maxResults) {
      filteredTokens = filteredTokens.slice(0, fullConfig.maxResults)
    }

    // Apply pagination
    const startIndex = (page - 1) * size
    const endIndex = startIndex + size
    const paginatedTokens = filteredTokens.slice(startIndex, endIndex)

    if (fullConfig.enableDetailedLogging) {
      logger.debug('SearchTokens: Results', {
        total: filteredTokens.length,
        page,
        size,
        returned: paginatedTokens.length,
        startIndex,
        endIndex,
      })
    }

    // Convert to SearchTokensResponse format
    const response = new SearchTokensResponse()
    const searchTokens: SearchToken[] = []

    for (const token of paginatedTokens) {
      const searchToken = convertToSearchToken(token, fullConfig)
      if (searchToken) {
        searchTokens.push(searchToken)
      }
    }

    response.tokens = searchTokens

    // Cache the result
    if (fullConfig.enableCache && searchTokens.length > 0) {
      try {
        const ttlMs = getSearchTokensTTLMs()
        setCached(cacheKey, response, ttlMs)
        if (fullConfig.enableDetailedLogging) {
          logger.debug('SearchTokens: Cached result', {
            cacheKey,
            searchQuery,
            chainIds,
            page,
            size,
            tokenCount: searchTokens.length,
            ttlMs,
          })
        }
      } catch (cacheError) {
        // Log cache error but don't fail the request
        logger.warn('SearchTokens: Failed to cache result', {
          cacheKey,
          error: cacheError instanceof Error ? cacheError.message : String(cacheError),
        })
      }
    }

    return response
  } catch (error) {
    logger.error('Error in getSearchTokens:', error)
    throw error
  }
}

/**
 * Clear expired cache entries for SearchTokens by cache type
 * Uses cleanupByCacheType('SEARCH_TOKENS') for unified cache cleanup.
 */
export function cleanupSearchTokensCache(): void {
  const cleared = cleanupByCacheType('SEARCH_TOKENS')
  const effectiveConfig = loadSearchTokensConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    logger.debug('SearchTokens: Cleared expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeSearchTokensCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 Search Tokens 清理策略
    // TTL: 2分钟（SEARCH_TOKENS），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 1分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('searchTokens', {
      interval: getRecommendedCleanupInterval('SEARCH_TOKENS', {
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询（如果使用）
      }),
      cleanupFn: cleanupSearchTokensCache,
      description: 'Search Tokens 缓存清理（1分钟间隔，TTL=2分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）
if (typeof setInterval !== 'undefined') {
  setTimeout(async () => {
    await initializeSearchTokensCleanup()
  }, 2000)
}

