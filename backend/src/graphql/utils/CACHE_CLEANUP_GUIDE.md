# 统一缓存清理管理指南

## 概述

`CacheCleanupManager` 提供了统一的缓存清理管理，根据缓存层级、TTL配置和前端轮询频率，自动设置合理的清理间隔。

## 前端轮询频率（基于实际代码分析）

| 查询类型 | 轮询间隔 | 说明 |
| `isV3SubgraphStale` | 30秒 | 检查 subgraph 是否过期 |
| `FeeTierDistribution` | 30秒 | Pool 费率分布 |
| `AssetActivity` (订阅) | 60秒 | 使用订阅时 |
| `AssetActivity` (轮询) | 15秒 | 不使用订阅时 |
| `Normal Polling` | 1分钟 | 常规轮询 |
| `Slow Polling` | 5分钟 | 慢速轮询 |
| `Fast Polling` | 12秒 | 平均L1区块时间 |
| `LightningMcQueen` | 3秒 | Polygon 区块时间 |

## 清理策略配置

### Layer 1: 基础数据缓存

| 缓存类型 | TTL | 前端轮询 | 清理间隔 | 说明 |
| `TOKEN` | 1小时 | 很少直接轮询 | 30分钟 | TTL的1/2，数据变化频率低 |
| `TOKEN_PROJECT` | 1小时 | 很少直接轮询 | 30分钟 | TTL的1/2，项目信息变化频率极低 |
| `NATIVE_TOKEN_PROJECT` | 24小时 | 很少直接轮询 | 60分钟 | TTL的1/24，原生代币信息稳定 |

### Layer 2: 查询结果缓存

| 缓存类型 | TTL | 前端轮询 | 清理间隔 | 说明 |
| `POOL_LIST` | 30分钟 | 1-5分钟 | 10分钟 | TTL的1/3，确保前端轮询时缓存可用 |
| `TOKEN_LIST` | 30分钟 | 1-5分钟 | 10分钟 | TTL的1/3，确保前端轮询时缓存可用 |
| `TRANSACTIONS` | 15分钟 | 15-60秒 | 5分钟 | TTL的1/3，前端轮询频繁 |
| `isV3SubgraphStale` | 2分钟 | 30秒 | 1分钟 | TTL的1/2，前端每30秒轮询 |

### Layer 3: 市场数据缓存（Redis）

| 缓存类型 | TTL | 前端轮询 | 清理间隔 | 说明 |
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
| **定时清理** | cleanupMarketDataCaches、cleanupByLayer、cleanupExpiredEntries | 清除 TTL 过期的条目，释放内存 | ✅ 是 |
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
import { cacheCleanupManager, initializeDefaultCleanupStrategies } from './CacheCleanupManager.js'

// 初始化默认清理策略
initializeDefaultCleanupStrategies()

// 获取清理状态
const status = cacheCleanupManager.getStatus()
console.log(`Running ${status.runningStrategies} of ${status.totalStrategies} strategies`)
```

### 注册自定义清理策略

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

// 启动策略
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
import { getRecommendedCleanupIntervalByLayer, CacheLayer } from './CacheCleanupManager.js'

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
import { cleanupByLayer, CacheLayer } from './CacheCleanupManager.js'

// 清理指定缓存层级的过期条目
const cleared = cleanupByLayer(CacheLayer.LAYER2)
console.log(`Cleared ${cleared} expired Layer2 entries`)
```

## 迁移指南

### 从分散的 setInterval 迁移

**旧代码 (tokenMarketService.ts):**

```typescript
setInterval(cleanupMarketCache, 60 * 60 * 1000) // 固定60分钟
setInterval(cleanupPriceHistoryCache, 30 * 60 * 1000) // 固定30分钟
setInterval(cleanupPriceCache, 10 * 60 * 1000) // 固定10分钟
```

**新代码（已统一到 CacheCleanupManager）:**

Token Market 相关清理（cleanupMarketCache、cleanupPriceHistoryCache、cleanupPriceCache）已由 `CacheCleanupManager.registerTokenMarketStrategies()` 在 `initializeDefaultCleanupStrategies()` 中统一注册，无需在各 service 中单独初始化。

```typescript
// CacheCleanupManager.ts 中已集中注册
function registerTokenMarketStrategies(): void {
  cacheCleanupManager.registerStrategy('tokenMarket', { ... })
  cacheCleanupManager.registerStrategy('tokenPriceHistory', { ... })
  cacheCleanupManager.registerStrategy('tokenPrice', { ... })
}
```

## 最佳实践

1. **使用统一的清理管理器**: 所有清理逻辑都通过 `CacheCleanupManager` 管理
2. **根据TTL和前端需求设置清理间隔**: 使用 `getRecommendedCleanupInterval` 获取推荐值
3. **考虑前端轮询频率**: 清理间隔应该小于前端轮询间隔
4. **定期监控清理效果**: 使用 `getStatus()` 监控清理策略运行状态
5. **智能清理**: 使用 `smartCleanup()` 进行智能清理，避免过度清理

## 注意事项

- 清理间隔应该小于 TTL，确保及时清理过期数据
- 清理间隔应该小于前端轮询间隔，避免清理后立即被前端请求
- Layer3 数据存储在 Redis，内存中的清理主要针对引用
- 清理是异步的，不会阻塞主线程
- 清理失败不会影响应用运行，只会记录错误日志
