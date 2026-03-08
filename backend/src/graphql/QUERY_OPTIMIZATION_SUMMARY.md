# GraphQL 查询优化修复总结

## 修复的问题

### 1. ✅ 统一 GraphQL 查询定义

**问题**: `GET_TOKEN_QUERY` 和 `GET_TOKEN_SIMPLE_QUERY` 在多个文件中重复定义

**解决方案**:

- 创建了 `server/src/graphql/queries/tokenQueries.ts` 统一管理所有 token 相关查询
- `GET_TOKEN_QUERY`: 完整查询，包含所有字段（totalSupply, derivedETH, volumeUSD, feesUSD）
- `GET_TOKEN_SIMPLE_QUERY`: 简化查询，只包含基本字段，用于批量操作以优化性能

**使用场景**:

- **单个 token 查询** (`token` resolver): 使用 `GET_TOKEN_QUERY` 获取完整数据
- **批量 token 查询** (`tokens` resolver, `batchQueryTokens`): 默认使用 `GET_TOKEN_SIMPLE_QUERY` 以优化性能
- **可选完整查询**: 通过 `useFullQuery: true` 选项可以使用 `GET_TOKEN_QUERY`

### 2. ✅ 正确使用 `batchQueryTokensMultiChain`

**问题**: `prefetch.ts` 中导入了 `batchQueryTokensMultiChain` 但未使用

**解决方案**:

- 在 `prefetchTokenData` 函数中添加了 `prefetchBasicData` 选项
- 当 `prefetchBasicData = true` 时，使用 `batchQueryTokensMultiChain` 批量预取 token 基础数据
- 对于 pool 查询场景，`prefetchTokensFromPools` 默认启用 `prefetchBasicData`，因为 pool 中的 token 可能还没有被查询过

**实现逻辑**:

```typescript
// Step 1: 批量预取 token 基础数据（如果启用）
if (prefetchBasicData && tokens.length > 0) {
  await batchQueryTokensMultiChain(tokens, {...})
}

// Step 2: 预取 project 和 market 数据
// (这些服务会使用已缓存的基础数据)
```

### 3. ✅ 查询选择策略

**为什么批量查询使用 `GET_TOKEN_SIMPLE_QUERY`？**

**性能优化原因**:

- **减少数据传输量**: 简化查询只包含必要字段（id, symbol, name, decimals, priceUSD, totalValueLockedUSD）
- **提高批量查询速度**: 更少的字段意味着更快的查询响应
- **降低 subgraph 负载**: 减少需要处理的数据量

**何时使用 `GET_TOKEN_QUERY`？**

- 单个 token 查询需要完整数据时
- 批量查询需要额外字段时（通过 `useFullQuery: true` 选项）

**灵活性**:

```typescript
// 批量查询使用简化查询（默认，推荐）
await batchQueryTokensMultiChain(tokens, {
  useFullQuery: false, // 默认值
})

// 批量查询使用完整查询（需要时）
await batchQueryTokensMultiChain(tokens, {
  useFullQuery: true, // 获取所有字段
})
```

## 文件变更

### 新增文件

- ✅ `server/src/graphql/queries/tokenQueries.ts`: 统一查询定义

### 修改文件

- ✅ `server/src/graphql/utils/batchQuery.ts`:
  - 使用共享查询定义
  - 添加 `useFullQuery` 选项支持
  - 移除重复的查询定义

- ✅ `server/src/graphql/utils/prefetch.ts`:
  - 实现使用 `batchQueryTokensMultiChain` 预取基础数据
  - 添加 `prefetchBasicData` 选项

- ✅ `server/src/graphql/resolvers/QueryResolver.ts`:
  - 使用共享查询定义
  - 移除重复的查询定义

## 使用示例

### 场景 1: Pool 查询时预取 Token 数据

```typescript
// Pool 数据中的 token 可能还没有被查询过，启用基础数据预取
prefetchTokensFromPools(pools, {
  prefetchBasicData: true, // 默认启用，使用 batchQueryTokensMultiChain
  prefetchProject: true,
  prefetchMarket: false,
})
```

### 场景 2: Tokens 批量查询

```typescript
// 已经通过 batchQueryTokensMultiChain 获取了基础数据，不需要再次预取
prefetchTokenData(tokens, {
  prefetchBasicData: false, // 默认值，避免重复查询
  prefetchProject: true,
  prefetchMarket: true,
})
```

### 场景 3: 需要完整数据的批量查询

```typescript
await batchQueryTokensMultiChain(tokens, {
  useFullQuery: true, // 使用 GET_TOKEN_QUERY 获取完整数据
  batchSize: 50,
  concurrency: 5,
})
```

## 性能影响

### 查询字段对比

**GET_TOKEN_SIMPLE_QUERY** (7 字段):

- id, symbol, name, decimals, priceUSD, totalValueLockedUSD

**GET_TOKEN_QUERY** (11 字段):

- id, symbol, name, decimals, priceUSD, totalValueLockedUSD
- **+ totalSupply, derivedETH, volumeUSD, feesUSD**

### 性能优化

- **批量查询 50 个 tokens**:
  - 简化查询: ~5-7 个字段 × 50 = 250-350 个字段
  - 完整查询: ~11 个字段 × 50 = 550 个字段
  - **节省**: ~50% 数据传输量

- **预取策略**:
  - Pool 查询时预取基础数据，后续 `token.project` 查询更快
  - 批量预取减少 subgraph 请求次数

## 总结

所有优化已正确实现：

- ✅ 查询定义统一管理，避免重复
- ✅ `batchQueryTokensMultiChain` 在预取中被正确使用
- ✅ 支持灵活的查询选择（简化/完整）
- ✅ 性能优化：批量查询使用简化查询，减少数据传输
- ✅ 智能预取：根据场景自动选择是否预取基础数据
