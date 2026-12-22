# 本地数据环境分档（LOCAL_DATA_TIER）

后端在入口 `src/index.ts` 最先加载 `src/config/loadEnvWithTier.ts`：读取仓库根 `.env.defaults` 后调用 `applyLocalDataTierFromEnv()`，按 `LOCAL_DATA_TIER` 覆写 `process.env`（幂等一次）。

非 HTTP 入口（单独 `tsx` 脚本）若自行 `dotenv.config`，请在 `dotenv` 之后调用：

```ts
import { applyLocalDataTierFromEnv } from './config/applyLocalDataTier.js'
applyLocalDataTierFromEnv()
```

或改为 `import '../config/loadEnvWithTier.js'`（注意避免重复 dotenv 时路径一致）。

## 分档说明

| 档位 | 场景 | 行为概要 |
|------|------|----------|
| **A** | 开发 / 半离线（默认开发） | `USE_LOCAL_ONLY=true`；Explore 允许价格历史走 GraphQL 回退；Boosted APR 开启；**`GET_POSITION_USE_SUBGRAPH=false`**（ConnectRPC GetPosition 不打子图；外部 API 仍由 `GET_POSITION_USE_EXTERNAL_API` 等决定）。 |
| **B** | 严格本地 / CI 无子图 | 见下节「档 B 数据源」：`USE_LOCAL_ONLY`、Explore 关 GraphQL 价格回退与 Boosted APR；并统一关闭未挂钩 `USE_LOCAL_ONLY` 的交易子图、GetPosition/GetRewards 外部 API 等。 |
| **C** | 生产对齐 | 本模块**不**自动改 env；自行设置 `USE_LOCAL_ONLY`、`EXPLORE_STATS_*` 等与线上一致。 |

未设置 `LOCAL_DATA_TIER` 时：不应用分档，仅以 `.env.defaults` / 环境变量为准。

## 档 A 与 GetPosition 子图

`LOCAL_DATA_TIER=A` 时除上表外，会设置 **`GET_POSITION_USE_SUBGRAPH=false`**，与 `getPositionConfig` 默认值（true）无关；若需仓位走子图，请用 **`LOCAL_DATA_TIER=C`** 并自行配置，或不用分档仅改 env。

## 档 B 额外关闭的数据源（`applyTierBStrictDataSourceEnv`）

`LOCAL_DATA_TIER=B` 时，除上表 Explore 相关项外，还会在 `applyLocalDataTier.ts` 中**显式**写入：

| 变量 | 值 | 对应配置 |
|------|-----|----------|
| `TRANSACTIONS_USE_SUBGRAPH` | `false` | `transactionsConfig.ts`（默认不读 `USE_LOCAL_ONLY`） |
| `GET_POSITION_USE_SUBGRAPH` | `false` | `getPositionConfig.ts` |
| `GET_POSITION_USE_EXTERNAL_API` | `false` | 同上，关闭 api.uniswap.org 等外部拉取 |
| `GET_POSITION_API_ENABLED` | `false` | 同上 |
| `GET_REWARDS_USE_EXTERNAL_API` | `false` | `getRewardsConfig.ts`（与档 B 下已关的 Boosted APR 一致，避免 rewards 再走外部 API） |
| `GET_REWARDS_API_ENABLED` | `false` | 同上 |

档 **A** 不会修改上述变量；仍由 `.env.defaults` 或你手动 export 决定。档 **C** 不写任何分档覆盖。

可选：`LOCAL_DATA_TIER_B_SKIP_PRICE_HISTORY=true` 时另设 `EXPLORE_STATS_INCLUDE_PRICE_HISTORY=false`（与此前一致）。

## 与子图 / pool 回退的关系

- `USE_LOCAL_ONLY=true` 时，`poolServiceConfig` 的 `POOL_SERVICE_FALLBACK_TO_SUBGRAPH` 在未显式设置时默认为 **false**（见 `graphql/services/config/poolServiceConfig.ts`）。
- `LIST_POOLS_USE_SUBGRAPH` 在未显式设置且 `USE_LOCAL_ONLY=true` 时默认为 **false**（见 `listPoolsConfig.ts`）。

`LIST_POOLS_*` / `GET_POOL_*` / `GET_PAIR_*` / `LIST_POSITIONS_*` / `POOL_SERVICE_*` 等在 **`USE_LOCAL_ONLY=true`（档 A/B 均会设）** 且未显式设置对应 env 时，多数已在各自 `load*Config` 内默认关闭子图。档 **B** 补上的 **`TRANSACTIONS_*`、GetPosition、GetRewards** 属于此前**未**挂钩 `isLocalDataOnlyMode()` 的缺口。

完整「无外网 / 无 The Graph」仍需核对 **GraphQL resolver、tokenMarket、assetActivity** 等是否另有 HTTP 回退；见各服务源码与 env。

## 数据与图表预期

更完整的「数据管线 + Explore 过滤 + K 线/APR 边界」见 **[EXPLORE_LOCAL_DATA_PARITY.md](./EXPLORE_LOCAL_DATA_PARITY.md)**。

运维侧 **单链 vs `ALL_NETWORKS` 负载、缓存分桶、TTL、缓解手段** 见 **[EXPLORE_STATS_OPERATIONS.md](./EXPLORE_STATS_OPERATIONS.md)**（与 `.env.defaults` 中 Explore Stats 注释互补）。

- **关 GraphQL 价格回退**（档 B）后，K 线依赖本地 JSON / `tokenMarketService` 本地路径；若 JSON 无内嵌历史，图表可能为空——属预期，需跑 `yarn sync:local-data-pipeline` / `consolidate` 等补数或接受无图。
- **多周期成交量**：Explore 在纯本地路径可能对部分周期填 `0`（见 `exploreStatsService.ts` 注释）；补全需在统一数据源中提供字段或调整产品预期。

## 自动化与验收

- 推荐定期执行：`yarn workspace backend sync:local-data-pipeline`（或 monorepo 等价脚本）保持 `unifiedDataSource` / `localPools` 与策略一致。
- Explore 代币/池 JSON 覆盖率：`yarn workspace backend validate:explore-local-data`（可加 `--strict`），与 `exploreStatsTokenFilter` 规则一致。
- 单元测试：`applyLocalDataTier.test.ts`、`exploreStatsTokenFilter.test.ts`。
- 更重的「无子图」集成测试：在 CI 中设置 `LOCAL_DATA_TIER=B` 与 fixture JSON，对 ConnectRPC ExploreStats / GraphQL / quote 做专项 job（可按需追加）。
