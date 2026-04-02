/**
 * Get Position Service
 *
 * Service for fetching position information (V2, V3, V4) by tokenId or pairAddress
 * with caching, external API support, subgraph fallback, and local data support.
 *
 * 链/测试网逻辑统一：getChainFromChainId、isTestnetChainId 均来自 constants/chainAddresses.js，
 * 与 getPairService、listPoolsService、listPositionsService、getRewardsService 一致，单一数据源。
 *
 * Shared backend implementation:
 * - subgraph fetch via `graphql/services/getPositionService.subgraph`
 * - local fallback via `graphql/services/localDataService`
 * - unified caching via `graphql/utils/graphQLcache`
 */

import logger from '../utils/logger.js'
import { GetPositionConfig, loadGetPositionConfig } from './config/getPositionConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getGetPositionTTLMs } from './routeCacheTTL.js'
import { Chain } from '../types/chain.js'
import type { GetPositionRequest } from '../types/connectrpc.js'
import { GetPositionResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Position, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { getLocalPool } from '../graphql/services/localDataService.js'
import { fetchPositionFromSubgraph } from '../graphql/services/getPositionService.subgraph.js'
import { buildV2PositionProto } from '../graphql/services/positionProtoBuilders.js'
import { resolveTokenDisplayInfo } from '../graphql/services/tokenDisplayResolver.js'
import axios from 'axios'
import { retryWithBackoff } from '../graphql/utils/retry.js'

/**
 * Validate and normalize request parameters
 */
function validateRequest(
  request: Partial<GetPositionRequest>,
  config: GetPositionConfig
): {
  owner: string | undefined
  chainId: number | undefined
  protocolVersion: ProtocolVersion | undefined
  tokenId: string | undefined
  pairAddress: string | undefined
  chain: Chain | null
} {
  const requestAny = request as Record<string, unknown>
  const owner = requestAny.owner as string | undefined
  const chainId = requestAny.chainId as number | undefined
  const protocolVersion = requestAny.protocolVersion as ProtocolVersion | undefined
  const tokenId = requestAny.tokenId as string | undefined
  const pairAddress = requestAny.pairAddress as string | undefined

  // Convert chainId to Chain enum for logging and validation
  const chain = chainId ? getChainFromChainId(chainId) : null

  // Validate owner address format (should be a valid Ethereum address)
  if (owner) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(owner)) {
      if (config.enableDetailedLogging) {
        logger.warn('GetPosition: Invalid owner address format', {
          chainId,
          chain,
          owner,
        })
      }
      return {
        owner: undefined,
        chainId: undefined,
        protocolVersion: undefined,
        tokenId: undefined,
        pairAddress: undefined,
        chain: null,
      }
    }
  }

  // Validate tokenId or pairAddress is provided
  if (!tokenId && !pairAddress) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: Missing tokenId or pairAddress', {
        chainId,
        chain,
        owner,
      })
    }
  }

  // Validate pairAddress format if provided
  if (pairAddress) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(pairAddress)) {
      if (config.enableDetailedLogging) {
        logger.warn('GetPosition: Invalid pairAddress format', {
          chainId,
          chain,
          owner,
          pairAddress,
        })
      }
      return {
        owner,
        chainId,
        protocolVersion,
        tokenId,
        pairAddress: undefined,
        chain,
      }
    }
  }

  // Filter testnets if configured
  if (config.filterTestnets && chainId && isTestnetChainId(chainId)) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Filtered out testnet chain', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return {
      owner: undefined,
      chainId: undefined,
      protocolVersion: undefined,
      tokenId: undefined,
      pairAddress: undefined,
      chain: null,
    }
  }

  // Validate chainId exists in our mapping
  if (chainId && !chain) {
    if (config.enableDetailedLogging) {
      logger.warn('GetPosition: Unknown chainId', {
        chainId,
        owner,
        tokenId,
        pairAddress,
      })
    }
    // Continue processing but log the warning
  }

  return {
    owner,
    chainId,
    protocolVersion,
    tokenId,
    pairAddress,
    chain,
  }
}

/**
 * Fetch position from external API
 */
