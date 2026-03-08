/**
 * Pool Query Resolver
 *
 * Resolver for pool-related queries used by quote service
 * Provides a clean interface for fetching pool data from subgraph
 *
 * Uses the centralized queries:
 * - GET_POOLS_FOR_PAIR_QUERY (from poolQueries.ts)
 * - GET_V2_PAIRS_FOR_PAIR_QUERY (from poolQueries.ts)
 */

import { logger } from '../../utils/logger.js'
import { getPoolsFromSubgraph } from '../services/poolService.js'
import type {
  PoolInfo,
  V2PairFromSubgraph,
} from '../../services/quoteService.types.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * Pool Query Resolvers
 * Provides methods to query pools for quote calculations
 *
 * All methods use the centralized GraphQL queries defined in poolQueries.ts:
 * - GET_POOLS_FOR_PAIR_QUERY: Fetches V3 pools with all necessary fields for quote calculations
 * - GET_V2_PAIRS_FOR_PAIR_QUERY: Fetches V2 pairs with reserve and liquidity data
 */
export const PoolQueryResolvers = {
  /**
   * Get pools for a token pair
   *
   * Uses GET_POOLS_FOR_PAIR_QUERY and GET_V2_PAIRS_FOR_PAIR_QUERY from poolQueries.ts
   * For Solana (chainId 101), returns empty arrays (Solana doesn't use Uniswap pools)
   *
   * @param chainId - Chain ID
   * @param tokenIn - Input token address
   * @param tokenOut - Output token address
   * @returns Object containing V3 pools and V2 pairs
   */
  getPoolsForPair: async (
    chainId: number,
    tokenIn: string,
    tokenOut: string,
    _args: unknown,
    _graphQLContext: GraphQLContext,
    _info?: GraphQLResolveInfo
  ): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> => {
    try {
      logger.debug('PoolQueryResolver', 'getPoolsForPair', 'Fetching pools for pair', {
        chainId,
        tokenIn,
        tokenOut,
      })

      // Solana (chainId 101) doesn't use Uniswap pools
      // Routing for Solana should use Jupiter API instead
      if (chainId === 101) {
        logger.debug('PoolQueryResolver', 'getPoolsForPair', 'Solana chain has no Uniswap pools', {
          chainId,
          tokenIn,
          tokenOut,
        })
        return { v3Pools: [], v2Pools: [] }
      }

      // Uses getPoolsFromSubgraph which internally uses:
      // - GET_POOLS_FOR_PAIR_QUERY for V3 pools
      // - GET_V2_PAIRS_FOR_PAIR_QUERY for V2 pairs
      const result = await getPoolsFromSubgraph(chainId, tokenIn, tokenOut)

      logger.debug('PoolQueryResolver', 'getPoolsForPair', 'Successfully fetched pools', {
        chainId,
        tokenIn,
        tokenOut,
        v3PoolsCount: result.v3Pools.length,
        v2PoolsCount: result.v2Pools.length,
      })

      return result
    } catch (error) {
      logger.error('PoolQueryResolver', 'getPoolsForPair', 'Failed to get pools for pair', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn,
        tokenOut,
      })
      throw error
    }
  },

  /**
   * Get V3 pools only for a token pair
   *
   * Uses GET_POOLS_FOR_PAIR_QUERY from poolQueries.ts via getPoolsFromSubgraph
   *
   * @param chainId - Chain ID
   * @param tokenIn - Input token address
   * @param tokenOut - Output token address
   * @returns Array of V3 pools
   */
  getV3PoolsForPair: async (
    chainId: number,
    tokenIn: string,
    tokenOut: string,
    _args: unknown,
    _graphQLContext: GraphQLContext,
    _info?: GraphQLResolveInfo
  ): Promise<PoolInfo[]> => {
    try {
      const { v3Pools } = await PoolQueryResolvers.getPoolsForPair(chainId, tokenIn, tokenOut, _args, _graphQLContext, _info)
      return v3Pools
    } catch (error) {
      logger.error('PoolQueryResolver', 'getV3PoolsForPair', 'Failed to get V3 pools', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn,
        tokenOut,
      })
      throw error
    }
  },

  /**
   * Get V2 pairs only for a token pair
   *
   * Uses GET_V2_PAIRS_FOR_PAIR_QUERY from poolQueries.ts via getPoolsFromSubgraph
   *
   * @param chainId - Chain ID
   * @param tokenIn - Input token address
   * @param tokenOut - Output token address
   * @returns Array of V2 pairs
   */
  getV2PairsForPair: async (
    chainId: number,
    tokenIn: string,
    tokenOut: string,
    _args: unknown,
    _graphQLContext: GraphQLContext,
    _info?: GraphQLResolveInfo
  ): Promise<V2PairFromSubgraph[]> => {
    try {
      const { v2Pools } = await PoolQueryResolvers.getPoolsForPair(chainId, tokenIn, tokenOut, _args, _graphQLContext, _info)
      return v2Pools
    } catch (error) {
      logger.error('PoolQueryResolver', 'getV2PairsForPair', 'Failed to get V2 pairs', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn,
        tokenOut,
      })
      throw error
    }
  },
}

