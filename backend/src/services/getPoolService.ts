/**
 * Get Pool Service
 *
 * ConnectRPC GetPool：将本地池数据映射为 @uniswap/client-pools 的 Pool protobuf。
 * V2 请用 GetPair；本接口仅服务 V3/V4（与 getPairService 注释一致）。
 *
 * Shared backend implementation（与 listPoolsService / getPairService 对齐）：
 * - **统一优先本地**：`graphql/services/localDataService.getLocalPool`（unifiedDataSource / localPools，与 listPools 第一步同源）
 * - **本地未命中且 useSubgraph**：`graphql/services/getPoolService.subgraph.fetchSinglePoolFromSubgraph`（GET_POOL_QUERY / GET_V4_POOL_QUERY，与 listPools 同源 Apollo 客户端与重试）
 * - 链与测试网：`constants/chainAddresses` 的 `getChainFromChainId`、`isTestnetChainId`
 * - 缓存：`graphql/utils/graphQLcache` + `CacheKeys.getPool` + `routeCacheTTL.getGetPoolTTLMs`
 */

import { getLogger } from '../utils/logger.js'
import { shouldScheduleModuleCleanup } from '../utils/shouldScheduleModuleCleanup.js'
import { GetPoolConfig, loadGetPoolConfig } from './config/getPoolConfig.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getCached, setCached, clearExpiredEntries } from '../graphql/utils/graphQLcache.js'
import { getGetPoolTTLMs } from './routeCacheTTL.js'
import { getLocalPool } from '../graphql/services/localDataService.js'
import { getChainFromChainId, isTestnetChainId } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import type { GetPoolRequest } from '../types/connectrpc.js'
import { GetPoolResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb.js'
import {
  Pool,
  ProtocolVersion as PoolsProtocolVersion,
  Hook,
} from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import { fetchSinglePoolFromSubgraph } from '../graphql/services/getPoolService.subgraph.js'
import { normalizePoolsProtocolVersion } from './poolsProtocolVersion.js'
import { resolveV3TickSpacingFromFee } from './v3TickSpacing.js'
import { resolveV4TickSpacingFromPoolId } from './v4PoolKeyUtils.js'

function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    if (isNaN(value) || !isFinite(value)) {
      return '0'
    }
    return value.toString()
  }
  if (typeof value === 'string') {
    const numValue = parseFloat(value)
    if (isNaN(numValue) || !isFinite(numValue)) {
      return '0'
    }
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

function convertFeeTierToFeeBips(feeTier: string | number | null | undefined): number {
  if (feeTier === null || feeTier === undefined) {
    return 0
  }
  const feeTierValue = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(feeTierValue) || !isFinite(feeTierValue)) {
    return 0
  }
  const bips =
    feeTierValue < 1 ? Math.round(feeTierValue * 10000) : Math.round(feeTierValue)
  if (bips < 0 || bips > 0xffffffff) {
    return 0
  }
  return bips
}

function localVersionToProto(v: LocalPoolDataSource['protocolVersion']): PoolsProtocolVersion {
  if (v === 'V3') {return PoolsProtocolVersion.V3}
  if (v === 'V4') {return PoolsProtocolVersion.V4}
  return PoolsProtocolVersion.V2
}

function parseTick(value: unknown): number {
  if (value === null || value === undefined) {
    return 0
  }
  const n = typeof value === 'number' ? value : parseInt(String(value), 10)
  if (isNaN(n) || !isFinite(n)) {
    return 0
  }
  const clamped = Math.max(-0x80000000, Math.min(0x7fffffff, n))
  return clamped | 0
}

function validateRequest(
  request: Partial<GetPoolRequest>,
  config: GetPoolConfig
): { chainId: number; poolId: string; protocolVersion: PoolsProtocolVersion } {
  const chainId = request.chainId
  const poolId = request.poolId?.trim() ?? ''
  const protocolVersion =
    normalizePoolsProtocolVersion(request.protocolVersion) ?? PoolsProtocolVersion.UNSPECIFIED

  if (chainId === undefined || chainId === null) {
    throw new Error('GetPool: chainId is required')
  }
  if (config.filterTestnets && isTestnetChainId(chainId)) {
    throw new Error(`GetPool: Testnet chainId ${chainId} is not allowed when filterTestnets is enabled`)
  }
  if (!poolId) {
    throw new Error('GetPool: poolId is required')
  }
  if (protocolVersion === PoolsProtocolVersion.V2) {
    throw new Error('GetPool: V2 pairs use GetPair (Pair), not GetPool (Pool)')
  }

  return { chainId, poolId, protocolVersion }
}