async function fetchPositionFromAPI(
  owner: string,
  chainId: number,
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
  pairAddress: string | undefined,
  config: GetPositionConfig
): Promise<Position | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.apiEnabled || !config.useExternalAPI) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: API disabled or not configured', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  try {
    // Attempt 1: ConnectRPC-style endpoint (POST with JSON body)
    const connectRpcEndpoint = `${config.apiUrl}/pools.v1.PoolsService/GetPosition`

    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Trying ConnectRPC endpoint', {
        endpoint: connectRpcEndpoint,
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }

    const requestBody: Record<string, unknown> = {
      owner: owner.toLowerCase(),
      chainId,
    }

    if (protocolVersion !== undefined) {
      requestBody.protocolVersion = protocolVersion
    }
    if (tokenId) {
      requestBody.tokenId = tokenId
    }
    if (pairAddress) {
      requestBody.pairAddress = pairAddress.toLowerCase()
    }

    let response
    try {
      response = await Promise.race([
        axios.post(connectRpcEndpoint, requestBody, {
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Accept-Encoding': 'gzip, deflate, br',
          },
          timeout: config.apiTimeout,
          validateStatus: (status) => status >= 200 && status < 500,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('GetPosition API timeout')), config.apiTimeout)
        ),
      ])

      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: ConnectRPC endpoint succeeded', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          status: response.status,
        })
      }
    } catch (postError) {
      // Attempt 2: REST-style endpoint (GET with query params) as fallback
      if (axios.isAxiosError(postError) && postError.response?.status === 404) {
        try {
          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: ConnectRPC endpoint 404, trying REST endpoint', {
              chainId,
              chain,
              owner,
              tokenId,
              pairAddress,
            })
          }

          const restEndpoint = `${config.apiUrl}/pools/v1/position`
          response = await Promise.race([
            axios.get(restEndpoint, {
              params: {
                owner: owner.toLowerCase(),
                chainId,
                ...(protocolVersion !== undefined && { protocolVersion }),
                ...(tokenId && { tokenId }),
                ...(pairAddress && { pairAddress: pairAddress.toLowerCase() }),
              },
              headers: {
                Accept: 'application/json',
              },
              timeout: config.apiTimeout,
              validateStatus: (status) => status >= 200 && status < 500,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('GetPosition API timeout')), config.apiTimeout)
            ),
          ])

          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: REST endpoint succeeded', {
              chainId,
              chain,
              owner,
              tokenId,
              pairAddress,
              status: response.status,
            })
          }
        } catch (getError) {
          if (config.enableDetailedLogging) {
            logger.debug('GetPosition: Both endpoints failed', {
              chainId,
              chain,
              owner,
              tokenId,
              pairAddress,
              connectRpcError: postError instanceof Error ? postError.message : String(postError),
              restError: getError instanceof Error ? getError.message : String(getError),
            })
          }
          return null
        }
      } else {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: ConnectRPC endpoint error', {
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
            error: postError instanceof Error ? postError.message : String(postError),
            status: axios.isAxiosError(postError) ? postError.response?.status : undefined,
          })
        }
        return null
      }
    }

    // Handle API response
    if (response.status === 404 || response.status === 400) {
      // Position not found - this is expected, not an error
      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: API returned 404/400', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          note: 'Position may not exist',
        })
      }
      return null
    }

    if (response.status !== 200) {
      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: API returned non-200 status', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          status: response.status,
        })
      }
      return null
    }

    const data = response.data
    // Extract position from response
    const positionData = data?.position || data

    if (!positionData) {
      return null
    }

    // Convert API response to Position protobuf message
    // The API response may have the position nested under a 'position' field
    // or directly as the response data
    const actualPositionData = positionData.position || positionData

    if (!actualPositionData || typeof actualPositionData !== 'object') {
      return null
    }

    // Create Position protobuf message
    const position = new Position()
    const positionAny = position as unknown as Record<string, unknown>

    // Set basic fields
    if (actualPositionData.chainId !== undefined) {
      positionAny.chainId = actualPositionData.chainId
    }
    if (actualPositionData.protocolVersion !== undefined) {
      positionAny.protocolVersion = actualPositionData.protocolVersion
    }
    if (actualPositionData.owner !== undefined) {
      positionAny.owner = actualPositionData.owner
    }
    if (actualPositionData.tokenId !== undefined) {
      positionAny.tokenId = actualPositionData.tokenId
    }
    if (actualPositionData.pairAddress !== undefined) {
      positionAny.pairAddress = actualPositionData.pairAddress
    }

    // Set protocol-specific fields
    // Position protobuf uses oneof for v2Position, v3Position, v4Position
    if (actualPositionData.v2Position) {
      positionAny.v2Position = actualPositionData.v2Position
    }
    if (actualPositionData.v3Position) {
      positionAny.v3Position = actualPositionData.v3Position
    }
    if (actualPositionData.v4Position) {
      positionAny.v4Position = actualPositionData.v4Position
    }

    // Set status field
    if (actualPositionData.status !== undefined) {
      positionAny.status = actualPositionData.status
    }

    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Converted API response to Position', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
        hasV2Position: !!actualPositionData.v2Position,
        hasV3Position: !!actualPositionData.v3Position,
        hasV4Position: !!actualPositionData.v4Position,
        status: actualPositionData.status,
      })
    }

    return position
  } catch (error) {
    // Handle axios errors and timeouts gracefully
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 404 || error.response?.status === 400) {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: Position not found', {
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
          })
        }
        return null
      }

      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: API timeout', {
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
            timeout: config.apiTimeout,
          })
        }
        return null
      }

      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: API error', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          status: error.response?.status,
          message: error.message,
        })
      }
    } else {
      if (config.enableDetailedLogging) {
        logger.debug('GetPosition: Unexpected error fetching from API', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    return null
  }
}

/**
 * Fetch position from local data (fallback)
 * For V2: Uses local pool data to construct position
 * For V3/V4: Returns null (positions are NFT-based and not stored locally)
 */
async function fetchPositionFromLocalData(
  owner: string,
  chainId: number,
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
  pairAddress: string | undefined,
  config: GetPositionConfig
): Promise<Position | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.fallbackToLocalData) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Local data source disabled', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  if (!chain) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Unsupported chainId for local data', {
        chainId,
        owner,
        tokenId,
        pairAddress,
      })
    }
    return null
  }

  try {
    // V2: Try to get position from local pool data
    if (pairAddress && (!protocolVersion || protocolVersion === ProtocolVersion.V2)) {
      const localPool = getLocalPool(chainId, pairAddress.toLowerCase())

      if (localPool) {
        if (config.enableDetailedLogging) {
          logger.debug('GetPosition: Found V2 position in local data', {
            chainId,
            owner,
            pairAddress,
          })
        }

        if (localPool.token0 && localPool.token1) {
          const token0Display = resolveTokenDisplayInfo(
            localPool.token0.address,
            localPool.token0.symbol,
            localPool.token0.name,
            chainId
          )
          const token1Display = resolveTokenDisplayInfo(
            localPool.token1.address,
            localPool.token1.symbol,
            localPool.token1.name,
            chainId
          )

          return buildV2PositionProto({
            chainId,
            owner,
            pairAddress,
            pair: {
              id: pairAddress,
              token0: {
                id: localPool.token0.address,
                symbol: token0Display.symbol,
                name: token0Display.name,
                decimals: localPool.token0.decimals || 18,
              },
              token1: {
                id: localPool.token1.address,
                symbol: token1Display.symbol,
                name: token1Display.name,
                decimals: localPool.token1.decimals || 18,
              },
              reserve0: localPool.token0Supply || '0',
              reserve1: localPool.token1Supply || '0',
              reserveUSD: localPool.totalValueLockedUSD?.value ? String(localPool.totalValueLockedUSD.value) : '0',
              reserveETH: localPool.totalValueLockedETH
                ? typeof localPool.totalValueLockedETH === 'object' && 'value' in localPool.totalValueLockedETH
                  ? String(localPool.totalValueLockedETH.value)
                  : String(localPool.totalValueLockedETH)
                : '0',
              totalSupply: localPool.totalLiquidityAmount?.value
                ? String(localPool.totalLiquidityAmount.value)
                : typeof localPool.totalLiquidity === 'string'
                  ? localPool.totalLiquidity
                  : '0',
              createdAtTimestamp: localPool.createdAtTimestamp ? String(localPool.createdAtTimestamp) : undefined,
              createdAtBlockNumber: localPool.createdAtBlockNumber ? String(localPool.createdAtBlockNumber) : undefined,
            },
          })
        }
      }
    }

    // V3/V4: Positions are NFT-based and not stored in local data
    // We cannot construct a position from local data without the NFT contract state
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: V3/V4 positions not available in local data (NFT-based)', {
        chainId,
        chain,
        owner,
        protocolVersion: protocolVersion !== undefined ? ProtocolVersion[protocolVersion] : undefined,
        tokenId,
      })
    }

    return null
  } catch (error) {
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Local data fetch error', {
        chainId,
        chain,
        owner,
        protocolVersion: protocolVersion !== undefined ? ProtocolVersion[protocolVersion] : undefined,
        tokenId,
        pairAddress,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
  }
}

