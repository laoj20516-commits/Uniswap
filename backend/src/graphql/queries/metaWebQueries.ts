/**
 * Meta / OG / 分享图用的精简 GraphQL 文档（进程内 execute，见 metaWebDataService）。
 *
 * IDE 校验：根目录 `.graphqlrc.yml` 的 `backend-meta-web` 工程（documents 仅此文件 + schema 为
 * `packages/uniswap/.../uniswap-data-api/schema.graphql`）。勿归入 `backend` 工程的 subgraph-api，否则会误报。
 *
 * 与后端对外 schema 一致（`backend/src/graphql/schema.ts`）：
 * - `token(chain: Chain!, address: String): Token` — Query 根字段
 * - `v3Pool(chain: Chain!, address: EthereumAddress!): V3Pool`
 * - `v2Pair(chain: Chain!, address: EthereumAddress!): V2Pair`
 *
 * 前端完整页面查询见 `packages/uniswap/src/data/graphql/uniswap-data-api/web/token.graphql`（TokenWeb）、
 * `.../web/pool.graphql`（V3Pool / V2Pair + TokenPrice fragment）。
 * `project` 选用 **`logo { url }`**，与前端 TokenWeb / TokenPrice 一致（`TokenProject.logo`）；meta 侧不再单独依赖已弃用的 `logoUrl` 字段。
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
