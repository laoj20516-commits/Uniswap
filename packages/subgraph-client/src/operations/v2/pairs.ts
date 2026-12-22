import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/** Top V2 pairs by reserveUSD — schema: uniswap-v2-subgraph v2-tokens + schema-extensions-v2 */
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
      pairHourData(first: 24, orderBy: hourStartUnix, orderDirection: desc) {
        hourStartUnix
        hourlyVolumeUSD
      }
    }
  }
`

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
      pairHourData(first: 24, orderBy: hourStartUnix, orderDirection: desc) {
        hourStartUnix
        hourlyVolumeUSD
      }
    }
  }
`
