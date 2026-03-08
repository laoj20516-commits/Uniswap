/**
 * Rewards Service
 *
 * Fetches rewards campaign data for V4 pools from external sources.
 * Note: V4 subgraph does not include RewardsCampaign entity, so this data
 * must be fetched from on-chain contracts or external rewards API.
 *
 * Implementation supports:
 * 1. Uniswap Pools API v2 (ConnectRPC service) - primary source
 * 2. Future: On-chain rewards contract queries
 * 3. Future: Calculation from historical modifyLiquidity events
 */

import axios from 'axios'
import logger from '../../utils/logger.js'
import { getChainId } from '../client.js'
import { retryWithBackoff } from '../utils/retry.js'
import { Chain } from '../../types/chain.js'
import { config } from '../../config/env.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { getV4RewardsCampaignTTLMs, msToSeconds } from '../../services/routeCacheTTL.js'

export interface RewardsCampaignData {
  id: string
  boostedApr: number
  startTimestamp?: number
  endTimestamp?: number
  totalRewardAllocation?: string
  distributedRewards?: string
}

// API configuration
const API_TIMEOUT_MS = getCurrentTimestamp() + msToSeconds(config.rewards.apiTimeout || 10000) // 10 seconds default
const API_ENABLED = config.rewards.apiEnabled !== false // Default to enabled

/**
 * Fetch rewards campaign for a V4 pool from Uniswap Pools API
 * Uses ConnectRPC-style HTTP GET request to match frontend implementation
 */
