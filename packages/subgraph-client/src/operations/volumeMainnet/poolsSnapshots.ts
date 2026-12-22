/**
 * Volume Mainnet（Curve volume subgraph）：`pools` + `dailyPoolSnapshots`。
 * Schema：`packages/volume-subgraphs/subgraphs/volume/schema.graphql` + `query-root-volume-mainnet.graphql`（见 `codegen.ts`）。
 * 托管示例：https://gateway.thegraph.com/api/subgraphs/id/6NkLKJQbjtpYir45Pvj61gvTkLeunEeEBFXGwisC35TB
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

export const GET_VOLUME_MAINNET_POOLS_AND_SNAPSHOTS_QUERY: DocumentNode = gql`
  query GetVolumeMainnetPoolsAndSnapshots($firstPools: Int!, $firstSnapshots: Int!) {
    pools(first: $firstPools) {
      id
      address
      platform {
        id
      }
      name
    }
    dailyPoolSnapshots(first: $firstSnapshots) {
      id
      pool {
        id
      }
      virtualPrice
      lpPriceUSD
    }
  }
`
