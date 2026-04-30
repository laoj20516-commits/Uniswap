/**
 * Get Rewards Service
 *
 * Service for fetching pool rewards information with caching.
 * Single-pool rewards data reuses the GraphQL rewards service so V4 subgraph
 * is the primary source and external API remains the fallback.
 *
 * 链/测试网逻辑统一：getChainFromChainId、isTestnetChainId 均来自 constants/chainAddresses.js，
 * 与 getPairService、listPoolsService、listPositionsService、getPositionService 一致，单一数据源。
 */

import { getLogger } from '../utils/logger.js'
import { GetRewardsConfig, loadGetRewardsConfig } from './config/getRewardsConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { getGetRewardsTTLMs } from './routeCacheTTL.js'
import type { GetRewardsRequest } from '../types/connectrpc.js'
import { GetRewardsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { cleanupByCacheType } from '../graphql/utils/CacheCleanupManager.js'
import { fetchV4PoolRewardsCampaign, type RewardsCampaignData } from '../graphql/services/rewardsService.js'
/**
 * Rewards campaign data structure
 */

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
      getLogger().debug('GetRewards: Filtered out testnet chainIds', { chainIds, filtered })
    }
    return { walletAddress, chainIds: filtered, reload }
  }

  return { walletAddress, chainIds, reload }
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
  const fullConfig = loadGetRewardsConfig()
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('GetRewards: Invalid chainId for pool rewards lookup', { chainId, poolId })
    }
    return null
  }

  try {
    return await fetchV4PoolRewardsCampaign(chain, poolId)
  } catch (error) {
    getLogger().debug('GetRewards: Error fetching pool rewards via shared rewards service', {
      error: error instanceof Error ? error.message : String(error),
      chainId,
      chain,
      poolId,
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
    getLogger().warn('GetRewards: Response validation failed - response is null')
    return false
  }
  if (typeof response.totalUnclaimedAmountUni !== 'string') {
    getLogger().warn('GetRewards: Response validation failed - totalUnclaimedAmountUni must be string')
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
        getLogger().debug('GetRewards: Missing walletAddress', { chainIds, reload })
      }
      return buildGetRewardsResponse('0')
    }

    const cacheKey = CacheKeys.getRewards({ walletAddress, chainIds, reload })

    if (fullConfig.enableCache && !reload) {
      const cached = getCached<GetRewardsResponse>(cacheKey)
      if (cached) {
        if (fullConfig.enableDetailedLogging) {
          getLogger().debug('GetRewards: Cache HIT', { cacheKey, walletAddress, chainIds })
        }
        return cached
      }
    }

    if (fullConfig.enableDetailedLogging) {
      getLogger().debug('GetRewards: Cache MISS or reload, computing rewards', {
        cacheKey,
        walletAddress,
        chainIds,
        reload,
      })
    }

    // Proto response only has totalUnclaimedAmountUni. Aggregate per wallet+chains when needed.
    const totalUnclaimedAmountUni = '0'
    // TODO: aggregate rewards across positions for walletAddress on chainIds when backend supports it
    const response = buildGetRewardsResponse(totalUnclaimedAmountUni)

    if (!validateRewardsResponse(response, fullConfig)) {
      getLogger().warn('GetRewards: Response validation failed', { walletAddress, chainIds })
      return buildGetRewardsResponse('0')
    }

    if (fullConfig.enableCache) {
      setCached(cacheKey, response, getGetRewardsTTLMs())
      if (fullConfig.enableDetailedLogging) {
        getLogger().debug('GetRewards: Cached response', {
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

    getLogger().error('Error in getRewards', {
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
    getLogger().debug('GetRewards: Cleared expired cache entries', { cleared })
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

/** Jest / Vitest：避免模块级 setTimeout 在 worker  teardown 之后仍触发 dynamic import，导致 VM Modules 报错。 */
function isDeferredCleanupDisabledForTestRuntime(): boolean {
  if (typeof process === 'undefined' || !process.env) {
    return false
  }
  const e = process.env
  return e.NODE_ENV === 'test' || e.JEST_WORKER_ID != null || e.VITEST === 'true'
}

let scheduledGetRewardsCleanupTimeout: ReturnType<typeof setTimeout> | null = null

/** 取消模块加载时预约的清理初始化（测试 teardown 或短生命周期进程可选用）。 */
export function cancelScheduledGetRewardsCleanupInit(): void {
  if (scheduledGetRewardsCleanupTimeout != null) {
    clearTimeout(scheduledGetRewardsCleanupTimeout)
    scheduledGetRewardsCleanupTimeout = null
  }
}

// 延迟初始化（在模块加载后初始化）；测试环境不预约，由上面函数也可在运行中取消
if (typeof setTimeout !== 'undefined' && !isDeferredCleanupDisabledForTestRuntime()) {
  scheduledGetRewardsCleanupTimeout = setTimeout(async () => {
    scheduledGetRewardsCleanupTimeout = null
    await initializeGetRewardsCleanup()
  }, 2000)
  const handle = scheduledGetRewardsCleanupTimeout
  if (handle !== null && typeof handle === 'object' && 'unref' in handle && typeof (handle as NodeJS.Timeout).unref === 'function') {
    (handle as NodeJS.Timeout).unref()
  }
}

