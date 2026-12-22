# Gas Price Wei 格式验证报告

## 概述

本文档验证后端配置和返回的 `gasPriceWei` 字段是否完全匹配前端期望的 `gasPriceWei?: string` 格式。

## ✅ 验证结果

### 1. 配置格式 (`quoteServiceConfig.ts`)

**`defaultGasPrices` 配置**:

- ✅ 所有值都是**字符串格式**
- ✅ 所有值都是**wei 单位**
- ✅ 格式示例：`'20000000000'` (20 gwei = 20000000000 wei)

```typescript
defaultGasPrices: {
  [SUPPORTED_CHAIN_IDS.MAINNET]: '20000000000', // Ethereum mainnet: 20 gwei
  [SUPPORTED_CHAIN_IDS.OPTIMISM]: '100000', // Optimism: 0.0001 gwei
  // ... 所有值都是字符串格式
}
```

**状态**: ✅ **完全匹配前端期望**

---

### 2. 返回值格式 (`quoteService.ts`)

**`ClassicQuoteData` 中的 `gasPriceWei` 字段**:

- ✅ 使用 `gasPriceWei.toString()` 转换为字符串
- ✅ 单位是 wei
- ✅ 格式：`gasPriceWei: gasPriceWei.toString()`

```typescript
gasPriceWei: gasPriceWei.toString(), // 字符串格式，wei 单位
```

**空路由情况**:

- ✅ 使用实际的 gas 价格，而不是 `'0'`
- ✅ 格式：`gasPriceWei: gasPriceWei.toString()`

**状态**: ✅ **完全匹配前端期望**

---

### 3. Gas 价格获取 (`quoteService.blockchain.ts`)

**`getGasPrice()` 函数**:

- ✅ 返回 `BigNumber` 类型（内部计算使用）
- ✅ 从 RPC 获取时转换为 `BigNumber`
- ✅ 从配置获取时使用字符串配置值：`BigNumber.from(defaultGasPrice)`
- ✅ 使用时调用 `.toString()` 转换为字符串

**默认值处理**:

- ✅ 使用配置中的字符串值：`config.defaultGasPrices[chainId] || '20000000000'`
- ✅ 回退值也是字符串：`BigNumber.from('20000000000')`

**状态**: ✅ **格式正确**

---

### 4. 类型定义匹配

**后端类型定义** (`quoteService.types.ts`):

```typescript
export interface ClassicQuoteData {
  gasPriceWei?: string // 可选字段，字符串格式，wei 单位
}
```

**前端类型定义** (`apps/web/src/state/routing/types.ts`):

```typescript
export interface ClassicQuoteData {
  gasPriceWei?: string // 可选字段，字符串格式，wei 单位
}
```

**状态**: ✅ **完全匹配**

---

### 5. 其他订单类型

**DutchOrderQuoteData, WrapUnwrapQuoteData, LimitOrderQuoteData**:

- 这些类型使用 `gasPrice?: string` 字段（不是 `gasPriceWei`）
- 前端不直接使用这些字段，它们主要用于订单信息
- ✅ 格式也是字符串，单位是 wei

**状态**: ✅ **格式正确**

---

## 📊 格式验证总结

### 配置值格式

| 链 | Chain ID | Gas 价格 (wei) | 格式 | 状态 |
| ---- | ---------- | ---------------- | ------ | ------ |
| Ethereum | 1 | '20000000000' | ✅ 字符串 | ✅ |
| Optimism | 10 | '100000' | ✅ 字符串 | ✅ |
| BNB Chain | 56 | '3000000000' | ✅ 字符串 | ✅ |
| Polygon | 137 | '30000000000' | ✅ 字符串 | ✅ |
| zkSync Era | 324 | '250000000' | ✅ 字符串 | ✅ |
| Arbitrum | 42161 | '100000' | ✅ 字符串 | ✅ |
| Celo | 42220 | '5000000000' | ✅ 字符串 | ✅ |
| Avalanche | 43114 | '25000000000' | ✅ 字符串 | ✅ |
| Base | 8453 | '100000' | ✅ 字符串 | ✅ |
| Blast | 81457 | '100000' | ✅ 字符串 | ✅ |
| Zora | 7777777 | '100000' | ✅ 字符串 | ✅ |
| World Chain | 480 | '100000' | ✅ 字符串 | ✅ |
| Soneium | 1868 | '100000' | ✅ 字符串 | ✅ |

### 返回值格式

| 位置 | 字段名 | 格式 | 单位 | 状态 |
| ------ | -------- | ------ | ------ | ------ |
| ClassicQuoteData | gasPriceWei | string | wei | ✅ |
| 空路由响应 | gasPriceWei | string | wei | ✅ |
| BRIDGE 路由 | gasPriceWei | string | wei | ✅ |

---

## ✅ 验证结论

**状态**: ✅ **完全匹配前端期望**

### 匹配点

1. ✅ **类型**: `gasPriceWei?: string` - 可选字符串字段
2. ✅ **格式**: 所有值都是字符串格式
3. ✅ **单位**: 所有值都是 wei 单位
4. ✅ **配置**: `defaultGasPrices` 使用字符串值
5. ✅ **返回**: 使用 `.toString()` 转换为字符串
6. ✅ **一致性**: 所有链的配置格式一致

### 改进点

1. ✅ 修复了 BRIDGE 路由使用实际 gas 价格而不是 `'0'`
2. ✅ 添加了清晰的注释说明格式要求
3. ✅ 确保所有返回值都是字符串格式

---

## 📝 代码示例

### 配置示例

```typescript
defaultGasPrices: {
  [SUPPORTED_CHAIN_IDS.MAINNET]: '20000000000', // 字符串格式，wei 单位
}
```

### 返回值示例

```typescript
gasPriceWei: gasPriceWei.toString(), // 转换为字符串，wei 单位
```

### 前端期望

```typescript
gasPriceWei?: string // 可选字符串字段，wei 单位
```

---

## 🎯 总结

**所有 gas 价格配置和返回值都使用字符串格式（wei 单位），完全匹配前端期望的 `gasPriceWei?: string` 格式。**

**状态**: 🎉 **验证通过，格式完全匹配**
