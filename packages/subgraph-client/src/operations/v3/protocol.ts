/**
 * V3 协议层子图操作（uniswapDayDatas、factories、bundles）。
 * 与 `query-root-v3-protocol-query-extend.graphql` 中协议 Query 根字段一致（无 introspection 时拼在 `query-root-v3.graphql` 之后；有 introspection 时由 codegen 合并）。修改后请 `yarn workspace @laotl5342/subgraph-client codegen`。
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const GET_V3_PROTOCOL_VOLUME_QUERY: DocumentNode = gql`
  query GetV3ProtocolVolume($days: Int!) {
    uniswapDayDatas(
      first: $days
      orderBy: "date"
      orderDirection: "desc"
    ) {
      date
      volumeUSD
    }
  }
`

export const GET_V3_PROTOCOL_STATS_QUERY: DocumentNode = gql`
  query GetV3ProtocolStats($days: Int!) {
    uniswapDayDatas(
      first: $days
      orderBy: "date"
      orderDirection: "desc"
    ) {
      date
      volumeUSD
      tvlUSD
    }
  }
`

export const GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY: DocumentNode = gql`
  query GetV3FactoriesAndBundlesEth($first: Int!) {
    factories(first: $first) {
      id
      poolCount
      txCount
      totalVolumeUSD
    }
    bundles(first: $first) {
      id
      ethPriceUSD
    }
  }
`
