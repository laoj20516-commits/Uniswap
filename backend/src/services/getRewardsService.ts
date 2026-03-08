/**
 * Get Rewards Service
 *
 * Service for fetching pool rewards information with caching,
 * external API support, and local data fallback.
 *
 * 链/测试网逻辑统一：getChainFromChainId、isTestnetChainId 均来自 constants/chainAddresses.js，
 * 与 getPairService、listPoolsService、listPositionsService、getPositionService 一致，单一数据源。
 */

import logger from '../utils/logger.js'
import { GetRewardsConfig, loadGetRewardsConfig } from './config/getRewardsConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getGetRewardsTTLMs } from './routeCacheTTL.js'
import { getLocalReward } from '../graphql/services/localDataService.js'
import { Chain } from '../types/chain.js'
import type { GetRewardsRequest } from '../types/connectrpc.js'
import { GetRewardsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import axios from 'axios'
import { retryWithBackoff } from '../graphql/utils/retry.js'
import { getTimestampDaysAgo } from './time-helpers/index.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
/**
 * Rewards campaign data structure
 */
interface RewardsCampaignData {
  id: string
  boostedApr: number
  startTimestamp?: number
  endTimestamp?: number
  totalRewardAllocation?: string
  distributedRewards?: string
}

/**
 * Validate and normalize request parameters (proto GetRewardsRequest only)
 * Fields: walletAddress, chainIds, reload
 */
function validateRequest(
  request: Partial<GetRewardsRequest>,
  config: GetRewardsConfig
): {
  walletAddress: string
  chainIds: number[]
  reload: boolean
} {
  const walletAddress = typeof request.walletAddress === 'string' ? request.walletAddress.trim() : ''
  const chainIds = Array.isArray(request.chainIds) ? request.chainIds.filter((id): id is number => typeof id === 'number') : []
  const reload = request.reload === true

  if (config.filterTestnets && chainIds.length > 0) {
    const filtered = chainIds.filter((id) => !isTestnetChainId(id))
    if (filtered.length !== chainIds.length && config.enableDetailedLogging) {
      logger.debug('GetRewards: Filtered out testnet chainIds', { chainIds, filtered })
    }
    return { walletAddress, chainIds: filtered, reload }
  }

  return { walletAddress, chainIds, reload }
}

/**
 * Fetch rewards from external API
 */
async function fetchRewardsFromAPI(
  chainId: number,
  poolId: string,
  config: GetRewardsConfig
): Promise<RewardsCampaignData | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.apiEnabled || !config.useExternalAPI) {
    if (config.enableDetailedLogging) {
      logger.debug('GetRewards: API disabled or not configured', {
        chainId,
        chain,
        poolId,
      })
    }
    return null
  }

  const lowerPoolId = poolId.toLowerCase()

  try {
    // Attempt 1: ConnectRPC-style endpoint (POST with JSON body)
    const connectRpcEndpoint = `${config.apiUrl}/pools.v1.PoolsService/GetRewards`

    if (config.enableDetailedLogging) {
      logger.debug('GetRewards: Trying ConnectRPC endpoint', {
        endpoint: connectRpcEndpoint,
        chainId,
        chain,
        poolId: lowerPoolId,
      })
    }

    let response
    try {
      response = await Promise.race([
        axios.post(
          connectRpcEndpoint,
          {
            chainId,
            poolId: lowerPoolId,
          },
          {
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'Accept-Encoding': 'gzip, deflate, br',
            },
            timeout: config.apiTimeout,
            validateStatus: (status) => status >= 200 && status < 500,
          }
        ),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('GetRewards API timeout')), config.apiTimeout)
        ),
      ])

      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: ConnectRPC endpoint succeeded', {
          chainId,
          chain,
          poolId: lowerPoolId,
          status: response.status,
        })
      }
    } catch (postError) {
      // Attempt 2: REST-style endpoint (GET with query params) as fallback
      if (axios.isAxiosError(postError) && postError.response?.status === 404) {
        try {
          if (config.enableDetailedLogging) {
            logger.debug('GetRewards: ConnectRPC endpoint 404, trying REST endpoint', {
              chainId,
              chain,
              poolId: lowerPoolId,
            })
          }

          const restEndpoint = `${config.apiUrl}/pools/v1/rewards`
          response = await Promise.race([
            axios.get(restEndpoint, {
              params: {
                chainId,
                poolId: lowerPoolId,
              },
              headers: {
                Accept: 'application/json',
              },
              timeout: config.apiTimeout,
              validateStatus: (status) => status >= 200 && status < 500,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('GetRewards API timeout')), config.apiTimeout)
            ),
          ])

          if (config.enableDetailedLogging) {
            logger.debug('GetRewards: REST endpoint succeeded', {
              chainId,
              chain,
              poolId: lowerPoolId,
              status: response.status,
            })
          }
        } catch (getError) {
          if (config.enableDetailedLogging) {
            logger.debug('GetRewards: Both endpoints failed', {
              chainId,
              chain,
              poolId: lowerPoolId,
              connectRpcError: postError instanceof Error ? postError.message : String(postError),
              restError: getError instanceof Error ? getError.message : String(getError),
            })
          }
          return null
        }
      } else {
        if (config.enableDetailedLogging) {
          logger.debug('GetRewards: ConnectRPC endpoint error', {
            chainId,
            chain,
            poolId: lowerPoolId,
            error: postError instanceof Error ? postError.message : String(postError),
            status: axios.isAxiosError(postError) ? postError.response?.status : undefined,
          })
        }
        return null
      }
    }

    // Handle API response
    if (response.status === 404 || response.status === 400) {
      // Pool has no rewards campaign - this is expected, not an error
      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: API returned 404/400', {
          chainId,
          chain,
          poolId: lowerPoolId,
          note: 'Pool may not have an active rewards campaign',
        })
      }
      return null
    }

    if (response.status !== 200) {
      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: API returned non-200 status', {
          chainId,
          chain,
          poolId: lowerPoolId,
          status: response.status,
        })
      }
      return null
    }

    const data = response.data
    return transformRewardsData(data, lowerPoolId)
  } catch (error) {
    // Handle axios errors and timeouts gracefully
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 404 || error.response?.status === 400) {
        if (config.enableDetailedLogging) {
          logger.debug('GetRewards: Pool has no rewards campaign', {
            chainId,
            chain,
            poolId: lowerPoolId,
          })
        }
        return null
      }

      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        if (config.enableDetailedLogging) {
          logger.debug('GetRewards: API timeout', {
            chainId,
            chain,
            poolId: lowerPoolId,
            timeout: config.apiTimeout,
          })
        }
        return null
      }

      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: API error', {
          chainId,
          chain,
          poolId: lowerPoolId,
          status: error.response?.status,
          message: error.message,
        })
      }
    } else {
      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: Unexpected error fetching from API', {
          chainId,
          chain,
          poolId: lowerPoolId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    return null
  }
}

