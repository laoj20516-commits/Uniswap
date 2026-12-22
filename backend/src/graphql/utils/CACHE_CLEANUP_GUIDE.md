# 统一缓存清理管理指南

## 概述

`CacheCleanupManager` 提供统一的缓存清理管理：按缓存层级、TTL 与前端轮询推导**推荐间隔**（`getRecommendedCleanupInterval*`），并在生产路径通过**少量定时器**驱动实际清理，避免在全局单例 `cacheCleanupManager` 上为每一层、每一类各挂一个 `setInterval`。

## 生产默认定时架构（新）

`initializeDefaultCleanupStrategies()` 与 `initializeUnifiedCleanupStrategyOnly()` 行为对齐，**仅注册并启动**下列策略（常量 `DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES`）：

| 策略名 | 间隔（概念） | 职责 |
|--------|--------------|------|
| `redisRecoveryFlush` | 15 秒 | Redis 恢复后写队列补刷；同 tick 内轻量执行 `cleanupBlockInfoCaches()`（替代原先独立的 `blockInfo` 定时策略）。 |
| `unified` | 默认 5 分钟（`UNIFIED_CLEANUP_STRATEGY_CONFIG.intervalMs`） | `unifiedCleanup`：按层清理 GraphQL 内存过期项 + Redis；`includeSpecialized` 时顺带 DNS / Image / BlockInfo 等专项清理。 |
| `tokenServiceInternalCaches` | 取 `TOKEN_MARKET` / `TOKEN_PRICE` / `TOKEN_PRICE_HISTORY` 三者推荐间隔的**最小值** | 单次 tick 内顺序调用 `cleanupMarketCache`、`cleanupPriceHistoryCache`、`cleanupPriceCache`、`cleanupProjectCache`（仅清各 service 内部 Map 的过期项）。 |

`DEFAULT_CLEANUP_STRATEGIES` 中的 `layer1` / `layer2` / `layer3` / `expiredEntries` / `shortLived` / `mediumLived` / `blockInfo` / `image` / `dns` 等仍保留为**策略目录**：便于按需调用、`unifiedCleanup` 分项对照与文档化，**默认不再**在初始化时逐个 `registerStrategy`，以免与 `unified` 重复扫描、拖慢事件循环。

## 前端轮询频率（基于实际代码分析）

| 查询类型 | 轮询间隔 | 说明 |
|---------|---------|------|
| `isV3SubgraphStale` | 30秒 | 检查 subgraph 是否过期 |
| `FeeTierDistribution` | 30秒 | Pool 费率分布 |
| `AssetActivity` (订阅) | 60秒 | 使用订阅时 |
| `AssetActivity` (轮询) | 15秒 | 不使用订阅时 |
| `Normal Polling` | 1分钟 | 常规轮询 |
| `Slow Polling` | 5分钟 | 慢速轮询 |
| `Fast Polling` | 12秒 | 平均L1区块时间 |
| `LightningMcQueen` | 3秒 | Polygon 区块时间 |

## 清理策略配置（TTL 与推荐间隔参考）

以下表格描述各类缓存的 **TTL、前端轮询与「若单独设策略时」的推荐清理间隔**，用于调参或调用 `getRecommendedCleanupInterval*`；**不等于**当前生产会为每一行各起一个定时器（实际由上一节的三个策略覆盖）。

### Layer 1: 基础数据缓存

| 缓存类型 | TTL | 前端轮询 | 清理间隔 | 说明 |
| `TOKEN` | 1小时 | 很少直接轮询 | 30分钟 | TTL的1/2，数据变化频率低 |
| `TOKEN_PROJECT` | 1小时 | 很少直接轮询 | 30分钟 | TTL的1/2，项目信息变化频率极低 |
| `NATIVE_TOKEN_PROJECT` | 24小时 | 很少直接轮询 | 60分钟 | TTL的1/24，原生代币信息稳定 |

