/**
 * Production closed-loop: when a quote token is absent from the local multihop graph,
 * fetch hub-edge pools (subgraph-first, same as routing-api candidate pools) and merge
 * them into graphPoolCache so LocalGraphRouteProvider can price multi-hop paths
 * (e.g. ETH → USDC → RLUSD) without waiting on AlphaRouter escalate.
 *
 * Also seeds pools from a successful SOR SwapRoute so the next local quote hits warm graph.
 */

import { CurrencyAmount, Token } from '@laotl5342/sdk-core'
import type { LocalGraphPool } from '@laotl5342/router-sdk'
import { Pair } from '@laotl5342/v2-sdk'
import { FeeAmount, Pool, TICK_SPACINGS, TickMath, nearestUsableTick } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import type { SwapRoute } from '@uniswap/smart-order-router'
import { Protocol } from '@laotl5342/router-sdk'
import { getLogger } from '../utils/logger.js'
import { shouldUseSubgraphFirstForQuote } from './config/quoteDataSourceConfig.js'
import type { PoolInfo, V2PairFromSubgraph, V4PoolInfo } from './quoteService.types.js'
import {
  graphIncludesToken,
  mergePoolsIntoLocalGraphCache,
  mergeLocalPoolDataSourcesIntoGraph,
  loadGraphPoolsForChain,
  getMultihopHubTokenAddresses,
} from './quoteService.multihop.js'
import { getLocalPoolsForTokenPair } from '../graphql/services/localDataServicePools.js'
import { isV3PoolLike, isV4PoolLike } from './quoteAlphaRouter/sorSwapRouteToUraRoute.js'

function toBigIntSafeString(value: string): string {
  const trimmed = value.trim()
  if (!trimmed || trimmed === '0') {
    return '0'
  }
  if (/^\d+$/.test(trimmed)) {
    return trimmed
  }
  try {
    return BigInt(trimmed.split('.')[0] ?? '0').toString()
  } catch {
    return '0'
  }
}

function normalizeV3FeeAmount(feeTier: unknown): FeeAmount {
  const fee = Math.round(Number.parseFloat(String(feeTier ?? '3000')) || 3000)
  switch (fee) {
    case FeeAmount.LOWEST:
    case FeeAmount.LOW:
    case FeeAmount.MEDIUM:
    case FeeAmount.HIGH:
      return fee
    default:
      return fee < FeeAmount.LOW ? FeeAmount.LOW : FeeAmount.MEDIUM
  }
}

function createSyntheticFullRangeTicks(fee: FeeAmount, liquidity: string) {
  const tickSpacing = TICK_SPACINGS[fee]
  const activeLiquidity = liquidity !== '0' ? liquidity : '1'
  return [
    {
      index: nearestUsableTick(TickMath.MIN_TICK, tickSpacing),
      liquidityGross: activeLiquidity,
      liquidityNet: activeLiquidity,
    },
    {
      index: nearestUsableTick(TickMath.MAX_TICK, tickSpacing),
      liquidityGross: activeLiquidity,
      liquidityNet: `-${activeLiquidity}`,
    },
  ]
}

function createSyntheticV4FullRangeTicks(tickSpacing: number, liquidity: string) {
  const spacing = Math.max(1, Math.floor(tickSpacing) || 1)
  const activeLiquidity = liquidity !== '0' ? liquidity : '1'
  return [
    {
      index: nearestUsableTick(TickMath.MIN_TICK, spacing),
      liquidityGross: activeLiquidity,
      liquidityNet: activeLiquidity,
    },
    {
      index: nearestUsableTick(TickMath.MAX_TICK, spacing),
      liquidityGross: activeLiquidity,
      liquidityNet: `-${activeLiquidity}`,
    },
  ]
}

function tokenInfoToToken(
  chainId: number,
  info: { id: string; symbol: string; name: string; decimals: number },
): Token | null {
  const address = (info.id ?? '').trim().toLowerCase()
  if (!address || address.length < 42) {
    return null
  }
  const decimals =
    typeof info.decimals === 'number'
      ? info.decimals
      : Number.parseInt(String(info.decimals), 10) || 18
  try {
    return new Token(chainId, address, decimals, info.symbol || 'UNKNOWN', info.name || info.symbol || 'Unknown')
  } catch {
    return null
  }
}

