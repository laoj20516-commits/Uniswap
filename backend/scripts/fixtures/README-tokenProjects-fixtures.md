# TokenProjects GraphQL fixtures（官方快照）

与 **`packages/uniswap/src/data/rest/fixtures/README-connect-rest-fixtures.md`** 同一思路：从官方拉取与线上一致的 `TokenProjects` 响应，写入 JSON，供离线对照；本地侧可走 **进程内 `queryTokenProjects`**，无需 `:4000` HTTP。

## 用法

```bash
# 1) 生成官方快照（需 .env.defaults 中 INTERFACE_DATA_API_FORWARD_ENABLED 或 UNISWAP_API_KEY）
yarn workspace backend generate:tokenProjects-fixtures

# 2) 对比官方 vs 本地（无需起 backend；本地走 service 层）
yarn workspace backend compare:tokenProjects
```

输出目录：`backend/scripts/fixtures/generated/`

- `TokenProjects.<hash>.json` — 由 `contracts` 变量稳定哈希命名（与 Connect pools fixture 一致）
- `TokenProjects.mainnet-quick.official-reference.json` — **完整参考**（9 个 contract、含 `feeData` / `protectionInfo`，与 `CONTRACTS` 一致）
- `TokenProjects.mainnet-quick.json` — 固定别名（generate 产出），便于文档引用

## 环境变量

| 变量 | 说明 |
|------|------|
| `INTERFACE_DATA_API_FORWARD_ENABLED` | `true` 时优先后端 forwarder 拉官方（与 `fetch-official-tokenProjects.mjs` 相同） |
| `TOKEN_PROJECTS_UPSTREAM_ENABLED` | 与 `INTERFACE_DATA_API_FORWARD_ENABLED` 独立；`queryTokenProjects` 直连官方网关（base64 id、官方 logo），失败再回落本地。Tier A 自动 `true` |
| `UNISWAP_API_KEY` | 直连官方网关时的 `X-API-KEY` |
| `TOKEN_MARKET_UPSTREAM_GRAPHQL_URL` | 官方 GraphQL URL（默认 `graphql.interface.gateway.uniswap.org`） |
| `LOCAL_GRAPHQL_URL` | 对比时可选 HTTP 本地（默认 `http://127.0.0.1:4000/v1/graphql`）；失败则自动走进程内 service |
| `TOKEN_PROJECTS_FIXTURE_FILE` | 对比时指定官方 fixture 路径 |
| `TOKEN_PROJECTS_SKIP_LOCAL_HTTP` | `1` 时跳过 HTTP，仅用进程内 `queryTokenProjects` |

## 输出格式

```json
{
  "_meta": { "generatedAt", "fixtureId", "operationName", "source" },
  "data": [ … tokenProjects 数组 … ]
}
```

## 与 Connect REST fixture 的对应关系

| Connect REST | TokenProjects GraphQL |
|--------------|-------------------------|
| `generate:connect-rest-fixtures` | `generate:tokenProjects-fixtures` |
| `fetchConnectRestFixtureWrappedData` | `readTokenProjectsFixture` |
| `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` | 对比脚本 + 集成测试 `tokenProjectsResponseShape.integration.test.ts` |
| `apps/web/public/connect-rest-fixtures/` | 可选：将 `generated/*.json` 拷到静态目录供 Storybook（暂无默认接线） |

## 常见错误

- **Official TLS / socket disconnected**：在本机先跑 `generate:tokenProjects-fixtures`（forwarder），或从能访问网关的机器生成后提交/复制 `generated/`。
- **Local ECONNREFUSED :4000**：无需起服务；`compare:tokenProjects` 会 fallback 到 `queryTokenProjectsInProcess.ts`。
- **Forward 403**：在 `.env.defaults` 设置 `INTERFACE_DATA_API_FORWARD_ENABLED=true` 并重启 backend（仅 generate 需要 forward 时）。