async function fetchRewardsFromAPI(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  // If API is disabled, skip
  if (!API_ENABLED) {
    logger.debug(`Rewards: API disabled, skipping for ${chain}:${poolId}`)
    return null
  }

  const apiUrl = config.rewards.apiUrl || 'https://api.uniswap.org/v2'
  const chainId = getChainId(chain)

  // If no API URL is configured, skip
  if (!apiUrl) {
    logger.debug(`Rewards: API URL not configured, skipping for ${chain}:${poolId}`)
    return null
  }

  try {
    const lowerPoolId = poolId.toLowerCase()
    logger.debug(`Rewards: Attempting to fetch from API for ${chain}:${lowerPoolId}`, {
      apiUrl,
      chainId,
    })

    // Call Uniswap Pools API
    // ConnectRPC services typically use POST with JSON body
    // Endpoint format: /{package}.{version}.{Service}/{Method}
    // Example: /pools.v1.PoolsService/GetRewards
    let response
    try {
      // Attempt 1: ConnectRPC-style endpoint (POST with JSON body)
      // This matches the frontend implementation using @uniswap/client-pools
      const connectRpcEndpoint = `${apiUrl}/pools.v1.PoolsService/GetRewards`
      logger.debug(`Rewards: Trying ConnectRPC endpoint: ${connectRpcEndpoint}`, {
        chain,
        poolId: lowerPoolId,
        chainId,
      })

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
            timeout: API_TIMEOUT_MS - getCurrentTimestamp(),
            validateStatus: (status) => status >= 200 && status < 500,
          }
        ),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Rewards API timeout')), API_TIMEOUT_MS - getCurrentTimestamp())
        ),
      ])

      logger.debug(`Rewards: ConnectRPC endpoint succeeded`, {
        chain,
        poolId: lowerPoolId,
        status: response.status,
      })
    } catch (postError) {
      // Attempt 2: REST-style endpoint (GET with query params) as fallback
      // Some implementations might use REST instead of ConnectRPC
      if (axios.isAxiosError(postError) && postError.response?.status === 404) {
        // 404 means endpoint doesn't exist, try REST endpoint
        try {
          logger.debug(`Rewards: ConnectRPC endpoint 404, trying REST endpoint`, {
            chain,
            poolId: lowerPoolId,
          })

          const restEndpoint = `${apiUrl}/pools/v1/rewards`
          response = await Promise.race([
            axios.get(restEndpoint, {
              params: {
                chainId,
                poolId: lowerPoolId,
              },
              headers: {
                Accept: 'application/json',
              },
              timeout: API_TIMEOUT_MS - getCurrentTimestamp(),
              validateStatus: (status) => status >= 200 && status < 500,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Rewards API timeout')), API_TIMEOUT_MS - getCurrentTimestamp())
            ),
          ])

          logger.debug(`Rewards: REST endpoint succeeded`, {
            chain,
            poolId: lowerPoolId,
            status: response.status,
          })
        } catch (getError) {
          // Both endpoints failed or returned errors
          logger.debug(`Rewards: Both endpoints failed`, {
            chain,
            poolId: lowerPoolId,
            connectRpcError: postError instanceof Error ? postError.message : String(postError),
            restError: getError instanceof Error ? getError.message : String(getError),
          })
          // Return null gracefully instead of throwing
          return null
        }
      } else {
        // Non-404 error from ConnectRPC, log and return null
        logger.debug(`Rewards: ConnectRPC endpoint error`, {
          chain,
          poolId: lowerPoolId,
          error: postError instanceof Error ? postError.message : String(postError),
          status: axios.isAxiosError(postError) ? postError.response?.status : undefined,
        })
        return null
      }
    }

    // Handle API response
    if (response.status === 404 || response.status === 400) {
      // Pool has no rewards campaign - this is expected, not an error
      logger.debug(`Rewards: API returned ${response.status} for ${chain}:${lowerPoolId}`, {
        note: 'Pool may not have an active rewards campaign',
      })
      return null
    }

    if (response.status !== 200) {
      logger.debug(`Rewards: API returned non-200 status ${response.status} for ${chain}:${lowerPoolId}`)
      return null
    }

    const data = response.data

    // Transform API response to RewardsCampaignData format
    // The API response structure may vary, so we handle multiple formats
    return transformRewardsData(data, lowerPoolId)
  } catch (error) {
    // Handle axios errors and timeouts gracefully
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 404 || error.response?.status === 400) {
        // Pool not found or no rewards - expected, not an error
        logger.debug(`Rewards: Pool has no rewards campaign for ${chain}:${poolId}`)
        return null
      }

      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        logger.debug(`Rewards: API timeout for ${chain}:${poolId}`, {
          timeout: API_TIMEOUT_MS - getCurrentTimestamp(),
        })
        return null
      }

      logger.debug(`Rewards: API error for ${chain}:${poolId}`, {
        status: error.response?.status,
        message: error.message,
      })
    } else {
      logger.debug(`Rewards: Unexpected error fetching from API for ${chain}:${poolId}`, {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    return null
  }
}

/**
 * Fetch rewards from local data source as fallback
 */
async function fetchRewardsFromLocalData(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  try {
    const chainId = getChainId(chain)
    const { getLocalReward } = await import('./localDataService.js')
    const localReward = getLocalReward(chainId, poolId)

    if (!localReward) {
      logger.debug('Rewards: No reward data found in local data source', {
        chain,
        chainId,
        poolId,
      })
      return null
    }

    // Transform local reward data to RewardsCampaignData format
    const boostedApr = localReward.apr ? parseFloat(localReward.apr.toString()) : 0
    const totalRewardAllocation = localReward.amount?.toString() || undefined
    const currency = localReward.currency || 'UNI'

    // Parse timestamps if available
    let startTimestamp: number | undefined
    let endTimestamp: number | undefined
    if (localReward.lastUpdated) {
      const lastUpdated = getCurrentTimestamp()
      // Use lastUpdated as a reference, but we don't have exact start/end times
      // Could estimate based on typical campaign duration (e.g., 30 days)
      startTimestamp = lastUpdated - msToSeconds(30 * 24 * 60 * 60) // 30 days ago
      endTimestamp = lastUpdated + msToSeconds(30 * 24 * 60 * 60) // 30 days from now
    }

    if (!boostedApr && !totalRewardAllocation) {
      logger.debug('Rewards: Insufficient data in local reward entry', {
        chain,
        chainId,
        poolId,
        localReward,
      })
      return null
    }

    logger.debug('Rewards: Fetched reward data from local data source', {
      chain,
      chainId,
      poolId,
      boostedApr,
      totalRewardAllocation,
    })

    return {
      id: poolId,
      boostedApr: boostedApr || 0,
      startTimestamp,
      endTimestamp,
      totalRewardAllocation,
      distributedRewards: undefined, // Not available in local data
    }
  } catch (error) {
    logger.debug('Rewards: Error fetching reward data from local data source', {
      error: error instanceof Error ? error.message : String(error),
      chain,
      poolId,
    })
    return null
  }
}

/**
 * ✅ 外部奖励 API 响应数据结构
 */
interface ExternalRewardsCampaign {
  id?: string
  campaignId?: string
  boostedApr?: number | string
  apr?: number | string
  startTimestamp?: number | string
  startTime?: number | string
  endTimestamp?: number | string
  endTime?: number | string
  totalRewardAllocation?: string | number
  distributedRewards?: string | number
  [key: string]: unknown
}

interface ExternalRewardsResponse {
  rewards?: ExternalRewardsCampaign[]
  campaign?: ExternalRewardsCampaign
  [key: string]: unknown
}

/**
 * Transform external rewards API data to RewardsCampaignData format
 * Supports multiple API response formats (ConnectRPC protobuf JSON, REST API, etc.)
 */
function transformRewardsData(data: ExternalRewardsResponse | ExternalRewardsCampaign | unknown, poolId: string): RewardsCampaignData | null {
  if (!data) {
    return null
  }

  try {
    // Handle ConnectRPC protobuf JSON response format
    // Response may be: { rewards: [...] } or { campaign: {...} } or direct campaign object
    const responseData = data as ExternalRewardsResponse | ExternalRewardsCampaign
    const campaignData: ExternalRewardsCampaign =
      ('rewards' in responseData && Array.isArray(responseData.rewards) && responseData.rewards[0]) ||
      ('campaign' in responseData && responseData.campaign) ||
      responseData as ExternalRewardsCampaign

    // Extract rewards campaign information
    const campaignId = campaignData.id || campaignData.campaignId || poolId
    const boostedApr = campaignData.boostedApr
      ? parseFloat(campaignData.boostedApr.toString())
      : campaignData.apr
      ? parseFloat(campaignData.apr.toString())
      : 0

    const startTimestamp = campaignData.startTimestamp
      ? parseInt(campaignData.startTimestamp.toString())
      : campaignData.startTime
      ? parseInt(campaignData.startTime.toString())
      : undefined

    const endTimestamp = campaignData.endTimestamp
      ? parseInt(campaignData.endTimestamp.toString())
      : campaignData.endTime
      ? parseInt(campaignData.endTime.toString())
      : undefined

    const totalRewardAllocation =
      campaignData.totalRewardAllocation?.toString() ||
      campaignData.totalAllocation?.toString() ||
      campaignData.allocation?.toString() ||
      undefined

    const distributedRewards =
      campaignData.distributedRewards?.toString() ||
      campaignData.distributed?.toString() ||
      campaignData.claimed?.toString() ||
      undefined

    // Validate that we have at least some meaningful data
    if (!boostedApr && !startTimestamp && !totalRewardAllocation) {
      logger.debug('Rewards: Insufficient data to create rewards campaign', {
        campaignData,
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
    logger.debug('Rewards: Error transforming rewards data', {
      error: error instanceof Error ? error.message : String(error),
      data,
    })
    return null
  }
}

/**
 * Fetch rewards campaign for a V4 pool
 * Implements multi-source strategy with caching and graceful degradation
 * Uses unified cache system (CacheKeys.v4RewardsCampaign, getCached, setCached)
 */
export async function fetchV4PoolRewardsCampaign(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  const poolIdLower = poolId.toLowerCase()
  const cacheKey = CacheKeys.v4RewardsCampaign(chain, poolIdLower)

  try {
    // Check cache first (using unified cache system)
    const cached = getCached<RewardsCampaignData | null>(cacheKey)
    if (cached !== null) {
      if (process.env.VERBOSE_LOGS === 'true') {
        logger.debug('Rewards: Cache HIT', {
          chain,
          poolId: poolIdLower,
          cacheKey,
        })
      }
      return cached
    }

    if (process.env.VERBOSE_LOGS === 'true') {
      logger.debug('Rewards: Cache MISS, fetching from API', { chain, poolId: poolIdLower, cacheKey })
    }

    // Try fetching from API with retry and timeout protection
    let rewardsData = await retryWithBackoff(
      async () => {
        return await fetchRewardsFromAPI(chain, poolIdLower)
      },
      {
        maxAttempts: 2,
        initialDelay: 1000,
        maxDelay: 5000,
      }
    )

    // If API failed or returned null, try local data source as fallback
    if (!rewardsData) {
      if (process.env.VERBOSE_LOGS === 'true') {
        logger.debug('Rewards: API did not return data, trying local data source', { chain, poolId: poolIdLower })
      }
      rewardsData = await fetchRewardsFromLocalData(chain, poolIdLower)
    }

    // TTL 统一由 routeCacheTTL.getV4RewardsCampaignTTLMs() 提供（ms）
    const ttlMs = getV4RewardsCampaignTTLMs()
    setCached(cacheKey, rewardsData, ttlMs)

    if (rewardsData) {
      if (process.env.VERBOSE_LOGS === 'true') {
        logger.debug('Rewards: Successfully fetched rewards campaign', {
          chain,
          poolId: poolIdLower,
          boostedApr: rewardsData.boostedApr,
        })
      }
    } else {
      if (process.env.VERBOSE_LOGS === 'true') {
        logger.debug('Rewards: No rewards campaign found', {
          chain,
          poolId: poolIdLower,
          note: 'This is expected if the pool has no active rewards campaign',
        })
      }
    }

    return rewardsData
  } catch (error) {
    if (process.env.VERBOSE_LOGS === 'true') {
      logger.debug('Rewards: Error fetching rewards campaign', {
        error: error instanceof Error ? error.message : String(error),
        chain,
        poolId: poolIdLower,
        cacheKey,
      })
    }

    // Cache null result to avoid repeated failed requests
    const ttlMs = getV4RewardsCampaignTTLMs()
    setCached(cacheKey, null, ttlMs)

    return null
  }
}

/**
 * Clear rewards cache (useful for testing or cache invalidation)
 * Note: This function is deprecated as we now use the unified cache system.
 * Cache clearing should be done through the unified cache system.
 */
export function clearRewardsCache(): void {
  logger.debug('Rewards cache clearing is now handled by the unified cache system')
}

/**
 * Get rewards cache statistics
 * Note: This function is deprecated as we now use the unified cache system.
 * Cache statistics should be retrieved through the unified cache system.
 */
export function getRewardsCacheStats(): {
  size: number
  entries: Array<{ key: string; age: number; source?: string }>
} {
  logger.debug('Rewards cache statistics are now handled by the unified cache system')
  return {
    size: 0,
    entries: [],
  }
}

