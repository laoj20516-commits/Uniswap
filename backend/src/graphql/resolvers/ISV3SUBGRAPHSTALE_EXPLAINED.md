# isV3SubgraphStale 查询详解

## 📋 什么是 `isV3SubgraphStale`？

`isV3SubgraphStale` 是一个 **GraphQL 查询**，用于检查 Uniswap V3 subgraph（子图）是否过期（stale）。

### 核心概念

**Subgraph（子图）**：

- Uniswap 使用 The Graph 协议来索引和查询区块链数据
- Subgraph 是一个数据索引服务，它会从区块链上同步数据
- 如果 subgraph 停止同步或延迟，数据就会变得"过期"（stale）

**为什么需要检查是否过期？**

- 如果 subgraph 过期，返回的数据可能不准确
- 前端需要知道数据是否可靠，以便：
  - 显示警告信息给用户
  - 决定是否使用缓存的数据
  - 提示用户数据可能不是最新的

## 🔍 查询功能

### 返回值

- **类型**: `Boolean`（布尔值）
- **`true`**: Subgraph 已过期（stale）
- **`false`**: Subgraph 正常（数据是最新的）

### 工作原理

```typescript
isV3SubgraphStale: async (_: any, { chain }: { chain: Chain }) => {
  // 1. 检查缓存（避免重复查询）
  const cached = getCached<boolean>(cacheKey)
  if (cached !== null) {
    return cached // 直接返回缓存结果
  }

  // 2. Solana 链特殊处理
  if (isSolanaChain(chain)) {
    return true // Solana 不使用 Uniswap subgraph，始终返回 true
  }

  // 3. 查询 subgraph 元数据
  const result = await chainClient.query({
    query: GET_SUBGRAPH_META_QUERY, // 查询最新的区块信息
    fetchPolicy: 'network-only',
  })

  // 4. 计算是否过期
  const blockTimestamp = result.data._meta.block.timestamp
  const now = getCurrentUnixTimestamp()
  const ageInSeconds = now - blockTimestamp

  // 如果最后区块超过 5 分钟，认为过期
  const isStale = ageInSeconds > 300 // 5 分钟 = 300 秒

  // 5. 缓存结果
  setCached(cacheKey, isStale, 2 * 60 * 1000) // 缓存 2 分钟

  return isStale
}
```

### 判断逻辑

1. **查询 subgraph 的元数据**：获取最新的区块信息（`_meta.block`）
2. **获取区块时间戳**：从元数据中提取最后同步的区块时间
3. **计算时间差**：当前时间 - 区块时间 = 数据年龄
4. **判断是否过期**：
   - 如果数据年龄 > 5 分钟 → 返回 `true`（过期）
   - 如果数据年龄 ≤ 5 分钟 → 返回 `false`（正常）

## 🎯 前端使用场景

### 在哪里使用？

**位置**: `apps/web/src/hooks/useFeeTierDistribution.ts`

**用途**: 在显示 Pool 的费率分布（Fee Tier Distribution）时使用

```typescript
function usePoolTVL(token0: Token | undefined, token1: Token | undefined) {
  // 查询费率分布数据
  const { data, loading, error } = useFeeTierDistributionQuery({
    variables: { chain, token0, token1 },
    pollInterval: ms(`30s`), // 每 30 秒轮询一次
  })

  // ⭐ 关键：查询 subgraph 是否过期
  const { data: isSubgraphStaleData } = useIsV3SubgraphStaleQuery({
    variables: { chain },
    pollInterval: ms(`30s`), // 每 30 秒轮询一次
  })

  // 如果 subgraph 过期，显示错误而不是使用过期数据
  if (isSubgraphStaleData?.isV3SubgraphStale) {
    logger.info('Subgraph stale')
    return {
      isLoading: loading,
      error, // 返回错误，不显示过期数据
    }
  }

  // 如果 subgraph 正常，使用数据
  return {
    // ... 正常处理数据
  }
}
```

### 为什么每 30 秒轮询一次？

- **实时性**：需要及时知道 subgraph 是否过期
- **用户体验**：如果 subgraph 过期，应该尽快提示用户
- **数据准确性**：确保显示的数据是最新的

## ⚠️ 性能问题（优化前）

### 问题

1. **频繁查询**：
   - 前端每 30 秒轮询一次
   - 每次轮询都查询 subgraph 的元数据
   - 1 小时内：120 次 subgraph 查询

2. **服务器负载**：
   - 每次查询都需要网络请求到 subgraph
   - 增加服务器负载和响应时间