/**
 * Validate position response
 */
function validatePositionResponse(
  response: GetPositionResponse,
  chainId: number,
  owner: string,
  config: GetPositionConfig
): boolean {
  if (!config.enableValidation) {
    return true
  }

  const chain = getChainFromChainId(chainId)

  // Basic validation: response should be valid
  if (!response) {
    logger.warn('GetPosition: Response validation failed - response is null', {
      chainId,
      chain,
      owner,
    })
    return false
  }

  // Validate position exists
  const responseAny = response as unknown as Record<string, unknown>
  const position = responseAny.position as Position | undefined

  if (!position) {
    // Empty response is valid (position may not exist)
    if (config.enableDetailedLogging) {
      logger.debug('GetPosition: Response has no position (position may not exist)', {
        chainId,
        chain,
        owner,
      })
    }
    return true // Empty response is valid
  }

  // Validate position structure
  const positionAny = position as unknown as Record<string, unknown>

  // Validate owner matches
  if (positionAny.owner && typeof positionAny.owner === 'string') {
    if (positionAny.owner.toLowerCase() !== owner.toLowerCase()) {
      logger.warn('GetPosition: Response validation failed - owner mismatch', {
        chainId,
        chain,
        owner,
        positionOwner: positionAny.owner,
      })
      return false
    }
  }

  // Validate chainId matches
  if (positionAny.chainId !== undefined && positionAny.chainId !== chainId) {
    logger.warn('GetPosition: Response validation failed - chainId mismatch', {
      chainId,
      chain,
      owner,
      positionChainId: positionAny.chainId,
    })
    return false
  }

  return true
}

