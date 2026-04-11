/**
 * List Pools Service - External Subgraph
 *
 * 统一从外部 Subgraph 获取池子列表数据，供 listPoolsService 在本地数据为空时作为回退使用。
 * 主流程使用本地数据（getLocalPoolsByChainId / getLocalPoolsForTokenPair），不依赖本文件。
 *
 * Fetches pool list data from external Subgraph (Apollo/GraphQL).
 * ListPools flow uses local data first; this module is for fallback when external data is needed.
 */

import { getLogger } from '../../utils/logger.js'
import { createChainApolloClient } from '../client.js'
import type { ChainApolloClientOptions } from '../chainApolloClientOptionsFromContext.js'
import { getChainFromChainId, isTestnetChainId } from '../../constants/chainAddresses.js'
import { AddressValidator } from '../utils/validation.js'
import {
  GET_V2_PAIRS_FOR_PAIR_QUERY,
  GET_POOLS_FOR_TOKEN_PAIR_QUERY,
  GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
  GET_TOP_POOLS_QUERY,
} from '../../graphql/queries/poolQueries.js'
import { retryWithBackoff } from '../utils/retry.js'
import { Pair, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../../types/graphql.js'
import type { ListPoolsConfig } from '../../services/config/listPoolsConfig.js'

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

function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '0'
  if (typeof value === 'number') {
    if (isNaN(value) || !isFinite(value)) return '0'
    return value.toString()
  }
  if (typeof value === 'string') {
    const numValue = parseFloat(value)
    if (isNaN(numValue) || !isFinite(numValue)) return '0'
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

function convertFeeTierToIntegerString(feeTier: string | number | null | undefined): string | undefined {
  if (feeTier === null || feeTier === undefined) return undefined
  const feeTierValue = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(feeTierValue) || !isFinite(feeTierValue)) return undefined
  if (feeTierValue < 1) {
    const result = feeTierValue * 10000
    return isNaN(result) || !isFinite(result) ? undefined : String(Math.round(result))
  }
  return String(Math.round(feeTierValue))
}

/** Subgraph V2 pairs list data structure */
interface SubgraphV2PairsListData {
  pairs: Array<{
    id: string
    token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
    token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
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
    token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
    token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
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
    token0: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
    token1: { id: string; symbol?: string | null; name?: string | null; decimals?: string | number | null } | null
    txCount?: string | number | null
    totalValueLockedToken0?: string | null
    totalValueLockedToken1?: string | null
    totalValueLockedUSD?: string | null
    volumeUSD?: string | null
  }>
}

function convertV2PairToPool(
  pair: SubgraphV2PairsListData['pairs'][0],
  chainId: number,
  config: ListPoolsConfig
): Pair | null {
  if (!pair || !pair.token0 || !pair.token1) return null
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(pair.id) || !addressRegex.test(pair.token0.id) || !addressRegex.test(pair.token1.id)) return null
  }
  const pool = new Pair()
  const poolAny = pool as unknown as Record<string, unknown>
  poolAny.chainId = chainId
  poolAny.protocolVersion = ProtocolVersion.V2
  poolAny.address = pair.id
  poolAny.token0 = pair.token0.id
  poolAny.token1 = pair.token1.id
  poolAny.reserve0 = extractNumericValue(pair.reserve0)
  poolAny.reserve1 = extractNumericValue(pair.reserve1)
  poolAny.reserveUSD = extractNumericValue(pair.reserveUSD)
  poolAny.totalSupply = extractNumericValue(pair.totalSupply)
  return pool
}

function convertV3PoolToPool(
  poolData: SubgraphV3PoolsListData['pools'][0],
  chainId: number,
  config: ListPoolsConfig
): Pair | null {
  if (!poolData || !poolData.token0 || !poolData.token1) return null
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(poolData.id) || !addressRegex.test(poolData.token0.id) || !addressRegex.test(poolData.token1.id)) return null
  }
  const pool = new Pair()
  const poolAny = pool as unknown as Record<string, unknown>
  poolAny.chainId = chainId
  poolAny.protocolVersion = ProtocolVersion.V3
  poolAny.address = poolData.id
  poolAny.token0 = poolData.token0.id
  poolAny.token1 = poolData.token1.id
  poolAny.reserve0 = extractNumericValue(poolData.totalValueLockedToken0)
  poolAny.reserve1 = extractNumericValue(poolData.totalValueLockedToken1)
  poolAny.reserveUSD = extractNumericValue(poolData.totalValueLockedUSD)
  poolAny.feeTier = convertFeeTierToIntegerString(poolData.feeTier)
  return pool
}