### Layer 2: 查询结果缓存

| 缓存类型 | TTL | 前端轮询 | 清理间隔 | 说明 |
|---------|-----|---------|---------|------|
| `POOL_LIST` | 30分钟 | 1-5分钟 | 10分钟 | TTL的1/3，确保前端轮询时缓存可用 |
| `TOKEN_LIST` | 30分钟 | 1-5分钟 | 10分钟 | TTL的1/3，确保前端轮询时缓存可用 |
| `TRANSACTIONS` | 15分钟 | 15-60秒 | 5分钟 | TTL的1/3，前端轮询频繁 |
| `isV3SubgraphStale` | 2分钟 | 30秒 | 1分钟 | TTL的1/2，前端每30秒轮询 |

### Layer 3: 市场数据缓存（Redis）

| 缓存类型 | TTL | 前端轮询 | 清理间隔 | 说明 |
|---------|-----|---------|---------|------|
| `TOKEN_PRICE` | 5分钟 | 30秒-1分钟 | 2分钟 | TTL的2/5，价格数据需要及时清理 |
| `TOKEN_MARKET` | 15分钟 | 30秒-1分钟 | 5分钟 | TTL的1/3，市场数据需要及时清理 |
| `TOKEN_PRICE_HISTORY` | 15分钟 | 1-5分钟 | 5分钟 | TTL的1/3，历史数据变化频率中等 |

## 清理间隔原则

1. **清理间隔 = TTL × cleanupRatio（默认 1/3 到 1/2）**
   - 确保及时清理过期数据
   - 避免过早清理仍有用的数据

2. **清理间隔 < 前端轮询间隔 × 0.8**
   - 避免清理后立即被前端请求
   - 确保前端轮询时缓存可用

3. **根据数据变化频率调整**
   - 短期缓存（价格、市场数据）：清理间隔 = TTL × 1/3
   - 中期缓存（Pool列表、Token列表）：清理间隔 = TTL × 1/3
   - 长期缓存（Token基础信息、Project）：清理间隔 = TTL × 1/2

## 定时清理 vs 按需清理

| 类型 | 函数示例 | 适用场景 | 是否可注册为定时策略 |
|------|----------|----------|----------------------|
| **定时清理** | `cleanupMarketDataCaches`、`cleanupByLayer`、`clearExpiredEntries`（经 `unified` / 合并策略封装） | 清除 TTL 过期的条目，释放内存 | ✅ 是（默认经合并策略，勿滥注册） |
| **按需全量清理** | clearLocalDataCaches、clearAllCaches | 测试重置、JSON 更新后强制刷新、管理端触发的重载 | ❌ 否 |

**localDataService 缓存说明**：其内部缓存（unifiedDataSource、tokens、pools 等）按 TTL 自然失效，`readJsonFile` 在下次请求时会自动检查 `isInMemoryCacheValid` 并重载，**无需**定时主动清理。`clearLocalDataCaches` 为全量清空，仅用于事件驱动场景。

**⚠️ 严禁**将 `clearLocalDataCaches` 或 `clearAllCaches` 注册为 `registerStrategy` 的定时任务，会导致缓存被周期性全量清空，严重影响性能。

```typescript
// ✅ 正确：按需调用（如管理 API、测试 teardown）
import { clearLocalDataCaches, clearAllCaches } from './CacheCleanupManager.js'
clearLocalDataCaches()  // JSON 文件更新后
clearAllCaches()       // 完整重置

// ❌ 错误：作为定时策略
cacheCleanupManager.registerStrategy('localData', {
  interval: 60000,
  cleanupFn: clearLocalDataCaches,  // 严禁！
  description: '...',
})
```

## 使用示例

### 基本使用