/**
 * Get position with caching and fallback support
 * @param request GetPositionRequest
 * @param config Optional configuration override
 * @returns GetPositionResponse
 */
export async function getPosition(
  request: Partial<GetPositionRequest>,
  config?: Partial<GetPositionConfig>,
  clientOptions?: import('../graphql/chainApolloClientOptionsFromContext.js').ChainApolloClientOptions
): Promise<GetPositionResponse> {
  try {
    // Load configuration
    const fullConfig = config ? { ...loadGetPositionConfig(), ...config } : loadGetPositionConfig()

    // Validate and normalize request
    const { owner, chainId, protocolVersion, tokenId, pairAddress, chain } = validateRequest(
      request,
      fullConfig
    )

    if (!owner || !chainId) {
      const response = new GetPositionResponse()
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Missing required parameters', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
        })
      }
      return response
    }

    // Validate that either tokenId or pairAddress is provided
    if (!tokenId && !pairAddress) {
      const response = new GetPositionResponse()
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Missing tokenId or pairAddress', {
          chainId,
          chain,
          owner,
        })
      }
      return response
    }

    // Build cache key
    const cacheKey = CacheKeys.getPosition({
      owner: owner.toLowerCase(),
      chainId,
      protocolVersion,
      tokenId,
      pairAddress,
    })

    // Check cache
    if (fullConfig.enableCache) {
      const cached = getCached<GetPositionResponse>(cacheKey)
      if (cached) {
        if (fullConfig.enableDetailedLogging) {
          logger.debug('GetPosition: Cache HIT', {
            cacheKey,
            chainId,
            chain,
            owner,
            tokenId,
            pairAddress,
          })
        }
        return cached
      }
    }

    if (fullConfig.enableDetailedLogging) {
      logger.debug('GetPosition: Cache MISS, fetching position', {
        cacheKey,
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
    }

    // Fetch position with retry logic
    let position: Position | null = null

    if (fullConfig.useExternalAPI) {
      position = await retryWithBackoff(
        async () => {
          return await fetchPositionFromAPI(
            owner,
            chainId,
            protocolVersion,
            tokenId,
            pairAddress,
            fullConfig
          )
        },
        {
          maxAttempts: fullConfig.maxRetries,
          initialDelay: fullConfig.retryDelay,
          maxDelay: fullConfig.retryDelay * 5,
        }
      )
    }

    // Fallback to subgraph if API failed or returned null
    if (!position && fullConfig.useSubgraph) {
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: API did not return data, trying subgraph', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
        })
      }
      position = await fetchPositionFromSubgraph(
        owner,
        chainId,
        protocolVersion,
        tokenId,
        pairAddress,
        fullConfig,
        clientOptions
      )
    }

    // Fallback to local data if subgraph failed or returned null
    if (!position && fullConfig.fallbackToLocalData) {
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Subgraph did not return data, trying local data source', {
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
        })
      }
      position = await fetchPositionFromLocalData(
        owner,
        chainId,
        protocolVersion,
        tokenId,
        pairAddress,
        fullConfig
      )
    }

    // Build response
    const response = new GetPositionResponse()
    if (position) {
      const responseAny = response as unknown as Record<string, unknown>
      responseAny.position = position
    }

    // Validate response
    if (!validatePositionResponse(response, chainId, owner, fullConfig)) {
      logger.warn('GetPosition: Response validation failed', {
        chainId,
        chain,
        owner,
        tokenId,
        pairAddress,
      })
      return new GetPositionResponse()
    }

    // Cache the response
    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getGetPositionTTLMs())
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetPosition: Cached response', {
          cacheKey,
          chainId,
          chain,
          owner,
          tokenId,
          pairAddress,
          ttlMs: getGetPositionTTLMs(),
        })
      }
    }

    return response
  } catch (error) {
    const requestAny = request as Record<string, unknown>
    const chainId = requestAny.chainId as number | undefined
    const owner = requestAny.owner as string | undefined
    const chain = chainId ? getChainFromChainId(chainId) : null

    logger.error('Error in getPosition', {
      error: error instanceof Error ? error.message : String(error),
      chainId,
      chain,
      owner,
    })
    throw error
  }
}