/**
 * Fetch rewards from local data source
 */
async function fetchRewardsFromLocalData(
  chainId: number,
  poolId: string,
  config: GetRewardsConfig
): Promise<RewardsCampaignData | null> {
  const chain = getChainFromChainId(chainId)

  if (!config.fallbackToLocalData) {
    if (config.enableDetailedLogging) {
      logger.debug('GetRewards: Local data source disabled', {
        chainId,
        chain,
        poolId,
      })
    }
    return null
  }

  try {
    const localReward = getLocalReward(chainId, poolId)

    if (!localReward) {
      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: No reward data found in local data source', {
          chainId,
          chain,
          poolId,
        })
      }
      return null
    }

    // Transform local reward data to RewardsCampaignData format
    const boostedApr = localReward.apr ? parseFloat(localReward.apr.toString()) : 0
    const totalRewardAllocation = localReward.amount?.toString() || undefined

    // Parse timestamps if available
    let startTimestamp: number | undefined
    let endTimestamp: number | undefined
    if (localReward.lastUpdated) {
      const lastUpdated = new Date(localReward.lastUpdated).getTime() / 1000
      // Use lastUpdated as a reference, but we don't have exact start/end times
      // Could estimate based on typical campaign duration (e.g., 30 days)
      startTimestamp = getTimestampDaysAgo(30) // 30 days ago
      endTimestamp = getTimestampDaysAgo(0) // 30 days from now
    }

    if (!boostedApr && !totalRewardAllocation) {
      if (config.enableDetailedLogging) {
        logger.debug('GetRewards: Insufficient data in local reward entry', {
          chainId,
          chain,
          poolId,
          localReward,
        })
      }
      return null
    }

    if (config.enableDetailedLogging) {
      logger.debug('GetRewards: Fetched reward data from local data source', {
        chainId,
        chain,
        poolId,
        boostedApr,
        totalRewardAllocation,
      })
    }

    return {
      id: poolId,
      boostedApr: boostedApr || 0,
      startTimestamp,
      endTimestamp,
      totalRewardAllocation,
      distributedRewards: undefined, // Not available in local data
    }
  } catch (error) {
    if (config.enableDetailedLogging) {
      logger.debug('GetRewards: Error fetching reward data from local data source', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        chain,
        poolId,
      })
    }
    return null
  }
}

