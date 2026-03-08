# 统一缓存 TTL 配置指南

## 概述

`CacheTTL.ts` 提供了统一的缓存 TTL（Time To Live）配置，确保整个应用中缓存过期时间的一致性。

## 快速开始

### 导入

```typescript
import { CACHE_TTL, TTL_PRESETS, getTTL, getTTLInSeconds, msToSeconds } from './CacheTTL.js'
```

### 基本使用

```typescript
// 获取 Token 缓存的 TTL（毫秒）
const tokenTTL = CACHE_TTL.TOKEN // 3600000ms (1小时)

// 获取 TTL（秒）
const tokenTTLSeconds = getTTLInSeconds('TOKEN') // 3600秒

// 转换毫秒到秒
const seconds = msToSeconds(3600000) // 3600
```

## TTL 预设值

```typescript
TTL_PRESETS = {
  VERY_SHORT: 5 * 60 * 1000,    // 5分钟 - 用于实时数据
  SHORT: 15 * 60 * 1000,        // 15分钟 - 用于频繁变化的数据
  MEDIUM: 30 * 60 * 1000,       // 30分钟 - 用于一般数据
  LONG: 60 * 60 * 1000,         // 1小时 - 用于稳定数据
  VERY_LONG: 24 * 60 * 60 * 1000, // 24小时 - 用于静态数据
}
```

## 缓存类型 TTL 配置

### Layer 1: 基础数据缓存（长期缓存）

| 缓存类型 | TTL | 说明 |
|---------|-----|------|
| `TOKEN` | 1小时 | Token 基础信息（symbol, name, address等） |
| `TOKEN_PROJECT` | 1小时 | TokenProject 信息 |
| `NATIVE_TOKEN_PROJECT` | 24小时 | 原生代币的 Project 信息 |
| `CHAIN_CONFIG` | 24小时 | Chain 配置 |

### Layer 2: 查询结果缓存（中期缓存）

| 缓存类型 | TTL | 说明 |
|---------|-----|------|
| `TOKEN_LIST` | 30分钟 | Token 列表（topTokens, swappableTokens等） |
| `POOL_LIST` | 30分钟 | Top V3 Pools 列表 |
| `V2_PAIRS_LIST` | 30分钟 | Top V2 Pairs 列表 |
| `V4_POOLS_LIST` | 30分钟 | Top V4 Pools 列表 |
| `TRANSACTIONS` | 15分钟 | Transactions 列表 |
| `TOKEN_PROJECT_TOKENS` | 30分钟 | TokenProject 下的 Tokens 列表 |

### Layer 3: 市场数据缓存（短期缓存，Redis）

| 缓存类型 | TTL | 说明 |
|---------|-----|------|
| `TOKEN_MARKET` | 15分钟 | Token Market 数据（价格、交易量等） |
| `TOKEN_FEE_DATA` | 1小时 | Token Fee 数据 |
| `TOKEN_PRICE` | 5分钟 | Token Price（高度动态） |
| `TOKEN_PRICE_HISTORY` | 15分钟 | Token Price History |

### 其他缓存类型

| 缓存类型 | TTL | 说明 |
|---------|-----|------|
| `POOL_DATA` | 15分钟 | 单个 Pool 的详细信息 |
| `V4_REWARDS_CAMPAIGN` | 5分钟 | V4 Rewards Campaign |
| `PROTOCOL_VOLUME` | 30分钟 | Protocol Volume |
| `SUBGRAPH_META` | 10分钟 | Subgraph Meta |
| `LOCAL_TOKENS` | 5分钟 | Local Tokens（localDataService.ts） |

## 工具函数

### getTTL(key: string): number

获取指定缓存类型的 TTL（毫秒）

```typescript
const ttl = getTTL('TOKEN') // 3600000
```

### getTTLInSeconds(key: string): number

获取指定缓存类型的 TTL（秒）

```typescript
const ttlSeconds = getTTLInSeconds('TOKEN') // 3600
```

### getTTLByLayer(layer: CacheLayer, cacheType?: string): number

根据缓存层级获取 TTL

```typescript
const layer1TTL = getTTLByLayer(CacheLayer.LAYER1, 'token') // 1小时
const layer2TTL = getTTLByLayer(CacheLayer.LAYER2, 'poolList') // 30分钟
const layer3TTL = getTTLByLayer(CacheLayer.LAYER3, 'tokenMarket') // 15分钟
```

### getTTLByKeySync(key: string): number

根据缓存键获取 TTL（同步版本）

```typescript
const ttl = getTTLByKeySync('token:ETHEREUM:0x123...') // 1小时
const ttl = getTTLByKeySync('topV3Pools:ETHEREUM:first:10') // 30分钟
const ttl = getTTLByKeySync('tokenMarket:layer3:ETHEREUM:0x123...:USD') // 15分钟
```

