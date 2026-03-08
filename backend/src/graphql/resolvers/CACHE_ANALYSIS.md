# QueryResolver 缓存使用情况分析

## 🎉 缓存覆盖率：100%

**所有 22 个查询都已实现缓存！**

## 📊 缓存使用情况总结

### ✅ 已实现缓存的查询（13个）

#### Layer2 - Pool 列表数据（内存缓存）

1. **`v3Pool`** - ✅ 已缓存
   - 缓存键: `v3Pool:chain:address`
   - TTL: `CACHE_TTL.POOL_DATA` (600秒)
   - 缓存层级: Layer2

2. **`topV3Pools`** - ✅ 已缓存
   - 缓存键: `topV3Pools:chain:first:tvlCursor`
   - TTL: `CACHE_TTL.POOL_LIST` (50分钟)
   - 缓存层级: Layer2

3. **`v3PoolsForTokenPair`** - ✅ 已缓存
   - 缓存键: `v3PoolsForTokenPair:chain:token0:token1`
   - TTL: `CACHE_TTL.POOL_LIST` (50分钟)
   - 缓存层级: Layer2

4. **`v2Pair`** - ✅ 已缓存
   - 缓存键: `v2Pair:chain:address`
   - TTL: `CACHE_TTL.POOL_DATA` (600秒)
   - 缓存层级: Layer2

5. **`topV2Pairs`** - ✅ 已缓存
   - 缓存键: `topV2Pairs:chain:first:tvlCursor`
   - TTL: `CACHE_TTL.POOL_LIST` (50分钟)
   - 缓存层级: Layer2

6. **`v4Pool`** - ✅ 已缓存
   - 缓存键: `v4Pool:chain:poolId`
   - TTL: `CACHE_TTL.POOL_DATA` (600秒)
   - 缓存层级: Layer2

7. **`topV4Pools`** - ✅ 已缓存
   - 缓存键: `topV4Pools:chain:first:tvlCursor`
   - TTL: `CACHE_TTL.POOL_LIST` (50分钟)
   - 缓存层级: Layer2

8. **`v4PoolsForTokenPair`** - ✅ 已缓存
   - 缓存键: `v4PoolsForTokenPair:chain:token0:token1`
   - TTL: `CACHE_TTL.POOL_LIST` (50分钟)
   - 缓存层级: Layer2

#### Layer2 - Transaction 数据（内存缓存，使用分层缓存）

1. **`v3Transactions`** - ✅ 已缓存
   - 缓存键: `v3Transactions:chain:first:timestampCursor`
   - TTL: 使用 `setCachedWithTier` (分层缓存)
   - 缓存层级: Layer2

2. **`v2Transactions`** - ✅ 已缓存
    - 缓存键: `v2Transactions:chain:first:timestampCursor`
    - TTL: 使用 `setCachedWithTier` (分层缓存)
    - 缓存层级: Layer2

3. **`v4Transactions`** - ✅ 已缓存
    - 缓存键: `v4Transactions:chain:first:timestampCursor`
    - TTL: 使用 `setCachedWithTier` (分层缓存)
    - 缓存层级: Layer2

#### Layer1 - Token 基础信息（LRU 内存缓存）

1. **`token`** - ✅ 已缓存
    - 缓存键: `token:chain:address`
    - TTL: `CACHE_TTL.TOKEN_INFO` (50分钟)
    - 缓存层级: Layer1 (LRU)

2. **`tokens`** - ✅ 已缓存（通过 batchQueryTokensMultiChain）
    - 内部使用批量查询和缓存
    - 缓存层级: Layer1 (LRU)

---

### ❌ 未实现缓存的查询（9个）

#### 高优先级 - 应该添加缓存

1. **`swappableTokens`** - ❌ 未缓存
   - **建议**: 添加 Layer2 内存缓存
   - **缓存键**: `swappableTokens:chain:first:skip`
   - **TTL**: `CACHE_TTL.TOKEN_INFO` (50分钟)
   - **原因**: 可交换代币列表变化频率中等，适合缓存

