# 批量查询实现分析

## 概述

批量查询系统提供了高效的 GraphQL 查询优化，包括：
- 按链分组查询
- 并发控制
- 缓存策略
- 本地数据源优先
- 请求去重和合并

## 核心文件

### 1. `batchQuery.ts` - 主要批量查询实现

#### 主要函数

##### `batchQueryTokensByChainsAndAddressesMultiChain`
**位置**: 第 538-553 行

**功能**: 跨多个链批量查询 token 数据

**签名**:
```typescript
export async function batchQueryTokensByChainsAndAddressesMultiChain(
  chains: Chain[],
  tokenAddresses: Record<number, string[] | undefined>,
  options: BatchQueryOptions = {}
): Promise<Array<{ chain: Chain; token: SubgraphTokenFormat }>>
```

**实现逻辑**:
1. 遍历每个链
2. 获取该链的 token 地址列表
3. 调用 `batchTokenProjectTokens` 查询该链的 tokens
4. 将结果映射为 `{ chain, token }` 格式
5. 返回所有链的结果

**关键点**:
- 使用 `useFullQuery: true` 获取完整 token 数据
- 启用缓存 (`enableCache: true`)
- 使用 `CACHE_TTL.TOKEN` 作为缓存 TTL

##### `batchTokenProjectTokens`
**位置**: 第 146-525 行

**功能**: 查询单个链的多个 token（支持单个或多个）

**签名**:
```typescript
export async function batchTokenProjectTokens(
  chain: Chain,
  tokenAddresses: string[],
  options: BatchQueryOptions = {}
): Promise<Array<{ id: string; chain: Chain; address: string; symbol: string | undefined; name: string | undefined; decimals: number | undefined; token: SubgraphTokenFormat }>>
```

**实现流程**:

1. **去重处理** (第 152 行):
   ```typescript
   const uniqueAddresses = [...new Set(tokenAddresses.map((addr) => addr.toLowerCase()))]
   ```

2. **缓存检查** (第 261-335 行):
   - 检查每个 token 的缓存
   - 分离已缓存和未缓存的地址
   - 如果全部缓存，直接返回缓存结果
   - 如果部分缓存，只查询未缓存的 token

3. **数据源优先级** (第 342-428 行):
   - **优先级 1**: 本地数据源 (`getLocalToken`)
     - 更快、更可靠
     - 包含完整的市场数据
     - 使用 `transformLocalTokenToSubgraphFormat` 转换格式
   - **优先级 2**: Subgraph 查询
     - 如果本地数据源不可用
     - 使用 Apollo Client 查询
     - 支持 `GET_TOKEN_QUERY` 或 `GET_TOKEN_SIMPLE_QUERY`

4. **数据转换** (第 171-258 行):
   - `transformLocalTokenToSubgraphFormat`: 将本地 token 数据转换为 subgraph 格式
   - 验证数值字段，防止 NaN/Infinity
   - 提取 `AmountDataSource` 的值

5. **错误处理** (第 428-523 行):
   - 捕获查询错误
   - 记录错误日志
   - 返回空数组而不是抛出异常

**默认选项** (第 60-67 行):
```typescript
const DEFAULT_OPTIONS: Required<BatchQueryOptions> = {
  batchSize: 50,        // 每批处理最多 50 个项目
  concurrency: 5,       // 最多 5 个并发批次
  cacheTTL: CACHE_TTL.TOKEN,
  enableCache: true,
  useFullQuery: true,
  mergeSimilar: true,
}
```

##### `processTokenProjectTokensBatch`
**位置**: 第 91-130 行

**功能**: 处理 TokenProject.tokens 批量查询

**实现**:
- 将项目分割成批次
- 使用并发控制处理批次
- 过滤 null/undefined 值
- 扁平化结果数组

### 2. `batchQueryOptimizer.ts` - 批量查询优化器

#### 主要功能

##### `deduplicateRequest`
**位置**: 第 45-80 行

**功能**: 请求去重 - 如果相同请求在时间窗口内多次发起，返回同一个 Promise

**实现**:
- 使用 `pendingRequests` Map 跟踪待处理请求
- 如果请求已存在，返回现有 Promise
- 请求完成后清理（延迟清理以支持去重窗口）

**去重窗口**: 100ms (第 33 行)

##### `mergeSimilarQueries`
**位置**: 第 86-109 行

**功能**: 合并相似查询

**实现**:
- 按查询类型分组
- 调用 `mergeSimilarQueriesByQueryType` 合并
- 返回合并后的请求数组

##### `executeBatch`
**位置**: 第 114-179 行

**功能**: 执行批量请求，带并发控制

**实现流程**:
1. 合并相似查询（如果启用）
2. 按优先级排序
3. 分割成批次
4. 使用并发限制执行批次
5. 错误处理：标记失败的请求
6. 映射结果回原始请求顺序

**默认配置** (第 30-35 行):
```typescript
const DEFAULT_CONFIG: Required<BatchQueryConfig> = {
  maxBatchSize: 20,           // 每批最多 20 个请求
  maxConcurrency: 5,          // 最多 5 个并发批次
  deduplicationWindow: 100,    // 100ms 去重窗口
  mergeSimilar: true,          // 启用相似查询合并
}
```

