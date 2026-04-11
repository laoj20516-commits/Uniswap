# 前端 GraphQL Schema vs Subgraph Schema 对比分析

## 📊 关键发现

### ✅ Subgraph 已提供的字段（直接映射）

**Pool 实体：**

- ✅ `id` (Bytes) → 需要转换为 String
- ✅ `feeTier` (BigInt) → 需要转换为 Float
- ✅ `token0`, `token1` (Token 关系)
- ✅ `txCount` (BigInt) → 需要转换为 Int
- ✅ `createdAtTimestamp` (BigInt) → 需要转换为 Int
- ✅ `totalValueLockedUSD` (BigDecimal) → 可用于 `totalLiquidity.value`

**Token 实体：**

- ✅ `id`, `symbol`, `name`, `decimals`
- ✅ `totalSupply`, `volume`, `volumeUSD`, `feesUSD`

**时间序列数据：**

- ✅ `PoolDayData` - 日级别数据
- ✅ `PoolHourData` - 小时级别数据
- ✅ `TokenDayData` - Token 日级别数据
- ✅ `TokenHourData` - Token 小时级别数据

---

### ❌ 前端需要但 Subgraph 没有直接提供的字段

#### 1. **V3Pool 的计算字段（需要 Resolver 实现）**

```graphql
# 前端需要
cumulativeVolume(duration: HistoryDuration!): Amount
historicalVolume(duration: HistoryDuration!): [TimestampedAmount]
priceHistory(duration: HistoryDuration!): [TimestampedPoolPrice]
totalLiquidity: Amount  # 需要包装 totalValueLockedUSD
totalLiquidityPercentChange24h: Amount  # 需要计算 24h 变化
token0Supply: Float  # 需要从 totalValueLockedToken0 计算
token1Supply: Float  # 需要从 totalValueLockedToken1 计算
```

**解决方案：**

- 在 GraphQL Resolver 层实现这些计算
- 使用 `PoolDayData` / `PoolHourData` 聚合历史数据
- 计算 24h 前的 totalValueLockedUSD 来得到百分比变化

#### 2. **PoolTransaction 聚合类型**

```graphql
# 前端需要
transactions(first: Int!, timestampCursor: Int): [PoolTransaction]

type PoolTransaction {
  id: ID!
  chain: Chain!
  type: PoolTransactionType!  # SWAP | ADD | REMOVE
  hash: String!
  timestamp: Int!
  usdValue: Amount!
  account: String!
  token0: Token!
  token0Quantity: String!
  token1: Token!
  token1Quantity: String!
}
```

**Subgraph 提供：**

- ✅ `Swap` 实体（有 transaction 关系）
- ✅ `Mint` 实体（ADD 交易）
- ✅ `Burn` 实体（REMOVE 交易）
- ✅ `Collect` 实体（可能也需要）

**解决方案：**

- 在 Resolver 中合并 Swap/Mint/Burn 实体
- 映射 `type` 字段（Mint → ADD, Burn → REMOVE, Swap → SWAP）
- 从 `transaction.hash` 获取 hash
- 从 `transaction.timestamp` 获取 timestamp

#### 3. **高级 Token 字段（需要额外数据源）**

```graphql
# 前端需要
Token {
  project: TokenProject  # 包含 logo, description, homepageUrl 等
  market(currency: Currency): TokenMarket  # 价格、市值等
  protectionInfo: ProtectionInfo  # 安全信息
  feeData: FeeData  # 费用数据
}
```

**解决方案：**

- `TokenProject`: 需要额外的数据源（可能是静态配置或独立 API）
- `TokenMarket`: 可以从 subgraph 的 Token.priceUSD 计算，但需要额外数据
- `ProtectionInfo` / `FeeData`: 需要外部安全/费用数据源

---

## 🔧 实现建议

### 第一步：创建 GraphQL Resolver 映射层

在 `/v1/graphql` 层创建 resolvers：

```typescript
// resolvers/V3Pool.ts
export const V3PoolResolvers = {
  // 映射基础字段
  id: (pool: Pool) => pool.id.toHexString(),
  feeTier: (pool: Pool) => parseFloat(pool.feeTier.toString()) / 10000,
  txCount: (pool: Pool) => parseInt(pool.txCount.toString()),
  createdAtTimestamp: (pool: Pool) => parseInt(pool.createdAtTimestamp.toString()),
  
  // 计算字段
  totalLiquidity: async (pool: Pool) => ({
    value: parseFloat(pool.totalValueLockedUSD.toString()),
    currency: 'USD'
  }),
  
  totalLiquidityPercentChange24h: async (pool: Pool, _, context) => {
    const dayData24hAgo = await getPoolDayData24hAgo(pool.id)
    if (!dayData24hAgo) return { value: 0, currency: 'USD' }
    
    const current = parseFloat(pool.totalValueLockedUSD.toString())
    const previous = parseFloat(dayData24hAgo.tvlUSD.toString())
    const change = previous > 0 ? ((current - previous) / previous) * 100 : 0
    
    return { value: change, currency: 'USD' }
  },
  
  // 历史数据聚合
  cumulativeVolume: async (pool: Pool, { duration }) => {
    const volume = await aggregateVolumeByDuration(pool.id, duration)
    return { value: volume, currency: 'USD' }
  },
  
  historicalVolume: async (pool: Pool, { duration }) => {
    const dayData = await getPoolDayDataByDuration(pool.id, duration)
    return dayData.map(d => ({
      timestamp: parseInt(d.date.toString()) * 86400,
      value: parseFloat(d.volumeUSD.toString()),
      currency: 'USD'
    }))
  },
  
  // 交易聚合
  transactions: async (pool: Pool, { first, timestampCursor }) => {
    const swaps = await getSwaps(pool.id, first, timestampCursor)
    const mints = await getMints(pool.id, first, timestampCursor)
    const burns = await getBurns(pool.id, first, timestampCursor)
    
    return [...swaps, ...mints, ...burns]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, first)
      .map(mapToPoolTransaction)
  }
}
```

