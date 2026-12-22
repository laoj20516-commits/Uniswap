import { graphQLConfig } from '../../config/graphql.js'

/**
 * 与 {@link graphQLConfig.minUsableSubgraphPoolPrice} 一致；由环境变量 `MIN_USABLE_SUBGRAPH_POOL_PRICE` 配置（默认 `1e-6`）。
 * 见 `backend/src/config/graphql.ts`。
 */
export const BACKEND_MIN_USABLE_SUBGRAPH_POOL_PRICE = graphQLConfig.minUsableSubgraphPoolPrice