/**
 * Clear expired GET_POSITION cache entries from unified cache (graphQLcache).
 * Keys are cleared when age >= TTL (GET_POSITION_CACHE_TTL, default 2min).
 */
export function cleanupGetPositionCache(): void {
  const { cleanupByCacheType } = require('../graphql/utils/CacheCleanupManager.js') as {
    cleanupByCacheType: (cacheType: 'GET_POSITION') => number
  }
  const cleared = cleanupByCacheType('GET_POSITION')
  const effectiveConfig = loadGetPositionConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    logger.debug('GetPosition: Cleaned expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeGetPositionCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import(
      '../graphql/utils/CacheCleanupManager.js'
    )

    // 注册 Get Position 清理策略
    // TTL: 2分钟（GET_POSITION），前端轮询: 频繁（位置数据变化频繁）
    // 清理间隔: 1分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('getPosition', {
      interval: getRecommendedCleanupInterval('GET_POSITION', {
        frontendPollingInterval: 30 * 1000, // 前端30秒轮询
        cleanupRatio: 0.5, // TTL的1/2
      }),
      cleanupFn: cleanupGetPositionCache,
      description: 'Get Position 缓存清理（1分钟间隔，TTL=2分钟，前端轮询频繁）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）
if (typeof setInterval !== 'undefined') {
  setTimeout(async () => {
    await initializeGetPositionCleanup()
  }, 2000)
}

