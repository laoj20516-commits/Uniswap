# 历史 TVL 数据生成脚本

这个脚本用于从 subgraph 获取历史 TVL 数据并保存到本地 JSON 文件，以便在 subgraph 不可用时作为备用数据源。

## 功能特性

- ✅ **进度条显示**: 使用 `cli-progress` 库显示实时进度
- ✅ **增量更新**: 只更新缺失或过时的数据，大幅减少运行时间
- ✅ **配置文件支持**: 可配置批次大小、延迟、链选择等参数
- ✅ **批量处理**: 自动分批处理，避免对 subgraph 造成压力
- ✅ **自动处理 native token 地址变体**

## 安装依赖

脚本会自动检测 `cli-progress` 库，如果未安装会回退到简单日志输出。

可选安装进度条库（推荐）：

```bash
npm install cli-progress
# 或
yarn add cli-progress
```

## 使用方法

### 方法 1: 使用 npm 脚本（推荐）

在 `package.json` 中添加脚本：

```json
{
  "scripts": {
    "generate-historical-tvl": "tsx server/src/scripts/generateHistoricalTVLData.ts"
  }
}
```

然后运行：

```bash
npm run generate-historical-tvl
```

### 方法 2: 直接使用 tsx

```bash
npx tsx server/src/scripts/generateHistoricalTVLData.ts
```

### 方法 3: 使用 Node.js（需要先编译）

```bash
node dist/scripts/generateHistoricalTVLData.js
```

## 配置文件

配置文件位于 `server/src/scripts/generateHistoricalTVLData.config.json`

### 配置选项

```json
{
  "batchSize": 10,                    // 每批处理的 token 数量
  "delayBetweenBatches": 2000,       // 批次之间的延迟（毫秒）
  "maxDays": 365,                     // 最大获取天数
  "incrementalUpdate": true,          // 是否启用增量更新
  "minDataPointsRequired": 3,         // 最小数据点要求（用于判断是否需要更新）
  "progressBar": true,                // 是否显示进度条
  "chains": {                         // 链配置（可选）
    "ETHEREUM": {
      "enabled": true,
      "priority": 1
    },
    "POLYGON": {
      "enabled": true,
      "priority": 2
    }
  }
}
```

### 配置说明

- **batchSize**: 每批处理的 token 数量。较小的值会减少对 subgraph 的压力，但会增加总运行时间。
- **delayBetweenBatches**: 批次之间的延迟时间（毫秒）。用于避免 rate limiting。
- **maxDays**: 从 subgraph 获取的最大天数。默认 365 天（1 年）。
- **incrementalUpdate**:
  - `true`: 只更新缺失或过时的数据（数据超过 7 天未更新）
  - `false`: 重新获取所有 token 的数据
- **minDataPointsRequired**: 判断 token 是否需要更新的最小数据点数量。如果现有数据点少于这个数量，会触发更新。
- **progressBar**: 是否显示进度条。如果 `cli-progress` 未安装，会自动回退到日志输出。
- **chains**: 可选的链配置，可以禁用某些链或设置优先级。

## 增量更新

### 工作原理

当 `incrementalUpdate: true` 时，脚本会：

1. 加载现有的 `historicalTVL.json` 文件
2. 检查每个 token 是否需要更新：
   - 如果 token 不存在于现有数据中 → 需要更新
   - 如果数据点数量少于 `minDataPointsRequired` → 需要更新
   - 如果最新数据点超过 7 天 → 需要更新
3. 只处理需要更新的 token
4. 合并新数据与现有数据（按时间戳去重）

### 优势

- **大幅减少运行时间**: 首次运行后，后续运行通常只需要几分钟
- **减少 subgraph 负载**: 只请求需要的数据
- **数据完整性**: 自动合并新旧数据，确保数据完整

### 强制全量更新

如果需要强制更新所有数据，设置 `incrementalUpdate: false` 或删除 `historicalTVL.json` 文件。

## 进度条显示

如果安装了 `cli-progress` 库，脚本会显示实时进度条：

```
Progress |████████████████████| 100% | 150/150 tokens | ETA: 0s | ETHEREUM:0x1234...
```

进度条显示：

- 当前进度百分比
- 已处理/总 token 数量
- 预计剩余时间（ETA）
- 当前正在处理的 token

## 数据格式

生成的数据文件格式：

```json
{
  "1": {
    DEFAULT_NATIVE_ADDRESS（见 constants/chainAddresses）: [
      {
        "timestamp": 1704067200,
        "value": 16406993021.25211,
        "currency": "USD"
      },
      ...
    ]
  }
}
```

其中：

- 第一层 key 是 chainId（字符串）
- 第二层 key 是 token address（小写）
- 数组中的每个对象包含：
  - `timestamp`: Unix 时间戳（秒）
  - `value`: TVL 值（USD）
  - `currency`: 货币代码（通常是 "USD"）

## 统计信息

脚本运行完成后会显示统计信息：

```
Statistics:
  - Processed: 150 tokens
  - Updated: 25 tokens
  - Skipped: 125 tokens
  - Errors: 0 tokens
  - Total tokens with historical data: 150
  - Total data points: 54750
  - Average data points per token: 365
```

## 自动更新

可以设置定时任务（cron job）定期运行此脚本：

```bash
# 每天凌晨 2 点运行（增量更新模式）
0 2 * * * cd /path/to/project && npm run generate-historical-tvl
```

## 故障排除

### 问题 1: Subgraph 连接失败

**症状**: 大量错误日志，数据获取失败

**解决方案**:

- 检查网络连接
- 检查 subgraph URL 配置
- 增加 `delayBetweenBatches` 值
- 减少 `batchSize` 值

### 问题 2: 内存不足

**症状**: 脚本崩溃或系统变慢

**解决方案**:

- 减少 `batchSize` 值
- 分批处理特定链（使用 `chains` 配置）
- 增加系统内存

### 问题 3: 数据不完整

**症状**: 某些 token 没有历史数据

**解决方案**:

- 检查日志，某些 token 可能确实没有历史数据
- 运行强制全量更新（`incrementalUpdate: false`）
- 检查 subgraph 是否包含该 token 的数据

### 问题 4: 进度条不显示

**症状**: 只看到日志输出，没有进度条

**解决方案**:

- 安装 `cli-progress`: `npm install cli-progress`
- 或设置 `progressBar: false` 使用日志模式

## 性能优化建议

1. **首次运行**: 使用默认配置，可能需要较长时间
2. **定期更新**: 使用增量更新模式，每天运行一次
3. **批量大小**: 根据网络情况调整 `batchSize`（10-20 通常较好）
4. **延迟设置**: 如果遇到 rate limiting，增加 `delayBetweenBatches`

## 示例配置

### 快速更新配置（适合定期运行）

```json
{
  "batchSize": 20,
  "delayBetweenBatches": 1000,
  "incrementalUpdate": true,
  "progressBar": true
}
```

### 全量更新配置（适合首次运行或定期全量刷新）

```json
{
  "batchSize": 10,
  "delayBetweenBatches": 2000,
  "incrementalUpdate": false,
  "progressBar": true
}
```

### 单链更新配置（只更新特定链）

```json
{
  "batchSize": 15,
  "delayBetweenBatches": 1500,
  "incrementalUpdate": true,
  "chains": {
    "ETHEREUM": {
      "enabled": true,
      "priority": 1
    },
    "POLYGON": {
      "enabled": false
    }
  }
}
```
