# Explore 统计与本地数据

`getExploreStats` 从 **localPools / localTokens（及 unified 合并结果）** 读池与币。

**与线上面貌差异、无子图时的字段要求、校验命令**：见 [backend/docs/EXPLORE_LOCAL_DATA_PARITY.md](../../docs/EXPLORE_LOCAL_DATA_PARITY.md)。合并后建议：`yarn validate:explore-local-data`。

## 价历（charts）

走 `getTokenPriceHistory`，本地优先级为：

1. `backend/src/web/historicalPrice.json`
2. `unifiedDataSource.json` 内 `historical.price`（由 **consolidate** 从 `historicalPrice.json` 拷入）

若两者皆无点列，才会在配置允许时走 GraphQL/CoinGecko（慢）。

## Project / 元数据（logo、name、project.tokens）

运行时仍会调用 `getMultipleTokenProjectData`；若 `localTokens.json` 里 **project**、**logoURI**、**market.token** 等已较完整，可减少外部请求。

**预拉取（与 prepare 流水线一致）：**

1. `yarn generate:token-info-from-rpc` — 扫描各数据源地址，RPC 拉 symbol/name/decimals，写入 `tokenInfoFromRpc.json`
2. `yarn enrich:local-tokens-from-rpc` — 把 RPC 结果合并进 `localTokens.json`（含 `project.id/name/description/tokens`、`market.token` 等）

需可用 EVM RPC（与 `generateTokenInfoFromRpc` 相同环境要求）。

## Market 价量 / TVL（`market.price`、`volume24H` 等）

**`yarn enrich:local-tokens-market`**（`enrichLocalTokensMarketFromSources.ts`）：按子图 → CoinGecko（可选）→ localPools → **historicalPrice 最新点** 等优先级补齐 `localTokens` 的市价字段。放在 **价历生成之后** 跑，才能用刚更新的 `historicalPrice.json`。

需子图 URL / 可选 `ENABLE_COINGECKO_PRICE_API`；见脚本头注释。

## 推荐：一键准备

在 `backend/` 目录：

```bash
yarn prepare:explore-stats-local-data
```

顺序：**project**（`generate:token-info-from-rpc` → `enrich:local-tokens-from-rpc`）→ **价历**（`generate:historical-price-data`）→ **market**（`enrich:local-tokens-market`）→ **consolidate**。

合并前从 V4 子图把 `rewardsCampaign` 写入 `localPools.json`（需可访问各链 V4 subgraph；仅子图，不调官方 Pools API）：

```bash
yarn prepare:explore-stats-local-data --pull-v4-rewards
```

或仅 consolidate：`yarn consolidate:unified-data-source:with-v4-rewards`。并发：`CONSOLIDATE_V4_REWARDS_CONCURRENCY`（默认 4）。

跳过 RPC project：

```bash
yarn prepare:explore-stats-local-data --skip-project-prefetch
```

跳过子图/CoinGecko market（价历仍跑、再 consolidate）：

```bash
yarn prepare:explore-stats-local-data --skip-market-enrich
```

已有 `historicalPrice.json`、只合并 unified：

```bash
yarn prepare:explore-stats-local-data --skip-historical-fetch
```

组合：仅合并（其余都已准备好）：

```bash
yarn prepare:explore-stats-local-data --skip-project-prefetch --skip-historical-fetch --skip-market-enrich
```

仅查看将执行什么：

```bash
yarn prepare:explore-stats-local-data --dry-run
```

## 与 `yarn maximize:local-data` 的关系

`localDataMaximizePipeline` 在 **首次 consolidate 之前** 已插入（均为可选，`--quick` 跳过）：

- `generate:token-info-from-rpc` → `enrich:local-tokens-from-rpc`（project）
- `generate:historical-price-data`（价历）
- `enrich:local-tokens-market`（market）

与 `yarn prepare:explore-stats-local-data` 的 **[project] → [price] → [market] → [merge]** 顺序一致。

## 仍由运行时计算的部分

- 池/币 **API 形状**（`PoolStats` / `TokenStats`）的映射、排序、Top N
- **ALL_NETWORKS** 多链聚合
- **TokenProject** 中仅靠 subgraph/CDN 的部分（若 local 仍缺 logo URL）
- **Boosted APR**（`includeBoostedApr`）仍依赖 rewards 路径

价历与 RPC 能落地的 project 字段，应通过 **prepare / maximize + consolidate** 在离线任务中完成，减轻 Explore 首包耗时。
