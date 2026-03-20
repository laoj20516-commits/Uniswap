# GraphQL 子图配置使用情况

本文档说明 `[GraphQL] Configuration loaded` 中各项 URL 的**已用**与**待实现**代码位置。

---

## 1. v3Url (`UNISWAP_V3_SUBGRAPH_URL`) — 已实现

| 用途           | 文件 | 说明 |
|----------------|------|------|
| 代理转发       | `src/proxy-gateway.ts` | 使用 `graphQLConfig.UNISWAP_V3_SUBGRAPH_URL` 代理子图请求 |
| 按链 Apollo 客户端 | `src/graphql/client.ts` | `getSubgraphUrlForChain`（V3 或默认）、`createChainApolloClient`、`defaultHttpLink`、`defaultAuthLink` 均使用该 URL |
| 启动日志       | `src/graphql/server.ts` | 打印 Subgraph URL |

---

## 2. v2Url (`UNISWAP_V2_SUBGRAPH_URL`) — 已实现

| 用途           | 文件 | 说明 |
|----------------|------|------|
| V2 子图 URL    | `src/graphql/client.ts` | `getSubgraphUrlForChain(chain, ProtocolVersionEnum.V2)` 时使用；若未配置则回退到 `SUBGRAPH_URLS.v2` 按链或 V3 URL |

---

## 3. v4Url (`UNISWAP_V4_SUBGRAPH_URL`) — 已实现

| 用途           | 文件 | 说明 |
|----------------|------|------|
| V4 子图 URL    | `src/graphql/client.ts` | `getSubgraphUrlForChain(chain, ProtocolVersionEnum.V4)` 时使用；若未配置则回退到 `SUBGRAPH_URLS.v4` 按链或 V3 URL |

---

## 4. volumeMainnetUrl (`VOLUME_MAINNET_SUBGRAPH_URL`) — 已实现（离线拉取 + 合并）

| 用途           | 文件 | 说明 |
|----------------|------|------|
| 生成 JSON 数据源 | `src/scripts/generateVolumeMainnetDataSource.ts` | 使用 `graphQLConfig.VOLUME_MAINNET_SUBGRAPH_URL` 请求子图，写入 `src/web/volume-mainnet-subgraph-data.json` |
| 合并进统一数据源 | `src/scripts/consolidateDataSource.ts` | `DATA_SOURCE_FILES.volumeMainnetSubgraphData`、`loadExistingDataSources()`、主流程中 `unifiedData.volumeMainnetSubgraphData` |
| 类型定义         | `src/types/dataSource.types.ts` | `UnifiedDataSourceStructure.volumeMainnetSubgraphData` |

**说明**：运行时后端不实时查 volume 子图，而是使用已合并的 `unifiedDataSource.json`。通过 Query `subgraphDataSources` 合并返回 volume + crvUSD 数据。

---

## 5. crvusdMainnetUrl (`CRVUSD_MAINNET_SUBGRAPH_URL`) — 已实现

| 用途 | 文件 | 说明 |
|------|------|------|
| 生成脚本 | `src/scripts/generateCrvusdMainnetDataSource.ts` | 使用 `graphQLConfig.CRVUSD_MAINNET_SUBGRAPH_URL`，写出 `crvusd-mainnet-subgraph-data.json` |
| 合并 | `consolidateDataSource.ts` | 加载并写入 `unifiedData.crvusdMainnetSubgraphData` |
| 类型 | `dataSource.types.ts` | `UnifiedDataSourceStructure.crvusdMainnetSubgraphData` |

---

## 子图数据 API（合并返回）

- **后端**：仅暴露一个字段 `subgraphDataSources: AWSJSON`，resolver 从 `context.unifiedDataSourceStructure` 合并返回 `{ volumeMainnetSubgraphData, crvusdMainnetSubgraphData }`。
- **前端**：无需自定义 hook。执行 `yarn graphql:generate` 后直接使用 codegen 生成的 `useSubgraphDataSourcesQuery()`，取 `data?.subgraphDataSources`（若为字符串则按需 JSON.parse）。不需要 `packages/uniswap/src/data/graphql/uniswap-data-api/hooks/` 下的封装。

---

## 小结

- **v3 / v2 / v4**：已在 `graphql/client.ts` 与 `proxy-gateway.ts` 中使用。
- **volumeMainnet / crvusdMainnet**：离线脚本拉取 → 合并进 unified → 通过 `subgraphDataSources` 一次返回；前端用 `useSubgraphDataSourcesQuery` 即可。
