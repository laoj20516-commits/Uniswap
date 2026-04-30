/**
 * Rewards Service
 *
 * Fetches rewards campaign data for V4 pools from V4 subgraph first,
 * then falls back to the external rewards API when subgraph data is unavailable.
 *
 * Implementation supports:
 * 1. Uniswap V4 subgraph RewardsCampaign data - primary source
 * 2. Uniswap Pools API v2 (ConnectRPC service) - fallback
 */

import axios from 'axios'
import { getLogger } from '../../utils/logger.js'
import { createChainApolloClient, getChainId } from '../client.js'
import { retryWithBackoff } from '../utils/retry.js'
import { Chain } from '../../types/chain.js'
import { ProtocolVersion } from '../../types/graphql.js'
import { config } from '../../config/env.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { getV4RewardsCampaignTTLMs } from '../../services/routeCacheTTL.js'
import { GET_V4_POOL_REWARDS_QUERY } from '../queries/poolQueries.js'

export interface RewardsCampaignData {
  id: string
  boostedApr: number
  startTimestamp?: number
  endTimestamp?: number
  totalRewardAllocation?: string
  distributedRewards?: string
}

// API configuration
const API_TIMEOUT_MS = Math.max(1, config.rewards.apiTimeout || 10000) // 10 seconds default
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
    getLogger().debug(`Rewards: API disabled, skipping for ${chain}:${poolId}`)
    return null
  }

  const apiUrl = config.rewards.apiUrl || 'https://api.uniswap.org/v2'
  const chainId = getChainId(chain)

  // If no API URL is configured, skip
  if (!apiUrl) {
    getLogger().debug(`Rewards: API URL not configured, skipping for ${chain}:${poolId}`)
    return null
  }

  try {
    const lowerPoolId = poolId.toLowerCase()
    getLogger().debug(`Rewards: Attempting to fetch from API for ${chain}:${lowerPoolId}`, {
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
      getLogger().debug(`Rewards: Trying ConnectRPC endpoint: ${connectRpcEndpoint}`, {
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
            timeout: API_TIMEOUT_MS,
            validateStatus: (status) => status >= 200 && status < 500,
          }
        ),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Rewards API timeout')), API_TIMEOUT_MS)
        ),
      ])

      // 2xx–4xx 均不会抛错（validateStatus）；409 等会在此处出现，真正「成功」见下方 status === 200
      getLogger().debug(`Rewards: ConnectRPC response`, {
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
          getLogger().debug(`Rewards: ConnectRPC endpoint 404, trying REST endpoint`, {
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
              timeout: API_TIMEOUT_MS,
              validateStatus: (status) => status >= 200 && status < 500,
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Rewards API timeout')), API_TIMEOUT_MS)
            ),
          ])

          getLogger().debug(`Rewards: REST response`, {
            chain,
            poolId: lowerPoolId,
            status: response.status,
          })
        } catch (getError) {
          // Both endpoints failed or returned errors
          getLogger().debug(`Rewards: Both endpoints failed`, {
            chain,
            poolId: lowerPoolId,
            connectRpcError: postError instanceof Error ? postError.message : String(postError),
            restError: getError instanceof Error ? getError.message : String(getError),
          })
          // Return null gracefully instead of throwing
          return null
        }
      } else {
        // POST 抛错：超时、网络断开、5xx（axios 会抛）等；非 404 时不再尝试 REST
        getLogger().debug(`Rewards: ConnectRPC endpoint error`, {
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
      getLogger().debug(`Rewards: API returned ${response.status} for ${chain}:${lowerPoolId}`, {
        note: 'Pool may not have an active rewards campaign',
      })
      return null
    }

    if (response.status !== 200) {
      getLogger().debug(`Rewards: API returned non-200 status ${response.status} for ${chain}:${lowerPoolId}`)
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
        getLogger().debug(`Rewards: Pool has no rewards campaign for ${chain}:${poolId}`)
        return null
      }

      if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
        getLogger().debug(`Rewards: API timeout for ${chain}:${poolId}`, {
          timeout: API_TIMEOUT_MS,
        })
        return null
      }

      getLogger().debug(`Rewards: API error for ${chain}:${poolId}`, {
        status: error.response?.status,
        message: error.message,
      })
    } else {
      getLogger().debug(`Rewards: Unexpected error fetching from API for ${chain}:${poolId}`, {
        error: error instanceof Error ? error.message : String(error),
      })
    }

    return null
  }
}

interface SubgraphRewardsCampaign {
  id?: string
  boostedApr?: string | number
  startTimestamp?: string | number | null
  endTimestamp?: string | number | null
  totalRewardAllocation?: string | number | null
  distributedRewards?: string | number | null
  status?: string | null
  rewardToken?: string | null
}

interface V4PoolRewardsQueryResponse {
  pool?: {
    id?: string
    activeRewardsCampaign?: SubgraphRewardsCampaign | null
    rewardsCampaigns?: SubgraphRewardsCampaign[] | null
  } | null
}

