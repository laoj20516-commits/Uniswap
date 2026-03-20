/**
 * Shared GraphQL queries for token operations
 *
 * Centralized query definitions to avoid duplication and ensure consistency
 */

import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/**
 * Query to get swappable tokens from subgraph (for Trading API)
 * This queries the subgraph directly for tokens with TVL > 0, ordered by TVL
 * Note: This is used by Trading API's get_swappable_tokens endpoint
 */
export const GET_SWAPPABLE_TOKENS_QUERY: DocumentNode = gql`
  query GetSwappableTokens($first: Int!, $skip: Int!) {
    tokens(
      first: $first
      skip: $skip
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      symbol
      name
      decimals
      totalValueLockedUSD
      volumeUSD
    }
  }
`

/**
 * Query to get token TVL (Total Value Locked) and price from subgraph
 * Used by tokenMarketService for fetching market data
 *
 * Note: This query includes priceUSD, but it's used as a LAST RESORT fallback.
 * The preferred method is to use GET_LATEST_TOKEN_PRICE_QUERY (tokenDayData.priceUSD)
 * as TokenDayData.priceUSD is more reliable in subgraph schema.
 */
export const GET_TOKEN_TVL_QUERY: DocumentNode = gql`
  query GetTokenTVL($tokenId: ID!) {
    token(id: $tokenId) {
      id
      totalValueLockedUSD
      priceUSD
    }
  }
`

/**
 * Simplified query to check if token exists (without priceUSD field)
 * Used when subgraph doesn't support priceUSD field
 * This query only checks for token existence and TVL
 */
export const GET_TOKEN_EXISTS_QUERY: DocumentNode = gql`
  query GetTokenExists($tokenId: ID!) {
    token(id: $tokenId) {
      id
      totalValueLockedUSD
    }
  }
`

/**
 * Token TVL with totalValueLocked (token units) and derivedETH for bundle-price conversion.
 * When totalValueLockedUSD is null, tvlUSD = totalValueLocked * derivedETH * bundle.ethPriceUSD.
 */
export const GET_TOKEN_TVL_WITH_DERIVED_QUERY: DocumentNode = gql`
  query GetTokenTVLWithDerived($tokenId: ID!) {
    token(id: $tokenId) {
      id
      totalValueLockedUSD
      totalValueLocked
      derivedETH
    }
  }
`

/**
 * Query to get token day data (volume and price over time period) from subgraph
 * Used by tokenMarketService for fetching volume data
 * Note: priceUSD may not be available in all subgraphs
 */
export const GET_TOKEN_DAY_DATA_QUERY: DocumentNode = gql`
  query GetTokenDayData($tokenId: ID!, $days: Int!) {
    tokenDayDatas(
      where: { token: $tokenId }
      orderBy: "date"
      orderDirection: "desc"
      first: $days
    ) {
      id
      date
      volumeUSD
      priceUSD
      totalValueLockedUSD
    }
  }
`

/**
 * Simplified query to get token day data without priceUSD field
 * Used when subgraph doesn't support priceUSD field
 * This query only fetches TVL and volume data
 */
export const GET_TOKEN_DAY_DATA_SIMPLE_QUERY: DocumentNode = gql`
  query GetTokenDayDataSimple($tokenId: ID!, $days: Int!) {
    tokenDayDatas(
      where: { token: $tokenId }
      orderBy: "date"
      orderDirection: "desc"
      first: $days
    ) {
      id
      date
      volumeUSD
      totalValueLockedUSD
    }
  }
`

/**
 * Query to get the latest token day data price (from tokenDayDatas)
 *
 * This is the PRIMARY method for fetching priceUSD from subgraph, as TokenDayData.priceUSD
 * is guaranteed to exist in the subgraph schema, while Token.priceUSD may not be available.
 *
 * Priority order in tokenMarketService:
 * 1. CoinGecko API (primary source)
 * 2. tokenDayData.priceUSD (this query - most reliable in subgraph)
 * 3. token.priceUSD (fallback if tokenDayData fails)
 *
 * This queries the most recent tokenDayData entry to get the latest priceUSD value.
 */
export const GET_LATEST_TOKEN_PRICE_QUERY: DocumentNode = gql`
  query GetLatestTokenPrice($tokenId: ID!) {
    tokenDayDatas(
      where: { token: $tokenId }
      orderBy: "date"
      orderDirection: "desc"
      first: 1
    ) {
      id
      date
      priceUSD
    }
  }
`

