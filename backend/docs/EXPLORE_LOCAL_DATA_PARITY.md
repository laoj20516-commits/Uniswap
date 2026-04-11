# Explore / 本地数据：与线上面貌对齐的边界说明

在无 The Graph、无外部行情 API 的前提下，**无法仅靠代码**就与线上托管数据「数值完全一致」。要达到**可演示的完整 UI**（K 线、Boosted APR、多周期量、其它 GraphQL 路径），需要同时满足：

1. **JSON 里真有字段**（数据管线）  
2. **运行时关闭各类回退**（`LOCAL_DATA_TIER`、各 `*_USE_SUBGRAPH` / 外部 API，见 `LOCAL_DATA_TIERS.md`）  
3. **用校验与测试固化行为**（本页脚本 + `exploreStatsTokenFilter.test.ts`）

---

## 1. 数据源与合并顺序（与 `localDataService.ts` 注释一致）

| 类型 | 来源 |
|------|------|
| 代币 | `unifiedDataSource.json` → `localTokens.json` → stablecoins 覆盖 → `tokenlist.json`（及可选 default-token-list） |
| 池子 | `unifiedDataSource.pools` 与 **`localPools.json` 合并**（unified 优先、同池去重） |

**与前端静态资源一致**：修改 `apps/web/public/web` 后务必在仓库根执行：

```bash
yarn sync:public-web-to-backend-web
```

避免后端 `backend/src/web` 读到旧镜像。

---

## 2. Explore 代币列表：为何会「空 / 瘦」

`getExploreStats` 在排期前会用 **`tokenPassesExploreActivityFilter`**（实现于 `services/exploreStatsTokenFilter.ts`，与 `exploreStatsService` 共用）过滤代币：

至少满足其一且 **> 0**：

- 24h 成交量（`market.volume24H` / `market.volume` / `market.volumeUSD` / `volumeUSD` 等）
- TVL（`market.totalValueLocked` / `market.tvl` / `totalValueLockedUSD` 等）
- 有效价格（`market.price` / `price` / `priceUSD` 等）

若大量代币缺少 `market` 或上述字段，**不是代码坏了**，而是数据不满足筛选。  
补齐方式：`yarn prepare:explore-stats-local-data`（内含 RPC project、价历、market enrich、`consolidate`），或自行写 JSON。

---

## 3. K 线、多周期量、Boosted APR

| 能力 | 无子图/无外部时 |
|------|------------------|
| **K 线** | 依赖 `historicalPrice.json` 与/或 unified 内嵌 `historical.price`；`getTokenPriceHistory` 本地路径优先。档 B 关闭 `EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL` 后，无本地序列则图为空。 |
| **多周期 volume** | `includeMultiPeriodVolume` 为 true 时，缺字段周期常为 **0**（代码注释已说明）。要与线上一致需在数据源写入各周期或接受产品差异。 |
| **Boosted APR** | 依赖 rewards / 池子 `rewardsCampaign` 等；档 B 关 `EXPLORE_STATS_INCLUDE_BOOSTED_APR` 且 `GET_REWARDS_*` 外部 API 关闭。纯本地需在 `localPools` / unified 中写入奖励字段或跑带 `--pull-v4-rewards` 的 consolidate（仍会碰子图，仅管线阶段）。 |

---

## 4. 推荐管线命令

轻量（池/交易合并，不含价历 enrich）：

```bash
yarn workspace backend sync:local-data-pipeline
```

Explore 专项（价历 + market + consolidate，可能访问子图/CoinGecko，见脚本注释）：

```bash
yarn workspace backend prepare:explore-stats-local-data
```

完成后检查覆盖率：

```bash
yarn workspace backend validate:explore-local-data
yarn workspace backend validate:explore-local-data --strict
```

`--strict`：代币未通过率默认 **>15%** 或池子未通过率 **>25%** 时 `exit 1`；可用 `--max-token-fail-rate=` / `--max-pool-fail-rate=` 调整。

---

## 5. 环境分档

见 [LOCAL_DATA_TIERS.md](./LOCAL_DATA_TIERS.md)：`LOCAL_DATA_TIER=A|B|C` 与 `applyLocalDataTier.ts` 统一覆写 Explore、交易子图、GetPosition/GetRewards 等。

**全 GraphQL 路径**无外网：仍需逐个 resolver 核对（tokenMarket、assetActivity 等），不在 Explore 分档内一次性关完。

---

## 6. 测试

- `backend/src/services/exploreStatsTokenFilter.test.ts`：代币过滤规则  
- `backend/src/config/applyLocalDataTier.test.ts`：分档 env  
- 更重：CI 中 `LOCAL_DATA_TIER=B` + fixture JSON，对 ConnectRPC `exploreStats` / 关键 GraphQL query 做集成测试（可按需追加）
