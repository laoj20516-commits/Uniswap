/**
 * @laotl5342/subgraph-client
 *
 * GraphQL documents shared by backend (and optionally frontend).
 * Codegen schema: `introspection/schema-v*.graphql` if present, else repo subgraph SDL + query-root + extensions
 * (see `codegen.ts`). Refresh introspection: `yarn subgraph-client:fetch-introspection`.
 *
 * Run `yarn workspace @laotl5342/subgraph-client codegen` after changing operations or schemas.
 *
 * V2：池子根字段 `query-root-v2.graphql`；协议根字段 `query-root-v2-protocol-query-extend.graphql`；
 * 协议实体扩展 `schema-extensions-v2-protocol-entity-extensions.graphql`（introspection 路径）与 `schema-extensions-v2-protocol-local-types.graphql`（仅无 introspection 回退）。
 *
 * Volume Mainnet（Curve）：`operations/volumeMainnet/poolsSnapshots.ts`，schema 见 `volume-subgraphs` + `query-root-volume-mainnet.graphql`。
 */
export {
  GET_TOP_V2_PAIRS_QUERY,
  GET_TOP_V2_PAIRS_SIMPLE_QUERY,
} from './operations/v2/pairs.js'
export {
  GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_FACTORIES_AND_BUNDLES_NATIVE_QUERY,
  GET_V2_PROTOCOL_STATS_QUERY,
  GET_V2_PROTOCOL_VOLUME_QUERY,
  GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_NATIVE_QUERY,
  GET_V2_UNISWAP_FACTORIES_AND_TOKENS_QUERY,
} from './operations/v2/protocol.js'
export {
  GET_TOP_POOLS_QUERY,
  GET_TOP_POOLS_SIMPLE_QUERY,
  GET_POOL_TICKS_QUERY,
} from './operations/v3/pools.js'
export {
  GET_V3_PROTOCOL_VOLUME_QUERY,
  GET_V3_PROTOCOL_STATS_QUERY,
  GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY,
} from './operations/v3/protocol.js'
export { GET_TOP_V4_POOLS_QUERY, GET_TOP_V4_POOLS_SIMPLE_QUERY } from './operations/v4/pools.js'
export {
  GET_V4_PROTOCOL_VOLUME_QUERY,
  GET_V4_PROTOCOL_STATS_QUERY,
  GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY,
} from './operations/v4/protocol.js'
export { GET_VOLUME_MAINNET_POOLS_AND_SNAPSHOTS_QUERY } from './operations/volumeMainnet/poolsSnapshots.js'

/** Token 子图文档（市场、按 token 活动）；codegen 见 `schema-extensions-v*-token-*.graphql` */
export * from './operations/v2/tokens.js'
export * from './operations/v3/tokens.js'
export * from './operations/v4/tokens.js'

/** Backend subgraph documents (pools, pairs, positions); codegen against v2/v3/v4 schemas */
export * from './operations/v2/pairsExtended.js'
export * from './operations/v3/poolsExtended.js'
export * from './operations/v4/poolsExtended.js'
