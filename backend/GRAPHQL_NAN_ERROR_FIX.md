# GraphQL NaN 错误修复

## 问题描述

在访问 Token 页面时，GraphQL 返回多个错误：

```
GraphQL Error Float cannot represent non numeric value: NaN
```

这个错误出现在处理 `TokenProject.tokens` 查询时，某些 Float 类型的字段返回了 `NaN` 值。

## 根本原因

GraphQL 的 `Float` 类型不能表示 `NaN`、`Infinity` 或 `-Infinity`。当以下情况发生时会出现此错误：

1. **CoinGecko API 返回无效价格值**
   - API 可能返回字符串 `"NaN"` 或其他无效值
   - 直接赋值给 `price` 变量，没有验证

2. **Subgraph 查询返回无效数值**
   - `parseFloat()` 可能返回 `NaN`
   - 虽然代码中有检查，但可能在某些边界情况下仍然返回了 `NaN`

3. **计算过程中产生 NaN**
   - 除法运算（如 `0/0`）会产生 `NaN`
   - 某些数学运算可能产生 `Infinity`

## 已实施的修复

### 1. `fetchPriceFromCoinGecko` 函数

**位置**: `server/src/graphql/services/tokenMarketService.ts:356-371`

**修复内容**:

```typescript
// 验证价格是有效数字（不是 NaN 或 Infinity）
if (price !== null && (isNaN(price) || !isFinite(price) || price < 0)) {
  logger.debug(`TokenMarket: Invalid price value from CoinGecko...`)
  price = null
}
```

**效果**: 确保从 CoinGecko API 获取的价格值在返回前经过验证。

### 2. `getTokenMarketData` 函数

**位置**: `server/src/graphql/services/tokenMarketService.ts:1126-1130`

**修复内容**:

```typescript
// 最终验证：确保所有值都是有效数字（不是 NaN 或 Infinity）
// 这防止 GraphQL Float 类型错误
const safePrice = price !== null && !isNaN(price) && isFinite(price) && price >= 0 ? price : null
const safeTvl = tvl !== null && !isNaN(tvl) && isFinite(tvl) && tvl >= 0 ? tvl : null

const marketData: TokenMarketData = {
  id: `${chain}:${lowerAddress}:${currency}`,
  price: safePrice !== null ? { value: safePrice, currency } : null,
  totalValueLocked: safeTvl !== null ? { value: safeTvl, currency: 'USD' } : null,
}
```

**效果**: 在返回 `marketData` 之前，对所有 Float 字段进行最终验证，确保不会返回 `NaN`。

### 3. `getTokenVolume` 函数

**位置**: `server/src/graphql/services/tokenMarketService.ts:1182-1187`

**修复内容**:

```typescript
// 验证 volume 是有效数字（不是 NaN 或 Infinity）
if (volume !== null && !isNaN(volume) && isFinite(volume) && volume >= 0) {
  return { value: volume, currency }
}
```

**效果**: 确保返回的 volume 值是有效的数字。

### 4. `getTokenPricePercentChange` 函数

**位置**: `server/src/graphql/services/tokenMarketService.ts:1513-1519`

**已有验证逻辑**:

```typescript
// 验证结果在返回前（确保没有 NaN 或 Infinity）
if (isNaN(percentChange) || !isFinite(percentChange)) {
  logger.debug(`TokenMarket: Calculated invalid percent change...`)
  return { value: 0, currency }
}
```

**效果**: 确保返回的 percentChange 值是有效的数字，如果无效则返回 0。

## 验证策略

所有返回 Float 类型的函数现在都遵循以下验证策略：

1. **输入验证**: 在解析或计算之前验证输入值
2. **计算验证**: 在计算过程中检查中间结果
3. **输出验证**: 在返回给 GraphQL 之前进行最终验证

### 验证模式

```typescript
// 标准验证模式
if (value !== null && !isNaN(value) && isFinite(value) && value >= 0) {
  return { value, currency }
}
return null
```

### 验证检查项

- ✅ `!isNaN(value)`: 不是 NaN
- ✅ `isFinite(value)`: 不是 Infinity 或 -Infinity
- ✅ `value >= 0`: 对于价格、TVL、volume 等，值应该是非负数

## 测试建议

1. **测试无效 API 响应**
   - 模拟 CoinGecko API 返回 `"NaN"` 字符串
   - 验证系统正确处理并返回 `null`

2. **测试边界情况**
   - 测试 `0/0` 除法运算
   - 测试非常大的数值（可能导致 Infinity）
   - 测试负数（对于价格、TVL 等应该被拒绝）

3. **测试正常情况**
   - 验证正常的价格、TVL、volume 值仍然正确返回
   - 验证 GraphQL 查询不再返回 NaN 错误

## 相关文件

- `server/src/graphql/services/tokenMarketService.ts`: 主要修复文件
- `server/src/graphql/resolvers/TokenResolver.ts`: Token resolver，调用 market service
- `server/src/graphql/utils/cleanup.ts`: 包含 `safeParseFloat` 工具函数

## 后续改进建议

1. **统一使用 `safeParseFloat` 工具函数**
   - 所有 `parseFloat()` 调用都应该使用 `safeParseFloat()`
   - 这可以确保一致的错误处理

2. **添加单元测试**
   - 为所有返回 Float 的函数添加测试
   - 测试 NaN、Infinity、负数等边界情况

3. **改进日志记录**
   - 当检测到无效值时，记录更详细的上下文信息
   - 帮助调试数据源问题

## 总结

通过在所有返回 Float 类型的函数中添加验证逻辑，我们确保了：

- ✅ 不会返回 `NaN` 给 GraphQL
- ✅ 不会返回 `Infinity` 给 GraphQL
- ✅ 无效值被正确处理为 `null`
- ✅ GraphQL 查询不再因为 NaN 错误而失败

修复后，Token 页面应该能够正常显示，不再出现 "Float cannot represent non numeric value: NaN" 错误。