3. **Solana 链**：
   - Solana 不使用 Uniswap subgraph
   - 结果始终为 `true`，但没有缓存
   - 每次查询都重复处理

## ✅ 缓存优化方案

### 实现策略

#### 1. Solana 链缓存

```typescript
if (isSolanaChain(chain)) {
  // Solana 不使用 Uniswap subgraph，结果始终为 true
  setCached(cacheKey, true, 5 * 60 * 1000) // 缓存 5 分钟
  return true
}
```

**原因**：

- Solana 不使用 Uniswap subgraph
- 结果永远不会变化（始终为 `true`）
- 可以长时间缓存（5 分钟）

#### 2. 其他链缓存

```typescript
// 查询 subgraph 元数据
const isStale = ageInSeconds > 300

// 缓存结果 2 分钟
setCached(cacheKey, isStale, 2 * 60 * 1000) // 2 分钟缓存
return isStale
```

**原因**：

- 前端每 30 秒轮询一次
- 2 分钟缓存可以减少 75% 的 subgraph 查询
- 数据在 2 分钟内不会显著变化

### 缓存检查流程

```typescript
isV3SubgraphStale: async (_: any, { chain }: { chain: Chain }) => {
  // 1. ✅ 先检查缓存
  const cacheKey = generateCacheKey('isV3SubgraphStale', { chain })
  const cached = getCached<boolean>(cacheKey)
  if (cached !== null && cached !== undefined) {
    logger.debug('isV3SubgraphStale cache HIT', { chain, isStale: cached })
    return cached // 直接返回，不查询 subgraph
  }

  // 2. 缓存未命中，查询 subgraph
  logger.debug('isV3SubgraphStale cache MISS, checking subgraph', { chain })
  
  // ... 查询 subgraph 元数据 ...

  // 3. 缓存结果
  setCached(cacheKey, isStale, 2 * 60 * 1000)
  return isStale
}
```

## 📊 性能优化效果

### 优化前

- **查询频率**: 每 30 秒一次
- **Subgraph 查询**: 每次轮询都查询
- **1 小时内**: 120 次 subgraph 查询
- **服务器负载**: 高

### 优化后

- **查询频率**: 每 30 秒一次（前端不变）
- **Subgraph 查询**: 每 2 分钟一次（缓存命中时跳过）
- **1 小时内**: 约 30 次 subgraph 查询
- **减少**: 75% 的 subgraph 查询
- **服务器负载**: 显著降低

### 缓存命中率

- **2 分钟缓存**：前端每 30 秒轮询
- **缓存命中**: 前 3 次轮询（90 秒）会命中缓存
- **缓存未命中**: 第 4 次轮询（120 秒）会查询 subgraph
- **命中率**: 约 75%

## 🎯 缓存策略总结

### Solana 链

- **缓存层级**: Layer2 (内存缓存)
- **TTL**: 5 分钟
- **原因**: 结果不会变化（始终为 `true`）
- **缓存键**: `isV3SubgraphStale:chain:SOLANA`

### 其他链

- **缓存层级**: Layer2 (内存缓存)
- **TTL**: 2 分钟
- **原因**: 前端每 30 秒轮询，2 分钟缓存可以减少 75% 的查询
- **缓存键**: `isV3SubgraphStale:chain:{CHAIN}`

## 📝 使用示例

### GraphQL 查询

```graphql
query isV3SubgraphStale($chain: Chain!) {
  isV3SubgraphStale(chain: $chain)
}
```

### 前端使用

```typescript
import { useIsV3SubgraphStaleQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

const { data, loading, error } = useIsV3SubgraphStaleQuery({
  variables: { chain: 'ETHEREUM' },
  pollInterval: ms('30s'), // 每 30 秒轮询
})

if (data?.isV3SubgraphStale) {
  // Subgraph 已过期，显示警告或使用缓存数据
  console.warn('Subgraph is stale')
}
```

## 🎉 总结

**`isV3SubgraphStale` 的作用**：

1. ✅ 检查 Uniswap V3 subgraph 是否过期
2. ✅ 帮助前端判断数据是否可靠
3. ✅ 确保用户看到的数据是最新的

**缓存优化的好处**：

1. ✅ 减少 75% 的 subgraph 查询
2. ✅ 降低服务器负载
3. ✅ 提升响应速度（缓存命中时）
4. ✅ 保持数据准确性（2 分钟缓存足够）

**关键点**：

- 前端每 30 秒轮询一次
- 后端使用 2 分钟缓存减少查询频率
- Solana 链结果始终为 `true`，缓存 5 分钟
