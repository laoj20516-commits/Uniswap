/**
 * V2 协议层子图操作（uniswapDayDatas、factories、uniswapFactories、bundles、tokens、launchedTokens）。
 * 依赖 `query-root-v2.graphql`、`query-root-v2-protocol-query-extend.graphql`、
 * `schema-extensions-v2-protocol-entity-extensions.graphql`、（无 introspection 时）`schema-extensions-v2-protocol-local-types.graphql`；修改后请
 * `yarn workspace @laotl5342/subgraph-client codegen`。
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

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
