/**
 * List Pools Service - External Subgraph
 *
 * 统一从外部 Subgraph 获取池子列表数据，供 listPoolsService 在本地数据为空时作为回退使用。
 * 主流程使用本地数据（getLocalPoolsByChainId / getLocalPoolsForTokenPair），不依赖本文件。
 *
 * Returns Create-compatible `Pool` protobuf entries (sqrtPrice / liquidity / tick when present).
 */

import { Hook, Pool, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../../constants/chainAddresses.js'
import {
  GET_POOLS_FOR_TOKEN_PAIR_QUERY,
  GET_TOP_POOLS_QUERY,
  GET_V2_PAIRS_FOR_PAIR_QUERY,
  GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
} from '../../graphql/queries/poolQueries.js'
import type { ListPoolsConfig } from '../../services/config/listPoolsConfig.js'
import { getTickAtSqrtRatioX96Safe } from '../../services/quoteService.calculations.js'
import { resolveV3TickSpacingFromFee } from '../../services/v3TickSpacing.js'
import { resolveV4TickSpacingFromPoolId } from '../../services/v4PoolKeyUtils.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import type { ChainApolloClientOptions } from '../chainApolloClientOptionsFromContext.js'
import { createChainApolloClient } from '../client.js'
import { retryWithBackoff } from '../utils/retry.js'
import { AddressValidator } from '../utils/validation.js'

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
  const bips = feeTierValue < 1 ? Math.round(feeTierValue * 10000) : Math.round(feeTierValue)
  if (bips < 0 || bips > 0xffffffff) {
    return 0
  }
  return bips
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

const ADDR_40 = /^0x[a-fA-F0-9]{40}$/
const V4_POOL_ID = /^0x[a-fA-F0-9]{64}$/

function isValidV3PoolId(id: string, config: ListPoolsConfig): boolean {
  if (!config.enableValidation) {
    return true
  }
  return ADDR_40.test(id)
}

function isValidV4PoolId(id: string, config: ListPoolsConfig): boolean {
  if (!config.enableValidation) {
    return true
  }
  // V4 poolId is bytes32 (0x + 64 hex); also accept shorter historical hex ids.
  if (!id.startsWith('0x')) {
    return false
  }
  const hex = id.slice(2)
  return hex.length >= 40 && hex.length <= 64 && /^[a-fA-F0-9]+$/.test(hex)
}

/** Subgraph V2 pairs list data structure */
interface SubgraphV2PairsListData {
  pairs: Array<{
    id: string
    token0: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    token1: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    reserve0?: string | null
    reserve1?: string | null
    reserveUSD?: string | null
    totalSupply?: string | null
  }>
}

/** Subgraph V3 pools list data structure */
interface SubgraphV3PoolsListData {
  pools: Array<{
    id: string
    feeTier?: string | number | null
    liquidity?: string | null
    sqrtPrice?: string | null
    tick?: string | number | null
    token0: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    token1: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    txCount?: string | number | null
    totalValueLockedToken0?: string | null
    totalValueLockedToken1?: string | null
    totalValueLockedUSD?: string | null
    volumeUSD?: string | null
  }>
}

/** Subgraph V4 pools list data structure */
interface SubgraphV4PoolsListData {
  pools: Array<{
    id: string
    feeTier?: string | number | null
    hooks?: string | null
    tickSpacing?: string | number | null
    liquidity?: string | null
    sqrtPrice?: string | null
    tick?: string | number | null
    token0: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    token1: {
      id: string
      symbol?: string | null
      name?: string | null
      decimals?: string | number | null
    } | null
    txCount?: string | number | null
    totalValueLockedToken0?: string | null
    totalValueLockedToken1?: string | null
    totalValueLockedUSD?: string | null
    volumeUSD?: string | null
  }>
}

function poolMatchesFeeAndHooks(
  pool: Pool,
  fee: number | undefined,
  hooks: string | undefined,
): boolean {
  if (fee !== undefined && pool.fee !== fee) {
    return false
  }
  if (hooks !== undefined) {
    const poolHooks = (pool.hooks?.address ?? '').toLowerCase()
    const want = hooks.toLowerCase()
    if (!poolHooks) {
      return want === '' || want === '0x0000000000000000000000000000000000000000'
    }
    if (poolHooks !== want) {
      return false
    }
  }
  return true
}

function convertV2PairToPool(
  pair: SubgraphV2PairsListData['pairs'][0],
  chainId: number,
  config: ListPoolsConfig,
): Pool | null {
  if (!pair || !pair.token0 || !pair.token1) {
    return null
  }
  if (config.enableValidation) {
    if (!ADDR_40.test(pair.id) || !ADDR_40.test(pair.token0.id) || !ADDR_40.test(pair.token1.id)) {
      return null
    }
  }
  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = pair.id.toLowerCase()
  anyPool.chainId = chainId
  anyPool.protocolVersion = ProtocolVersion.V2
  anyPool.token0 = pair.token0.id.toLowerCase()
  anyPool.token1 = pair.token1.id.toLowerCase()
  anyPool.tick = 0
  anyPool.liquidity = '0'
  anyPool.sqrtPriceX96 = '0'
  anyPool.fee = 0
  anyPool.tickSpacing = 0
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = extractNumericValue(pair.reserveUSD)
  anyPool.apr = 0
  anyPool.boostedApr = 0
  anyPool.totalApr = 0
  return pool
}

function convertV3PoolToPool(
  poolData: SubgraphV3PoolsListData['pools'][0],
  chainId: number,
  config: ListPoolsConfig,
): Pool | null {
  if (!poolData || !poolData.token0 || !poolData.token1) {
    return null
  }
  const poolId = poolData.id.toLowerCase()
  if (!isValidV3PoolId(poolId, config)) {
    return null
  }
  if (config.enableValidation) {
    if (!ADDR_40.test(poolData.token0.id) || !ADDR_40.test(poolData.token1.id)) {
      return null
    }
  }
  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = poolId
  anyPool.chainId = chainId
  anyPool.protocolVersion = ProtocolVersion.V3
  anyPool.token0 = poolData.token0.id.toLowerCase()
  anyPool.token1 = poolData.token1.id.toLowerCase()
  const sqrt = extractNumericValue(poolData.sqrtPrice)
  anyPool.sqrtPriceX96 = sqrt
  anyPool.tick = getTickAtSqrtRatioX96Safe(sqrt) ?? parseTick(poolData.tick)
  anyPool.liquidity = extractNumericValue(poolData.liquidity)
  anyPool.fee = convertFeeTierToFeeBips(poolData.feeTier)
  anyPool.tickSpacing = resolveV3TickSpacingFromFee(Number(anyPool.fee) || 0)
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = extractNumericValue(poolData.totalValueLockedUSD)
  anyPool.apr = 0
  anyPool.boostedApr = 0
  anyPool.totalApr = 0
  return pool
}

function convertV4PoolToPool(
  poolData: SubgraphV4PoolsListData['pools'][0],
  chainId: number,
  config: ListPoolsConfig,
): Pool | null {
  if (!poolData || !poolData.token0 || !poolData.token1) {
    return null
  }
  const poolId = poolData.id.toLowerCase()
  if (!isValidV4PoolId(poolId, config)) {
    return null
  }
  if (config.enableValidation) {
    if (!ADDR_40.test(poolData.token0.id) || !ADDR_40.test(poolData.token1.id)) {
      return null
    }
  }
  const fee = convertFeeTierToFeeBips(poolData.feeTier)
  const hooksAddr =
    poolData.hooks?.trim().toLowerCase() || '0x0000000000000000000000000000000000000000'
  const token0 = poolData.token0.id.toLowerCase()
  const token1 = poolData.token1.id.toLowerCase()
  const tickSpacingRaw = parseTick(poolData.tickSpacing)
  const tickSpacing =
    tickSpacingRaw > 0
      ? tickSpacingRaw
      : resolveV4TickSpacingFromPoolId({
          currency0: token0,
          currency1: token1,
          fee,
          hooks: hooksAddr,
          poolId: V4_POOL_ID.test(poolId) ? poolId : null,
        })

  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = poolId
  anyPool.chainId = chainId
  anyPool.protocolVersion = ProtocolVersion.V4
  anyPool.token0 = token0
  anyPool.token1 = token1
  const sqrt = extractNumericValue(poolData.sqrtPrice)
  anyPool.sqrtPriceX96 = sqrt
  anyPool.tick = getTickAtSqrtRatioX96Safe(sqrt) ?? parseTick(poolData.tick)
  anyPool.liquidity = extractNumericValue(poolData.liquidity)
  anyPool.fee = fee
  anyPool.tickSpacing = tickSpacing
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = extractNumericValue(poolData.totalValueLockedUSD)
  anyPool.apr = 0
  anyPool.boostedApr = 0
  anyPool.totalApr = 0
  if (ADDR_40.test(hooksAddr)) {
    anyPool.hooks = new Hook({ address: hooksAddr })
  }
  return pool
}

/**
 * Fetch pools from external subgraph (V2, V3, V4).
 * Used as fallback when local data returns empty.
 */
export async function fetchPoolsFromSubgraph(
  token0: string | undefined,
  token1: string | undefined,
  chainIds: number[],
  protocolVersions: ProtocolVersion[],
  pageSize: number,
  pageToken: string,
  config: ListPoolsConfig,
  clientOptions?: ChainApolloClientOptions,
  fee?: number,
  hooks?: string,
): Promise<Pool[]> {
  const allPools: Pool[] = []
  let skip = 0
  if (pageToken) {
    const match = pageToken.match(/page_(\d+)_(\d+)/)
    if (match) {
      skip = parseInt(match[2], 10)
    }
  }

  const queryV2 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V2)
  const queryV3 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V3)
  const queryV4 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)

  for (const chainId of chainIds.length > 0 ? chainIds : [1]) {
    const chain = getChainFromChainId(chainId)
    if (!chain) {
      continue
    }
    if (config.filterTestnets && isTestnetChainId(chainId)) {
      continue
    }

    try {
      const validatedChain = AddressValidator.validateChain(chain, 'chain')

      if (queryV2) {
        try {
          const chainClient = createChainApolloClient(
            validatedChain,
            ProtocolVersionEnum.V2,
            clientOptions,
          )
          if (token0 && token1) {
            const result = await retryWithBackoff(
              () =>
                Promise.race([
                  chainClient.query<{ pairs: SubgraphV2PairsListData['pairs'] }>({
                    query: GET_V2_PAIRS_FOR_PAIR_QUERY,
                    variables: { token0: token0.toLowerCase(), token1: token1.toLowerCase() },
                    fetchPolicy: 'network-only',
                  }),
                  new Promise<never>((_, reject) =>
                    setTimeout(
                      () => reject(new Error('Subgraph query timeout')),
                      config.subgraphTimeout,
                    ),
                  ),
                ]),
              {
                maxAttempts: config.maxRetries,
                initialDelay: config.retryDelay,
                maxDelay: config.retryDelay * 4,
              },
            ).catch(() => null)
            if (result?.data?.pairs) {
              for (const pair of result.data.pairs) {
                const pool = convertV2PairToPool(pair, chainId, config)
                if (pool && poolMatchesFeeAndHooks(pool, fee, hooks)) {
                  allPools.push(pool)
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV3) {
        try {
          const chainClient = createChainApolloClient(
            validatedChain,
            ProtocolVersionEnum.V3,
            clientOptions,
          )
          if (token0 && token1) {
            const result = await retryWithBackoff(
              () =>
                Promise.race([
                  chainClient.query<SubgraphV3PoolsListData>({
                    query: GET_POOLS_FOR_TOKEN_PAIR_QUERY,
                    variables: { token0: token0.toLowerCase(), token1: token1.toLowerCase() },
                    fetchPolicy: 'network-only',
                  }),
                  new Promise<never>((_, reject) =>
                    setTimeout(
                      () => reject(new Error('Subgraph query timeout')),
                      config.subgraphTimeout,
                    ),
                  ),
                ]),
              {
                maxAttempts: config.maxRetries,
                initialDelay: config.retryDelay,
                maxDelay: config.retryDelay * 4,
              },
            ).catch(() => null)
            if (result?.data?.pools) {
              for (const p of result.data.pools) {
                const pool = convertV3PoolToPool(p, chainId, config)
                if (pool && poolMatchesFeeAndHooks(pool, fee, hooks)) {
                  allPools.push(pool)
                }
              }
            }
          } else {
            const result = await retryWithBackoff(
              () =>
                Promise.race([
                  chainClient.query<SubgraphV3PoolsListData>({
                    query: GET_TOP_POOLS_QUERY,
                    variables: { first: pageSize, skip },
                    fetchPolicy: 'network-only',
                  }),
                  new Promise<never>((_, reject) =>
                    setTimeout(
                      () => reject(new Error('Subgraph query timeout')),
                      config.subgraphTimeout,
                    ),
                  ),
                ]),
              {
                maxAttempts: config.maxRetries,
                initialDelay: config.retryDelay,
                maxDelay: config.retryDelay * 4,
              },
            ).catch(() => null)
            if (result?.data?.pools) {
              for (const p of result.data.pools) {
                const pool = convertV3PoolToPool(p, chainId, config)
                if (pool && poolMatchesFeeAndHooks(pool, fee, hooks)) {
                  allPools.push(pool)
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV4) {
        try {
          const chainClient = createChainApolloClient(
            validatedChain,
            ProtocolVersionEnum.V4,
            clientOptions,
          )
          if (token0 && token1) {
            const result = await retryWithBackoff(
              () =>
                Promise.race([
                  chainClient.query<SubgraphV4PoolsListData>({
                    query: GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
                    variables: { token0: token0.toLowerCase(), token1: token1.toLowerCase() },
                    fetchPolicy: 'network-only',
                  }),
                  new Promise<never>((_, reject) =>
                    setTimeout(
                      () => reject(new Error('Subgraph query timeout')),
                      config.subgraphTimeout,
                    ),
                  ),
                ]),
              {
                maxAttempts: config.maxRetries,
                initialDelay: config.retryDelay,
                maxDelay: config.retryDelay * 4,
              },
            ).catch(() => null)
            if (result?.data?.pools) {
              for (const p of result.data.pools) {
                const pool = convertV4PoolToPool(p, chainId, config)
                if (pool && poolMatchesFeeAndHooks(pool, fee, hooks)) {
                  allPools.push(pool)
                }
              }
            }
          }
        } catch {
          // ignore
        }
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        getLogger().debug('ListPools subgraph: Query error for chain', {
          chainId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  const paginatedPools = allPools.slice(skip, skip + pageSize)
  if (config.enableDetailedLogging) {
    getLogger().debug('ListPools subgraph: Fetched pools', {
      token0,
      token1,
      chainIds,
      totalPools: allPools.length,
      paginatedPools: paginatedPools.length,
    })
  }
  return paginatedPools
}