```typescript
import {
  cacheCleanupManager,
  initializeDefaultCleanupStrategies,
  DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES,
} from './CacheCleanupManager.js'

// 初始化：仅在单例上注册 DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES 中的少量策略并 startAll
initializeDefaultCleanupStrategies()

// 获取清理状态（生产下 totalStrategies 应与上表策略数一致，当前为 3）
const status = cacheCleanupManager.getStatus()
console.log(
  `Running ${status.runningStrategies} of ${status.totalStrategies} strategies`,
  DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES,
)
```

与上述等价、同样只挂三个 interval 的入口：`initializeUnifiedCleanupStrategyOnly()`（名称保留历史，语义为「精简定时组合」）。

### 注册自定义清理策略

**优先并入现有策略**，再考虑新增 `registerStrategy`：

- 与 GraphQL 内存 / Redis / DNS·Image·BlockInfo 同频或同类的清理：优先扩展 **`unified`** 的 `cleanupFn` 逻辑，或调整 **`UNIFIED_CLEANUP_STRATEGY_CONFIG`**（间隔、`includeSpecialized` 等），避免再挂一个与 `unified` 重叠扫描的 interval。
- 与 `tokenMarketService` / `tokenProjectService` 内部 Map 同类的清理：优先并入 **`tokenServiceInternalCaches`** 的 `cleanupFn`（顺序追加调用），保持「一条 interval、多段轻量清理」的模式。
- 需 **高频、极轻量** 的辅助逻辑（类似 Redis 恢复补刷）：评估是否能并入 **`redisRecoveryFlush`** 的 tick，而不是再单独挂一个短周期 `setInterval`。
- 仅当周期、职责与上述三路**明显解耦**（例如完全不同的子系统、且合并会混淆运维边界）时，再使用 `registerStrategy` 注册独立名称；注册后仍会参与 `startAll()`，注意单例上 interval 总数可控。

```typescript
import { cacheCleanupManager } from './CacheCleanupManager.js'

cacheCleanupManager.registerStrategy('customCleanup', {
  interval: 5 * 60 * 1000, // 5分钟
  cleanupFn: () => {
    // 自定义清理逻辑
    console.log('Custom cleanup executed')
  },
  description: '自定义清理策略',
  enabled: true,
})

// 启动策略（会遍历已注册策略；若已在 initializeDefaultCleanupStrategies 后调用过，再次 startAll 会重启各 interval）
cacheCleanupManager.startAll()
```

### 根据缓存类型获取推荐清理间隔

```typescript
import { getRecommendedCleanupInterval } from './CacheCleanupManager.js'

// 根据缓存类型和前端轮询频率获取推荐清理间隔
const interval = getRecommendedCleanupInterval('TOKEN_PRICE', {
  cleanupRatio: 1 / 3, // TTL的1/3
  frontendPollingInterval: 30 * 1000, // 前端30秒轮询
})
// 结果: 约 1-2 分钟（考虑前端轮询频率）
```

### 根据缓存层级获取推荐清理间隔

```typescript
import { getRecommendedCleanupIntervalByLayer } from './CacheCleanupManager.js'
import { CacheLayer } from '../../interfaces/CacheLayer.js'

const layer1Interval = getRecommendedCleanupIntervalByLayer(CacheLayer.LAYER1)
// 结果: 30分钟

const layer2Interval = getRecommendedCleanupIntervalByLayer(CacheLayer.LAYER2, {
  frontendPollingInterval: 30 * 1000, // 前端30秒轮询
})
// 结果: 约 10 分钟（但会考虑前端轮询频率，可能更短）
```

### 智能清理

```typescript
import { smartCleanup } from './CacheCleanupManager.js'

// 智能清理：根据缓存使用情况和TTL进行清理
const result = smartCleanup({
  maxAgeRatio: 1.0, // 只清理完全过期的条目
  minEntriesToClean: 10, // 最少清理10个条目才记录日志
})

console.log(result.summary)
// 输出: "Cleared 25 entries: Layer1=5, Layer2=15, Layer3=5"
```