/**
 * Full token query with all fields
 * Use this for single token queries that need complete data
 */
export const GET_TOKEN_QUERY: DocumentNode = gql`
  query GetToken($tokenId: ID!) {
    token(id: $tokenId) {
      id
      symbol
      name
      decimals
      totalSupply
      priceUSD
      derivedETH
      totalValueLockedUSD
      volumeUSD
      feesUSD
    }
  }
`

/**
 * Simplified token query for batch operations
 * Use this for batch queries to reduce payload size and improve performance
 */
export const GET_TOKEN_SIMPLE_QUERY: DocumentNode = gql`
  query GetTokenSimple($tokenId: ID!) {
    token(id: $tokenId) {
      id
      symbol
      name
      decimals
      priceUSD
      totalValueLockedUSD
    }
  }
`

/**
 * Query to get token FeeData from subgraph
 * Note: This queries for FeeData entity if it exists in the subgraph schema
 * If FeeData entity doesn't exist, the query will fail gracefully
 */
export const GET_TOKEN_FEEDATA_QUERY: DocumentNode = gql`
  query GetTokenFeeData($tokenId: ID!) {
    feeData(id: $tokenId) {
      id
      sellFeeBps
      buyFeeBps
      feeTakenOnTransfer
      externalTransferFailed
      sellReverted
    }
  }
`

/**
 * Query to get V3 token swaps where token is token0
 * Note: timestampCursor is optional - use a large number if not provided
 */
export const GET_TOKEN_V3_SWAPS_TOKEN0_QUERY: DocumentNode = gql`
  query GetTokenV3SwapsToken0($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { token0: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      origin
    }
  }
`

/**
 * Query to get V3 token swaps where token is token1
 */
export const GET_TOKEN_V3_SWAPS_TOKEN1_QUERY: DocumentNode = gql`
  query GetTokenV3SwapsToken1($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { token1: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      origin
    }
  }
`

/**
 * Query to get V3 token mints where token is token0
 */
export const GET_TOKEN_V3_MINTS_TOKEN0_QUERY: DocumentNode = gql`
  query GetTokenV3MintsToken0($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    mints(
      where: { token0: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      owner
      origin
    }
  }
`

/**
 * Query to get V3 token mints where token is token1
 */
export const GET_TOKEN_V3_MINTS_TOKEN1_QUERY: DocumentNode = gql`
  query GetTokenV3MintsToken1($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    mints(
      where: { token1: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      owner
      origin
    }
  }
`

/**
 * Query to get V3 token burns where token is token0
 */
export const GET_TOKEN_V3_BURNS_TOKEN0_QUERY: DocumentNode = gql`
  query GetTokenV3BurnsToken0($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    burns(
      where: { token0: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      owner
      origin
    }
  }
`

/**
 * Query to get V3 token burns where token is token1
 */
export const GET_TOKEN_V3_BURNS_TOKEN1_QUERY: DocumentNode = gql`
  query GetTokenV3BurnsToken1($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    burns(
      where: { token1: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      owner
      origin
    }
  }
`

/**
 * Query to get V2 pairs where token is token0
 * Sorted by reserveUSD (TVL) descending to prioritize most valuable pairs
 */
export const GET_TOKEN_V2_PAIRS_TOKEN0_QUERY: DocumentNode = gql`
  query GetTokenV2PairsToken0($tokenId: Bytes!, $first: Int!) {
    pairs(
      where: { token0: $tokenId }
      orderBy: "reserveUSD"
      orderDirection: "desc"
      first: $first
    ) {
      id
      reserveUSD
      volumeUSD
      txCount
      token0 {
        id
        symbol
        name
        decimals
      }
      token1 {
        id
        symbol
        name
        decimals
      }
    }
  }
`

/**
 * Query to get top tokens by 24 hour volume
 * Used for token rankings (trending tokens)
 */
export const GET_TOP_TOKENS_BY_VOLUME_QUERY: DocumentNode = gql`
  query GetTopTokensByVolume($first: Int!, $skip: Int!) {
    tokens(
      first: $first
      skip: $skip
      orderBy: "volumeUSD"
      orderDirection: "desc"
      where: { volumeUSD_gt: "0" }
    ) {
      id
      symbol
      name
      decimals
      totalValueLockedUSD
      volumeUSD
      priceUSD
      txCount
    }
  }
`

/**
 * Query to get V2 pairs where token is token1
 * Sorted by reserveUSD (TVL) descending to prioritize most valuable pairs
 */
