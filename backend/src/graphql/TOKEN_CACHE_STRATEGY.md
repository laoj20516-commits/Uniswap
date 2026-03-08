# Token 查询缓存策略改进

## 概述

本文档描述了 token 查询（`token(chain: Chain!, address: String): Token`）的缓存策略改进，确保缓存键一致性和正确的缓存行为。

## Schema 定义

```graphql
token(chain: Chain!, address: String): Token
```
只排查后端：先确认前端发起的查询（含变量与请求字段），再对照后端实现是否一致

- `chain`: 必需参数，链类型
- `address`: 可选参数，token 地址（原生 token 可为 null/undefined）

## 缓存策略

### 1. 缓存键构建

使用 `CacheKeys.token({ chain, address })` 构建缓存键，确保：

- **链名称规范化**：转换为大写（如 `'Ethereum'` -> `'ETHEREUM'`）
- **地址规范化**：
  - 原生 token 占位符（`'NATIVE'`, `'native'`）-> 链特定原生代币地址
  - 稳定币符号（`'USDC'`, `'USDT'`, `'DAI'`, `'BUSD'`, `'USDB'`, `'cUSD'`）-> 稳定币地址
  - 常规地址 -> 规范化地址（小写）
- **格式**：`token:CHAIN:address`

### 2. 缓存层级

#### 第一层：QueryResolver 缓存检查

在调用 `querySingleToken` 之前，先检查缓存：

```typescript
// 构建统一的缓存键
const normalizedAddressForCache = isNativeToken
  ? normalizeNativeAddress(validatedChain, address)
  : (normalizeTokenAddress(validatedChain, address) || frontendAddress || address || '')
const lowerAddressForCache = normalizedAddressForCache.toLowerCase()
const cacheKey = CacheKeys.token({ chain: validatedChain, address: lowerAddressForCache })

// 检查缓存
if (hasCached(cacheKey)) {
  const cachedToken = getCached<ResolversParentTypes['Token'] | null>(cacheKey)
  if (cachedToken !== null && cachedToken !== undefined) {
    return cachedToken // 缓存命中
  } else if (cachedToken === null) {
    return null // 负缓存命中（token 不存在）
  }
}
```

#### 第二层：querySingleToken 内部缓存

`querySingleToken` 函数内部也实现了缓存机制，包括：
- 请求去重（deduplication）
- 缓存检查
- 批量查询优化

#### 第三层：Pool Data Fallback 缓存

如果 `querySingleToken` 返回 null，会尝试从 pool data 中查找 token。找到后也会缓存结果：

```typescript
const poolDataCacheKey = CacheKeys.token({ chain: validatedChain, address: lowerAddress })
setCached(poolDataCacheKey, token, TTL_PRESETS.MEDIUM) // 30 分钟
```

### 3. 缓存 TTL

- **正常 token**：1 小时（`CACHE_TTL.TOKEN`）
- **Pool data fallback**：30 分钟（`TTL_PRESETS.MEDIUM`）
- **负缓存（token 不存在）**：15 分钟（`TTL_PRESETS.SHORT`）

### 4. 缓存键一致性

确保在所有地方使用相同的缓存键构建逻辑：

1. **QueryResolver.token**：使用 `CacheKeys.token({ chain, address: lowerAddressForCache })`
2. **querySingleToken**：内部使用 `CacheKeys.token({ chain, address: lowerAddress })`
3. **Pool data fallback**：使用 `CacheKeys.token({ chain, address: lowerAddress })`

所有地方都使用 `CacheKeyBuilder.normalizeAddress` 进行地址规范化，确保一致性。

## 改进点

### 1. 第一层缓存检查

在 `QueryResolver.token` 中添加了第一层缓存检查，避免不必要的 `querySingleToken` 调用。

### 2. 显式缓存结果

在 `querySingleToken` 成功返回后，显式缓存结果，确保使用正确的缓存键：

```typescript
const finalCacheKey = CacheKeys.token({ chain: validatedChain, address: lowerAddress })
setCached(finalCacheKey, token, CACHE_TTL.TOKEN)
```

### 3. 负缓存

当 token 未找到时，缓存 null 结果（负缓存），避免重复查询不存在的 token：

```typescript
const negativeCacheKey = CacheKeys.token({ chain: validatedChain, address: lowerAddressForCache })
setCached(negativeCacheKey, null, TTL_PRESETS.SHORT) // 15 分钟
```

### 4. 统一的地址规范化

所有地方都使用相同的地址规范化逻辑：
- `normalizeTokenAddress`：处理稳定币符号和原生 token 占位符
- `normalizeNativeAddress`：处理原生 token 地址
- `CacheKeyBuilder.normalizeAddress`：统一的缓存键地址规范化

## 使用示例

### 查询原生 token

```graphql
query {
  token(chain: ETHEREUM, address: null) {
    id
    symbol
    name
    decimals
  }
}
```

缓存键：`token:ETHEREUM:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee`

### 查询稳定币

```graphql
query {
  token(chain: ETHEREUM, address: "USDC") {
    id
    symbol
    name
    decimals
  }
}
```

缓存键：`token:ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`

### 查询常规 token

```graphql
query {
  token(chain: ETHEREUM, address: "0x...") {
    id
    symbol
    name
    decimals
  }
}
```

缓存键：`token:ETHEREUM:0x...`（小写）

## 注意事项

1. **原生 token 处理**：当 `address` 为 `null` 或 `undefined` 时，使用 `normalizeNativeAddress` 获取链特定的原生 token 地址。

2. **稳定币符号**：支持使用稳定币符号（如 `"USDC"`）查询，会自动映射到对应的地址。

3. **缓存键一致性**：确保所有地方使用相同的地址规范化逻辑，避免缓存键不一致导致的缓存未命中。

4. **负缓存**：负缓存使用较短的 TTL（15 分钟），因为 token 可能稍后被创建。

5. **Pool data fallback**：从 pool data 获取的 token 使用较短的 TTL（30 分钟），因为这是 fallback 数据，可能不如主数据源准确。

## 相关文件

- `server/src/graphql/resolvers/QueryResolver.ts` - Token 查询 resolver
- `server/src/graphql/utils/batchQuery.ts` - querySingleToken 实现
- `server/src/graphql/utils/CacheKeyBuilder.ts` - 缓存键构建器
- `server/src/graphql/utils/validation.ts` - 地址规范化工具
- `server/src/graphql/utils/CacheTTL.ts` - 缓存 TTL 配置

