/**
 * Get Pair Service
 *
 * Service for fetching V2 pair information by address or token pair
 * with caching and local data support.
 *
 * ✅ 仅使用本地数据源，不使用 Subgraph
 * Uses only local data source, no Subgraph queries
 *
 * ✅ 只认 V2 为正确实现：ConnectRPC GetPair 返回的是 Pair 类型（reserve0/reserve1），
 *    即 V2 双储备语义；V3/V4 使用集中流动性（tick/liquidity），由 GetPool 接口返回 Pool 类型。
 * Only V2 is correct: GetPair returns Pair (reserve0/reserve1); V3/V4 use GetPool/Pool.
 */

import { getLogger } from '../utils/logger.js'
import { shouldScheduleModuleCleanup } from '../utils/shouldScheduleModuleCleanup.js'
import { GetPairConfig, loadGetPairConfig } from './config/getPairConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached, clearExpiredEntries } from '../graphql/utils/graphQLcache.js'
import { getGetPairTTLMs } from './routeCacheTTL.js'
import { getLocalPool } from '../graphql/services/localDataService.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../types/graphql.js'
import type { GetPairRequest } from '../types/connectrpc.js'
import { GetPairResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import { Pair } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'

/**
 * Pair protobuf accessible properties
 * Note: Pair protobuf uses internal property access, so we define an interface
 * for type-safe property access
 *
 * GetPair API 与合约/子图一致：使用 token0/token1 表示池子（pair）实体的固定顺序，非交易方向。
 * 与 Quote API（tokenIn/tokenOut）区分：见 routes/tradingApi/DATA_FLOW.md「API 约定」。
 *
 * Based on the actual Pair protobuf message structure and available data from:
 * - Local data sources (LocalPoolDataSource)
 */
interface PairAccessibleProperties {
  address?: string
  token0?: string
  token1?: string
  reserve0?: string
  reserve1?: string
  reserveUSD?: string
  reserveETH?: string
  volumeUSD?: string
  txCount?: number
  token0Price?: string
  token1Price?: string
  createdAtTimestamp?: number
  createdAtBlockNumber?: number
  totalSupply?: string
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
 * Validate and normalize request parameters
 * 与 proto GetPairRequest 一致：仅 chainId, pairAddress（proto 无 token0Address/token1Address）
 */
function validateRequest(
  request: Partial<GetPairRequest>,
  config: GetPairConfig
): {
  chainId: number | undefined
  pairAddress: string | undefined
} {
  const chainId = request.chainId
  const pairAddress = request.pairAddress

  if (chainId !== undefined) {
    if (config.filterTestnets && isTestnetChainId(chainId)) {
      throw new Error(`GetPair: Testnet chainId ${chainId} is not allowed when filterTestnets is enabled`)
    }
  }

  if (!pairAddress || pairAddress.trim() === '') {
    throw new Error('GetPair: pairAddress is required (proto GetPairRequest only has chain_id and pair_address)')
  }

  return {
    chainId,
    pairAddress: pairAddress.trim(),
  }
}

/**
 * Set properties on Pair protobuf message
 * Note: Pair protobuf uses internal property access, so we use type assertion
 * but with a defined interface for type safety
 */
function setPairProperties(pair: Pair, properties: PairAccessibleProperties): void {
  const pairAny = pair as unknown as PairAccessibleProperties
  if (properties.address !== undefined) {pairAny.address = properties.address}
  if (properties.token0 !== undefined) {pairAny.token0 = properties.token0}
  if (properties.token1 !== undefined) {pairAny.token1 = properties.token1}
  if (properties.reserve0 !== undefined) {pairAny.reserve0 = properties.reserve0}
  if (properties.reserve1 !== undefined) {pairAny.reserve1 = properties.reserve1}
  if (properties.reserveUSD !== undefined) {pairAny.reserveUSD = properties.reserveUSD}
  if (properties.reserveETH !== undefined) {pairAny.reserveETH = properties.reserveETH}
  if (properties.volumeUSD !== undefined) {pairAny.volumeUSD = properties.volumeUSD}
  if (properties.txCount !== undefined) {pairAny.txCount = properties.txCount}
  if (properties.token0Price !== undefined) {pairAny.token0Price = properties.token0Price}
  if (properties.token1Price !== undefined) {pairAny.token1Price = properties.token1Price}
  if (properties.createdAtTimestamp !== undefined) {pairAny.createdAtTimestamp = properties.createdAtTimestamp}
  if (properties.createdAtBlockNumber !== undefined) {pairAny.createdAtBlockNumber = properties.createdAtBlockNumber}
  if (properties.totalSupply !== undefined) {pairAny.totalSupply = properties.totalSupply}
}

/**
 * Get properties from Pair protobuf message
 */
function getPairProperties(pair: Pair): PairAccessibleProperties {
  const pairAny = pair as unknown as PairAccessibleProperties
  return {
    address: pairAny.address,
    token0: pairAny.token0,
    token1: pairAny.token1,
    reserve0: pairAny.reserve0,
    reserve1: pairAny.reserve1,
    reserveUSD: pairAny.reserveUSD,
    reserveETH: pairAny.reserveETH,
    volumeUSD: pairAny.volumeUSD,
    txCount: pairAny.txCount,
    token0Price: pairAny.token0Price,
    token1Price: pairAny.token1Price,
    createdAtTimestamp: pairAny.createdAtTimestamp,
    createdAtBlockNumber: pairAny.createdAtBlockNumber,
    totalSupply: pairAny.totalSupply,
  }
}

/**
 * Convert local pool data to Pair protobuf message
 */
function convertLocalPoolToPair(pool: LocalPoolDataSource, chainId: number): Pair | null {
  try {
    // Only handle V2 pairs
    // Use ProtocolVersionEnum instead of hardcoded string for type safety
    if (pool.protocolVersion !== ProtocolVersionEnum.V2) {
      return null
    }

    // Validate chainId consistency for data integrity
    if (pool.chainId !== undefined && pool.chainId !== chainId) {
      getLogger().warn('GetPair: chainId mismatch between request and pool data', {
        poolId: pool.id,
        requestedChainId: chainId,
        poolChainId: pool.chainId,
      })
      // Continue processing but log the mismatch for debugging
    }

    if (!pool.token0 || !pool.token1) {
      getLogger().warn('GetPair: Local pool missing token0 or token1', {
        poolId: pool.id,
        chainId,
      })
      return null
    }

    // Extract createdAtTimestamp from local data
    let createdAtTimestamp: number | undefined
    if (pool.createdAtTimestamp !== undefined) {
      createdAtTimestamp = typeof pool.createdAtTimestamp === 'number'
        ? pool.createdAtTimestamp
        : parseInt(String(pool.createdAtTimestamp), 10)
    } else if (pool.createdAt !== undefined) {
      createdAtTimestamp = typeof pool.createdAt === 'number'
        ? pool.createdAt
        : parseInt(String(pool.createdAt), 10)
    }

    // Extract createdAtBlockNumber from local data
    let createdAtBlockNumber: number | undefined
    if (pool.createdAtBlockNumber !== undefined) {
      createdAtBlockNumber = typeof pool.createdAtBlockNumber === 'number'
        ? pool.createdAtBlockNumber
        : parseInt(String(pool.createdAtBlockNumber), 10)
    }

    const pair = new Pair()
    setPairProperties(pair, {
      address: pool.address?.toLowerCase() || pool.id.toLowerCase(),
      token0: pool.token0.address.toLowerCase(),
      token1: pool.token1.address.toLowerCase(),
      reserve0: extractNumericValue(pool.token0Supply),
      reserve1: extractNumericValue(pool.token1Supply),
      reserveUSD: extractNumericValue(pool.totalValueLockedUSD || pool.totalLiquidity),
      reserveETH: pool.totalValueLockedETH
        ? typeof pool.totalValueLockedETH === 'object' && 'value' in pool.totalValueLockedETH
          ? extractNumericValue(pool.totalValueLockedETH.value)
          : extractNumericValue(pool.totalValueLockedETH)
        : undefined, // Optional field, only set if available
      volumeUSD: extractNumericValue(pool.volumeUSD || pool.volume24h),
      txCount: typeof pool.txCount === 'number' ? pool.txCount : parseInt(String(pool.txCount || '0'), 10),
      token0Price: pool.token0Price !== undefined && pool.token0Price !== null ? String(pool.token0Price) : undefined,
      token1Price: pool.token1Price !== undefined && pool.token1Price !== null ? String(pool.token1Price) : undefined,
      createdAtTimestamp,
      createdAtBlockNumber,
    })

    return pair
  } catch (error) {
    getLogger().error('GetPair: Error converting local pool to Pair', {
      error: error instanceof Error ? error.message : String(error),
      poolId: pool.id,
      chainId,
      poolChainId: pool.chainId,
    })
    return null
  }
}

/**
 * Validate pair data
 */
function validatePair(pair: Pair | null, config: GetPairConfig): boolean {
  if (!pair) {
    return false
  }

  if (!config.enableValidation) {
    return true
  }

  const properties = getPairProperties(pair)

  // Basic validation: address, token0, and token1 must be present
  if (!properties.address || !properties.token0 || !properties.token1) {
    getLogger().warn('GetPair: Pair validation failed - missing required fields', {
      hasAddress: !!properties.address,
      hasToken0: !!properties.token0,
      hasToken1: !!properties.token1,
    })
    return false
  }

  // Validate address format (should be valid Ethereum address)
  const addressRegex = /^0x[a-fA-F0-9]{40}$/
  if (!addressRegex.test(properties.address)) {
    getLogger().warn('GetPair: Pair validation failed - invalid address format', {
      address: properties.address,
    })
    return false
  }

  // Validate token addresses
  if (!addressRegex.test(properties.token0) || !addressRegex.test(properties.token1)) {
    getLogger().warn('GetPair: Pair validation failed - invalid token address format', {
      token0: properties.token0,
      token1: properties.token1,
    })
    return false
  }

  return true
}

/**
 * Get pair with caching and local data support
 * @param request GetPairRequest
 * @param config Optional configuration override
 * @returns GetPairResponse
 */
export async function getPair(
  request: Partial<GetPairRequest>,
  config: GetPairConfig = loadGetPairConfig()
): Promise<GetPairResponse> {
  try {
    // Validate and normalize request
    const { chainId, pairAddress } = validateRequest(request, config)

    if (!chainId) {
      throw new Error('GetPair: chainId is required')
    }
    if (!pairAddress) {
      throw new Error('GetPair: pairAddress is required')
    }

    // Build cache key（与 proto 一致，仅 chainId + pairAddress）
    const cacheKey = CacheKeys.getPair({ chainId, pairAddress })

    // Check cache
    if (config.enableCache) {
      const cached = getCached<GetPairResponse>(cacheKey)
      if (cached) {
        if (config.enableDetailedLogging) {
          getLogger().debug('GetPair: Cache HIT', {
            cacheKey,
            chainId,
            pairAddress,
          })
        }
        return cached
      }
    }

    if (config.enableDetailedLogging) {
      getLogger().debug('GetPair: Cache MISS, fetching pair', {
        cacheKey,
        chainId,
        pairAddress,
      })
    }

    let pair: Pair | null = null

    const chain = getChainFromChainId(chainId)
    if (chain) {
      const localPool = getLocalPool(chainId, pairAddress.toLowerCase())
      if (localPool) {
        const convertedPair = convertLocalPoolToPair(localPool, chainId)
        if (convertedPair && validatePair(convertedPair, config)) {
          pair = convertedPair
          if (config.enableDetailedLogging) {
            getLogger().debug('GetPair: Found pair in local data', {
              chainId,
              pairAddress: localPool.address || localPool.id,
              token0Address: localPool.token0?.address,
              token1Address: localPool.token1?.address,
            })
          }
        } else if (config.enableDetailedLogging) {
          getLogger().warn('GetPair: Pair validation failed for local data', {
            chainId,
            poolId: localPool.id,
          })
        }
      } else if (config.enableDetailedLogging) {
        getLogger().debug('GetPair: Pair not found in local data', {
          chainId,
          pairAddress,
        })
      }
    }

    // Build response
    const response = new GetPairResponse()
    if (pair) {
      response.pair = pair

      if (config.enableDetailedLogging) {
        const pairProps = getPairProperties(pair)
        getLogger().info('GetPair: Successfully retrieved pair', {
          chainId,
          pairAddress: pairProps.address,
          token0Address: pairProps.token0,
          token1Address: pairProps.token1,
          reserveUSD: pairProps.reserveUSD,
          volumeUSD: pairProps.volumeUSD,
        })
      }
    } else {
      if (config.enableDetailedLogging) {
        getLogger().warn('GetPair: Pair not found', {
          chainId,
          pairAddress,
        })
      }
    }

    // Cache the result
    if (config.enableCache && pair) {
      setCached(cacheKey, response, getGetPairTTLMs())
      if (config.enableDetailedLogging) {
        getLogger().debug('GetPair: Cached result', {
          cacheKey,
          chainId,
          pairAddress,
          ttlMs: getGetPairTTLMs(),
        })
      }
    }

    return response
  } catch (error) {
    getLogger().error('Error in getPair:', error)
    throw error
  }
}

/**
 * Clear expired cache entries for GetPair
 *
 * ✅ 使用统一缓存系统的过期清理逻辑（clearExpiredEntries），
 *    依赖各缓存键自身的 TTL（包括 GetPair 的 TTL 配置），不会影响未过期数据。
 */
export function cleanupGetPairCache(): void {
  const effectiveConfig = loadGetPairConfig()
  // 使用通用的过期清理函数，按各自 TTL 清理所有已过期条目（包含 GetPair）
  clearExpiredEntries()
  if (effectiveConfig.enableDetailedLogging) {
    getLogger().debug('GetPair: Performed cache cleanup using unified cache system')
  }
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
let cleanupManagerInitialized = false
export async function initializeGetPairCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import('../graphql/utils/CacheCleanupManager.js')

    // 注册 Get Pair 清理策略
    // TTL: 2分钟（GET_PAIR），前端轮询: 很少直接轮询，主要通过查询触发
    // 清理间隔: 1分钟（TTL的1/2，确保及时清理过期数据）
    cacheCleanupManager.registerStrategy('getPair', {
      interval: getRecommendedCleanupInterval('TOKEN_PRICE', {
        frontendPollingInterval: 60 * 1000, // 前端1分钟轮询（如果使用）
      }),
      cleanupFn: cleanupGetPairCache,
      description: 'Get Pair 缓存清理（1分钟间隔，TTL=2分钟，前端轮询很少）',
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）；Jest 内不调度
if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeGetPairCleanup()
  }, 2000)
}

