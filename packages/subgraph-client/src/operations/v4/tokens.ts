/**
 * V4：按 token 查 swaps、modifyLiquiditys。
 * Schema：`query-root-v4.graphql`、`schema-extensions-v4-token-filters.graphql`。
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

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
