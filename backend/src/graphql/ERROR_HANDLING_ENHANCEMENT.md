# 错误处理和日志记录增强文档

## 概述

本次增强实现了完善的错误处理、日志记录、数据验证和数据清理逻辑，提升了 GraphQL API 的可靠性和可维护性。

## 已完成的工作

### 1. ✅ 修复导入和使用问题

- **文件**: `server/src/graphql/resolvers/QueryResolver.ts`
- **变更**:
  - ✅ 移除了未使用的 `apolloClient` 导入（所有地方都使用 `createChainApolloClient(chain)`）
  - ✅ 移除了未使用的 `GET_TOKEN_SIMPLE_QUERY` 导入（仅在 `batchQuery.ts` 中使用，`token` resolver 需要完整字段）

- **文件**: `server/src/graphql/resolvers/V3PoolResolver.ts`
- **重要修复**:
  - ✅ 将所有 `apolloClient` 替换为 `createChainApolloClient(chain)` 以支持多链
  - ✅ 添加了链验证（`validateChain`）到所有需要链信息的 resolver
  - ✅ 修复了 `totalLiquidityPercentChange24h`, `cumulativeVolume`, `historicalVolume`, `priceHistory`, `transactions`, `ticks` 等 resolver
  - ✅ 增强了错误处理，添加了验证错误的专门处理
  - ✅ 修复了 `transactions` resolver 中的链信息，使用验证后的 `validatedChain` 而不是 `parent.chain`

### 2. ✅ 数据验证工具模块

**文件**: `server/src/graphql/utils/validation.ts`

实现了完整的验证函数：

- `validateAddress(address, fieldName)` - 验证以太坊地址格式（0x + 40 个十六进制字符）
- `sanitizeAddress(address)` - 清理并规范化地址（不抛出异常，返回 null 如果无效）
- `validateChain(chain, fieldName)` - 验证 Chain 枚举值并检查 chain ID
- `validateChainWithWarning(chain, operation)` - 验证链并在测试网时记录警告
- `validatePagination(first, maxFirst, fieldName)` - 验证分页参数（1 到 maxFirst）
- `validateTimestamp(timestamp, fieldName)` - 验证时间戳（2000-2100 范围）
- `validateTokenPair(token0, token1)` - 验证代币对（确保地址不同）
- `validatePoolAddress(address, fieldName)` - 验证池地址
- `validateNumericValue(value, fieldName, min, max, allowNull)` - 验证数值
- `validateContractInputs(contracts)` - 验证合约输入数组（最多 1000 个）

**自定义错误类**:

- `ValidationError` - 包含字段名、值和失败原因的详细错误信息

### 3. ✅ 数据清理工具模块

**文件**: `server/src/graphql/utils/cleanup.ts`

实现了数据清理和规范化函数：

- `cleanTokenData(token, chain)` - 清理和验证代币数据
- `cleanPoolData(pool, chain)` - 清理和验证池数据
- `cleanTransactionData(transaction, chain)` - 清理和验证交易数据
- `cleanString(value, maxLength)` - 清理字符串（去除 null、trim、限制长度）
- `cleanNumericString(value)` - 清理数值字符串（处理 BigInt、number、string）
- `cleanInteger(value, defaultValue)` - 清理整数值
- `cleanDecimals(value)` - 清理小数位数（0-18 范围）
- `cleanFeeTier(value)` - 清理费用层级（从基点转换为小数）
- `cleanTimestamp(value)` - 清理时间戳（毫秒转秒）
- `cleanUrl(url, maxLength)` - 清理和验证 URL
- `removeNullValues(obj)` - 移除对象中的 null/undefined 值
- `cleanArray(items, cleaner)` - 清理数组，过滤无效值

### 4. ✅ QueryResolver 增强

**文件**: `server/src/graphql/resolvers/QueryResolver.ts`

**新增辅助函数**:

- `createErrorContext(operation, params)` - 创建错误上下文对象
- `logErrorWithContext(operation, error, context, requestId?)` - 记录带完整上下文的错误
- `measurePerformance(operation, fn, context)` - 测量并记录操作性能

**增强的 Resolver**:

- `v3Pool` - 添加了输入验证、数据清理、性能监控、详细日志
- `topV3Pools` - 添加了分页验证、token 过滤验证、TVL cursor 验证、数据清理
- `v3PoolsForTokenPair` - 添加了代币对验证、数据清理
- `v3Transactions` - 添加了时间戳验证、数据清理、性能监控
- `token` - 添加了地址验证、数据清理
- `tokens` - 添加了批量输入验证、数据清理、详细的处理日志
- `isV3SubgraphStale` - 已有良好的错误处理（无需修改）

**日志改进**:

- 所有操作都有开始和完成日志
- 缓存命中/未命中日志
- 性能警告（> 1000ms）
- 验证错误的详细上下文
- 数据清理失败的警告

### 5. ✅ TokenResolver 增强

**文件**: `server/src/graphql/resolvers/TokenResolver.ts`

**增强的功能**:

- `Token.project` - 添加了链和地址验证、详细错误日志
- `Token.market` - 添加了货币验证、链和地址验证
- `TokenProject.logo` - 添加了 URL 验证和清理
- `TokenMarket.volume` - 添加了持续时间验证、链和地址验证
- `TokenMarket.pricePercentChange` - 添加了持续时间验证、链和地址验证

**日志改进**:

- 所有字段解析都有上下文日志
- 验证失败的警告日志
- 数据获取失败的详细错误日志

## 待完成的工作

### 6. ⏳ V3PoolResolver 增强

**文件**: `server/src/graphql/resolvers/V3PoolResolver.ts`

**建议增强**:

- 为所有字段解析器添加错误处理
- 添加数据验证（例如：feeTier 范围、tick 值）
- 添加性能监控（特别是 `cumulativeVolume` 和 `transactions` 聚合）
- 增强日志记录（字段级日志、性能指标）

### 7. ⏳ 服务层错误处理增强

**文件**:

- `server/src/graphql/services/tokenProjectService.ts`
- `server/src/graphql/services/tokenMarketService.ts`

**建议增强**:

- 添加重试逻辑（带指数退避）
- 改进外部 API 错误的处理和分类
- 添加速率限制检测和处理
- 增强缓存错误处理
- 添加降级策略（当外部服务失败时）

## 错误处理模式

### 验证错误

```typescript
try {
  const validatedAddress = validateAddress(address, 'address')
  // ... 使用验证后的值
} catch (error) {
  if (error instanceof ValidationError) {
    logErrorWithContext('operation', error, context)
    return null // 或返回默认值
  }
  throw error // 重新抛出非验证错误
}
```

### 数据清理

```typescript
const cleanedData = cleanTokenData(rawTokenData, chain)
if (!cleanedData) {
  logger.warn('Data validation failed', { tokenId, chain })
  return null
}
```

### 性能监控

```typescript
return measurePerformance('operation', async () => {
  // ... 操作逻辑
}, context)
```

## 日志级别使用指南

- **`logger.error`**: 严重错误，需要立即关注（验证失败、API 错误、数据损坏）
- **`logger.warn`**: 警告情况，可能影响功能但系统可继续运行（缓存未命中、慢查询、测试网）
- **`logger.info`**: 重要信息（操作完成、关键决策）
- **`logger.debug`**: 调试信息（缓存命中/未命中、性能指标、详细流程）

## 性能阈值

- **慢操作警告**: > 1000ms
- **性能警告**: > 500ms
- **正常操作**: < 500ms

## 最佳实践

1. **始终验证输入**: 在 resolver 开始时验证所有输入参数
2. **清理数据**: 在返回给前端之前清理所有从子图或外部 API 获取的数据
3. **记录上下文**: 所有错误日志都应包含足够的上下文信息
4. **性能监控**: 对所有可能慢的操作进行性能监控
5. **优雅降级**: 当非关键数据获取失败时，返回 null 而不是抛出错误

## 测试建议

1. **验证测试**: 测试所有验证函数的各种边界情况
2. **清理测试**: 测试数据清理函数处理各种输入格式
3. **错误处理测试**: 测试各种错误场景（网络错误、验证失败、数据损坏）
4. **性能测试**: 验证性能监控是否正确工作
5. **集成测试**: 测试整个流程（验证 → 清理 → 返回）