function validatePool(pool: Pool | null, config: GetPoolConfig): boolean {
  if (!pool) {return false}
  if (!config.enableValidation) {return true}
  const p = pool as unknown as Record<string, unknown>
  const pid = typeof p.poolId === 'string' ? p.poolId : ''
  const t0 = typeof p.token0 === 'string' ? p.token0 : ''
  const t1 = typeof p.token1 === 'string' ? p.token1 : ''
  if (!pid || !t0 || !t1) {
    return false
  }
  return true
}

function convertLocalPoolToPool(
  local: LocalPoolDataSource,
  chainId: number,
  requestedPv: PoolsProtocolVersion
): Pool | null {
  if (local.protocolVersion !== 'V3' && local.protocolVersion !== 'V4') {
    return null
  }
  if (requestedPv !== PoolsProtocolVersion.UNSPECIFIED) {
    const want =
      requestedPv === PoolsProtocolVersion.V3
        ? 'V3'
        : requestedPv === PoolsProtocolVersion.V4
          ? 'V4'
          : null
    if (want && local.protocolVersion !== want) {
      return null
    }
  }

  if (!local.token0?.address || !local.token1?.address) {
    return null
  }

  const protoPv = localVersionToProto(local.protocolVersion)
  const isV4 = local.protocolVersion === 'V4'
  const canonicalPoolId = isV4
    ? (local.poolId ?? local.id).toLowerCase()
    : (local.address ?? local.id).toLowerCase()

  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = canonicalPoolId
  anyPool.token0 = local.token0.address.toLowerCase()
  anyPool.token1 = local.token1.address.toLowerCase()
  anyPool.tick = parseTick(local.tick)
  anyPool.liquidity = extractNumericValue(local.liquidity)
  anyPool.sqrtPriceX96 = extractNumericValue(local.sqrtPrice)
  anyPool.fee = convertFeeTierToFeeBips(local.feeTier)
  anyPool.protocolVersion = protoPv
  anyPool.chainId = chainId
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = extractNumericValue(local.totalValueLockedUSD || local.totalLiquidity)
  const aprNum =
    local.apr !== undefined && local.apr !== null && local.apr !== ''
      ? parseFloat(String(local.apr))
      : 0
  const apr = isNaN(aprNum) || !isFinite(aprNum) ? 0 : aprNum
  const boostedRaw =
    local.rewardsCampaign?.boostedApr !== undefined && local.rewardsCampaign?.boostedApr !== null
      ? Number(local.rewardsCampaign.boostedApr)
      : 0
  const boostedApr = isNaN(boostedRaw) || !isFinite(boostedRaw) ? 0 : boostedRaw
  anyPool.apr = apr
  anyPool.boostedApr = boostedApr
  anyPool.totalApr = boostedApr > 0 ? apr + boostedApr : apr

  if (isV4) {
    const hooksAddr =
      local.hook?.address?.trim().toLowerCase() || '0x0000000000000000000000000000000000000000'
    anyPool.hooks = new Hook({ address: hooksAddr })
    anyPool.tickSpacing = resolveV4TickSpacingFromPoolId({
      currency0: String(anyPool.token0),
      currency1: String(anyPool.token1),
      fee: Number(anyPool.fee) || 0,
      hooks: hooksAddr,
      poolId: canonicalPoolId,
    })
  } else {
    anyPool.tickSpacing = resolveV3TickSpacingFromFee(Number(anyPool.fee) || 0)
  }

  return pool
}

/**
 * 从本地数据源解析单池（与 listPools 第一步同源：localDataService → unifiedDataSource / localPools）
 */
