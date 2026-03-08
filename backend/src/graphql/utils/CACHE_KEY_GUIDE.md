/**
 * Unified Cache Key Builder Guide
 *
 * 统一的缓存键生成器使用指南
 */

import { CacheKeys, CacheKeyBuilder, CacheKeyType } from './CacheKeyBuilder.js'

## 快速开始

### 导入

```typescript
import { CacheKeys, CacheKeyBuilder, CacheKeyType } from './CacheKeyBuilder.js'
```

### 基本使用

```typescript
// 方式 1: 使用 CacheKeys 便捷函数（推荐）
const tokenKey = CacheKeys.token({ chain: 'ETHEREUM', address: '0x123...' })
const poolKey = CacheKeys.topV3Pools({ chain: 'ETHEREUM', first: 10 })

// 方式 2: 使用 CacheKeyBuilder 类方法
const tokenKey = CacheKeyBuilder.token({ chain: 'ETHEREUM', address: '0x123...' })
const poolKey = CacheKeyBuilder.topV3Pools({ chain: 'ETHEREUM', first: 10 })
```

## 缓存键类型

### Layer 1: 基础数据缓存

#### Token 基础信息

```typescript
// 格式: token:chain:address
const key = CacheKeys.token({
  chain: 'ETHEREUM',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
})
// 结果: token:ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48
```

#### TokenProject

```typescript
// 格式: tokenProject:chain:address 或 tokenProject:projectId
const key1 = CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0x123...'
})

const key2 = CacheKeys.tokenProject({
  projectId: 'eth'
})
```

#### TokenProject 下的 Tokens 列表

```typescript
// 格式: tokenProject:tokens:projectId
const key = CacheKeys.tokenProjectTokens({ projectId: 'eth' })
// 结果: tokenProject:tokens:eth
```

### Layer 2: 查询结果缓存

#### Top V3 Pools

```typescript
// 格式: topV3Pools:chain:first:10:skip:0
const key = CacheKeys.topV3Pools({
  chain: 'ETHEREUM',
  first: 10,
  skip: 0,
  orderBy: 'totalValueLockedUSD',
  orderDirection: 'desc'
})
```

#### Top V2 Pairs

```typescript
// 格式: topV2Pairs:chain:first:10:skip:0
const key = CacheKeys.topV2Pairs({
  chain: 'ETHEREUM',
  first: 10
})
```

#### Top V4 Pools

```typescript
// 格式: topV4Pools:chain:first:10:skip:0
const key = CacheKeys.topV4Pools({
  chain: 'ETHEREUM',
  first: 10
})
```

#### Transactions

```typescript
// V2 Transactions
const v2Key = CacheKeys.v2Transactions({
  chain: 'ETHEREUM',
  first: 25,
  skip: 0
})
// 结果: v2Transactions:ETHEREUM:first:25:skip:0

// V3 Transactions
const v3Key = CacheKeys.v3Transactions({
  chain: 'ETHEREUM',
  first: 25
})

// V4 Transactions
const v4Key = CacheKeys.v4Transactions({
  chain: 'ETHEREUM',
  first: 25
})
```

#### Top Tokens

```typescript
// 格式: topTokens:chain:page:1:pageSize:100:orderBy:POPULARITY
const key = CacheKeys.topTokens({
  chain: 'ETHEREUM',
  page: 1,
  pageSize: 100,
  orderBy: 'POPULARITY'
})
```

### Layer 3: 市场数据缓存（Redis）

#### Token Market

```typescript
// 格式: tokenMarket:layer3:chain:address:USD
const key = CacheKeys.tokenMarket({
  chain: 'ETHEREUM',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  currency: 'USD'
})
// 结果: tokenMarket:layer3:ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48:USD
```

#### Token Fee Data

```typescript
// 格式: tokenFeeData:layer3:chain:address
const key = CacheKeys.tokenFeeData({
  chain: 'ETHEREUM',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
})
// 结果: tokenFeeData:layer3:ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48
```

