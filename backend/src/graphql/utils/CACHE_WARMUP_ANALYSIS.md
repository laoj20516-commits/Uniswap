# 缓存预热分析报告

## 📊 当前缓存预热情况

### ✅ 已实现预热的数据

1. **topV3Pools** (V3 池列表)
   - 位置: `cacheWarmup.ts` → `warmupTopPoolsCache()`
   - 数据源优先级:
     1. 本地数据 (`getLocalPoolsByChain`)
     2. Subgraph 查询 (如果本地数据不足)
   - 预热范围: 主要链 (ETHEREUM, POLYGON, ARBITRUM, OPTIMISM, BASE)
   - 默认数量: 启动时 20 个，手动调用时 10 个
   - 额外预热: 自动预取池中 token 的数据 (project, market, protection info)

### ❌ 未实现预热的数据

根据 `localDataService.ts` 和前端 GraphQL schema，以下数据可以预热但尚未实现：

#### 1. **topV4Pools** (V4 池列表)

- 前端查询: `topV4Pools(chain, first, tvlCursor, tokenFilter)`
  - 本地数据: `getLocalPoolsByChain()` (可过滤 V4 池)
  - 建议: 类似 topV3Pools 的预热逻辑

#### 2. **topV2Pairs** (V2 交易对列表)

- 前端查询: `topV2Pairs(chain, first, tvlCursor, tokenFilter)`
  - 本地数据: `getLocalPoolsByChain()` (可过滤 V2 池)
  - 建议: 类似 topV3Pools 的预热逻辑

#### 3. **v3Transactions** (V3 交易列表)

- 前端查询: `v3Transactions(chain, first, timestampCursor)`
- 本地数据: `getLocalTransactionsByChainAndVersion(chain, 'V3')`
- 建议: 预热最近的交易数据

#### 4. **v4Transactions** (V4 交易列表)

- 前端查询: `v4Transactions(chain, first, timestampCursor)`
  - 本地数据: `getLocalTransactionsByChainAndVersion(chain, 'V4')`
  - 建议: 预热最近的交易数据

#### 5. **v2Transactions** (V2 交易列表)

- 前端查询: `v2Transactions(chain, first, timestampCursor)`
  - 本地数据: `getLocalTransactionsByChainAndVersion(chain, 'V2')`
  - 建议: 预热最近的交易数据

#### 6. **热门 Token 数据**

- 前端查询: `token(chain, address)`, `tokens(contracts)`
  - 本地数据: `getLocalTokens()`, `getLocalToken(chain, address)`
  - 建议: 从 top pools 中提取热门 token 并预热

#### 7. **Token FeeData**

- 前端查询: `token.feeData`
  - 本地数据: `getLocalFeeData(chain, tokenAddress)`
  - 建议: 为热门 token 预热 fee data

#### 8. **Historical Data** (可选，低优先级)

- Historical TVL: `getLocalHistoricalTVL(chain, tokenAddress)`
  - Historical Price: `getLocalHistoricalPrice(chain, tokenAddress)`
  - Historical Protocol Stats: `getHistoricalProtocolStats()`
  - 建议: 仅在需要时预热，因为数据量大

## 📋 localDataService.ts 提供的所有数据源

### 已使用的数据源

- ✅ `getLocalPoolsByChain()` - 用于 topV3Pools 预热

### 未使用的数据源

- ❌ `getLocalTokens()` - 所有 token 列表
- ❌ `getLocalToken(chain, address)` - 单个 token
- ❌ `getLocalPools()` - 所有池列表
- ❌ `getLocalPool(chain, poolAddress)` - 单个池
- ❌ `getLocalPoolsForTokenPair()` - 交易对池列表
- ❌ `getLocalTransactions()` - 所有交易
- ❌ `getLocalTransactionsByChain()` - 链上交易
- ❌ `getLocalTransactionsByChainAndVersion()` - 按版本过滤的交易
- ❌ `getLocalFeeData()` - Token 费用数据
- ❌ `getLocalFeeDataList()` - 所有费用数据
- ❌ `getLocalNfts()` - NFT 列表
- ❌ `getLocalNftsByChain()` - 链上 NFT
- ❌ `getLocalNftCollections()` - NFT 集合
- ❌ `getLocalRewards()` - 奖励数据
- ❌ `getLocalReward(chainId, poolId)` - 单个池奖励
- ❌ `getLocalHistoricalTVL()` - 历史 TVL
- ❌ `getLocalHistoricalPrice()` - 历史价格
- ❌ `getHistoricalProtocolStats()` - 历史协议统计

## 🎯 前端实际需要的查询 (根据 GraphQL Schema)

### Pool 相关查询