### 第二步：实现 Query Resolvers

```typescript
// resolvers/Query.ts
export const QueryResolvers = {
  v3Pool: async (_, { chain, address }) => {
    const pool = await Pool.load(Address.fromString(address))
    if (!pool) return null
    
    return {
      ...pool,
      protocolVersion: 'V3',
      chain: mapChain(chain)
    }
  },
  
  topV3Pools: async (_, { chain, first, tvlCursor, tokenFilter }) => {
    // 使用 subgraph 查询，按 totalValueLockedUSD 排序
    const pools = await queryTopPools(chain, first, tvlCursor, tokenFilter)
    return pools.map(p => ({ ...p, protocolVersion: 'V3', chain }))
  }
}
```

### 第三步：检查 Subgraph 完整性

根据用户建议的 6 个检查点：

1. ✅ **确认是最新 commit** - ✅ 已包含 `TokenHourData` 实体（schema.graphql 第 471 行）
2. ⚠️ **检查 subgraph.yaml** - ⚠️ 需要确认：
   - network: `mainnet` (第 28 行)
   - startBlock: `24140000` (第 35 行) - 使用的是较新的起始区块
   - ⚠️ **注意**: subgraph.yaml 使用的是 `src/v3-tokens/mappings/` 而不是 `src/v3/mappings/`
3. ✅ **检查 Bundle 初始化** - ✅ 已在 `factory.ts` 第 40-42 行初始化：

   ```typescript
   const bundle = new Bundle('1')
   bundle.ethPriceUSD = ZERO_BD
   bundle.save()
   ```

4. ✅ **检查 DayData/HourData 更新** - ✅ 已在所有事件处理函数中调用：
   - ✅ `swap.ts`: 第 155-161 行
   - ✅ `mint.ts`: 第 126-132 行
   - ✅ `burn.ts`: 第 94-100 行
   - ✅ `collect.ts`: 第 92-98 行
   - ✅ `initialize.ts`: 第 24-25 行
5. ⚠️ **检查 Factory/Router 地址** - ⚠️ 需要验证：
   - Factory 地址: `0x1F98431c8aD98523631AE4a59f267346ea31F984` (subgraph.yaml 第 30 行)
   - 需要确认 `constants.ts` 中的 `FACTORY_ADDRESS` 是否一致
6. ✅ **Schema 1:1 对比** - ✅ 本文档已完成

---

## ⚠️ 重要发现：v3-tokens vs v3 映射

**问题：** subgraph.yaml 使用的是 `src/v3-tokens/mappings/` 路径，但我们检查的是 `src/v3/mappings/`。

**检查结果：** ⚠️ **v3-tokens 映射的 Pool 相关更新函数调用不完整！**

**详情：**

- ✅ `v3-tokens/mappings/swap.ts`: 调用了 `updateTokenDayData` 和 `updateTokenHourData` (第 161-164 行)
- ❌ **但是缺少**: `updatePoolDayData`, `updatePoolHourData`, `updateUniswapDayData`
- ⚠️ `v3-tokens/mappings/mint.ts` 和 `collect.ts`: 也缺少部分更新函数调用

**影响：**

- ❌ PoolHourData 不会被更新（影响前端 `historicalVolume` 查询）
- ❌ UniswapDayData (全局协议数据) 不会被更新
- ✅ TokenDayData 和 TokenHourData 正常更新

**修复建议：**
需要在 `v3-tokens/mappings/swap.ts` 中添加缺失的更新函数调用，参考 `v3/mappings/swap.ts` 的实现。

---

## 📋 下一步行动清单

- [x] 实现 V3Pool Resolver 的基础字段映射 ✅
- [x] 实现 cumulativeVolume 和历史数据聚合 ✅
- [x] 实现 transactions 字段的 Swap/Mint/Burn 合并 ✅
- [x] 实现 totalLiquidityPercentChange24h 计算 ✅
- [x] 检查 subgraph.yaml 配置 ✅
- [x] 验证 DayData/HourData 更新逻辑 ✅
- [ ] 创建 TokenProject 和 TokenMarket 的外部数据源集成 ⚠️

**详细实现状态请查看**: `IMPLEMENTATION_STATUS.md`
