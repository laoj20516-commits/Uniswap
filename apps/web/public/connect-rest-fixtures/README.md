# Connect REST explore fixtures（静态 JSON）

与 **`REACT_APP_CHART_PRICE_FIXTURE`** 类似，设 **`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true`** 时，**按链**（如 `chainId: "1"`）的 `useExploreStatsQuery` / `useProtocolStatsQuery` / `useTokenRankingsQuery` 从本目录 **fetch** JSON，不打对应 **`/v2`**。**`chainId === ALL_NETWORKS`**（全链聚合）时 **始终走 live `/v2`**，与顶部协议统计同源。

## 准备文件

在仓库根执行：

```bash
yarn workspace uniswap generate:connect-rest-fixtures
```

推荐用脚本按 **`connectRestFixtures.manifest.json`** 的 `outFile` 一次性复制（仓库根执行）：

```bash
yarn workspace uniswap generate:connect-rest-fixtures
yarn workspace uniswap copy:connect-rest-fixtures-to-web
```

或手动复制 `packages/uniswap/src/data/rest/fixtures/generated/*.json` 到本目录，**文件名须与 manifest 中 `outFile` 一致**。

全链聚合 Explore 页 **不再** 使用本目录下的 `*.ALL_NETWORKS.json`（避免巨型 JSON 与 `/v2` 数据不一致）；需全链数据时请 **`yarn workspace backend dev`**（或等价）保证 **`/v2`** 可用。若离线仍要看「伪全链」单链表，可设 **`REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS=true`**（把聚合请求映射到 `*.chain1.json`）。

## 环境变量

| 变量 | 说明 |
|------|------|
| `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` | `true` / `1` 开启 |
| `REACT_APP_CONNECT_REST_FIXTURE_BASE_URL` | 可选；默认当前页 `origin + /connect-rest-fixtures`。勿与访问地址混用 `localhost` / `127.0.0.1`（不同源会导致 fixture `fetch` 读不到 body）；代码会自动把显式 base 的主机对齐到当前页 origin。 |
| `REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS` | 可选；为 `true` / `1` 时，聚合 `ALL_NETWORKS` 也走磁盘 **`*.chain1.json`**（非真实全链）；默认关闭时聚合走 **live `/v2`** |

## 体积

`ExploreStats.chain1.json` 可能非常大；默认 **不提交** 到 git（见本目录 `.gitignore`），本地生成即可。