### msToSeconds(ms: number): number

将毫秒转换为秒

```typescript
const seconds = msToSeconds(3600000) // 3600
```

### secondsToMs(seconds: number): number

将秒转换为毫秒

```typescript
const ms = secondsToMs(3600) // 3600000
```

## 使用示例

### 在缓存设置中使用

```typescript
import { CACHE_TTL } from './CacheTTL.js'
import { setCached } from './graphQLcache.js'

// 设置 Token 缓存
setCached(cacheKey, tokenData, CACHE_TTL.TOKEN)

// 设置 Pool 列表缓存
setCached(cacheKey, poolList, CACHE_TTL.POOL_LIST)

// 设置 Market 数据缓存（需要转换为秒，用于 Redis）
import { msToSeconds } from './CacheTTL.js'
const ttlSeconds = msToSeconds(CACHE_TTL.TOKEN_MARKET)
await cacheSet(cacheKey, marketData, ttlSeconds, true)
```

### 在缓存键生成中使用

```typescript
import { CacheKeys } from './CacheKeyBuilder.js'
import { CACHE_TTL, getTTLByKeySync } from './CacheTTL.js'

// 生成缓存键
const cacheKey = CacheKeys.token({ chain: 'ETHEREUM', address: '0x123...' })

// 根据缓存键获取 TTL
const ttl = getTTLByKeySync(cacheKey)
setCached(cacheKey, tokenData, ttl)
```

## 迁移指南

### 从旧的 CACHE_TTL 迁移

**旧代码:**
```typescript
import { CACHE_TTL } from './graphQLcache.js'
setCached(key, data, CACHE_TTL.TOKEN_INFO)
```

**新代码:**
```typescript
import { CACHE_TTL } from './CacheTTL.js'
setCached(key, data, CACHE_TTL.TOKEN) // 或 CACHE_TTL.TOKEN_INFO（向后兼容）
```

### 从服务中的本地 TTL 迁移

**旧代码 (tokenMarketService.ts):**
```typescript
const MARKET_CACHE_TTL = 10 * 60 * 1000 // 10 minutes
if (cached && getCurrentTimestamp() - cached.timestamp < MARKET_CACHE_TTL) {
  return cached.data
}
```

**新代码:**
```typescript
import { CACHE_TTL } from '../utils/CacheTTL.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
const MARKET_CACHE_TTL = CACHE_TTL.TOKEN_MARKET
if (cached && getCurrentTimestamp() - cached.timestamp < MARKET_CACHE_TTL) {
  return cached.data
}
```

**旧代码 (tokenProjectService.ts):**
```typescript
const PROJECT_CACHE_TTL = 60 * 60 * 1000 // 1 hour
const NATIVE_TOKEN_PROJECT_CACHE_TTL = 24 * 60 * 60 * 1000 // 24 hours
```

**新代码:**
```typescript
import { CACHE_TTL } from '../utils/CacheTTL.js'
const PROJECT_CACHE_TTL = CACHE_TTL.TOKEN_PROJECT
const NATIVE_TOKEN_PROJECT_CACHE_TTL = CACHE_TTL.NATIVE_TOKEN_PROJECT
```

## 与 unified-cache-config.ts 的关系

`CacheTTL.ts` 优先使用 `unified-cache-config.ts` 中的配置，如果没有则使用默认值：

```typescript
TOKEN: UNIFIED_CACHE_CONFIG.token?.ttl ?? TTL_PRESETS.LONG
TOKEN_MARKET: UNIFIED_CACHE_CONFIG.tokenMarket?.ttl ?? TTL_PRESETS.SHORT
```

这样可以确保配置的一致性，同时提供合理的默认值。

## 最佳实践

1. **优先使用统一的 TTL 配置**: 使用 `CACHE_TTL` 而不是硬编码的 TTL 值
2. **根据缓存层级选择 TTL**: Layer1 使用长 TTL，Layer2 使用中等 TTL，Layer3 使用短 TTL
3. **使用工具函数**: 使用 `getTTLByKeySync()` 根据缓存键自动获取 TTL
4. **单位转换**: 使用 `msToSeconds()` 和 `secondsToMs()` 进行单位转换
5. **向后兼容**: 旧的 `CACHE_TTL` 导出仍然可用，但推荐使用新的 `CacheTTL.ts`

## 注意事项

- 所有 TTL 值以毫秒为单位
- `getTTLInSeconds()` 会自动将毫秒转换为秒（向下取整）
- `getTTLByKeySync()` 使用简单的字符串匹配，对于复杂场景可以使用异步的 `getTTLByKey()`
- TTL 配置会优先使用 `unified-cache-config.ts` 中的值，确保配置的一致性