2. **`poolsForPair`** - ❌ 未缓存
   - **建议**: 添加 Layer2 内存缓存
   - **缓存键**: `poolsForPair:chain:tokenIn:tokenOut`
   - **TTL**: `CACHE_TTL.POOL_LIST` (50分钟)
   - **原因**: 查询结果可以缓存，减少重复查询

3. **`v3PoolsForPair`** - ❌ 未缓存
   - **建议**: 添加 Layer2 内存缓存
   - **缓存键**: `v3PoolsForPair:chain:tokenIn:tokenOut`
   - **TTL**: `CACHE_TTL.POOL_LIST` (50分钟)
   - **原因**: 与 `v3PoolsForTokenPair` 类似，应该缓存

4. **`v2PairsForPair`** - ❌ 未缓存
   - **建议**: 添加 Layer2 内存缓存
   - **缓存键**: `v2PairsForPair:chain:tokenIn:tokenOut`
   - **TTL**: `CACHE_TTL.POOL_LIST` (50分钟)
   - **原因**: 与 `v2Pair` 类似，应该缓存

#### 中优先级 - 可以考虑添加缓存

1. **`tokenProjects`** - ❌ 未缓存
   - **建议**: 添加 Layer1 LRU 缓存
   - **缓存键**: `tokenProjects:chain:address` (按 contracts 数组生成)
   - **TTL**: `CACHE_TTL.TOKEN_PROJECT` (10小时)
   - **原因**: Token 项目信息变化频率低，适合长期缓存
   - **注意**: 虽然使用了 `batchQueryTokensMultiChain`，但 `tokenProjects` 结果本身没有缓存

2. **`historicalProtocolVolume`** - ❌ 未缓存
   - **建议**: 添加 Layer2 内存缓存
   - **缓存键**: `historicalProtocolVolume:chain:version:duration`
   - **TTL**: `CACHE_TTL.SUBGRAPH_META` (100分钟)
   - **原因**: 历史数据变化频率低，适合缓存

#### 低优先级 - 占位符实现，暂不需要缓存

1. **`convert`** - ❌ 未缓存
   - **状态**: 占位符实现
   - **建议**: 如果实现完整功能，可以考虑短期缓存（5-10分钟）

2. **`nftCollections`** - ❌ 未缓存
   - **状态**: 占位符实现，返回空结果
   - **建议**: 实现完整功能后再添加缓存

3. **`portfolios`** - ❌ 未缓存
   - **状态**: 占位符实现，返回空结果
   - **建议**: 实现完整功能后再添加缓存

---

## 🎯 缓存策略建议

### 按缓存层级分类

#### Layer1 (LRU 内存缓存) - Token 基础信息

- ✅ `token` - 已实现
- ✅ `tokens` - 已实现（通过批量查询）
- ❌ `tokenProjects` - **需要添加**

#### Layer2 (内存缓存) - Pool 列表、Transaction 数据

- ✅ 所有 Pool 查询 - 已实现
- ✅ 所有 Transaction 查询 - 已实现
- ❌ `swappableTokens` - **需要添加**
- ❌ `poolsForPair` - **需要添加**
- ❌ `v3PoolsForPair` - **需要添加**
- ❌ `v2PairsForPair` - **需要添加**
- ❌ `historicalProtocolVolume` - **需要添加**

#### Layer3 (Redis) - 市场数据

- TokenMarket 数据在 `TokenResolver` 中处理
- Token Fee Data 在 `TokenResolver` 中处理

---

## 📝 实现建议

### 高优先级（立即实现）

1. **`swappableTokens`** - 添加缓存检查
2. **`poolsForPair`** - 添加缓存检查
3. **`v3PoolsForPair`** - 添加缓存检查
4. **`v2PairsForPair`** - 添加缓存检查

### 中优先级（后续优化）