export const GET_TOKEN_V2_PAIRS_TOKEN1_QUERY: DocumentNode = gql`
  query GetTokenV2PairsToken1($tokenId: Bytes!, $first: Int!) {
    pairs(
      where: { token1: $tokenId }
      orderBy: "reserveUSD"
      orderDirection: "desc"
      first: $first
    ) {
      id
      reserveUSD
      volumeUSD
      txCount
      token0 {
        id
        symbol
        name
        decimals
      }
      token1 {
        id
        symbol
        name
        decimals
      }
    }
  }
`

/**
 * Query to get V2 swaps for multiple pairs using _in operator
 * This allows batch querying to reduce the number of requests
 */
export const GET_V2_PAIRS_SWAPS_BATCH_QUERY: DocumentNode = gql`
  query GetV2PairsSwapsBatch($pairIds: [ID!]!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { pair_in: $pairIds, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pair {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0In
      amount1In
      amount0Out
      amount1Out
      amountUSD
      sender
      from
      to
    }
  }
`

/**
 * Query to get V2 mints for multiple pairs using _in operator
 */
export const GET_V2_PAIRS_MINTS_BATCH_QUERY: DocumentNode = gql`
  query GetV2PairsMintsBatch($pairIds: [ID!]!, $first: Int!, $timestampCursor: Int) {
    mints(
      where: { pair_in: $pairIds, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pair {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      to
    }
  }
`

/**
 * Query to get V2 burns for multiple pairs using _in operator
 */
export const GET_V2_PAIRS_BURNS_BATCH_QUERY: DocumentNode = gql`
  query GetV2PairsBurnsBatch($pairIds: [ID!]!, $first: Int!, $timestampCursor: Int) {
    burns(
      where: { pair_in: $pairIds, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pair {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      to
    }
  }
`

/**
 * Legacy queries for single pair (kept for backward compatibility if needed)
 */
export const GET_V2_PAIR_SWAPS_QUERY: DocumentNode = gql`
  query GetV2PairSwaps($pairId: ID!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { pair: $pairId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pair {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0In
      amount1In
      amount0Out
      amount1Out
      amountUSD
      sender
      from
      to
    }
  }
`

export const GET_V2_PAIR_MINTS_QUERY: DocumentNode = gql`
  query GetV2PairMints($pairId: ID!, $first: Int!, $timestampCursor: Int) {
    mints(
      where: { pair: $pairId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pair {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      to
    }
  }
`

export const GET_V2_PAIR_BURNS_QUERY: DocumentNode = gql`
  query GetV2PairBurns($pairId: ID!, $first: Int!, $timestampCursor: Int) {
    burns(
      where: { pair: $pairId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pair {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      to
    }
  }
`

/**
 * Query to get V4 token swaps where token is token0
 */
export const GET_TOKEN_V4_SWAPS_TOKEN0_QUERY: DocumentNode = gql`
  query GetTokenV4SwapsToken0($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { token0: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      origin
    }
  }
`

/**
 * Query to get V4 token swaps where token is token1
 */
export const GET_TOKEN_V4_SWAPS_TOKEN1_QUERY: DocumentNode = gql`
  query GetTokenV4SwapsToken1($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { token1: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      sender
      origin
    }
  }
`

/**
 * Query to get V4 token modifyLiquiditys (mints/burns) where token is token0
 */
export const GET_TOKEN_V4_MODIFY_LIQUIDITY_TOKEN0_QUERY: DocumentNode = gql`
  query GetTokenV4ModifyLiquidityToken0($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    modifyLiquiditys(
      where: { token0: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      amount
      sender
      origin
      tickLower
      tickUpper
    }
  }
`

/**
 * Query to get V4 token modifyLiquiditys (mints/burns) where token is token1
 */
export const GET_TOKEN_V4_MODIFY_LIQUIDITY_TOKEN1_QUERY: DocumentNode = gql`
  query GetTokenV4ModifyLiquidityToken1($tokenId: ID!, $first: Int!, $timestampCursor: Int) {
    modifyLiquiditys(
      where: { token1: $tokenId, timestamp_lt: $timestampCursor }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
    ) {
      id
      transaction {
        id
        timestamp
      }
      timestamp
      pool {
        id
        token0 {
          id
          symbol
          name
          decimals
        }
        token1 {
          id
          symbol
          name
          decimals
        }
      }
      amount0
      amount1
      amountUSD
      amount
      sender
      origin
      tickLower
      tickUpper
    }
  }
`

