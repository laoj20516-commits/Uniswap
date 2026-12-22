/**
 * V4 协议层子图操作（uniswapDayDatas、poolManagers、bundles）。
 * 与 `query-root-v4-protocol-query-extend.graphql` 中协议 Query 根字段一致（无 introspection 时拼在 `query-root-v4.graphql` 之后；有 introspection 时由 codegen 合并）。修改后请 `yarn workspace @laotl5342/subgraph-client codegen`。
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const GET_V4_PROTOCOL_VOLUME_QUERY: DocumentNode = gql`
  query GetV4ProtocolVolume($days: Int!) {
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

export const GET_V4_PROTOCOL_STATS_QUERY: DocumentNode = gql`
  query GetV4ProtocolStats($days: Int!) {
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

export const GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY: DocumentNode = gql`
  query GetV4PoolManagersAndBundlesEth($first: Int!) {
    poolManagers(first: $first) {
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
