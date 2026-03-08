# 缓存预热 - 本地数据源统一实现

## 概述

所有缓存预热功能已统一从本地数据源获取数据，不依赖外部 API 或 Subgraph。这确保了：
- ✅ 更快的响应时间（无需等待外部 API）
- ✅ 更高的可靠性（不依赖外部服务）
- ✅ 更好的性能（本地数据读取速度快）
- ✅ 一致的缓存策略（所有数据源统一）

## 数据源映射

### 1. Pools 数据
- **数据源**: `localPools.json`
- **函数**: 
  - `warmupTopPoolsCache()` - V3 pools
  - `warmupTopV2PairsCache()` - V2 pairs
  - `warmupTopV4PoolsCache()` - V4 pools
- **获取方式**: `getLocalPoolsByChainId(chainId)`

### 2. Tokens 数据
- **数据源**: `localTokens.json`, `unifiedDataSource.json`
- **函数**: 
  - `warmupTokenCache()` - Top tokens
  - `warmupPopularTokensCache()` - Popular tokens
- **获取方式**: 
  - `getLocalTokens()` - 获取所有 tokens
  - `getLocalToken(chain, address)` - 获取单个 token
  - `batchQueryTokensByChainsAndAddressesMultiChain()` - 批量查询（内部优先使用本地数据源）

### 3. TokenProject 数据
- **数据源**: `localTokens.json` (通过 `getTokenProjectData`)
- **函数**: `warmupTokenProjectCache()` - TokenProject 数据
- **获取方式**: `getTokenProjectData(chain, address)` - 内部优先使用 `getLocalProjectData()`

### 4. Token Market 数据
- **数据源**: 
  - `historicalPrice.json` - 历史价格
  - `historicalVolume.json` - 历史交易量
  - `historicalTVL.json` - 历史 TVL
  - `localTokens.json` - 当前价格和 TVL
- **函数**: 
  - `warmupTokenCache()` - 市场数据预热
  - `warmupPopularTokensCache()` - 热门代币市场数据
- **获取方式**: `getTokenMarketData(chain, address, currency)` - 统一使用本地数据源

### 5. Transactions 数据
- **数据源**: `localTransactions.json`
- **函数**: `warmupTransactionsCache()` - V2/V3/V4 transactions
- **获取方式**: `getLocalTransactionsByChainAndVersion(chain, version)`

### 6. Fee Data 数据
- **数据源**: `localFeeData.json`
- **函数**: `warmupTokenFeeDataCache()` - Token fee data
- **获取方式**: `getLocalFeeData(chain, address)`

## 缓存预热函数列表

### 1. `warmupTopPoolsCache(chain, limit)`
- ✅ 从 `localPools.json` 获取 V3 pools
- ✅ 按 TVL 排序
- ✅ 缓存到 Layer1 (LRU 内存缓存)
- ✅ 预取关联的 token 数据（project, market）

### 2. `warmupTopV2PairsCache(chain, limit)`
- ✅ 从 `localPools.json` 获取 V2 pairs
- ✅ 按 TVL 排序
- ✅ 缓存到 Layer1 (LRU 内存缓存)
- ✅ 预取关联的 token 数据（project, market）

### 3. `warmupTopV4PoolsCache(chain, limit)`
- ✅ 从 `localPools.json` 获取 V4 pools
- ✅ 按 TVL 排序
- ✅ 缓存到 Layer1 (LRU 内存缓存)
- ✅ 预取关联的 token 数据（project, market）

### 4. `warmupTransactionsCache(chain, version, limit)`
- ✅ 从 `localTransactions.json` 获取 transactions
- ✅ 按时间戳排序（最新的在前）
- ✅ 缓存到 Layer1 (LRU 内存缓存)

### 5. `warmupTokenCache(chain, limit)`
- ✅ 从 `localPools.json` 提取 tokens
- ✅ 使用 `batchQueryTokensByChainsAndAddressesMultiChain()` 预取 token 基础数据（内部优先使用本地数据源）
- ✅ 使用 `getTokenMarketData()` 预取市场数据（统一使用本地数据源）
- ✅ 市场数据缓存到 Layer3 (Redis)

### 6. `warmupTokenFeeDataCache(chain)`
- ✅ 从 `localFeeData.json` 获取 fee data
- ✅ 缓存到 Layer1 (LRU 内存缓存) 和 Layer3 (Redis)

