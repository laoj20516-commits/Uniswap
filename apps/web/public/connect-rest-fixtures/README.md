# Connect REST explore fixtures（静态 JSON）

与 **`REACT_APP_CHART_PRICE_FIXTURE`** 类似，设 **`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true`** 时，`useExploreStatsQuery` / `useProtocolStatsQuery` / `useTokenRankingsQuery` 从本目录 **fetch** JSON，不再打 **`/v2`**。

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

`ALL_NETWORKS` 快照需先 `generate:connect-rest-fixtures -- --all`，再复制对应的 `*.ALL_NETWORKS.json`。

## 环境变量

| 变量 | 说明 |
|------|------|
| `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` | `true` / `1` 开启 |
| `REACT_APP_CONNECT_REST_FIXTURE_BASE_URL` | 可选；默认 `http://localhost:3000/connect-rest-fixtures`（当前页 origin） |

## 体积

`ExploreStats.chain1.json` 可能非常大；默认 **不提交** 到 git（见本目录 `.gitignore`），本地生成即可。
