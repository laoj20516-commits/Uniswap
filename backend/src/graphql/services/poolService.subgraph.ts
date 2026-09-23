/**
 * Pool Service - External Subgraph
 *
 * 统一走外部 Subgraph 获取池子数据，供需要链上/子图数据的场景使用。
 * 报价在 QUOTE_USE_SUBGRAPH_FIRST=true 且非 USE_LOCAL_ONLY 时会先调本模块；否则仅用本地池（见 quoteService.getPoolsForQuote）。
 *
 * V3 池走 V3 子图（UNISWAP_V3_SUBGRAPH_URL / 按链），V2 池走 V2 子图（UNISWAP_V2_SUBGRAPH_URL / 按链），
 * 这样本地部署的 packages/uniswap-v2-subgraph 可通过 UNISWAP_V2_SUBGRAPH_URL 专门为报价提供 V2 pairs。
 */

import { getChainFromChainId } from '../../constants/chainAddresses.js'
import { getQuoteSubgraphQueryTimeoutMs } from '../../services/config/quoteSubgraphConfig.js'
import type {
  PoolInfo,
  V2PairFromSubgraph,
  V3PoolFromSubgraph,
} from '../../services/quoteService.types.js'
import type { Chain } from '../../types/chain.js'
import { ProtocolVersion } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import apolloClient, { createChainApolloClient } from '../client.js'
import { GET_POOLS_FOR_PAIR_QUERY, GET_V2_PAIRS_FOR_PAIR_QUERY } from '../queries/poolQueries.js'
import { buildQuotePoolInfo, buildQuoteV2PairOutput } from './quotePoolOutputBuilders.js'

/** Coalesce concurrent quote subgraph fetches for the same pair (parallel /quote + indicative_quote). */
const quoteSubgraphInflight = new Map<
  string,
  Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }>
>()

/** Brief result cache so legacy BFS does not re-hit subgraph for the same pair immediately after getPoolsForQuote. */
const quoteSubgraphResultCache = new Map<
  string,
  { loadedAt: number; result: { v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] } }
>()
const QUOTE_SUBGRAPH_RESULT_CACHE_MS = 3000

function quoteSubgraphPairKey(chainId: number, tokenIn: string, tokenOut: string): string {
  const a = tokenIn.toLowerCase()
  const b = tokenOut.toLowerCase()
  const [t0, t1] = a < b ? [a, b] : [b, a]
  return `${chainId}:${t0}:${t1}`
}

function isNetworkError(error: unknown): boolean {
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    errorMessage.includes('fetch failed') ||
    errorMessage.includes('ECONNREFUSED') ||
    errorMessage.includes('timeout') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('Failed to fetch') ||
    errorMessage.includes('AbortError') ||
    errorMessage.includes('aborted')
  )
}

type FetchSubgraphPoolsOptions = {
  queryTimeoutMs?: number
  /** When set, logs include this label (e.g. quote vs listPools). */
  logContext?: string
}