function transformSubgraphRewardsData(
  campaign: SubgraphRewardsCampaign | null | undefined,
  poolId: string
): RewardsCampaignData | null {
  if (!campaign || typeof campaign !== 'object') {return null}

  const boostedApr =
    campaign.boostedApr != null ? parseFloat(String(campaign.boostedApr)) : 0
  const startTimestamp =
    campaign.startTimestamp != null ? parseInt(String(campaign.startTimestamp), 10) : undefined
  const endTimestamp =
    campaign.endTimestamp != null ? parseInt(String(campaign.endTimestamp), 10) : undefined
  const totalRewardAllocation =
    campaign.totalRewardAllocation != null ? String(campaign.totalRewardAllocation) : undefined
  const distributedRewards =
    campaign.distributedRewards != null ? String(campaign.distributedRewards) : undefined

  if (!boostedApr && !startTimestamp && !totalRewardAllocation) {
    return null
  }

  return {
    id: campaign.id || poolId,
    boostedApr: boostedApr || 0,
    startTimestamp,
    endTimestamp,
    totalRewardAllocation,
    distributedRewards,
  }
}

/**
 * V4 子图仅查询（无内存缓存、无官方 Pools API）。
 * 供 consolidate 等离线脚本批量写入 localPools.rewardsCampaign。
 */
export async function fetchV4PoolRewardsCampaignFromSubgraph(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  return fetchRewardsFromSubgraph(chain, poolId.toLowerCase())
}

async function fetchRewardsFromSubgraph(
  chain: Chain,
  poolId: string
): Promise<RewardsCampaignData | null> {
  const lowerPoolId = poolId.toLowerCase()

  try {
    const client = createChainApolloClient(chain, ProtocolVersion.V4)
    const result = await client.query<V4PoolRewardsQueryResponse>({
      query: GET_V4_POOL_REWARDS_QUERY,
      variables: { poolId: lowerPoolId },
      fetchPolicy: 'network-only',
      errorPolicy: 'all',
    })

    const pool = result.data?.pool
    if (!pool) {
      getLogger().debug('Rewards: No pool found in V4 subgraph', { chain, poolId: lowerPoolId })
      return null
    }

    const fromActive = transformSubgraphRewardsData(pool.activeRewardsCampaign, lowerPoolId)
    if (fromActive) {
      getLogger().debug('Rewards: Fetched rewards from V4 subgraph activeRewardsCampaign', {
        chain,
        poolId: lowerPoolId,
        campaignId: fromActive.id,
      })
      return fromActive
    }

    const fromList = transformSubgraphRewardsData(pool.rewardsCampaigns?.[0], lowerPoolId)
    if (fromList) {
      getLogger().debug('Rewards: Fetched rewards from V4 subgraph rewardsCampaigns', {
        chain,
        poolId: lowerPoolId,
        campaignId: fromList.id,
      })
      return fromList
    }

    getLogger().debug('Rewards: No active rewards campaign in V4 subgraph', {
      chain,
      poolId: lowerPoolId,
    })
    return null
  } catch (error) {
    getLogger().debug('Rewards: V4 subgraph query failed', {
      chain,
      poolId: lowerPoolId,
      error: error instanceof Error ? error.message : String(error),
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
      getLogger().debug('Rewards: Insufficient data to create rewards campaign', {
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
    getLogger().debug('Rewards: Error transforming rewards data', {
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
        getLogger().debug('Rewards: Cache HIT', {
          chain,
          poolId: poolIdLower,
          cacheKey,
        })
      }
      return cached
    }

    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('Rewards: Cache MISS, fetching from V4 subgraph', { chain, poolId: poolIdLower, cacheKey })
    }

    let rewardsData = await fetchV4PoolRewardsCampaignFromSubgraph(chain, poolIdLower)

    // Fall back to external rewards API when subgraph data is unavailable（USE_LOCAL_ONLY 时不调用官方 API，保持与 index 启动日志「仅用本地」一致）
    if (!rewardsData && process.env.USE_LOCAL_ONLY === 'true') {
      getLogger().debug('Rewards: USE_LOCAL_ONLY=true, skipping external Pools API (GetRewards)', {
        chain,
        poolId: poolIdLower,
      })
    } else if (!rewardsData) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('Rewards: V4 subgraph did not return data, trying external API', {
          chain,
          poolId: poolIdLower,
        })
      }
      rewardsData = await retryWithBackoff(
      async () => {
        return await fetchRewardsFromAPI(chain, poolIdLower)
      },
      {
        maxAttempts: 2,
        initialDelay: 1000,
        maxDelay: 5000,
      }
      )
    }

    // TTL 统一由 routeCacheTTL.getV4RewardsCampaignTTLMs() 提供（ms）
    const ttlMs = getV4RewardsCampaignTTLMs()
    setCached(cacheKey, rewardsData, ttlMs)

    if (rewardsData) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('Rewards: Successfully fetched rewards campaign', {
          chain,
          poolId: poolIdLower,
          boostedApr: rewardsData.boostedApr,
        })
      }
    } else {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('Rewards: No rewards campaign found', {
          chain,
          poolId: poolIdLower,
          note: 'This is expected if the pool has no active rewards campaign',
        })
      }
    }

    return rewardsData
  } catch (error) {
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('Rewards: Error fetching rewards campaign', {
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
  getLogger().debug('Rewards cache clearing is now handled by the unified cache system')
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
  getLogger().debug('Rewards cache statistics are now handled by the unified cache system')
  return {
    size: 0,
    entries: [],
  }
}

