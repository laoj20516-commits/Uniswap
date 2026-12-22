# 生成历史价格数据脚本说明

## 概述

`generateHistoricalPriceData.ts` 将代币历史价格写入 `backend/src/web/historicalPrice.json`，供 `tokenMarketService` / TDP 图表读取。

**生产对齐（推荐，tier C 默认）：** 当 `TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true` 时，脚本与运行时一致，通过官方 interface GraphQL **`TokenPrice`**（`upstreamTokenPriceGateway`）拉取 OHLC / priceHistory，与 app.uniswap.org 图表同源。

**遗留模式（tier A/B）：** 上游关闭时使用 CoinGecko `market_chart`，**与生产不一致**，仅作离线兜底。

## 相关命令

| 命令 | 用途 |
|------|------|
| `yarn generate:historical-price-data` | 遍历 `localTokens.json`，增量写入 `historicalPrice.json` |
| `yarn backfill:historical-price-upstream` | 仅预热 TDP 关键代币（`tokenChartWarmupCatalog`），同源上游网关 |

两者共享 `historicalPriceUpstreamBackfillCore.ts` 的上游拉取逻辑。

## 前置条件（上游模式）

`.env.defaults`（tier C）已包含：

- `TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true`
- `TOKEN_MARKET_UPSTREAM_GRAPHQL_URL`（默认 `https://graphql.interface.gateway.uniswap.org/v1/graphql`）

需要可访问官方 gateway 的网络。

## 使用方法

```bash
cd backend
yarn generate:historical-price-data
```

或仅预热图表关键代币：

```bash
yarn backfill:historical-price-upstream
yarn backfill:historical-price-upstream --dry-run
yarn backfill:historical-price-upstream --chain ETHEREUM --duration DAY
```

## 配置文件

`backend/src/scripts/generateHistoricalPriceData.config.json`：

```json
{
  "batchSize": 10,
  "delayBetweenBatches": 2000,
  "maxDays": 365,
  "incrementalUpdate": true,
  "minDataPointsRequired": 3,
  "progressBar": true,
  "chains": {
    "ETHEREUM": { "enabled": true, "priority": 1 }
  }
}
```

- **maxDays**：上游模式下映射为 `DAY` / `WEEK` / `MONTH` / `YEAR` 多 duration 合并（与 `upstreamDurationsForMaxDays` 一致）
- **minDataPointsRequired**：须 **≥ 3**（与 Web TDP `checkDataQuality` 一致）
- 上游模式自动将 `batchSize` 降为 1、`delayBetweenBatches` 至少 500ms，避免 gateway 限流

## 与前端 TDP 的约定

- 后端 `getTokenPriceHistory` / `getTokenOHLC` 优先读 `historicalPrice.json`；不足时再走上游网关（运行时）或合成价。
- 折线图至少 **3** 个有效点，否则显示「缺少图表数据」。
- 原生代币存储键使用 `getNativeAddress(chain)`；保存前会镜像到 wrapped native 键（与 GraphQL 地址归一化一致）。

## 输出格式

```json
{
  "1": {
    "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee": [
      { "timestamp": 1737244800, "price": 3200.0 }
    ]
  }
}
```

- 顶层键：`chainId`（字符串）
- 二层键：小写 token 地址
- 元素：`{ timestamp, price }`（秒级 Unix 时间戳）

## 工作原理

1. 读取脚本配置与现有 `historicalPrice.json`（增量模式）
2. 从 `localTokens.json` 过滤待更新代币
3. **上游模式：** `fetchUpstreamHistoricalPointsForToken` → 官方 `TokenPrice` GraphQL（与 `upstreamTokenPriceGateway` 相同）
4. **遗留模式：** CoinGecko `market_chart`（`HistoryDuration.Year`）
5. 合并去重后写入 `historicalPrice.json`（自动备份 + native→wrapped 镜像）

## 注意事项

1. **不要指望 subgraph `priceUSD`**：本脚本已不再使用 subgraph；旧 README 中的 subgraph 说明已废弃。
2. 生产对齐请保持 tier C 且 `TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true`。
3. 定期增量运行以保持价史新鲜（默认 7 天过期阈值）。

## 与 generateHistoricalTVLData 的区别

| 特性 | generateHistoricalTVLData | generateHistoricalPriceData |
|------|---------------------------|-----------------------------|
| 数据 | TVL | 价格 |
| 生产源 | 本地/子图等 | 官方 TokenPrice 网关（tier C） |
| 输出文件 | `historicalTVL.json` | `historicalPrice.json` |