/**
 * Internal: fetch rewards campaign data by chainId + poolId (for exploreStats etc.).
 * Not part of proto GetRewards API (which uses walletAddress, chainIds, reload).
 * @returns RewardsCampaignData with boostedApr, or null
 */
export async function getRewardsDataByPool(
  chainId: number,
  poolId: string
): Promise<RewardsCampaignData | null> {
  const config = loadGetRewardsConfig()
  if (config.useExternalAPI) {
    const data = await retryWithBackoff(
      () => fetchRewardsFromAPI(chainId, poolId, config),
      {
        maxAttempts: config.maxRetries,
        initialDelay: config.retryDelay,
        maxDelay: config.retryDelay * 5,
      }
    )
    if (data) return data
  }
  if (config.fallbackToLocalData) {
    return await fetchRewardsFromLocalData(chainId, poolId, config)
  }
  return null
}

/**
 * Transform external rewards API data to RewardsCampaignData format
 * Supports multiple API response formats (ConnectRPC protobuf JSON, REST API, etc.)
 */
function transformRewardsData(data: unknown, poolId: string): RewardsCampaignData | null {
  if (!data || typeof data !== 'object') {
    return null
  }

  try {
    const dataObj = data as Record<string, unknown>
    // Handle ConnectRPC protobuf JSON response format
    // Response may be: { rewards: [...] } or { campaign: {...} } or direct campaign object
    const campaignData = (dataObj.rewards as unknown[])?.[0] || dataObj.campaign || dataObj

    if (!campaignData || typeof campaignData !== 'object') {
      return null
    }

    const campaignObj = campaignData as Record<string, unknown>

    // Extract rewards campaign information
    const campaignId = (campaignObj.id as string) || (campaignObj.campaignId as string) || poolId
    const boostedApr = campaignObj.boostedApr
      ? parseFloat(String(campaignObj.boostedApr))
      : campaignObj.apr
      ? parseFloat(String(campaignObj.apr))
      : 0

    const startTimestamp = campaignObj.startTimestamp
      ? parseInt(String(campaignObj.startTimestamp))
      : campaignObj.startTime
      ? parseInt(String(campaignObj.startTime))
      : undefined

    const endTimestamp = campaignObj.endTimestamp
      ? parseInt(String(campaignObj.endTimestamp))
      : campaignObj.endTime
      ? parseInt(String(campaignObj.endTime))
      : undefined

    const totalRewardAllocation =
      campaignObj.totalRewardAllocation?.toString() ||
      campaignObj.totalAllocation?.toString() ||
      campaignObj.allocation?.toString() ||
      undefined

    const distributedRewards =
      campaignObj.distributedRewards?.toString() ||
      campaignObj.distributed?.toString() ||
      campaignObj.claimed?.toString() ||
      undefined

    // Validate that we have at least some meaningful data
    if (!boostedApr && !startTimestamp && !totalRewardAllocation) {
      logger.debug('GetRewards: Insufficient data to create rewards campaign', {
        campaignData: campaignObj,
      })
      return null
    }

    return {
      id: campaignId,
      boostedApr: boostedApr || 0,
      startTimestamp,
      endTimestamp,
      totalRewardAllocation,
      distributedRewards,
    }
  } catch (error) {
    logger.debug('GetRewards: Error transforming rewards data', {
      error: error instanceof Error ? error.message : String(error),
      data,
    })
    return null
  }
}

/**
 * Convert to GetRewardsResponse (proto: only totalUnclaimedAmountUni)
 */
function buildGetRewardsResponse(totalUnclaimedAmountUni: string): GetRewardsResponse {
  const response = new GetRewardsResponse()
  response.totalUnclaimedAmountUni = totalUnclaimedAmountUni
  return response
}

