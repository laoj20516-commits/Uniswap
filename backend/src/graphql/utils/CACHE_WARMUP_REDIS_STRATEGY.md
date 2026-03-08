# 缓存预热 Redis 策略说明

## 缓存层级说明

根据 `unified-cache-config.ts` 的配置，缓存分为三个层级：

### Layer1（基础数据缓存）- LRU 内存缓存

- **用途**：Token 实体、Chain 配置等长期缓存
- **存储位置**：LRU 内存缓存（Node.js 进程内存）
- **特点**：数据变化频率极低，可以长时间缓存

### Layer2（查询结果缓存）- Node.js 内存缓存 / Apollo InMemoryCache

- **用途**：Token 查询、TokenProjects 查询等中期缓存
- **存储位置**：Node.js 内存缓存或 Apollo InMemoryCache
- **特点**：查询结果，中等变化频率

### Layer3（市场数据缓存）- Redis

- **用途**：TokenMarket 价格、交易量等短期缓存
- **存储位置**：Redis（分布式缓存）
- **特点**：市场数据，变化频率高，需要跨进程/跨服务器共享

## 当前预热数据分类

### ✅ 应该存储在 Redis（Layer3）的数据

#### 1. **TokenMarket 数据**（高优先级）

- **缓存键格式**：包含 `tokenMarket`、`price`、`market` 的键
- **预热函数**：`warmupTopTokensCache` 中的 token market 数据
- **原因**：
  - 价格数据变化频繁，需要实时性
  - 多个服务器实例需要共享价格数据
  - 配置中明确使用 `CacheLayer.LAYER3`

#### 2. **Token Fee Data**（中优先级）

- **缓存键格式**：`tokenFeeData:chain:address`
- **预热函数**：`warmupTokenFeeDataCache`
- **原因**：
  - 费用数据属于市场数据的一部分
  - 需要跨服务器共享
  - 建议使用 Redis 存储

#### 3. **Top Tokens 排名数据**（高优先级）

- **缓存键格式**：`topTokensThreeLayer:*`（snapshot、window、ranking）
- **预热函数**：`warmupTopTokensCache` 中的排名数据
- **原因**：
  - 配置中明确使用 `CacheLayer.LAYER3`
  - 排名数据变化频繁，需要实时性
  - 多个服务器实例需要共享排名数据

### ⚠️ 不需要存储在 Redis（Layer1/Layer2）的数据

#### 1. **Pool 列表数据**（Layer2）

- **缓存键格式**：`topV3Pools`、`topV2Pairs`、`topV4Pools`
- **预热函数**：`warmupTopPoolsCache`、`warmupTopV2PairsCache`、`warmupTopV4PoolsCache`
- **原因**：
  - 查询结果缓存，属于 Layer2
  - 数据变化频率中等
  - 使用 Node.js 内存缓存即可

#### 2. **Transaction 数据**（Layer2）

- **缓存键格式**：`transactions:chain:version`
- **预热函数**：`warmupTransactionsCache`
- **原因**：
  - 交易历史数据，变化频率中等
  - 使用 Node.js 内存缓存即可
  - 如果需要跨服务器共享，可以考虑 Redis

#### 3. **Token 基础信息**（Layer1）

- **缓存键格式**：`token:chain:address`
- **预热函数**：`warmupTopTokensCache` 中的 token 基础数据
- **原因**：
  - Token 基础信息（symbol、name、address）变化频率极低
  - 使用 LRU 内存缓存即可
  - 配置中明确使用 `layer: 'node'`（Layer1）

## 实现建议

### 方案 1：修改缓存键格式（推荐）

在预热函数中，为需要存储在 Redis 的数据添加明确的层级标识：

```typescript
// TokenMarket 数据 - 使用 Layer3 标识
const marketCacheKey = `tokenMarket:layer3:${chain}:${address}`
await cacheSet(marketCacheKey, marketData, ttlSeconds)

// Token Fee Data - 使用 Layer3 标识
const feeCacheKey = `tokenFeeData:layer3:${chain}:${address}`
await cacheSet(feeCacheKey, feeData, ttlSeconds)

// Top Tokens 排名 - 使用 Layer3 标识
const rankingCacheKey = `topTokensThreeLayer:ranking:layer3:${chain}`
await cacheSet(rankingCacheKey, rankingData, ttlSeconds)
```

### 方案 2：使用统一的缓存管理器

创建一个统一的缓存管理器，根据数据类型自动选择缓存层级：

```typescript
import { cacheSet } from './redis.js'
import { setCached } from './graphQLcache.js'

async function setCacheByLayer<T>(
  key: string,
  data: T,
  layer: 'layer1' | 'layer2' | 'layer3',
  ttlSeconds: number
): Promise<void> {
  if (layer === 'layer3') {
    // 使用 Redis
    await cacheSet(key, data, ttlSeconds)
  } else {
    // 使用内存缓存
    setCached(key, data, ttlSeconds)
  }
}
```

### 方案 3：修改 `setCached` 函数

修改 `graphQLcache.ts` 中的 `setCached` 函数，根据缓存键自动判断是否写入 Redis：

```typescript
export async function setCached<T>(key: string, data: T, ttl?: number): Promise<void> {
  // 判断缓存层级
  const layer = getCacheLayerFromKey(key)
  
  if (layer === CacheLayer.LAYER3) {
    // 写入 Redis
    const ttlSeconds = ttl ? ttl / 1000 : 3600
    await cacheSet(key, data, ttlSeconds)
  } else {
    // 写入内存缓存
    // ... 现有逻辑
  }
}
```

## 优先级排序

### 高优先级（立即实现）

1. **TokenMarket 数据** - 价格数据是核心功能
2. **Top Tokens 排名数据** - 排名功能需要实时性

### 中优先级（后续优化）

1. **Token Fee Data** - 费用数据对交易很重要
2. **Transaction 数据** - 如果需要跨服务器共享

### 低优先级（可选）

1. **Pool 列表数据** - 查询结果，内存缓存即可
2. **Token 基础信息** - 变化频率极低，内存缓存即可

## 注意事项

1. **缓存键命名规范**：
   - Layer3 数据：使用 `:layer3:` 标识或包含 `tokenMarket`、`price`、`market` 关键字
   - Layer2 数据：使用 `:layer2:` 标识或查询结果相关关键字
   - Layer1 数据：使用 `token:`、`tokenProject:` 前缀

2. **TTL 配置**：
   - Layer3 数据：短 TTL（30秒 - 5分钟），因为数据变化频繁
   - Layer2 数据：中等 TTL（5-60分钟），查询结果缓存
   - Layer1 数据：长 TTL（1-24小时），基础数据变化少

3. **性能考虑**：
   - Redis 写入是异步的，不会阻塞主流程
   - 使用批量写入队列减少 Redis 压力
   - 监控 Redis 连接状态，失败时降级到内存缓存

4. **数据一致性**：
   - Layer3 数据需要跨服务器共享，使用 Redis 确保一致性
   - Layer1/Layer2 数据可以只在本地缓存，减少网络开销