/** Convert subgraph / quote PoolInfo into a v3-sdk Pool for LocalGraphRouteProvider. */
export function poolInfoToLocalGraphPool(chainId: number, info: PoolInfo): LocalGraphPool | null {
  try {
    const token0 = tokenInfoToToken(chainId, info.token0)
    const token1 = tokenInfoToToken(chainId, info.token1)
    if (!token0 || !token1 || token0.equals(token1)) {
      return null
    }
    const fee = normalizeV3FeeAmount(info.feeTier)
    const liquidity = toBigIntSafeString(String(info.liquidity ?? '0'))
    const sqrtPriceX96 = toBigIntSafeString(String(info.sqrtPrice ?? '0'))
    if (liquidity === '0' || sqrtPriceX96 === '0') {
      return null
    }
    const tick = Number.parseInt(String(info.tick ?? '0'), 10)
    if (!Number.isFinite(tick)) {
      return null
    }
    return new Pool(token0, token1, fee, sqrtPriceX96, liquidity, tick, createSyntheticFullRangeTicks(fee, liquidity))
  } catch {
    return null
  }
}

export function v2PairToLocalGraphPool(chainId: number, pair: V2PairFromSubgraph): LocalGraphPool | null {
  try {
    const token0 = tokenInfoToToken(chainId, {
      id: pair.token0.id,
      symbol: pair.token0.symbol,
      name: pair.token0.name,
      decimals: Number.parseInt(String(pair.token0.decimals), 10) || 18,
    })
    const token1 = tokenInfoToToken(chainId, {
      id: pair.token1.id,
      symbol: pair.token1.symbol,
      name: pair.token1.name,
      decimals: Number.parseInt(String(pair.token1.decimals), 10) || 18,
    })
    if (!token0 || !token1 || token0.equals(token1)) {
      return null
    }
    const reserve0 = toBigIntSafeString(String(pair.reserve0 ?? '0'))
    const reserve1 = toBigIntSafeString(String(pair.reserve1 ?? '0'))
    if (reserve0 === '0' || reserve1 === '0') {
      return null
    }
    return new Pair(
      CurrencyAmount.fromRawAmount(token0, reserve0),
      CurrencyAmount.fromRawAmount(token1, reserve1),
    )
  } catch {
    return null
  }
}

export function v4PoolInfoToLocalGraphPool(chainId: number, info: V4PoolInfo): LocalGraphPool | null {
  try {
    const token0 = tokenInfoToToken(chainId, info.token0)
    const token1 = tokenInfoToToken(chainId, info.token1)
    if (!token0 || !token1 || token0.equals(token1)) {
      return null
    }
    const sqrtPriceX96 = toBigIntSafeString(String(info.sqrtPriceX96 ?? '0'))
    const liquidity = toBigIntSafeString(String(info.liquidity ?? '0'))
    if (sqrtPriceX96 === '0' || liquidity === '0') {
      return null
    }
    const tickCurrent = Number.parseInt(String(info.tickCurrent ?? '0'), 10)
    if (!Number.isFinite(tickCurrent)) {
      return null
    }
    const hooks = (info.hooks || '0x0000000000000000000000000000000000000000').toLowerCase()
    return new V4Pool(
      token0,
      token1,
      info.fee,
      info.tickSpacing,
      hooks,
      sqrtPriceX96,
      liquidity,
      tickCurrent,
      createSyntheticV4FullRangeTicks(info.tickSpacing, liquidity),
    )
  } catch {
    return null
  }
}

/**
 * Fetch missing-token × hub pools from subgraph (+ V4 when available) and merge into graphPoolCache.
 * Production: same hub set as multihop (WETH / USDC / USDT / DAI / …).
 */
