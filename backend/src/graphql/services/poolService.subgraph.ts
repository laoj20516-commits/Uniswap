/**
 * Pool Service - External Subgraph
 *
 * 统一走外部 Subgraph 获取池子数据，供需要链上/子图数据的场景使用。
 * 报价流程在 QUOTE_USE_SUBGRAPH_FIRST=true 时会先调本模块，再回退到本地数据。
 *
 * V3 池走 V3 子图（UNISWAP_V3_SUBGRAPH_URL / 按链），V2 池走 V2 子图（UNISWAP_V2_SUBGRAPH_URL / 按链），
 * 这样本地部署的 packages/uniswap-v2-subgraph 可通过 UNISWAP_V2_SUBGRAPH_URL 专门为报价提供 V2 pairs。
 */

import apolloClient from '../client.js'
import { createChainApolloClient } from '../client.js'
import { getChainFromChainId } from '../../constants/chainAddresses.js'
import { ProtocolVersion } from '../../types/graphql.js'
import { logger } from '../../utils/logger.js'
import { GET_POOLS_FOR_PAIR_QUERY, GET_V2_PAIRS_FOR_PAIR_QUERY } from '../queries/poolQueries.js'
import { safeToNumber } from '../../services/math-helpers/index.js'
import type {
  PoolInfo,
  V3PoolFromSubgraph,
  V2PairFromSubgraph,
} from '../../services/quoteService.types.js'

function isNetworkError(error: unknown): boolean {
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    errorMessage.includes('fetch failed') ||
    errorMessage.includes('ECONNREFUSED') ||
    errorMessage.includes('timeout') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('Failed to fetch')
  )
}

/**
 * 从外部 Subgraph 获取指定代币对的池子数据（仅走网络，不读本地）。
 *
 * @param chainId - Chain ID（用于日志）
 * @param tokenIn - Input token address (e.g. WETH)
 * @param tokenOut - Output token address
 * @returns { v3Pools, v2Pools }
 */
export async function fetchPoolsFromSubgraph(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()
  const chain = getChainFromChainId(chainId)
  const v3Client = chain != null ? createChainApolloClient(chain, ProtocolVersion.V3) : apolloClient
  const v2Client = chain != null ? createChainApolloClient(chain, ProtocolVersion.V2) : null

  let v3Pools: PoolInfo[] = []
  let v2Pools: V2PairFromSubgraph[] = []

  try {
    try {
      const v3Result = await v3Client.query<{ pools?: V3PoolFromSubgraph[] }>({
        query: GET_POOLS_FOR_PAIR_QUERY,
        variables: {
          token0: lowerTokenIn,
          token1: lowerTokenOut,
        },
        fetchPolicy: 'network-only',
        errorPolicy: 'all',
      })

      v3Pools = (v3Result.data?.pools || []).map((pool: V3PoolFromSubgraph) => ({
        id: pool.id,
        token0: {
          id: pool.token0.id,
          symbol: pool.token0.symbol,
          name: pool.token0.name,
          decimals: safeToNumber(pool.token0.decimals, 18),
          priceUSD: pool.token0.priceUSD,
        },
        token1: {
          id: pool.token1.id,
          symbol: pool.token1.symbol,
          name: pool.token1.name,
          decimals: safeToNumber(pool.token1.decimals, 18),
          priceUSD: pool.token1.priceUSD,
        },
        feeTier: (() => {
          if (!pool.feeTier) return '3000'
          const num = typeof pool.feeTier === 'number' ? pool.feeTier : parseFloat(String(pool.feeTier))
          if (isNaN(num) || !isFinite(num)) return '3000'
          if (num < 1) {
            const result = num * 10000
            return isNaN(result) || !isFinite(result) ? '3000' : String(Math.round(result))
          }
          return String(Math.round(num))
        })(),
        liquidity: pool.liquidity,
        sqrtPrice: pool.sqrtPrice,
        tick: pool.tick,
        token0Price: pool.token0Price,
        token1Price: pool.token1Price,
        totalValueLockedUSD: pool.totalValueLockedUSD,
      }))
    } catch (v3Error) {
      if (isNetworkError(v3Error)) {
        logger.debug('poolService.subgraph', 'fetchPoolsFromSubgraph', 'V3 subgraph network error', {
          error: v3Error instanceof Error ? v3Error.message : String(v3Error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
        })
      } else {
        logger.debug('poolService.subgraph', 'fetchPoolsFromSubgraph', 'V3 subgraph query error', {
          error: v3Error instanceof Error ? v3Error.message : String(v3Error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
        })
      }
    }

    if (v2Client != null) {
      try {
        const v2Result = await v2Client.query<{ pairs?: V2PairFromSubgraph[] }>({
          query: GET_V2_PAIRS_FOR_PAIR_QUERY,
          variables: {
            token0: lowerTokenIn,
            token1: lowerTokenOut,
          },
          fetchPolicy: 'network-only',
          errorPolicy: 'all',
        })
        v2Pools = v2Result.data?.pairs || []
      } catch (v2Error) {
      if (isNetworkError(v2Error)) {
        logger.debug('poolService.subgraph', 'fetchPoolsFromSubgraph', 'V2 subgraph network error', {
          error: v2Error instanceof Error ? v2Error.message : String(v2Error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
        })
      } else {
        logger.debug('poolService.subgraph', 'fetchPoolsFromSubgraph', 'V2 subgraph query error', {
          error: v2Error instanceof Error ? v2Error.message : String(v2Error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
        })
      }
      }
    }

    logger.debug('poolService.subgraph', 'fetchPoolsFromSubgraph', 'Fetched pools from subgraph', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      v3PoolsCount: v3Pools.length,
      v2PoolsCount: v2Pools.length,
    })

    return { v3Pools, v2Pools }
  } catch (error) {
    if (isNetworkError(error)) {
      logger.error('poolService.subgraph', 'fetchPoolsFromSubgraph', 'Subgraph network error', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
      })
    } else {
      logger.error('poolService.subgraph', 'fetchPoolsFromSubgraph', 'Subgraph error', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
      })
    }
    return { v3Pools: [], v2Pools: [] }
  }
}
