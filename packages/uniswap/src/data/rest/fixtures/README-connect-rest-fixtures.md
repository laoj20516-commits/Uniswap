# ConnectRPC `/v2` REST fixtures（官方快照）

与 **`apps/web/src/components/Charts/data.json`** 的生成思路一致：从**官方**拉取与线上相同协议的响应，写入本目录下的 JSON，供离线对照、Storybook、或本地 mock（可选接入）。

## 与 `base.ts` / `setupProxy.js` 的关系

- **`packages/uniswap/src/data/rest/base.ts`**：`getConnectRpcBaseUrl()` 在本地为 `当前页 origin + /v2`，生产为相对 `/v2` 或 `apiBaseUrlV2Override`。
- **`apps/web/src/setupProxy.js`**：把浏览器的 **`/v2`** 代理到本地后端（后端再决定是否转发官方）。
- **本脚本**：直连 **`CONNECT_REST_FIXTURE_BASE_URL`**（默认 `https://interface.gateway.uniswap.org`），路径与 **`ENDPOINTS.md`** 一致，查询串为 Connect 的 **`connect=v1&encoding=json&message=…`**（与 `apps/web/scripts/generate-sitemap.js` 相同）。

## 用法

```bash
# 仅 manifest 里 enabled: true 的条目（默认：单链 chainId=1 的三条）
yarn workspace uniswap generate:connect-rest-fixtures

# 含 ALL_NETWORKS（体积大、耗时长）
yarn workspace uniswap generate:connect-rest-fixtures -- --all

# PoolsService 快照（manifest 里 `group: "pools"`；脚本在 Explore 仍用默认官方网关时，pools 自动打 `http://localhost:4000`，需先起后端）
yarn workspace uniswap generate:connect-rest-fixtures -- --pools

# 按 manifest 的 outFile 复制到 apps/web/public/connect-rest-fixtures/（供运行时 fetch）
yarn workspace uniswap copy:connect-rest-fixtures-to-web
# 只复制 manifest 里 enabled: true 且已生成的文件
yarn workspace uniswap copy:connect-rest-fixtures-to-web -- --only-enabled
# 若有 manifest 列出的文件缺失则退出码 1
yarn workspace uniswap copy:connect-rest-fixtures-to-web -- --strict
```

输出目录：`generated/`（内建 `.gitignore` 忽略 `*.json`，避免误提交巨大快照；需要入库时可删掉对应规则并提交）。

## 配置清单

编辑 **`connectRestFixtures.manifest.json`**：

- `path`：必须以 `/v2` 开头，与 `ENDPOINTS.md` 一致。
- `message`：与对应 `*_pb` 的 JSON 字段一致（如 `chainId`、`pageSize`）。
- `enabled`：默认是否拉取；`--all` 会拉取 **explore** 条目里未启用的（含 ALL_NETWORKS），**不会**自动拉取 `group: "pools"`。
- `group`：可选 `"pools"`。仅当 `--pools` 或 `CONNECT_REST_FIXTURE_INCLUDE_POOLS=1` 时拉取。

环境变量：

| 变量 | 说明 |
|------|------|
| `CONNECT_REST_FIXTURE_BASE_URL` | 默认 `https://interface.gateway.uniswap.org`（Explore 等） |
| `CONNECT_REST_FIXTURE_POOLS_BASE_URL` | 可选；仅 `group: "pools"`。未设且 BASE 为默认网关时脚本用 `http://localhost:4000` |
| `CONNECT_REST_FIXTURE_ORIGIN` | 默认 `https://app.uniswap.org`（部分网关校验 Origin） |
| `CONNECT_REST_FIXTURE_INCLUDE_ALL_NETWORKS=1` | 等同 `--all` |
| `CONNECT_REST_FIXTURE_INCLUDE_POOLS=1` | 等同 `--pools`（仅拉取 `group: "pools"` 条目） |
| `REACT_APP_CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER` | 设为 `1` / `true` 时，在 **development** 也对 `*.ALL_NETWORKS.json` 使用 Blob Worker 解析（默认关闭，避免 CRA 下 blob URL `ERR_CONNECTION_CLOSED` 导致 ExploreStats 挂起） |

## 输出格式

每个文件为：

```json
{
  "_meta": { "generatedAt", "fixtureId", "source", "path", "message" },
  "data": { … 官方 Connect JSON 体 … }
}
```

## 运行时走 fixture（与 Chart 价图一致）

