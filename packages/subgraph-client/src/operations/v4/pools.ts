import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/** Top V4 pools — schema: uniswap-v4-subgraph + schema-extensions-v4 */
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
      poolDayData(first: 1, orderBy: date, orderDirection: desc) {
        date
        volumeUSD
      }
    }
  }
`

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
      poolDayData(first: 1, orderBy: date, orderDirection: desc) {
        date
        volumeUSD
      }
    }
  }
`