#### Token Price

```typescript
// 格式: price:layer3:chain:address:USD
const key = CacheKeys.tokenPrice({
  chain: 'ETHEREUM',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  currency: 'USD'
})
```

#### Token Price History

```typescript
// 格式: priceHistory:layer3:chain:address:USD:duration
const key = CacheKeys.tokenPriceHistory({
  chain: 'ETHEREUM',
  address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  currency: 'USD',
  duration: 'DAY'
})
```

### 其他

#### V4 Rewards Campaign

```typescript
// 格式: v4RewardsCampaign:chain:poolId
const key = CacheKeys.v4RewardsCampaign('ETHEREUM', '0x123...')
```

#### 通用缓存键（向后兼容）

```typescript
// 格式: queryName:key1:value1|key2:value2
const key = CacheKeys.generic('customQuery', {
  param1: 'value1',
  param2: 123
})
// 或使用旧的 generateCacheKey 函数（已标记为 deprecated）
import { generateCacheKey } from './graphQLcache.js'
const key = generateCacheKey('customQuery', { param1: 'value1' })
```

## 工具函数

### 解析缓存键

```typescript
const parsed = CacheKeys.parse('token:ETHEREUM:0x123...')
// 结果:
// {
//   type: CacheKeyType.TOKEN,
//   layer: CacheLayer.LAYER1,
//   parts: ['token', 'ETHEREUM', '0x123...'],
//   params: { chain: 'ETHEREUM', address: '0x123...' }
// }
```

### 验证缓存键

```typescript
const result = CacheKeys.validate('token:ETHEREUM:0x123...')
// 结果: { valid: true } 或 { valid: false, error: '...' }
```

### 获取缓存层级

```typescript
const layer = CacheKeys.getLayer('token:ETHEREUM:0x123...')
// 结果: CacheLayer.LAYER1
```

### 检查缓存键类型

```typescript
const isToken = CacheKeys.isType('token:ETHEREUM:0x123...', CacheKeyType.TOKEN)
// 结果: true
```

### 检查缓存层级

```typescript
const isLayer1 = CacheKeys.isLayer('token:ETHEREUM:0x123...', CacheLayer.LAYER1)
// 结果: true
```

## 迁移指南

### 从旧的 generateCacheKey 迁移

**旧代码:**

```typescript
const key = generateCacheKey('topV3Pools', { chain: 'ETHEREUM', first: 10 })
```

**新代码:**

```typescript
const key = CacheKeys.topV3Pools({ chain: 'ETHEREUM', first: 10 })
```

### 从手动字符串拼接迁移

**旧代码:**

```typescript
const key = `tokenMarket:layer3:${chain}:${address.toLowerCase()}:USD`
```

**新代码:**

```typescript
const key = CacheKeys.tokenMarket({ chain, address, currency: 'USD' })
```

## 最佳实践

1. **优先使用类型安全的函数**: 使用 `CacheKeys.token()` 而不是手动拼接字符串
2. **统一地址格式**: 所有地址会自动转换为小写
3. **使用枚举**: 使用 `CacheKeyType` 和 `CacheLayer` 枚举而不是字符串字面量
4. **验证缓存键**: 在生成缓存键后，使用 `CacheKeys.validate()` 验证格式
5. **解析缓存键**: 使用 `CacheKeys.parse()` 解析现有缓存键，而不是手动拆分字符串

## 缓存层级说明

- **LAYER1**: 基础数据缓存（Token 实体、Chain 配置等长期缓存，使用 LRU 内存缓存）
- **LAYER2**: 查询结果缓存（Token 查询、Pool 列表等中期缓存，使用 Node.js 内存缓存）
- **LAYER3**: 市场数据缓存（价格、交易量等短期缓存，存储在 Redis）

注意：这些是缓存层级（CacheLayer），不是区块链网络层级（NetworkLayer）。