### 7. `warmupPopularTokensCache()`
- ✅ 从配置的 `POPULAR_TOKEN_ADDRESSES` 获取热门代币列表
- ✅ 使用 `prefetchTokenData()` 预取 token 数据（内部优先使用本地数据源）
- ✅ 使用 `getTokenMarketData()` 预取市场数据（统一使用本地数据源）
- ✅ 市场数据缓存到 Layer3 (Redis)

### 8. `warmupTokenProjectCache(chain, limit)` ⭐ 新增
- ✅ 从 `localPools.json` 和 `localTokens.json` 获取 tokens
- ✅ 使用 `getTokenProjectData()` 预取 TokenProject 数据（内部优先使用本地数据源）
- ✅ 缓存 TokenProject 数据到 Layer1 (LRU 内存缓存) 和 Layer3 (Redis 缓存)
- ✅ 如果 project 有 tokens 列表，也预热 `TokenProject.tokens` 缓存（同时存储到 Layer1 和 Layer3）

## 启动时预热

### `warmupOnStartup()`
在服务器启动时自动预热以下数据：

**每个主链（Ethereum, Polygon, Arbitrum, Optimism, Base）**：
1. ✅ V3 Pools (top 20)
2. ✅ V2 Pairs (top 20)
3. ✅ V4 Pools (top 20)
4. ✅ V2 Transactions (top 25)
5. ✅ V3 Transactions (top 25)
6. ✅ V4 Transactions (top 25)
7. ✅ Tokens (top 50)
8. ✅ Fee Data
9. ✅ TokenProject (top 50) ⭐ 新增

**全局**：
- ✅ Popular Tokens（所有链的热门代币）

**总计**: `5 chains × 9 tasks + 1 popular tokens task = 46 tasks`

## 数据源优先级

所有缓存预热功能遵循以下数据源优先级：

1. **本地 JSON 文件**（最高优先级）
   - `unifiedDataSource.json` > `localTokens.json` > `tokenlist.json`
   - `localPools.json`
   - `localTransactions.json`
   - `localFeeData.json`
   - `historicalPrice.json`, `historicalVolume.json`, `historicalTVL.json`

2. **内存缓存**（如果已存在且未过期）

3. **Redis 缓存**（Layer3，跨服务器共享）

**注意**: 所有缓存预热功能**不查询外部 API 或 Subgraph**，完全依赖本地数据源。

## 缓存层级

### Layer1: LRU 内存缓存
- Pools, Pairs, Transactions
- Tokens, TokenProject
- Fee Data

### Layer3: Redis 缓存（分布式）
- Token Market Data
- Token Fee Data（跨服务器共享）
- TokenProject Data（跨服务器共享）⭐ 新增
- TokenProject.tokens（跨服务器共享）⭐ 新增

## 日志标记

所有缓存预热日志都包含 `source: 'local'` 标记，便于追踪和调试：

```typescript
logger.info('CacheWarmup: Cached X pools', {
  chain,
  source: 'local', // ✅ 标记数据源
})
```

## 使用示例

### 手动预热单个链
```typescript
import { warmupTokenProjectCache } from './cacheWarmup.js'

// 预热 Ethereum 链的 TokenProject 数据（top 50）
await warmupTokenProjectCache('ETHEREUM', 50)
```

### 启动时自动预热
```typescript
import { warmupOnStartup } from './cacheWarmup.js'

// 服务器启动时自动预热所有主链
await warmupOnStartup()
```

## 相关文件

- **缓存预热实现**: `server/src/graphql/utils/cacheWarmup.ts`
- **本地数据服务**: `server/src/graphql/services/localDataService.ts`
- **TokenProject 服务**: `server/src/graphql/services/tokenProjectService.ts`
- **Token Market 服务**: `server/src/graphql/services/tokenMarketService.ts`
- **批量查询工具**: `server/src/graphql/utils/batchQuery.ts`
- **预取工具**: `server/src/graphql/utils/prefetch.ts`

## 更新日志

- **2024-01-XX**: 初始实现，统一从本地数据源获取数据
- **2024-01-XX**: 添加 TokenProject 缓存预热功能
- **2024-01-XX**: 添加 `source: 'local'` 日志标记
- **2024-01-XX**: 更新所有函数注释，明确数据源

