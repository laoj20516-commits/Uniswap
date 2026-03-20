/**
 * Shared GraphQL queries for protocol-level operations
 *
 * Centralized query definitions for protocol statistics and volume data
 */

import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/**
 * Query to get V2 protocol volume data from subgraph
 * V2 uses 'dailyVolumeUSD' field
 */
export const GET_V2_PROTOCOL_VOLUME_QUERY: DocumentNode = gql`
  query GetV2ProtocolVolume($days: Int!) {
    uniswapDayDatas(
      first: $days
      orderBy: "date"
      orderDirection: "desc"
    ) {
      date
      dailyVolumeUSD
    }
  }
`

/**
 * Query to get V3 protocol volume data from subgraph
 * V3 uses 'volumeUSD' field
 */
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

/**
 * Query to get V4 protocol volume data from subgraph
 * V4 uses 'volumeUSD' field
 * Note: Currently uses the same schema as V3, but kept separate for future flexibility
 */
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

/**
 * Query to get V2 protocol TVL and volume data from subgraph
 * Includes both TVL and volume for historical stats
 */
export const GET_V2_PROTOCOL_STATS_QUERY: DocumentNode = gql`
  query GetV2ProtocolStats($days: Int!) {
    uniswapDayDatas(
      first: $days
      orderBy: "date"
      orderDirection: "desc"
    ) {
      date
      dailyVolumeUSD
      tvlUSD
    }
  }
`

/**
 * Query to get V3 protocol TVL and volume data from subgraph
 * Includes both TVL and volume for historical stats
 */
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

/**
 * Query to get V4 protocol TVL and volume data from subgraph
 * Includes both TVL and volume for historical stats
 */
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

/**
 * @deprecated Use GET_V3_PROTOCOL_VOLUME_QUERY or GET_V4_PROTOCOL_VOLUME_QUERY instead
 * Kept for backward compatibility
 */
export const GET_V3_V4_PROTOCOL_VOLUME_QUERY: DocumentNode = GET_V3_PROTOCOL_VOLUME_QUERY

/**
 * V2 Subgraph: factories + bundles (native token price)
 * Use for health check or protocol stats. Bundle price field varies by subgraph:
 * - ethPriceUSD: Ethereum, Unichain Sepolia (1301 / ASTROCHAIN_SEPOLIA), most EVM chains
 * - nativePriceUSD: generic
 * - maticPriceUSD: Polygon (137)
 */

/** factories + bundles with ethPriceUSD (Ethereum / Unichain Sepolia 1301 / most EVM) */
export const GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY: DocumentNode = gql`
  query GetV2FactoriesAndBundlesEth($first: Int!) {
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

/** factories + bundles with nativePriceUSD (generic) */
export const GET_V2_FACTORIES_AND_BUNDLES_NATIVE_QUERY: DocumentNode = gql`
  query GetV2FactoriesAndBundlesNative($first: Int!) {
    factories(first: $first) {
      id
      poolCount
      txCount
      totalVolumeUSD
    }
    bundles(first: $first) {
      id
      nativePriceUSD
    }
  }
`

/** factories + bundles with maticPriceUSD (Polygon) */
export const GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY: DocumentNode = gql`
  query GetV2FactoriesAndBundlesMatic($first: Int!) {
    factories(first: $first) {
      id
      poolCount
      txCount
      totalVolumeUSD
    }
    bundles(first: $first) {
      id
      maticPriceUSD
    }
  }
`

/**
 * V2 Subgraph: uniswapFactories + bundles (for subgraphs that expose uniswapFactories instead of factories)
 * Same bundle fields as factories variants; use as fallback when factories query fails.
 */
/** uniswapFactories + bundles with ethPriceUSD */
export const GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY: DocumentNode = gql`
  query GetV2UniswapFactoriesAndBundlesEth($first: Int!) {
    uniswapFactories(first: $first) {
      id
      pairCount
      totalVolumeUSD
      totalVolumeETH
    }
    bundles(first: $first) {
      id
      ethPriceUSD
    }
  }
`

/** uniswapFactories + bundles with nativePriceUSD */
export const GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_NATIVE_QUERY: DocumentNode = gql`
  query GetV2UniswapFactoriesAndBundlesNative($first: Int!) {
    uniswapFactories(first: $first) {
      id
      pairCount
      totalVolumeUSD
      totalVolumeETH
    }
    bundles(first: $first) {
      id
      nativePriceUSD
    }
  }
`

/** uniswapFactories + bundles with maticPriceUSD */
export const GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY: DocumentNode = gql`
  query GetV2UniswapFactoriesAndBundlesMatic($first: Int!) {
    uniswapFactories(first: $first) {
      id
      pairCount
      totalVolumeUSD
      totalVolumeETH
    }
    bundles(first: $first) {
      id
      maticPriceUSD
    }
  }
`

/**
 * V2 Subgraph: uniswapFactories + tokens
 * For subgraphs that expose uniswapFactories (pairCount, totalVolumeUSD, totalVolumeETH) and tokens (id, symbol, name, decimals).
 */
export const GET_V2_UNISWAP_FACTORIES_AND_TOKENS_QUERY: DocumentNode = gql`
  query GetV2UniswapFactoriesAndTokens($firstFactories: Int!, $firstTokens: Int!) {
    uniswapFactories(first: $firstFactories) {
      id
      pairCount
      totalVolumeUSD
      totalVolumeETH
    }
    tokens(first: $firstTokens) {
      id
      symbol
      name
      decimals
    }
  }
`

/**
 * V3 Subgraph: factories + bundles (ethPriceUSD)
 * For probe/health check or native token price.
 * Example: https://gateway.thegraph.com/api/subgraphs/id/5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV
 */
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

/**
 * Uni V2 Base subgraph: uniswapFactories + launchedTokens
 * Different schema from standard Uniswap V2 (no bundles; uses globalMinuteDataCount, launchedTokens).
 * Subgraph: https://gateway.thegraph.com/api/subgraphs/id/5uduUsDuECn5mnBptTr9DLXendQ8JZip5Tzwuv4pWrBr
 */
export const GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY: DocumentNode = gql`
  query GetV2UniBaseFactoriesAndLaunchedTokens($firstFactories: Int!, $firstLaunchedTokens: Int!) {
    uniswapFactories(first: $firstFactories) {
      id
      globalMinuteDataCount
      globalTransferCount
      globalAgentTokenCount
    }
    launchedTokens(first: $firstLaunchedTokens) {
      id
      token
      pair
      creator
    }
  }
`

/**
 * V4 Subgraph: poolManagers + bundles (ethPriceUSD)
 * V4 uses poolManagers (not factories). For probe/health check or native token price.
 * Example: https://gateway.thegraph.com/api/subgraphs/id/DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G (Base)
 */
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

/**
 * Volume Mainnet subgraph: pools + dailyPoolSnapshots
 * Schema: pools (id, address, platform, name) and dailyPoolSnapshots (virtualPrice, lpPriceUSD).
 * Subgraph: https://gateway.thegraph.com/api/subgraphs/id/6NkLKJQbjtpYir45Pvj61gvTkLeunEeEBFXGwisC35TB
 */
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