##### `batchSubgraphQueries`
**位置**: 第 185-250 行

**功能**: 智能批量 subgraph 查询

**实现**:
- 按批次执行查询
- 支持超时控制（默认 30 秒）
- 使用 `Promise.race` 实现超时
- 错误处理：标记失败的查询

## 数据流

### TokenProject.tokens 查询流程

```
TokenResolver.tokens
  ↓
batchQueryTokensByChainsAndAddressesMultiChain
  ↓
batchTokenProjectTokens (每个链)
  ↓
  1. 检查缓存
     ├─ 全部缓存 → 返回缓存结果
     └─ 部分/无缓存 → 继续查询
  ↓
  2. 数据源查询
     ├─ 优先级 1: 本地数据源 (getLocalToken)
     │   └─ transformLocalTokenToSubgraphFormat
     └─ 优先级 2: Subgraph 查询
         └─ Apollo Client query
  ↓
  3. 缓存结果
  ↓
  4. 返回结果
```

## 关键特性

### 1. 缓存策略

- **多层缓存**:
  - Layer1: LRU 内存缓存（快速访问）
  - Layer2: 通用内存缓存
  - Layer3: Redis 分布式缓存（跨服务器共享）

- **缓存键生成**:
  - 使用 `CacheKeys.token({ chain, address })`
  - 确保唯一性和一致性

- **缓存验证**:
  - 验证缓存数据的有效性
  - 过滤无效值（NaN/Infinity）
  - 更新缓存如果数据变化

### 2. 数据源优先级

1. **本地数据源** (`localTokens.json`):
   - 最快、最可靠
   - 包含完整市场数据
   - 使用统一的 `LocalTokenDataSource` 接口

2. **Subgraph 查询**:
   - 后备方案
   - 支持完整查询或简化查询
   - 使用 Apollo Client

### 3. 性能优化

- **去重**: 相同请求在 100ms 窗口内只执行一次
- **批量处理**: 最多 50 个项目/批次
- **并发控制**: 最多 5 个并发批次
- **查询合并**: 合并相似的查询
- **本地数据优先**: 减少网络请求

### 4. 错误处理

- **优雅降级**: 查询失败时返回空数组而不是抛出异常
- **部分失败处理**: 单个 token 查询失败不影响其他 token
- **错误日志**: 记录详细的错误信息
- **超时控制**: 30 秒超时防止长时间等待

## 返回类型

### SubgraphTokenFormat

```typescript
export interface SubgraphTokenFormat {
  id: string
  chain?: Chain
  address?: string
  symbol?: string
  name?: string
  decimals?: number
  priceUSD?: number | string
  totalValueLockedUSD?: number | string
  totalSupply?: number | string
  derivedETH?: number | string
  volumeUSD?: number | string
  feesUSD?: number | string
}
```

### batchQueryTokensByChainsAndAddressesMultiChain 返回

```typescript
Array<{ chain: Chain; token: SubgraphTokenFormat }>
```

### batchTokenProjectTokens 返回

```typescript
Array<{
  id: string
  chain: Chain
  address: string
  symbol: string | undefined
  name: string | undefined
  decimals: number | undefined
  token: SubgraphTokenFormat
}>
```

## 使用示例

### TokenResolver.tokens 中的使用

```typescript
const results = await batchQueryTokensByChainsAndAddressesMultiChain(
  chainsToQuery,
  tokenAddresses,
  {
    batchSize: 50,
    concurrency: 5,
    enableCache: true,
    cacheTTL: tokenCacheTTL,
    useFullQuery: true,
  }
)

// 转换结果
const tokens = results
  .map(({ chain, token }) => {
    if (!token || !token.id || !chain) return null
    return {
      id: token.id,
      chain,
      address: token.address || '',
      symbol: token.symbol ?? undefined,
      name: token.name ?? undefined,
      decimals: typeof token.decimals === 'number' 
        ? token.decimals 
        : 18,
      __typename: 'Token' as const,
    }
  })
  .filter((token) => token !== null)
```

## 注意事项

1. **Null 值处理**: 
   - 所有批量查询函数都过滤 null/undefined 值
   - 确保返回的数组不包含 null 元素

2. **数值验证**:
   - 所有数值字段都经过验证
   - 防止 NaN/Infinity 值
   - 使用 `safeParseNumeric` 辅助函数

3. **类型安全**:
   - 使用 TypeScript 类型保护
   - 验证必需字段存在
   - 使用类型断言确保类型正确

4. **性能考虑**:
   - 批量大小和并发数可配置
   - 根据实际需求调整参数
   - 监控查询性能

## 总结

批量查询系统提供了：
- ✅ 高效的查询优化
- ✅ 多层缓存支持
- ✅ 本地数据源优先
- ✅ 优雅的错误处理
- ✅ 请求去重和合并
- ✅ 并发控制
- ✅ 类型安全

所有实现都符合 GraphQL schema 要求，确保返回的数据类型正确且不包含 null 值。
