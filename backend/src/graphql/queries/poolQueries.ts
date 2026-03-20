/**
 * Shared GraphQL queries for pool operations
 *
 * Centralized query definitions to avoid duplication and ensure consistency
 */

import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/**
 * Query to get a single pool by ID
 */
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
 * Query to get top pools by TVL
 */
export const GET_TOP_POOLS_QUERY: DocumentNode = gql`
  query GetTopPools($first: Int!, $skip: Int!) {
    pools(
      first: $first
      skip: $skip
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
      where: { totalValueLockedUSD_gt: "0" }
    ) {
      id
      createdAtTimestamp
      feeTier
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
      txCount
      totalValueLockedToken0
      totalValueLockedToken1
      totalValueLockedUSD
      volumeUSD
    }
  }
`

/**
 * Simplified query for top pools without priceUSD field
 * Used as fallback when subgraph doesn't support priceUSD in Token type
 */
export const GET_TOP_POOLS_SIMPLE_QUERY: DocumentNode = gql`
  query GetTopPoolsSimple($first: Int!, $skip: Int!) {
    pools(
      first: $first
      skip: $skip
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
      where: { totalValueLockedUSD_gt: "0" }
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
 * Query to get pool ticks (liquidity distribution)
 */
export const GET_POOL_TICKS_QUERY: DocumentNode = gql`
  query GetPoolTicks($poolId: ID!, $first: Int!, $skip: Int!) {
    ticks(
      where: { poolAddress: $poolId }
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
 * V2 Pair Queries
 */

/**
 * Query to get a single V2 pair by ID
 */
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
 * Query to get top V2 pairs by TVL
 */
export const GET_TOP_V2_PAIRS_QUERY: DocumentNode = gql`
  query GetTopV2Pairs($first: Int!, $skip: Int!) {
    pairs(
      first: $first
      skip: $skip
      orderBy: "reserveUSD"
      orderDirection: "desc"
      where: { reserveUSD_gt: "0" }
    ) {
      id
      createdAtTimestamp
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
      reserve0
      reserve1
      reserveUSD
      volumeUSD
      txCount
    }
  }
`

/**
 * Simplified query for top V2 pairs without priceUSD field
 * Used as fallback when subgraph doesn't support priceUSD in Token type
 */
export const GET_TOP_V2_PAIRS_SIMPLE_QUERY: DocumentNode = gql`
  query GetTopV2PairsSimple($first: Int!, $skip: Int!) {
    pairs(
      first: $first
      skip: $skip
      orderBy: "reserveUSD"
      orderDirection: "desc"
      where: { reserveUSD_gt: "0" }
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
 * V4 Pool Queries
 */

/**
 * Query to get a single V4 pool by ID
 */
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
 * Query to get top V4 pools by TVL
 */
export const GET_TOP_V4_POOLS_QUERY: DocumentNode = gql`
  query GetTopV4Pools($first: Int!, $skip: Int!) {
    pools(
      first: $first
      skip: $skip
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
      where: { totalValueLockedUSD_gt: "0" }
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
        priceUSD
      }
      token1 {
        id
        symbol
        name
        decimals
        priceUSD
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
 * Simplified query for top V4 pools without priceUSD field
 * Used as fallback when subgraph doesn't support priceUSD in Token type
 */
export const GET_TOP_V4_POOLS_SIMPLE_QUERY: DocumentNode = gql`
  query GetTopV4PoolsSimple($first: Int!, $skip: Int!) {
    pools(
      first: $first
      skip: $skip
      orderBy: "totalValueLockedUSD"
      orderDirection: "desc"
      where: { totalValueLockedUSD_gt: "0" }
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
 * Query to get V4 pools for a token pair
 */
export const GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY: DocumentNode = gql`
  query GetV4PoolsForTokenPair($token0: Bytes!, $token1: Bytes!) {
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
 * Position Queries
 */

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