function convertV4PoolToPool(
  poolData: SubgraphV4PoolsListData['pools'][0],
  chainId: number,
  config: ListPoolsConfig
): Pair | null {
  if (!poolData || !poolData.token0 || !poolData.token1) return null
  if (config.enableValidation) {
    const addressRegex = /^0x[a-fA-F0-9]{40}$/
    if (!addressRegex.test(poolData.id) || !addressRegex.test(poolData.token0.id) || !addressRegex.test(poolData.token1.id)) return null
  }
  const pool = new Pair()
  const poolAny = pool as unknown as Record<string, unknown>
  poolAny.chainId = chainId
  poolAny.protocolVersion = ProtocolVersion.V4
  poolAny.address = poolData.id
  poolAny.token0 = poolData.token0.id
  poolAny.token1 = poolData.token1.id
  poolAny.reserve0 = extractNumericValue(poolData.totalValueLockedToken0)
  poolAny.reserve1 = extractNumericValue(poolData.totalValueLockedToken1)
  poolAny.reserveUSD = extractNumericValue(poolData.totalValueLockedUSD)
  poolAny.feeTier = convertFeeTierToIntegerString(poolData.feeTier)
  return pool
}

/**
 * Fetch pools from external subgraph (V2, V3, V4).
 * Used as fallback when local data returns empty.
 * clientOptions: optional request-level options (e.g. queryTimeout from variables.subgraphQueryTimeout).
 */
export async function fetchPoolsFromSubgraph(
  token0: string | undefined,
  token1: string | undefined,
  chainIds: number[],
  protocolVersions: ProtocolVersion[],
  pageSize: number,
  pageToken: string,
  config: ListPoolsConfig,
  clientOptions?: ChainApolloClientOptions
): Promise<Pair[]> {
  const allPools: Pair[] = []
  let skip = 0
  if (pageToken) {
    const match = pageToken.match(/page_(\d+)_(\d+)/)
    if (match) skip = parseInt(match[2], 10)
  }

  const queryV2 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V2)
  const queryV3 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V3)
  const queryV4 = protocolVersions.length === 0 || protocolVersions.includes(ProtocolVersion.V4)

  for (const chainId of chainIds.length > 0 ? chainIds : [1]) {
    const chain = getChainFromChainId(chainId)
    if (!chain) continue
    if (config.filterTestnets && isTestnetChainId(chainId)) continue

    try {
      const validatedChain = AddressValidator.validateChain(chain, 'chain')

      if (queryV2) {
        try {
          const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V2, clientOptions)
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
                    setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
                  ),
                ]),
              { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 4 }
            ).catch(() => null)
            if (result?.data?.pairs) {
              for (const pair of result.data.pairs) {
                const pool = convertV2PairToPool(pair, chainId, config)
                if (pool) allPools.push(pool)
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV3) {
        try {
          const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V3, clientOptions)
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
                    setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
                  ),
                ]),
              { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 4 }
            ).catch(() => null)
            if (result?.data?.pools) {
              for (const p of result.data.pools) {
                const pool = convertV3PoolToPool(p, chainId, config)
                if (pool) allPools.push(pool)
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
                    setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
                  ),
                ]),
              { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 4 }
            ).catch(() => null)
            if (result?.data?.pools) {
              for (const p of result.data.pools) {
                const pool = convertV3PoolToPool(p, chainId, config)
                if (pool) allPools.push(pool)
              }
            }
          }
        } catch {
          // ignore
        }
      }

      if (queryV4) {
        try {
          const chainClient = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, clientOptions)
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
                    setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout)
                  ),
                ]),
              { maxAttempts: config.maxRetries, initialDelay: config.retryDelay, maxDelay: config.retryDelay * 4 }
            ).catch(() => null)
            if (result?.data?.pools) {
              for (const p of result.data.pools) {
                const pool = convertV4PoolToPool(p, chainId, config)
                if (pool) allPools.push(pool)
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
