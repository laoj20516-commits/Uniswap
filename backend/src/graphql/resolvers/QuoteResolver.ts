/**
 * Quote Resolvers
 *
 * Resolves QuotePoolInfo, QuoteTokenInfo, QuoteV2PairInfo, and PoolsForPairResponse types
 * Used by quote service for fetching pool data
 *
 * Types are based on dataSource.types.ts to ensure consistency across the system
 */

import type { LocalPoolDataSource, PoolToken } from '../../types/dataSource.types.js'
import type { PoolInfo, V2PairFromSubgraph } from '../../services/quoteService.types.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * Type definitions for Quote resolvers
 * These types represent the structure of data passed to the resolvers
 * Based on dataSource.types.ts for consistency
 */

/**
 * Token reference type - can be PoolToken or simplified object with id
 */
type TokenReference = PoolToken | { id?: string }

/**
 * Base interface for pool/pair info with tokens
 * Shared by QuotePoolInfo and QuoteV2PairInfo
 */
export interface BasePoolPairParent {
  id?: string
  token0?: TokenReference
  token1?: TokenReference
}

/**
 * QuotePoolInfo parent can be from LocalPoolDataSource or simplified PoolInfo
 * Both have id, token0, token1, and feeTier fields
 */
export interface QuotePoolInfoParent extends BasePoolPairParent {
  feeTier?: string | number
}

/**
 * QuoteTokenInfo parent can be from PoolToken or simplified TokenInfo
 * Both have id, symbol, and address fields
 */
export interface QuoteTokenInfoParent {
  id?: string
  symbol?: string
  address?: string
}

/**
 * QuoteV2PairInfo parent can be from LocalPoolDataSource or V2PairFromSubgraph
 */
export interface QuoteV2PairInfoParent extends BasePoolPairParent {}

/**
 * PoolsForPairResponse can contain pools from different sources
 */
export interface PoolsForPairResponseParent {
  v3Pools?: (PoolInfo | LocalPoolDataSource)[]
  v2Pools?: (V2PairFromSubgraph | LocalPoolDataSource)[]
}

/**
 * Helper function to extract id from token reference
 * Handles both PoolToken (which has required id: string) and simplified objects (with optional id?: string)
 *
 * @param token - Token reference (PoolToken or simplified object)
 * @returns Token ID if available, undefined otherwise
 */
export function getTokenId(token: TokenReference | undefined | null): string | undefined {
  if (!token || typeof token !== 'object') {return undefined}
  if ('id' in token && typeof token.id === 'string') {return token.id}
  return undefined
}

/**
 * Helper function to generate ID for quote types
 * Filters out undefined/null values and joins with underscore
 *
 * @param prefix - Prefix for the generated ID (e.g., 'quotePool')
 * @param parts - Parts to join (strings, numbers, or undefined/null)
 * @returns Generated ID string
 */
export function generateQuoteId(prefix: string, ...parts: Array<string | number | undefined | null>): string {
  const validParts: (string | number)[] = []
  for (const part of parts) {
    if (part !== undefined && part !== null) {
      validParts.push(part)
    }
  }
  return validParts.length > 0 ? `${prefix}:${validParts.join(':')}` : prefix
}

/**
 * Generic helper to resolve ID field.
 * Returns existing id if present, otherwise generates one using the provided generator function.
 */
export function resolveId<T extends { id?: string }>(
  parent: T | undefined | null,
  generateId: (parent: T) => string
): string {
  if (parent && typeof parent.id === 'string') {return parent.id}
  if (!parent) {return ''}
  return generateId(parent)
}

export const QuoteResolvers = {
  QuotePoolInfo: {
    id: (parent: QuotePoolInfoParent, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo) =>
      resolveId(parent, (p) => generateQuoteId('quotePool', getTokenId(p.token0), getTokenId(p.token1), p.feeTier)),
  },

  QuoteTokenInfo: {
    id: (parent: QuoteTokenInfoParent, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo) =>
      resolveId(parent, (p) => generateQuoteId('quoteToken', p.symbol, p.address)),
  },

  QuoteV2PairInfo: {
    id: (parent: QuoteV2PairInfoParent, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo) =>
      resolveId(parent, (p) => generateQuoteId('quoteV2Pair', getTokenId(p.token0), getTokenId(p.token1))),
  },

  PoolsForPairResponse: {
    v3Pools: (parent: PoolsForPairResponseParent, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo) => parent?.v3Pools ?? [],
    v2Pools: (parent: PoolsForPairResponseParent, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo) => parent?.v2Pools ?? [],
  },
}

