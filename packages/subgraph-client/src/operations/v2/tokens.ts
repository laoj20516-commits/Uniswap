/**
 * V2：按 token 查 pairs、批量 pair 的 swap/mint/burn。
 * Schema：`schema-extensions-v2-entities.graphql`、`schema-extensions-v2-token-batch-filters.graphql`、`query-root-v2.graphql`。
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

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

/** 单 pair 的 swap/mint/burn 见 `operations/v2/pairsExtended.ts`（`GET_V2_PAIR_*_QUERY`），避免与 codegen 操作名重复。 */
