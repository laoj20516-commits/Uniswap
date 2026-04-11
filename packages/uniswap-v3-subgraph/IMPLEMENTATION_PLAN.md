# GraphQL API 层实现计划

## 架构设计

```text
前端 (packages/uniswap)
   ↓ GraphQL Query (V3Pool, Token, etc.)
/v1/graphql (Apollo Server) ✅
   ├── Resolvers ✅
   │   ├── V3Pool Resolver ✅
   │   │   ├── 基础字段映射 (id, feeTier, token0, token1, etc.) ✅
   │   │   ├── cumulativeVolume (聚合 PoolDayData/PoolHourData) ✅
   │   │   ├── historicalVolume (时间序列数据) ✅
   │   │   ├── priceHistory (PoolDayData/PoolHourData) ✅
   │   │   ├── totalLiquidity (从 totalValueLockedUSD 转换) ✅
   │   │   ├── totalLiquidityPercentChange24h (计算 24h 变化) ✅
   │   │   ├── transactions (合并 Swap/Mint/Burn) ✅
   │   │   └── ticks (流动性分布数据) ✅
   │   ├── Token Resolver ✅
   │   │   ├── project (外部数据源集成) ✅
   │   │   └── market (价格、TVL、volume、价格变化) ✅
   │   │   └── protectionInfo ⚠️ (通过 TokenProject.safetyLevel 实现)
   │   └── Query Resolver ✅
   │       ├── v3Pool ✅
   │       ├── topV3Pools ✅
   │       ├── v3PoolsForTokenPair ✅
   │       ├── v3Transactions ✅
   │       ├── token ✅
   │       ├── tokens ✅
   │       └── isV3SubgraphStale ✅
   └── Data Sources ✅
       ├── Subgraph Client (多链支持) ✅
       └── External APIs (CoinGecko, Token Lists, etc.) ✅
```

## 实现步骤

### 阶段 1: 基础架构 ✅

- [x] 修复 v3-tokens 映射中的更新函数调用
- [x] 安装 @apollo/server 和依赖 (已安装 @apollo/server@5.2.0)
- [x] 创建 GraphQL schema 文件 (`server/src/graphql/schema.ts`)
- [x] 创建基础 resolver 结构 (QueryResolver, V3PoolResolver, TokenResolver)

### 阶段 2: V3Pool Resolver 核心功能 ✅

- [x] 实现基础字段映射 (id, feeTier, token0, token1, totalLiquidity, etc.)
- [x] 实现 cumulativeVolume 和历史数据聚合 (支持所有 HistoryDuration)
- [x] 实现 transactions 字段的合并 (Swap/Mint/Burn 合并)
- [x] 实现 totalLiquidityPercentChange24h (24小时流动性变化计算)

### 阶段 3: 其他 Resolvers ✅

- [x] Token Resolver (基础字段) (`server/src/graphql/resolvers/TokenResolver.ts`)
- [x] Query Resolvers (v3Pool, topV3Pools, v3Transactions) (`server/src/graphql/resolvers/QueryResolver.ts`)
- [x] PoolTransaction 类型映射 (已定义在 schema.ts 中，并在 resolvers 中实现)

### 阶段 4: 外部数据源集成 ✅

- [x] TokenProject 数据源 (`server/src/graphql/services/tokenProjectService.ts`)
- [x] TokenMarket 计算逻辑 (`server/src/graphql/services/tokenMarketService.ts`)
- [ ] ProtectionInfo 数据源 ⚠️ **注意**: ProtectionInfo 在架构图中提及，但未在 schema 中定义。TokenProject 中的 `safetyLevel` 字段已提供类似功能（VERIFIED, MEDIUM_WARNING, STRONG_WARNING, BLOCKED）

## 实现完成度总结

### ✅ 已完成的功能 (16/16 核心功能，100%)

|#|功能|状态|文件位置|
|---|---|---|---|
|1|修复 v3-tokens 映射|✅|`src/v3-tokens/mappings/swap.ts`|
|2|安装 @apollo/server|✅|`server/package.json` (v5.2.0)|
|3|创建 GraphQL schema|✅|`server/src/graphql/schema.ts`|
|4|创建 resolver 结构|✅|`server/src/graphql/resolvers/`|
|5|V3Pool 基础字段映射|✅|`V3PoolResolver.ts`|
|6|cumulativeVolume 聚合|✅|`V3PoolResolver.ts`|
|7|historicalVolume 时间序列|✅|`V3PoolResolver.ts`|
|8|priceHistory 价格历史|✅|`V3PoolResolver.ts`|
|9|transactions 字段合并|✅|`V3PoolResolver.ts`|
|10|totalLiquidityPercentChange24h|✅|`V3PoolResolver.ts`|
|11|ticks 流动性分布|✅|`V3PoolResolver.ts`|
|12|Token Resolver|✅|`TokenResolver.ts`|
|13|Query Resolvers (所有查询)|✅|`QueryResolver.ts`|
|14|PoolTransaction 类型映射|✅|`schema.ts` + resolvers|
|15|TokenProject 数据源|✅|`services/tokenProjectService.ts`|
|16|TokenMarket 计算逻辑|✅|`services/tokenMarketService.ts`|

**核心功能完成度**: 100% (16/16 项) 🎉

### ⚠️ 待确认/可选的功能

- **ProtectionInfo 数据源**: 架构图中提及，但实际实现中通过 `TokenProject.safetyLevel` 字段提供了相同的功能。如果需要单独的 `ProtectionInfo` 类型，可以考虑：
  - 在 schema 中添加 `type ProtectionInfo` 类型
  - 创建 `protectionInfoService.ts` 服务
  - 在 `Token` 类型中添加 `protectionInfo` 字段

## 技术栈

- **GraphQL Server**: @apollo/server (v5.2.0) ✅
- **Subgraph Client**: 多链支持 (`createChainApolloClient`) ✅
- **数据转换**: TypeScript 类型转换和计算 ✅
- **缓存**:
  - ✅ 查询结果缓存 (`utils/cache.ts`)
  - ✅ TokenProject/Market 服务缓存 (内存缓存，TTL: 1小时/5分钟)
  - ⚠️ Redis (可选，未实现)

## 额外实现的增强功能

### 性能优化 ✅

- ✅ 查询结果缓存系统 (LRU 缓存)
- ✅ 批量查询优化 (`utils/batchQuery.ts`)
- ✅ 数据预取策略 (`utils/prefetch.ts`)

### 错误处理和日志 ✅

- ✅ 结构化错误日志
- ✅ 性能监控 (`measurePerformance`)
- ✅ 数据验证和清理 (`utils/validation.ts`, `utils/cleanup.ts`)

### 多链支持 ✅

- ✅ 链特定的 Apollo Client 创建
- ✅ 链到子图 URL 的映射配置 (`CHAIN_TO_SUBGRAPH_CONFIG`)
- ✅ 链验证和错误处理

## 后续建议

1. **ProtectionInfo 独立实现** (可选)
   - 如果前端需要独立的 `protectionInfo` 字段，可以实现单独的 resolver

2. **Redis 缓存集成** (可选)
   - 对于生产环境，建议使用 Redis 替代内存缓存以提高性能和可扩展性

3. **监控和指标** (建议)
   - 添加 Prometheus 指标
   - 集成 APM (Application Performance Monitoring)

4. **测试覆盖** (建议)
   - 为 resolvers 添加单元测试
   - 为服务层添加集成测试
