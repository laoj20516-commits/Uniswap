import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/** Top V3 pools — schema: uniswap-v3-subgraph src/v3/schema.graphql */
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
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
      poolDayData(first: 1, orderBy: date, orderDirection: desc) {
        date
        volumeUSD
      }
    }
  }
`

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
      liquidity
      sqrtPrice
      tick
      token0Price
      token1Price
      poolDayData(first: 1, orderBy: date, orderDirection: desc) {
        date
        volumeUSD
      }
    }
  }
`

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