async function fetchV3PoolsFromSubgraph(
  chain: Chain | null,
  chainId: number,
  lowerTokenIn: string,
  lowerTokenOut: string,
  options?: FetchSubgraphPoolsOptions,
): Promise<PoolInfo[]> {
  const queryTimeout = options?.queryTimeoutMs
  const v3Client =
    chain != null
      ? createChainApolloClient(
          chain,
          ProtocolVersion.V3,
          queryTimeout != null ? { queryTimeout } : undefined,
        )
      : apolloClient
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
    return (v3Result.data?.pools || []).map((pool: V3PoolFromSubgraph) =>
      buildQuotePoolInfo({
        id: pool.id,
        chainId,
        token0: pool.token0,
        token1: pool.token1,
        feeTier: pool.feeTier,
        liquidity: pool.liquidity,
        sqrtPrice: pool.sqrtPrice,
        tick: pool.tick,
        token0Price: pool.token0Price,
        token1Price: pool.token1Price,
        totalValueLockedUSD: pool.totalValueLockedUSD,
      }),
    )
  } catch (v3Error) {
    const label = options?.logContext ?? 'fetchPoolsFromSubgraph'
    if (isNetworkError(v3Error)) {
      getLogger().debug('poolService.subgraph', label, 'V3 subgraph network error', {
        error: v3Error instanceof Error ? v3Error.message : String(v3Error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        queryTimeoutMs: queryTimeout,
      })
    } else {
      getLogger().debug('poolService.subgraph', label, 'V3 subgraph query error', {
        error: v3Error instanceof Error ? v3Error.message : String(v3Error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        queryTimeoutMs: queryTimeout,
      })
    }
    return []
  }
}

async function fetchV2PoolsFromSubgraph(
  chain: Chain | null,
  chainId: number,
  lowerTokenIn: string,
  lowerTokenOut: string,
  options?: FetchSubgraphPoolsOptions,
): Promise<V2PairFromSubgraph[]> {
  if (chain == null) {
    return []
  }
  const queryTimeout = options?.queryTimeoutMs
  const v2Client = createChainApolloClient(
    chain,
    ProtocolVersion.V2,
    queryTimeout != null ? { queryTimeout } : undefined,
  )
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
    return (v2Result.data?.pairs || []).map((pair: V2PairFromSubgraph) =>
      buildQuoteV2PairOutput({
        id: pair.id,
        chainId,
        token0: pair.token0,
        token1: pair.token1,
        reserve0: pair.reserve0,
        reserve1: pair.reserve1,
        reserveUSD: pair.reserveUSD,
        totalSupply: pair.totalSupply,
      }),
    )
  } catch (v2Error) {
    const label = options?.logContext ?? 'fetchPoolsFromSubgraph'
    if (isNetworkError(v2Error)) {
      getLogger().debug('poolService.subgraph', label, 'V2 subgraph network error', {
        error: v2Error instanceof Error ? v2Error.message : String(v2Error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        queryTimeoutMs: queryTimeout,
      })
    } else {
      getLogger().debug('poolService.subgraph', label, 'V2 subgraph query error', {
        error: v2Error instanceof Error ? v2Error.message : String(v2Error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        queryTimeoutMs: queryTimeout,
      })
    }
    return []
  }
}

async function fetchPoolsFromSubgraphInternal(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
  options?: FetchSubgraphPoolsOptions,
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()
  const chain = getChainFromChainId(chainId)
  const logContext = options?.logContext ?? 'fetchPoolsFromSubgraph'

  try {
    const [v3Pools, v2Pools] = await Promise.all([
      fetchV3PoolsFromSubgraph(chain, chainId, lowerTokenIn, lowerTokenOut, options),
      fetchV2PoolsFromSubgraph(chain, chainId, lowerTokenIn, lowerTokenOut, options),
    ])

    getLogger().debug('poolService.subgraph', logContext, 'Fetched pools from subgraph', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      v3PoolsCount: v3Pools.length,
      v2PoolsCount: v2Pools.length,
      queryTimeoutMs: options?.queryTimeoutMs,
    })

    return { v3Pools, v2Pools }
  } catch (error) {
    if (isNetworkError(error)) {
      getLogger().error('poolService.subgraph', logContext, 'Subgraph network error', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
      })
    } else {
      getLogger().error('poolService.subgraph', logContext, 'Subgraph error', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
      })
    }
    return { v3Pools: [], v2Pools: [] }
  }
}

/**
 * 从外部 Subgraph 获取指定代币对的池子数据（仅走网络，不读本地）。
 */
export async function fetchPoolsFromSubgraph(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  return fetchPoolsFromSubgraphInternal(chainId, tokenIn, tokenOut)
}

/**
 * Quote path: parallel V2/V3 with shorter timeout (QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS, default 2.5s).
 */
export async function fetchPoolsFromSubgraphForQuote(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  const key = quoteSubgraphPairKey(chainId, tokenIn, tokenOut)
  const cached = quoteSubgraphResultCache.get(key)
  if (cached != null && Date.now() - cached.loadedAt < QUOTE_SUBGRAPH_RESULT_CACHE_MS) {
    return cached.result
  }

  const inflight = quoteSubgraphInflight.get(key)
  if (inflight != null) {
    return inflight
  }

  const promise = fetchPoolsFromSubgraphInternal(chainId, tokenIn, tokenOut, {
    queryTimeoutMs: getQuoteSubgraphQueryTimeoutMs(),
    logContext: 'fetchPoolsFromSubgraphForQuote',
  })
    .then((result) => {
      quoteSubgraphResultCache.set(key, { loadedAt: Date.now(), result })
      return result
    })
    .finally(() => {
      quoteSubgraphInflight.delete(key)
    })

  quoteSubgraphInflight.set(key, promise)
  return promise
}

/** Test-only: reset quote subgraph inflight/result caches. */
export function clearQuoteSubgraphFetchCachesForTests(): void {
  quoteSubgraphInflight.clear()
  quoteSubgraphResultCache.clear()
}