### 按缓存类型清理

```typescript
import { cleanupByCacheType } from './CacheCleanupManager.js'

// 清理指定缓存类型的过期条目
const cleared = cleanupByCacheType('TOKEN_PRICE')
console.log(`Cleared ${cleared} expired TOKEN_PRICE entries`)
```

### 按缓存层级清理

```typescript
import { cleanupByLayer } from './CacheCleanupManager.js'
import { CacheLayer } from '../../interfaces/CacheLayer.js'

// 清理指定缓存层级的过期条目
const cleared = cleanupByLayer(CacheLayer.LAYER2)
console.log(`Cleared ${cleared} expired Layer2 entries`)
```

## 迁移指南

### 从各 service 内分散的 setInterval 迁移

**旧做法：** 在 `tokenMarketService` 等文件内对 `cleanupMarketCache` / `cleanupPriceHistoryCache` / `cleanupPriceCache` 各自 `setInterval`。

**当前做法：** 由 `initializeDefaultCleanupStrategies()` 注册单一策略 **`tokenServiceInternalCaches`**，在一个 interval 内顺序调用上述函数以及 **`cleanupProjectCache`**（`tokenProjectService` 内部 `projectCache`），间隔取市场相关类型的推荐值中的较小者；无需在各 service 内再挂定时器。

### 从「每层一个 setInterval」迁移

**旧做法：** `initializeDefaultCleanupStrategies()` 曾对 `DEFAULT_CLEANUP_STRATEGIES` 全量 `registerStrategy`，再 `startAll()`，在单例上同时存在 layer1/layer2/layer3、shortLived、mediumLived、blockInfo、image、dns、unified、redisRecoveryFlush 等多路定时器，与 `unified` 职责重叠。

**当前做法：** 默认只保留 **`redisRecoveryFlush` + `unified` + `tokenServiceInternalCaches`** 三路定时器；`blockInfo` 的过期扫描并入 `redisRecoveryFlush` 的轻量 tick（15 秒）；其余 layer/类型策略仍可在代码中**按需**调用对应 `cleanupFn` 或 `unifiedCleanup({ scope: 'layers' | 'types', ... })`，但不再默认注册为独立 interval。

## 最佳实践

1. **使用统一的清理管理器**: 定时清理经 `initializeDefaultCleanupStrategies()` / `initializeUnifiedCleanupStrategyOnly()` 走合并后的少量策略；按需清理仍通过导出函数或 `unifiedCleanup`。
2. **避免在单例上堆叠大量 `setInterval`**: 新增周期性工作优先并入现有策略的 `cleanupFn`，或提高 `unified` 的配置粒度，而不是再注册十几个 `registerStrategy`。
3. **根据 TTL 和前端需求设置间隔**: 自定义策略或调参时使用 `getRecommendedCleanupInterval` 等辅助函数。
4. **考虑前端轮询频率**: 清理间隔应小于前端轮询间隔（在合并策略下由统一配置与 token 内部策略的间隔共同体现）。
5. **定期监控清理效果**: 使用 `getStatus()` 查看已注册策略与是否在跑（`NODE_ENV=test` 时 `startAll` 不会启动 interval）。
6. **智能清理**: 使用 `smartCleanup()` 做一次性扫描类清理，避免与定时任务重复全表扫描。

## 注意事项

- 清理间隔应该小于 TTL，确保及时清理过期数据
- 清理间隔应该小于前端轮询间隔，避免清理后立即被前端请求
- Layer3 数据存储在 Redis，内存中的清理主要针对引用
- 清理是异步的，不会阻塞主线程
- 清理失败不会影响应用运行，只会记录错误日志
- `blockInfo` 过期扫描已并入 `redisRecoveryFlush`（15 秒 tick），不再使用原先约 10 秒独立 interval；若需更激进可再评估是否单独按需调用 `cleanupBlockInfoCaches()`
