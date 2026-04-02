/**
 * @laotl5342/subgraph-client
 *
 * GraphQL documents shared by backend (and optionally frontend). Schemas are read from
 * packages/uniswap-v2-subgraph, uniswap-v3-subgraph, uniswap-v4-subgraph at codegen time.
 *
 * Run `yarn workspace @laotl5342/subgraph-client codegen` after changing operations or subgraph schemas.
 */
export {
  GET_TOP_V2_PAIRS_QUERY,
  GET_TOP_V2_PAIRS_SIMPLE_QUERY,
} from './operations/v2/pairs.js'
export {
  GET_TOP_POOLS_QUERY,
  GET_TOP_POOLS_SIMPLE_QUERY,
  GET_POOL_TICKS_QUERY,
} from './operations/v3/pools.js'
export { GET_TOP_V4_POOLS_QUERY, GET_TOP_V4_POOLS_SIMPLE_QUERY } from './operations/v4/pools.js'