export async function ensureTokensCoveredInLocalGraph(
  chainId: number,
  tokenAddresses: string[],
): Promise<{ mergedCount: number; allCovered: boolean; missingAfter: string[] }> {
  const pools = await loadGraphPoolsForChain(chainId)
  const missing = tokenAddresses
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0)
    .filter((t) => !graphIncludesToken(chainId, pools, t))

  if (missing.length === 0) {
    return { mergedCount: 0, allCovered: true, missingAfter: [] }
  }

  if (!shouldUseSubgraphFirstForQuote()) {
    return { mergedCount: 0, allCovered: false, missingAfter: missing }
  }

  const hubs = await getMultihopHubTokenAddresses(chainId)

  const { fetchPoolsFromSubgraphForQuote } = await import('../graphql/services/poolService.subgraph.js')

  const edgeResults = await Promise.all(
    missing.flatMap((token) =>
      hubs
        .filter((hub) => hub.toLowerCase() !== token)
        .map(async (hub) => {
          const graphPools: LocalGraphPool[] = []
          const localRows: Parameters<typeof mergeLocalPoolDataSourcesIntoGraph>[1] = []
          try {
            const subgraph = await fetchPoolsFromSubgraphForQuote(chainId, token, hub)
            for (const p of subgraph.v3Pools) {
              const g = poolInfoToLocalGraphPool(chainId, p)
              if (g) {
                graphPools.push(g)
              }
            }
            for (const p of subgraph.v2Pools) {
              const g = v2PairToLocalGraphPool(chainId, p)
              if (g) {
                graphPools.push(g)
              }
            }
          } catch (err) {
            getLogger().debug('quoteService.multihop.graphEnrichment', 'ensureTokensCoveredInLocalGraph', 'hub pair subgraph failed', {
              chainId,
              token,
              hub,
              error: err instanceof Error ? err.message : String(err),
            })
          }

          try {
            const rows = getLocalPoolsForTokenPair(chainId, token, hub)
            if (rows.length > 0) {
              localRows.push(...rows)
            }
          } catch {
            /* local optional */
          }
          return { graphPools, localRows }
        }),
    ),
  )

  const toMerge = edgeResults.flatMap((r) => r.graphPools)
  const localRowsToMerge = edgeResults.flatMap((r) => r.localRows)

  const mergedFromLocal = mergeLocalPoolDataSourcesIntoGraph(chainId, localRowsToMerge)
  const mergedFromSubgraph = mergePoolsIntoLocalGraphCache(chainId, toMerge)
  const mergedCount = mergedFromLocal + mergedFromSubgraph
  const afterPools = await loadGraphPoolsForChain(chainId)
  const missingAfter = missing.filter((t) => !graphIncludesToken(chainId, afterPools, t))

  getLogger().info('quoteService.multihop.graphEnrichment', 'ensureTokensCoveredInLocalGraph', 'hub-edge enrichment', {
    chainId,
    missingBefore: missing,
    mergedCount,
    mergedFromLocal,
    mergedFromSubgraph,
    missingAfter,
    hubCount: hubs.length,
  })

  return {
    mergedCount,
    allCovered: missingAfter.length === 0,
    missingAfter,
  }
}

/** Extract SDK pools from a successful AlphaRouter SwapRoute and merge into local graph. */
export function seedLocalGraphFromSorSwapRoute(chainId: number, swapRoute: SwapRoute): number {
  const toMerge: LocalGraphPool[] = []
  for (const sub of swapRoute.route ?? []) {
    const protocol = sub.protocol
    const pools =
      protocol === Protocol.V2
        ? (sub.route as { pairs?: LocalGraphPool[] }).pairs ?? []
        : (sub.route as { pools?: LocalGraphPool[] }).pools ?? []

    for (const pool of pools) {
      if (pool instanceof Pair || pool instanceof Pool || pool instanceof V4Pool) {
        toMerge.push(pool as LocalGraphPool)
        continue
      }
      if (isV3PoolLike(pool) || isV4PoolLike(pool)) {
        toMerge.push(pool as LocalGraphPool)
      }
    }
  }

  const mergedCount = mergePoolsIntoLocalGraphCache(chainId, toMerge)
  if (mergedCount > 0) {
    getLogger().info('quoteService.multihop.graphEnrichment', 'seedLocalGraphFromSorSwapRoute', 'seeded from SOR', {
      chainId,
      mergedCount,
      subRouteCount: swapRoute.route?.length ?? 0,
    })
  }
  return mergedCount
}
