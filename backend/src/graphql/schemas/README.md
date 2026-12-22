# Backend GraphQL schemas

## 前后端对外契约（与 `apps/web` / `packages/uniswap` 一致）

| 产物 | 作用 |
|------|------|
| **`packages/uniswap/src/data/graphql/uniswap-data-api/schema.graphql`** | **唯一契约源**：`/v1/graphql` 的 SDL（Query 上 `token(chain, address)`、`v3Pool`、`v2Pair` 等）。 |
| **`backend/src/graphql/schema.ts`** | 由 `yarn generate:backend-schema`（`backend/scripts/generate-backend-schema.js`）从前端 `schema.graphql` **生成**，勿手改。 |
| **`backend/src/types/graphql*.ts`** | `yarn sync:graphql-types` 与前端 codegen 对齐的 TS 类型。 |

发布前/本地开发：`backend` 的 `predev` / `build` 会跑 `sync:graphql` + `generate:backend-schema`，避免后端 SDL 与前端脱节。

## 与 `graphql/queries/interface` 的关系（必须一致）

后端侧凡涉及 **Uniswap Data API（interface）** 的 operation 文本，**唯一落点**为：

- **`backend/src/graphql/queries/interface/`**（见其中 **`manifest.json`**、`uniswap-data-api-mirror/`）
- 与 **`packages/uniswap/src/data/graphql/uniswap-data-api`** 由脚本保持树一致：  
  `yarn workspace backend sync:uniswap-data-api-graphql-mirror`  
  校验：`yarn workspace backend validate-interface-proxied-operations`

IDE 中这些镜像 `.graphql` 使用与前端相同的 **`uniswap-data-api/schema.graphql`** 校验，见根目录 **`.graphqlrc.yml`** 的 **`backend-interface-mirror`** 工程。  
**不要**用本目录的 **`subgraph-api.graphql`** 去校验 `queries/interface` 下的文档（那是另一套图）。

根目录 **`yarn validate:graphqlrc`** 会检查：`.graphqlrc.yml` 可加载、`backend` 工程 **exclude** 含 **`backend/src/graphql/queries/interface/**/*.ts`**、`backend-interface-mirror` 能加载镜像文档。

## 本目录其它文件

- **`subgraph-api.graphql`**  
  仅描述 **The Graph / 网关** 上的 `pool`、`tokens` 等，供 **`backend/src/graphql/queries/*.ts` 里发给子图的查询** 做 IDE 校验（见根目录 **`.graphqlrc.yml`** 的 **`backend`** 工程）。  
  **不是** 对外 `token(chain, …)` 那套 API，也 **不与** `queries/interface` 镜像混用 schema。

- **Meta / OG 查询**（`queries/metaWebQueries.ts`）  
  针对对外 API，在 `.graphqlrc.yml` 的 **`backend-meta-web`** 工程里用 **`packages/uniswap/.../uniswap-data-api/schema.graphql`** 校验；已从 `backend` 工程的 documents 中 **exclude**，避免误用 subgraph schema。  
  字段选择与 **`queries/interface/uniswap-data-api-mirror/web/`** 下 **`token.graphql`（TokenWeb）**、**`pool.graphql`（V3Pool / V2Pair + TokenPrice）** 等镜像文档对齐：`project.logo.url` 为主，`logoUrl` 仅作解析回退。

若 GraphQL 扩展仍按错误 schema 报错，请 **Developer: Reload Window** 或重载 GraphQL 项目。