function fetchPoolFromLocalData(
  chainId: number,
  poolId: string,
  protocolVersion: PoolsProtocolVersion,
  config: GetPoolConfig
): Pool | null {
  const chain: Chain | null = getChainFromChainId(chainId)
  if (!chain) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPool: Unsupported chainId for local data', { chainId, poolId })
    }
    return null
  }

  const local = getLocalPool(chainId, poolId.toLowerCase())
  if (!local) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPool: Pool not found in local data', { chainId, chain, poolId })
    }
    return null
  }

  const converted = convertLocalPoolToPool(local, chainId, protocolVersion)
  if (!converted || !validatePool(converted, config)) {
    if (config.enableDetailedLogging) {
      getLogger().debug('GetPool: Local pool present but conversion or validation failed', {
        chainId,
        chain,
        poolId: local.address ?? local.poolId ?? local.id,
        protocolVersion: local.protocolVersion,
      })
    }
    return null
  }

  if (config.enableDetailedLogging) {
    getLogger().debug('GetPool: Resolved pool from local data', {
      chainId,
      chain,
      poolId: local.address ?? local.poolId ?? local.id,
      protocolVersion: local.protocolVersion,
    })
  }

  return converted
}

export async function getPool(
  request: Partial<GetPoolRequest>,
  config: GetPoolConfig = loadGetPoolConfig()
): Promise<GetPoolResponse> {
  const { chainId, poolId, protocolVersion } = validateRequest(request, config)

  const cacheKey = CacheKeys.getPool({
    chainId,
    poolId,
    protocolVersion: protocolVersion as number,
  })

  if (config.enableCache) {
    const cached = getCached<GetPoolResponse>(cacheKey)
    if (cached) {
      if (config.enableDetailedLogging) {
        getLogger().debug('GetPool: Cache HIT', { cacheKey, chainId, poolId })
      }
      return cached
    }
  }

  if (config.enableDetailedLogging) {
    getLogger().debug('GetPool: Cache MISS, fetching from local data', {
      cacheKey,
      chainId,
      poolId,
      protocolVersion,
    })
  }

  let pool: Pool | null = fetchPoolFromLocalData(chainId, poolId, protocolVersion, config)

  if (!pool && config.useSubgraph) {
    try {
      pool = await Promise.race([
        fetchSinglePoolFromSubgraph(chainId, poolId, protocolVersion, config),
        new Promise<Pool | null>((_, reject) =>
          setTimeout(
            () => reject(new Error('Subgraph query timeout')),
            config.subgraphTimeout
          )
        ),
      ])
      if (pool && !validatePool(pool, config)) {
        pool = null
      }
      if (pool && config.enableDetailedLogging) {
        getLogger().debug('GetPool: Resolved pool from subgraph fallback', {
          chainId,
          poolId,
          protocolVersion,
        })
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        getLogger().debug('GetPool: Subgraph fallback failed', {
          chainId,
          poolId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
      pool = null
    }
  }

  const response = new GetPoolResponse()
  if (pool) {
    response.pool = pool
  }

  if (config.enableCache && pool) {
    setCached(cacheKey, response, getGetPoolTTLMs())
  }

  return response
}

export function cleanupGetPoolCache(): void {
  clearExpiredEntries()
}

let cleanupManagerInitialized = false
export async function initializeGetPoolCleanup(): Promise<void> {
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager, getRecommendedCleanupInterval } = await import(
      '../graphql/utils/CacheCleanupManager.js'
    )
    cacheCleanupManager.registerStrategy('getPool', {
      interval: getRecommendedCleanupInterval('TOKEN_PRICE', {
        frontendPollingInterval: 60 * 1000,
      }),
      cleanupFn: cleanupGetPoolCache,
      description: 'Get Pool 缓存清理',
    })
    cleanupManagerInitialized = true
  }
}

// Jest/Vitest 下勿注册延迟清理：避免 open handle、且 dynamic import 在非 vm-modules 模式下会抛错
if (shouldScheduleModuleCleanup()) {
  setTimeout(async () => {
    await initializeGetPoolCleanup()
  }, 2000)
}
