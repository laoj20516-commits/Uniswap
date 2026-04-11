/**
 * V2 pair + position operations for backend. Codegen: uniswap-v2-subgraph schema.
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const GET_V2_PAIR_QUERY: DocumentNode = gql`
  query GetV2Pair($pairId: ID!) {
    pair(id: $pairId) {
      id
      createdAtTimestamp
      createdAtBlockNumber
      token0 {
        id
        symbol
        name
        decimals
        totalSupply
        priceUSD
        derivedETH
      }
      token1 {
        id
        symbol
        name
        decimals
        totalSupply
        priceUSD
        derivedETH
      }
      reserve0
      reserve1
      reserveUSD
      reserveETH
      volumeUSD
      txCount
      token0Price
      token1Price
    }
  }
`

/**
 * Query to get V2 pairs for a token pair
 */
export const GET_V2_PAIRS_FOR_TOKEN_PAIR_QUERY: DocumentNode = gql`
  query GetV2PairsForTokenPair($token0: Bytes!, $token1: Bytes!) {
    pairs(
      where: {
        or: [
          { token0: $token0, token1: $token1 }
          { token0: $token1, token1: $token0 }
        ]
        reserveUSD_gt: "0"
      }
      orderBy: "reserveUSD"
      orderDirection: "desc"
    ) {
      id
      createdAtTimestamp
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
      reserve0
      reserve1
      reserveUSD
      volumeUSD
      txCount
    }
  }
`

/**
 * Query to get V2 pairs for a token pair (for quote service)
 */
export const GET_V2_PAIRS_FOR_PAIR_QUERY: DocumentNode = gql`
  query GetV2PairsForPair($token0: Bytes!, $token1: Bytes!) {
    pairs(
      where: {
        or: [
          { token0: $token0, token1: $token1 }
          { token0: $token1, token1: $token0 }
        ]
      }
      orderBy: "reserveUSD"
      orderDirection: "desc"
      first: 5
    ) {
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
      reserve0
      reserve1
      reserveUSD
      totalSupply
    }
  }
`

/**
 * Query to get V2 pair day data for volume calculations
 */
export const GET_V2_PAIR_DAY_DATA_QUERY: DocumentNode = gql`
  query GetV2PairDayData($pairId: ID!, $days: Int!) {
    pairDayDatas(
      where: { pairAddress: $pairId }
      orderBy: "date"
      orderDirection: "desc"
      first: $days
    ) {
      id
      date
      dailyVolumeUSD
      reserveUSD
      reserve0
      reserve1
      token0Price
      token1Price
    }
  }
`

/**
 * Query to get V2 pair swaps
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
      amount0In
      amount1In
      amount0Out
      amount1Out
      amountUSD
      sender
      from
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
    }
  }
`

/**
 * Query to get V2 pair mints
 */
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
      amount0
      amount1
      amountUSD
      sender
      to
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
    }
  }
`

/**
 * Query to get V2 pair burns
 */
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
      amount0
      amount1
      amountUSD
      sender
      to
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
    }
  }
`

/**
 * Query to get V2 swaps across all pairs
 */
export const GET_V2_ALL_SWAPS_QUERY: DocumentNode = gql`
  query GetV2AllSwaps($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
    swaps(
      where: { timestamp_lt: $timestampCursor, timestamp_gt: $timestampMin }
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
    }
  }
`

/**
 * Query to get V2 mints across all pairs
 */
export const GET_V2_ALL_MINTS_QUERY: DocumentNode = gql`
  query GetV2AllMints($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
    mints(
      where: { timestamp_lt: $timestampCursor, timestamp_gt: $timestampMin }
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
 * Query to get V2 burns across all pairs
 */
export const GET_V2_ALL_BURNS_QUERY: DocumentNode = gql`
  query GetV2AllBurns($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
    burns(
      where: { timestamp_lt: $timestampCursor, timestamp_gt: $timestampMin }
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
 * @deprecated Use GET_V2_ALL_SWAPS_QUERY instead
 * Query to get V2 transactions across all pairs (legacy - only swaps)
 */
export const GET_V2_TRANSACTIONS_QUERY: DocumentNode = GET_V2_ALL_SWAPS_QUERY


/**
 * Query to get V2 position by pair address
 * Note: V2 positions are ERC20 liquidity tokens, so we query the pair
 * Owner validation should be done on-chain by checking the liquidity token balance
 */
export const GET_V2_POSITION_QUERY: DocumentNode = gql`
  query GetV2Position($pairId: ID!) {
    pair(id: $pairId) {
      id
      token0 {
        id
        symbol
        name
        decimals
        totalSupply
        priceUSD
        derivedETH
      }
      token1 {
        id
        symbol
        name
        decimals
        totalSupply
        priceUSD
        derivedETH
      }
      reserve0
      reserve1
      reserveUSD
      reserveETH
      totalSupply
      createdAtTimestamp
      createdAtBlockNumber
    }
  }
`

/**
 * Query to list V2 positions by owner
 * Note: V2 positions are ERC20 liquidity tokens, so we query pairs where the owner has LP tokens
 * This query returns all pairs - owner validation should be done by checking LP token balance on-chain
 */
export const LIST_V2_POSITIONS_QUERY: DocumentNode = gql`
  query ListV2Positions($first: Int!, $skip: Int!, $orderBy: String!, $orderDirection: String!) {
    pairs(first: $first, skip: $skip, orderBy: $orderBy, orderDirection: $orderDirection) {
      id
      token0 {
        id
        symbol
        name
        decimals
        totalSupply
        priceUSD
        derivedETH
      }
      token1 {
        id
        symbol
        name
        decimals
        totalSupply
        priceUSD
        derivedETH
      }
      reserve0
      reserve1
      reserveUSD
      reserveETH
      totalSupply
      createdAtTimestamp
      createdAtBlockNumber
    }
  }
`