/**
 * Validate rewards response (proto: only totalUnclaimedAmountUni)
 */
function validateRewardsResponse(
  response: GetRewardsResponse,
  config: GetRewardsConfig
): boolean {
  if (!config.enableValidation) {
    return true
  }
  if (!response) {
    logger.warn('GetRewards: Response validation failed - response is null')
    return false
  }
  if (typeof response.totalUnclaimedAmountUni !== 'string') {
    logger.warn('GetRewards: Response validation failed - totalUnclaimedAmountUni must be string')
    return false
  }
  return true
}

/**
 * Get rewards with caching and fallback support
 * Request (proto): walletAddress, chainIds, reload
 * Response (proto): totalUnclaimedAmountUni (string)
 * @param request GetRewardsRequest
 * @param config Optional configuration override
 * @returns GetRewardsResponse
 */
export async function getRewards(
  request: Partial<GetRewardsRequest>,
  config?: Partial<GetRewardsConfig>
): Promise<GetRewardsResponse> {
  try {
    const fullConfig = config ? { ...loadGetRewardsConfig(), ...config } : loadGetRewardsConfig()

    const { walletAddress, chainIds, reload } = validateRequest(request, fullConfig)

    if (!walletAddress) {
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetRewards: Missing walletAddress', { chainIds, reload })
      }
      return buildGetRewardsResponse('0')
    }

    const cacheKey = CacheKeys.getRewards({ walletAddress, chainIds, reload })

    if (fullConfig.enableCache && !reload) {
      const cached = getCached<GetRewardsResponse>(cacheKey)
      if (cached) {
        if (fullConfig.enableDetailedLogging) {
          logger.debug('GetRewards: Cache HIT', { cacheKey, walletAddress, chainIds })
        }
        return cached
      }
    }

    if (fullConfig.enableDetailedLogging) {
      logger.debug('GetRewards: Cache MISS or reload, computing rewards', {
        cacheKey,
        walletAddress,
        chainIds,
        reload,
      })
    }

    // Proto response only has totalUnclaimedAmountUni. Aggregate per wallet+chains when needed.
    let totalUnclaimedAmountUni = '0'
    // TODO: aggregate rewards across positions for walletAddress on chainIds when backend supports it
    const response = buildGetRewardsResponse(totalUnclaimedAmountUni)

    if (!validateRewardsResponse(response, fullConfig)) {
      logger.warn('GetRewards: Response validation failed', { walletAddress, chainIds })
      return buildGetRewardsResponse('0')
    }

    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getGetRewardsTTLMs())
      if (fullConfig.enableDetailedLogging) {
        logger.debug('GetRewards: Cached response', {
          cacheKey,
          walletAddress,
          chainIds,
          ttlMs: getGetRewardsTTLMs(),
        })
      }
    }

    return response
  } catch (error) {
    const requestAny = request as Record<string, unknown>
    const walletAddress = requestAny.walletAddress as string | undefined
    const chainIds = requestAny.chainIds as number[] | undefined

    logger.error('Error in getRewards', {
      error: error instanceof Error ? error.message : String(error),
      walletAddress,
      chainIds,
    })
    throw error
  }
}

/**
 * Clear expired cache entries for GetRewards by cache type
 * Uses cleanupByCacheType('GET_REWARDS') for unified cache cleanup.
 */
export function cleanupGetRewardsCache(): void {
  const cleared = cleanupByCacheType('GET_REWARDS')
  const effectiveConfig = loadGetRewardsConfig()
  if (effectiveConfig.enableDetailedLogging && cleared > 0) {
    logger.debug('GetRewards: Cleared expired cache entries', { cleared })
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeGetRewardsCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 Get Rewards 清理策略
    // TTL: 5分钟（GET_REWARDS），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 2.5分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('getRewards', {
      interval: getRecommendedCleanupInterval('GET_REWARDS', {
        frontendPollingInterval: 150 * 1000, // 前端2.5分钟轮询（如果使用）
      }),
      cleanupFn: cleanupGetRewardsCache,
      description: 'Get Rewards 缓存清理（2.5分钟间隔，TTL=5分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）
if (typeof setInterval !== 'undefined') {
  setTimeout(async () => {
    await initializeGetRewardsCleanup()
  }, 2000)
}

