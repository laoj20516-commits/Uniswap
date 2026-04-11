/**
 * Pool + V3 position operations for backend. Codegen: uniswap-v3-subgraph schema.
 * Split from backend poolQueries.ts — prefer editing here.
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const GET_POOL_QUERY: DocumentNode = gql`
  query GetPool($poolId: ID!) {
    pool(id: $poolId) {
      id
      createdAtTimestamp
      createdAtBlockNumber
      feeTier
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
      txCount
      totalValueLockedToken0
      totalValueLockedToken1
      totalValueLockedUSD
      totalValueLockedETH
      volumeUSD
      feesUSD
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
    }
  }
`

/**
 * Query to get pools for a token pair
 */
export const GET_POOLS_FOR_TOKEN_PAIR_QUERY: DocumentNode = gql`
  query GetPoolsForTokenPair($token0: Bytes!, $token1: Bytes!) {
    pools(
      where: {
        or: [
          { token0: $token0, token1: $token1 }
          { token0: $token1, token1: $token0 }
        ]
        totalValueLockedUSD_gt: "0"
      }
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
    ) {
      id
      createdAtTimestamp
      feeTier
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
      txCount
      totalValueLockedToken0
      totalValueLockedToken1
      totalValueLockedUSD
      volumeUSD
    }
  }
`

/**
 * Query to get pools for a token pair (for quote service)
 * Includes additional fields needed for quote calculations
 */
export const GET_POOLS_FOR_PAIR_QUERY: DocumentNode = gql`
  query GetPoolsForPair($token0: Bytes!, $token1: Bytes!) {
    pools(
      where: {
        or: [
          { token0: $token0, token1: $token1 }
          { token0: $token1, token1: $token0 }
        ]
      }
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
      first: 10
    ) {
      id
      token0 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
      }
      feeTier
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
      totalValueLockedUSD
    }
  }
`

/**
 * Query to get pool day data for volume calculations
 */
export const GET_POOL_DAY_DATA_QUERY: DocumentNode = gql`
  query GetPoolDayData($poolId: ID!, $days: Int!) {
    poolDayDatas(
      where: { pool: $poolId }
      orderBy: "date"
      orderDirection: "desc"
      first: $days
    ) {
      id
      date
      volumeUSD
      tvlUSD
      sqrtPrice
      tick
      token0Price
      token1Price
    }
  }
`

/**
 * Query to get pool hour data
 */
export const GET_POOL_HOUR_DATA_QUERY: DocumentNode = gql`
  query GetPoolHourData($poolId: ID!, $hours: Int!) {
    poolHourDatas(
      where: { pool: $poolId }
      orderBy: "periodStartUnix"
      orderDirection: "desc"
      first: $hours
    ) {
      id
      periodStartUnix
      volumeUSD
      tvlUSD
      sqrtPrice
      tick
      token0Price
      token1Price
    }
  }
`

/**
 * Query to get pool swaps
 */
export const GET_POOL_SWAPS_QUERY: DocumentNode = gql`
  query GetPoolSwaps($poolId: ID!, $first: Int!, $skip: Int!) {
    swaps(
      where: { pool: $poolId }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
      skip: $skip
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
      origin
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
 * Query to get pool mints
 */
export const GET_POOL_MINTS_QUERY: DocumentNode = gql`
  query GetPoolMints($poolId: ID!, $first: Int!, $skip: Int!) {
    mints(
      where: { pool: $poolId }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
      skip: $skip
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
      owner
      origin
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
 * Query to get pool burns
 */
export const GET_POOL_BURNS_QUERY: DocumentNode = gql`
  query GetPoolBurns($poolId: ID!, $first: Int!, $skip: Int!) {
    burns(
      where: { pool: $poolId }
      orderBy: "timestamp"
      orderDirection: "desc"
      first: $first
      skip: $skip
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
      owner
      origin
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
 * Query to get V3 swaps across all pools
 */
export const GET_V3_ALL_SWAPS_QUERY: DocumentNode = gql`
  query GetV3AllSwaps($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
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
 * Query to get V3 mints across all pools (ADD liquidity)
 */
export const GET_V3_ALL_MINTS_QUERY: DocumentNode = gql`
  query GetV3AllMints($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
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
 * Query to get V3 burns across all pools (REMOVE liquidity)
 */
export const GET_V3_ALL_BURNS_QUERY: DocumentNode = gql`
  query GetV3AllBurns($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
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
 * @deprecated Use GET_V3_ALL_SWAPS_QUERY instead
 * Query to get V3 transactions across all pools (legacy - only swaps)
 */
export const GET_V3_TRANSACTIONS_QUERY: DocumentNode = GET_V3_ALL_SWAPS_QUERY

/**
 * Query to get subgraph metadata (latest block info)
 */
export const GET_SUBGRAPH_META_QUERY: DocumentNode = gql`
  query GetLatestBlock {
    _meta {
      block {
        number
        timestamp
      }
    }
  }
`

/**
 * Query to get V3 position by tokenId
 * Note: V3 positions are NFTs, identified by tokenId
 */
export const GET_V3_POSITION_QUERY: DocumentNode = gql`
  query GetV3Position($tokenId: BigInt!) {
    position(id: $tokenId) {
      id
      tokenId
      owner
      pool {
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
        feeTier
        liquidity
        sqrtPrice
        tick
        token0Price
        token1Price
        totalValueLockedToken0
        totalValueLockedToken1
        totalValueLockedUSD
      }
      tickLower {
        tickIdx
      }
      tickUpper {
        tickIdx
      }
      liquidity
      depositedToken0
      depositedToken1
      withdrawnToken0
      withdrawnToken1
      collectedFeesToken0
      collectedFeesToken1
      transaction {
        id
        timestamp
      }
    }
  }
`

/**
 * Query to list V3 positions by owner
 * Note: V3 positions are NFTs, identified by tokenId
 */
export const LIST_V3_POSITIONS_QUERY: DocumentNode = gql`
  query ListV3Positions($owner: String!, $first: Int!, $skip: Int!) {
    positions(where: { owner: $owner }, first: $first, skip: $skip, orderBy: "id", orderDirection: "desc") {
      id
      tokenId
      owner
      tickLower {
        tickIdx
      }
      tickUpper {
        tickIdx
      }
      liquidity
      pool {
        id
        feeTier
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
        sqrtPrice
        tick
        totalValueLockedUSD
        totalValueLockedToken0
        totalValueLockedToken1
      }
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
      depositedToken0
      depositedToken1
      withdrawnToken0
      withdrawnToken1
      collectedFeesToken0
      collectedFeesToken1
      transaction {
        timestamp
        blockNumber
      }
    }
  }
`