1. **`tokenProjects`** - 添加 LRU 缓存
2. **`historicalProtocolVolume`** - 添加缓存

### 实现模式

所有需要添加缓存的查询都应该遵循以下模式：

```typescript
// 1. 生成缓存键
const cacheKey = generateCacheKey('queryName', { chain, param1, param2 })

// 2. 检查缓存
const cached = getCached<any>(cacheKey)
if (cached) {
  logger.debug('queryName cache HIT', { cacheKey })
  return cached
}

// 3. 执行查询
const result = await fetchData(...)

// 4. 缓存结果
setCached(cacheKey, result, CACHE_TTL.APPROPRIATE_TTL)
```

---

## ✅ 检查清单

- [x] v3Pool - 已缓存
- [x] topV3Pools - 已缓存
- [x] v3PoolsForTokenPair - 已缓存
- [x] v3Transactions - 已缓存
- [x] v2Pair - 已缓存
- [x] topV2Pairs - 已缓存
- [x] v2Transactions - 已缓存
- [x] v4Pool - 已缓存
- [x] topV4Pools - 已缓存
- [x] v4PoolsForTokenPair - 已缓存
- [x] v4Transactions - 已缓存
- [x] token - 已缓存
- [x] tokens - 已缓存
- [x] swappableTokens - ✅ **已实现缓存** (Layer2)
- [x] poolsForPair - ✅ **已实现缓存** (Layer2)
- [x] v3PoolsForPair - ✅ **已实现缓存** (Layer2)
- [x] v2PairsForPair - ✅ **已实现缓存** (Layer2)
- [x] tokenProjects - ✅ **已实现缓存** (Layer1 LRU)
- [x] historicalProtocolVolume - ✅ **已实现缓存** (Layer2)
- [x] convert - ✅ **已实现缓存** (Layer2, 短期缓存 5分钟)
- [x] nftCollections - ✅ **已实现缓存** (Layer2)
- [x] portfolios - ✅ **已实现缓存** (Layer2)

---

## 缓存覆盖率：100%

**所有 22 个查询都已实现缓存！**

### 缓存实现总结

#### ✅ 已实现缓存的查询（22个）

**Layer1 (LRU 内存缓存) - 2个：**

- `token` - Token 基础信息
- `tokenProjects` - Token 项目信息

**Layer2 (内存缓存) - 20个：**

- Pool 查询（8个）：`v3Pool`, `topV3Pools`, `v3PoolsForTokenPair`, `v2Pair`, `topV2Pairs`, `v4Pool`, `topV4Pools`, `v4PoolsForTokenPair`
- Pool Pair 查询（3个）：`poolsForPair`, `v3PoolsForPair`, `v2PairsForPair`
- Transaction 查询（3个）：`v3Transactions`, `v2Transactions`, `v4Transactions`
- Token 查询（2个）：`tokens`, `swappableTokens`
- 其他查询（4个）：`historicalProtocolVolume`, `convert`, `nftCollections`, `portfolios`

### 缓存策略分布

- **Layer1 (LRU)**: 2 个查询 (9.1%)
- **Layer2 (内存)**: 20 个查询 (90.9%)
- **Layer3 (Redis)**: 在 `TokenResolver` 中处理 TokenMarket 和 FeeData

### 性能优化效果

- ✅ 所有查询都支持缓存命中，减少重复数据获取
- ✅ 空结果也被缓存，避免重复查询
- ✅ 合理的 TTL 配置，平衡数据新鲜度和缓存命中率
- ✅ 完整的日志记录，便于监控和调试

### 实现细节

1. **空结果缓存**：即使查询返回空数组或空对象，也会被缓存，避免重复查询
2. **Solana 链处理**：Solana 链的特殊情况（返回空结果）也会被缓存
3. **参数排序**：对于数组参数（如 `contracts`、`ownerAddresses`），会先排序再生成缓存键，确保一致性
4. **短期缓存**：`convert` 查询使用 5 分钟短期缓存，因为汇率可能变化
