/**
 * V4 pool + position operations for backend. Codegen: uniswap-v4-subgraph schema.
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const GET_V4_POOL_QUERY: DocumentNode = gql`
  query GetV4Pool($poolId: ID!) {
    pool(id: $poolId) {
      id
      createdAtTimestamp
      createdAtBlockNumber
      feeTier
      tickSpacing
      hooks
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
 * Query to get rewards campaign for a single V4 pool.
 * Uses activeRewardsCampaign when available and falls back to active rewardsCampaigns.
 */
export const GET_V4_POOL_REWARDS_QUERY: DocumentNode = gql`
  query GetV4PoolRewards($poolId: ID!) {
    pool(id: $poolId) {
      id
      activeRewardsCampaign {
        id
        boostedApr
        startTimestamp
        endTimestamp
        totalRewardAllocation
        distributedRewards
        status
        rewardToken
      }
      rewardsCampaigns(
        first: 1
        where: { status: "ACTIVE" }
        orderBy: "startTimestamp"
        orderDirection: "desc"
      ) {
        id
        boostedApr
        startTimestamp
        endTimestamp
        totalRewardAllocation
        distributedRewards
        status
        rewardToken
      }
    }
  }
`

/**
 * Query to get V4 pools for a token pair
 */
export const GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY: DocumentNode = gql`
  query GetV4PoolsForTokenPair($token0: Bytes!, $token1: Bytes!) {
    pools(
      where: {
        or: [
          { token0: $token0, token1: $token1, totalValueLockedUSD_gt: "0" }
          { token0: $token1, token1: $token0, totalValueLockedUSD_gt: "0" }
        ]
      }
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
    ) {
      id
      createdAtTimestamp
      feeTier
      hooks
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
 * Query to get V4 pool day data for volume calculations
 */
export const GET_V4_POOL_DAY_DATA_QUERY: DocumentNode = gql`
  query GetV4PoolDayData($poolId: ID!, $days: Int!) {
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
 * Query to get V4 pool hour data
 */
export const GET_V4_POOL_HOUR_DATA_QUERY: DocumentNode = gql`
  query GetV4PoolHourData($poolId: ID!, $hours: Int!) {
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
 * Query to get V4 pool swaps
 */
export const GET_V4_POOL_SWAPS_QUERY: DocumentNode = gql`
  query GetV4PoolSwaps($poolId: ID!, $first: Int!, $timestampCursor: Int) {
    swaps(
      where: { pool: $poolId, timestamp_lt: $timestampCursor }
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
      origin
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
    }
  }
`

/**
 * Query to get V4 pool modifyLiquiditys
 */
export const GET_V4_POOL_MODIFY_LIQUIDITYS_QUERY: DocumentNode = gql`
  query GetV4PoolModifyLiquiditys($poolId: ID!, $first: Int!, $timestampCursor: Int) {
    modifyLiquiditys(
      where: { pool: $poolId, timestamp_lt: $timestampCursor }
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
      amount
      sender
      origin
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
    }
  }
`

/**
 * Query to get V4 pool ticks (liquidity distribution)
 */
export const GET_V4_POOL_TICKS_QUERY: DocumentNode = gql`
  query GetV4PoolTicks($poolId: ID!, $first: Int!, $skip: Int!) {
    ticks(
      where: { pool: $poolId }
      orderBy: "tickIdx"
      orderDirection: "asc"
      first: $first
      skip: $skip
    ) {
      id
      tickIdx
      liquidityGross
      liquidityNet
      price0
      price1
    }
  }
`

/**
 * Query to get V4 swaps across all pools
 */
export const GET_V4_ALL_SWAPS_QUERY: DocumentNode = gql`
  query GetV4AllSwaps($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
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
 * Query to get V4 modifyLiquiditys across all pools
 */
export const GET_V4_ALL_MODIFY_LIQUIDITYS_QUERY: DocumentNode = gql`
  query GetV4AllModifyLiquiditys($first: Int!, $timestampCursor: Int, $timestampMin: Int) {
    modifyLiquiditys(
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
      amount0
      amount1
      amountUSD
      amount
      sender
      origin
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
    }
  }
`

/**
 * @deprecated Use GET_V4_ALL_SWAPS_QUERY instead
 * Query to get V4 transactions across all pools (legacy - only swaps)
 */
export const GET_V4_TRANSACTIONS_QUERY: DocumentNode = GET_V4_ALL_SWAPS_QUERY

/**
 * Query to get V4 position by tokenId
 * Note: V4 positions are NFTs, identified by tokenId
 */
export const GET_V4_POSITION_QUERY: DocumentNode = gql`
  query GetV4Position($tokenId: BigInt!) {
    position(id: $tokenId) {
      id
      tokenId
      owner
      origin
      createdAtTimestamp
    }
  }
`

/**
 * Query to get V4 position with pool meta for SSR meta tags
 * Includes pool token0/token1 for building position meta (title, image)
 */
export const GET_V4_POSITION_META_QUERY: DocumentNode = gql`
  query GetV4PositionMeta($tokenId: BigInt!) {
    position(id: $tokenId) {
      id
      tokenId
      pool {
        id
        feeTier
        token0 {
          id
          symbol
          name
        }
        token1 {
          id
          symbol
          name
        }
      }
    }
  }
`

/**
 * Query to list V4 positions by owner
 * Note: V4 positions are NFTs, identified by tokenId
 */
export const LIST_V4_POSITIONS_QUERY: DocumentNode = gql`
  query ListV4Positions($owner: String!, $first: Int!, $skip: Int!) {
    positions(where: { owner: $owner }, first: $first, skip: $skip, orderBy: "id", orderDirection: "desc") {
      id
      tokenId
      owner
      origin
      createdAtTimestamp
      pool {
        id
        poolId
        feeTier
        hooks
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
        sqrtPrice
        tick
        totalValueLockedUSD
        totalValueLockedToken0
        totalValueLockedToken1
      }
    }
  }
`
