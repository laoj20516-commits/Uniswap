# 生成历史价格数据脚本说明

## 概述

`generateHistoricalPriceData.ts` 脚本用于从 subgraph 获取代币的历史价格数据，并保存到 `server/src/web/historicalPrice.json` 文件中。

## 功能特性

- ✅ 从 subgraph 获取历史价格数据（`tokenDayDatas.priceUSD`）
- ✅ 增量更新（只更新缺失或过期的数据）
- ✅ Schema 能力缓存（自动检测 subgraph 是否支持 `priceUSD` 字段）
- ✅ 进度条显示
- ✅ 批量处理（可配置批次大小和延迟）
- ✅ 错误处理和统计

## 使用方法

### 1. 直接运行脚本

```bash
npx tsx server/src/scripts/generateHistoricalPriceData.ts
```

### 2. 通过 npm 脚本运行（如果已配置）

```bash
npm run generate-historical-price
```

## 配置文件

脚本使用 `server/src/scripts/generateHistoricalPriceData.config.json` 进行配置：

```json
{
  "batchSize": 10,              // 每批处理的代币数量
  "delayBetweenBatches": 2000, // 批次之间的延迟（毫秒）
  "maxDays": 365,              // 最多获取多少天的历史数据
  "incrementalUpdate": true,   // 是否启用增量更新
  "minDataPointsRequired": 3,  // 最少需要的数据点数
  "progressBar": true,         // 是否显示进度条
  "chains": {                  // 链配置
    "ETHEREUM": {
      "enabled": true,
      "priority": 1
    },
    // ... 其他链
  }
}
```

### 配置说明

- **batchSize**: 每批处理的代币数量，建议 10-20
- **delayBetweenBatches**: 批次之间的延迟，用于避免 rate limiting，建议 2000ms
- **maxDays**: 最多获取多少天的历史数据，最大 365 天
- **incrementalUpdate**: 如果为 `true`，只更新缺失或过期的数据；如果为 `false`，重新获取所有数据
- **minDataPointsRequired**: 如果现有数据点数少于这个值，会重新获取
- **progressBar**: 是否显示进度条（需要安装 `cli-progress`）
- **chains**: 链配置，可以启用/禁用特定链，并设置优先级

## 与前端 Token 详情页图表（TDP）的约定

- **数据源**：`Token.market.priceHistory` 与 `Token.market.ohlc` 在后端均由 `historicalPrice.json`（及 `getLocalToken` 上的价格序列）推导；缺数据时图表会显示 “Missing chart data / 缺少图表数据”。
- **最少点数**：Web 端价格图要求至少 **3** 个有效点；本仓库 `generateHistoricalPriceData.config.json` 中的 **`minDataPointsRequired`** 应保持 **≥ 3**，与前端一致。
- **OHLC 质量**：后端 `getTokenOHLC` 会对过小价格使用更高小数精度并前向填充 0 值，避免蜡烛 `close` 大面积为 0 触发前端的无效 OHLC 分支。
- **补齐流程**：对缺失或稀疏的代币，在 `backend/` 下运行 `generateHistoricalPriceData`（并按需 `yarn sync:public-web-to-backend-web` 或你们的统一数据合并脚本），将新点写入 `historicalPrice.json` / `unifiedDataSource`。

## 输出格式

脚本会生成 `server/src/web/historicalPrice.json` 文件，格式如下：

```json
{
  "1": {
    DEFAULT_NATIVE_ADDRESS（见 server/src/constants/chainAddresses.ts）: [
      {
        "timestamp": 1737244800,
        "price": 3200.0
      },
      {
        "timestamp": 1737331200,
        "price": 3210.5
      }
    ]
  },
  "8453": {
    "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": [
      {
        "timestamp": 1737244800,
        "price": 0.9998
      }
    ]
  }
}
```

### 数据结构

- **顶层键**: `chainId` (字符串格式的数字，如 `"1"`, `"8453"`)
- **第二层键**: `tokenAddress` (代币地址，小写格式)
- **数组元素**:
  - `timestamp`: Unix 时间戳（秒）
  - `price`: 价格（数字）

## 工作原理

1. **加载配置**: 从 `generateHistoricalPriceData.config.json` 加载配置
2. **加载现有数据**: 如果启用增量更新，加载 `historicalPrice.json` 中的现有数据
3. **过滤代币**: 根据配置过滤需要处理的代币
4. **检查更新需求**: 对于每个代币，检查是否需要更新（缺失、数据点不足、数据过期）
5. **批量处理**: 按批次处理代币，每批之间延迟以避免 rate limiting
6. **获取数据**: 从 subgraph 获取 `tokenDayDatas`，提取 `priceUSD` 字段
7. **合并数据**: 如果启用增量更新，合并新旧数据
8. **保存文件**: 将结果保存到 `historicalPrice.json`

## Schema 能力检测

脚本会自动检测 subgraph 是否支持 `priceUSD` 字段：

- 如果支持，使用 `GET_TOKEN_DAY_DATA_QUERY`（包含 `priceUSD`）
- 如果不支持，使用 `GET_TOKEN_DAY_DATA_SIMPLE_QUERY`（不包含 `priceUSD`）
- 检测结果会被缓存，避免重复检查

**注意**: 如果 subgraph 不支持 `priceUSD` 字段，脚本将无法获取历史价格数据，会跳过该代币。

## 错误处理

脚本会记录以下类型的错误：

- **NOT_FOUND**: 代币在 subgraph 中不存在或没有历史数据
- **SUBGRAPH_ERROR**: GraphQL 查询错误
- **NETWORK_ERROR**: 网络错误（超时、连接失败等）

脚本会在最后显示错误摘要，包括最常见的错误类型和出现次数。

## 统计信息

脚本完成后会显示统计信息：

- 处理的代币总数
- 成功获取数据的代币数
- 没有数据的代币数
- 总数据点数
- 按链分类的统计

## 注意事项

1. **Subgraph 支持**: 确保 subgraph 支持 `priceUSD` 字段，否则无法获取历史价格数据
2. **Rate Limiting**: 如果遇到 rate limiting，增加 `delayBetweenBatches` 的值
3. **数据完整性**: 建议定期运行脚本以保持数据最新
4. **增量更新**: 启用增量更新可以大大减少运行时间，只更新需要更新的代币

## 与 generateHistoricalTVLData.ts 的区别

| 特性 | generateHistoricalTVLData | generateHistoricalPriceData |
| 数据字段 | `totalValueLockedUSD` | `priceUSD` |
| 输出格式 | `{ timestamp, value, currency }` | `{ timestamp, price }` |
| 输出文件 | `historicalTVL.json` | `historicalPrice.json` |
| 用途 | TVL 图表 | 价格图表 |

## 故障排除

### 问题：所有代币都显示 "Subgraph does not support priceUSD"

**解决方案**: 检查 subgraph 是否支持 `priceUSD` 字段。如果不支持，需要：

1. 使用支持 `priceUSD` 的 subgraph
2. 或者从其他数据源（如 CoinGecko）获取历史价格数据

### 问题：脚本运行很慢

**解决方案**:

1. 减少 `batchSize`
2. 增加 `delayBetweenBatches`
3. 启用 `incrementalUpdate` 只更新需要更新的代币

### 问题：某些代币没有数据

**可能原因**:

1. 代币在 subgraph 中不存在
2. 代币没有历史价格数据
3. Subgraph 不支持 `priceUSD` 字段

**解决方案**: 检查日志中的错误信息，确认具体原因。
