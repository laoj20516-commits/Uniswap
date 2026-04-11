/**
 * Meta / OG / 分享图用的精简 GraphQL 文档（进程内 execute，见 backend `metaWebDataService`）。
 *
 * **Schema：** `packages/uniswap/src/data/graphql/uniswap-data-api/schema.graphql`（与前端 uniswap-data-api 一致）。
 * **勿迁入** `@laotl5342/subgraph-client`：后者校验的是 The Graph 子图 SDL，与这些 Query 根字段（`token`、`v3Pool`、`v2Pair`）不兼容。
 *
 * IDE / GraphQL 扩展：与本包 `graphql/metaWebQueries.graphql` 镜像同步；`.graphqlrc.yml` → `backend-meta-web`。
 */
import { gql } from 'graphql-tag'
import type { DocumentNode } from 'graphql'

/** 对应 schema `token(chain:, address:)`；`address` 可空（原生币传 null）。 */
export const META_WEB_TOKEN_QUERY: DocumentNode = gql`
  query MetaWebToken($chain: Chain!, $address: String) {
    token(chain: $chain, address: $address) {
      id
      symbol
      name
      project {
        logo {
          url
        }
      }
    }
  }
`

/** 对应 schema `v3Pool(chain:, address:)`。 */
export const META_WEB_V3_POOL_QUERY: DocumentNode = gql`
  query MetaWebV3Pool($chain: Chain!, $address: EthereumAddress!) {
    v3Pool(chain: $chain, address: $address) {
      id
      token0 {
        id
        symbol
        name
        project {
          logo {
            url
          }
        }
      }
      token1 {
        id
        symbol
        name
        project {
          logo {
            url
          }
        }
      }
      feeTier
      protocolVersion
    }
  }
`

/** 对应 schema `v2Pair(chain:, address:)`。 */
export const META_WEB_V2_PAIR_QUERY: DocumentNode = gql`
  query MetaWebV2Pair($chain: Chain!, $address: EthereumAddress!) {
    v2Pair(chain: $chain, address: $address) {
      id
      token0 {
        id
        symbol
        name
        project {
          logo {
            url
          }
        }
      }
      token1 {
        id
        symbol
        name
        project {
          logo {
            url
          }
        }
      }
      protocolVersion
    }
  }
`