1. 生成 JSON（见上文），复制到 **`apps/web/public/connect-rest-fixtures/`**（同目录 `README.md`）。
2. 设置 **`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true`**（或 `1`）。可选 **`REACT_APP_CONNECT_REST_FIXTURE_BASE_URL`** 覆盖默认的 `当前 origin + /connect-rest-fixtures`（勿混用 `localhost` 与 `127.0.0.1` 与当前页不同源；`getConnectRestFixtureBaseUrl` 会对显式 base 做回环主机对齐）。
3. `useExploreStatsQuery` / `useProtocolStatsQuery` / `useTokenRankingsQuery`：fixture 开启且存在对应 JSON 时通过 `fetch` 读盘，**不请求**对应 `/v2` RPC（与 `shouldServeExploreConnectRestFixtureForChainId` 一致）。`chainId === ALL_NETWORKS` 时会尝试 `ExploreStats.ALL_NETWORKS.json` 等；体积极大时见下文 Worker 与 **`REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS`**。

**排查「顶部统计有数、代币/资金池表一直骨架」**：

- 顶部 **24h 量 / TVL** 来自 **`useProtocolStatsQuery` → `ProtocolStats*.json`**；表格来自 **`useExploreStatsQuery` → `ExploreStats*.json`**（内含 `tokenStats` / pools 等）。两者是 **两次独立请求**，一边成功一边失败很常见。
- Fixture 下若 `ExploreStats.ALL_NETWORKS.json` 曾走 **Blob Worker**，Chrome 可能对 `blob:http://localhost:3000/…` 报 **`ERR_CONNECTION_CLOSED`**（控制台里像乱码 URL）。**development 默认已改为主线程 `fetch`**；若仍要 Worker，设 `REACT_APP_CONNECT_REST_FIXTURE_ALL_NETWORKS_WORKER=1`。
- **未开 fixture** 时：表格走 **Connect GET**（`uniswapGetTransport` 的 `useHttpGet: true`），长 URL 或代理/后端断开也会出现 `ERR_CONNECTION_CLOSED`；需保证 **`yarn web start` + 后端 :4000** 或只开 fixture 离线。

**`ALL_NETWORKS` 与体积**：若聚合 JSON 过大或难拉取，可设 **`REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS=true`**，把 `ALL_NETWORKS` 映射到 `*.chain1.json`（**非**真实全链聚合，见 `connectRestFixtureEnv.ts`）。

**TokenRankings fixture**：JSON 按 manifest 生成（当前含 `pageSize: 100`）；运行时 **不按** `input.pageSize` 换文件，若与线上参数不一致属预期。

**Pools fixture（同一 `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` + base URL）**：

1. 磁盘文件名 = **RPC 名 + protobuf 规范 `toJson` 的稳定哈希**（`GetPair.<hash>.json`、`GetPool.<hash>.json` …），与 `generate-connect-rest-fixtures` / `connectRestPoolsFixtureResolveOutFile.mjs` 一致（算法见 `connectRestPoolsFixtureHash.ts`）。
2. 运行时先拉取同目录 **`_fixture-index.json`**（由 generate 写入、copy 脚本复制）；**仅当** 计算出的 basename 出现在 index 里才 `fetch` 该 JSON，否则走 live `/v2`（无需手写「规范参数」白名单）。
3. 需要覆盖任意请求时：在 manifest 增加对应 `message` 行，跑 `--pools` 生成快照，再 copy。
4. **ListPositions 分页**：后端 `listPositionsService` 在仍有下一页时返回稳定 `nextPageToken`：`page_0_<nextSkip>`（`nextSkip` 为下一页 skip）。第一页无 `pageToken`；第二页 manifest 行与 `useGetPositionsInfiniteQuery` 第二页请求一致，须带与第一页 `data.nextPageToken` 相同的 `pageToken`（示例见 manifest `listPositions.vitalik.chain1.p20` / `listPositions.vitalik.chain1.p20.page2`）。若改 `pageSize`，须同步改 `pageToken` 中的 skip 段并重新生成两页快照。

涉及：`restFixtureBranch.ts`（统一 fixture 路由判断入口）、`useConnectRestFixtureFileIndex.ts`、`connectRestPoolsFixtureWire.ts`、`fetchConnectRestPoolsFixture.ts` 与各 pools hook（含 `useGetPositionsInfiniteQuery`、`useGetPositionsForPairs`）。

实现总览：`connectRestFixtureEnv.ts`、`fetchConnectRestExploreFixture.ts`、`fetchConnectRestFixtureWrappedData.ts`、上述 pools 模块与 explore / pools 各 hook。