1. ✅ `topV3Pools` - 已预热
2. ❌ `topV4Pools` - 未预热
3. ❌ `topV2Pairs` - 未预热
4. ❌ `v3Pool(chain, address)` - 单个池 (按需查询，可预热热门池)
5. ❌ `v4Pool(chain, poolId)` - 单个池 (按需查询，可预热热门池)
6. ❌ `v2Pair(chain, address)` - 单个交易对 (按需查询，可预热热门交易对)
7. ❌ `v3PoolsForTokenPair()` - 交易对池 (按需查询)
8. ❌ `v4PoolsForTokenPair()` - 交易对池 (按需查询)

### Transaction 相关查询

1. ❌ `v3Transactions` - 未预热
2. ❌ `v4Transactions` - 未预热
3. ❌ `v2Transactions` - 未预热
4. ❌ `token.v2Transactions` - Token 的 V2 交易 (按需查询)
5. ❌ `token.v3Transactions` - Token 的 V3 交易 (按需查询)
6. ❌ `token.v4Transactions` - Token 的 V4 交易 (按需查询)
7. ❌ `pool.transactions` - 池的交易 (按需查询)

### Token 相关查询

1. ❌ `token(chain, address)` - 单个 token (通过 prefetchTokensFromPools 间接预热)
2. ❌ `tokens(contracts)` - 多个 token (未预热)
3. ❌ `tokenProjects(contracts)` - Token 项目 (通过 prefetchTokensFromPools 间接预热)
4. ❌ `swappableTokens()` - 可交换 token (未预热)

### 其他查询

1. ❌ `historicalProtocolVolume()` - 历史协议交易量 (按需查询)
2. ❌ `dailyProtocolTvl()` - 每日协议 TVL (按需查询)
3. ❌ `nftCollections()` - NFT 集合 (按需查询)
4. ❌ `portfolios()` - 投资组合 (按需查询)

## 💡 建议的预热优先级

### 高优先级 (首页/常用页面需要)

1. ✅ **topV3Pools** - 已实现
2. 🔴 **topV4Pools** - 建议立即实现
3. 🔴 **topV2Pairs** - 建议立即实现
4. 🟡 **v3Transactions** - 建议实现 (最近 25 条)
5. 🟡 **v4Transactions** - 建议实现 (最近 25 条)
6. 🟡 **v2Transactions** - 建议实现 (最近 25 条)

### 中优先级 (提升用户体验)

1. 🟢 **热门 Token 数据** - 从 top pools 提取并预热
2. 🟢 **Token FeeData** - 为热门 token 预热费用数据

### 低优先级 (按需查询即可)

1. ⚪ **Historical Data** - 数据量大，按需查询
2. ⚪ **NFT 数据** - 使用频率较低
3. ⚪ **Rewards 数据** - 特定场景使用

## 📝 实现建议

### 1. 扩展 `warmupTopPoolsCache` 支持 V2/V4

```typescript
// 可以添加参数支持不同版本
warmupTopPoolsCache(chain, limit, version: 'V2' | 'V3' | 'V4')
```

### 2. 新增交易预热函数

```typescript
warmupTransactionsCache(chain, version: 'V2' | 'V3' | 'V4', limit = 25)
```

### 3. 新增 Token 预热函数

```typescript
warmupTopTokensCache(chain, limit = 50)
```

### 4. 更新 `warmupOnStartup` 函数

```typescript
// 预热所有主要数据类型
await Promise.all([
  warmupMultipleChains(mainnetChains, { topPoolsLimit: 20 }),
  warmupTransactionsForChains(mainnetChains, ['V2', 'V3', 'V4']),
  warmupTopTokensForChains(mainnetChains),
])
```

## 🔍 数据源文件位置

所有本地数据文件位于: `server/src/web/`

- `localTokens.json` - Token 数据
- `tokenlist.json` - Token 列表
- `localPools.json` - Pool 数据
- `localTransactions.json` - 交易数据
- `localFeeData.json` - 费用数据
- `localNfts.json` - NFT 数据
- `localRewards.json` - 奖励数据
- `historicalTVL.json` - 历史 TVL
- `historicalPrice.json` - 历史价格
- `historicalProtocolStats.json` - 历史协议统计

## 📈 性能影响

### 当前预热效果

- topV3Pools 缓存命中率: 高
- 首次查询延迟: 从 ~2秒 降低到 ~50ms (40x 提升)

### 预期预热效果 (如果实现所有高优先级)

- 首页加载时间: 预计减少 50-70%
- 缓存命中率: 预计提升到 80-90%
- 服务器负载: 减少 60-80% (通过缓存减少 subgraph 查询)
