# 前端 Project 数据结构报告

## 概述

本文档详细说明前端期望的 SwappableToken project 数据结构，以及后端实现是否完全匹配。

## 📋 前端类型定义

### 1. GetSwappableTokensResponse

```typescript
export type GetSwappableTokensResponse = {
    requestId: RequestId;
    tokens: Array<SwappableToken>;
};
```

### 2. SwappableToken

```typescript
export type SwappableToken = {
    address: Address;              // Token 合约地址
    chainId: ChainId;              // 链 ID（前端格式）
    name: string;                   // Token 名称
    symbol: tokenSymbol;            // Token 符号
    decimals: number;               // Token 小数位数
    project: TokenProject;         // Token 项目 project（必需）
    isSpam?: isSpam;                // 根级别的 isSpam（可选，向后兼容）
};
```

### 3. TokenProject

```typescript
export type TokenProject = {
    logo: TokenProjectLogo | null;  // Logo 信息（可为 null）
    safetyLevel: SafetyLevel;       // 安全级别（必需）
    isSpam: isSpam;                 // 是否为垃圾代币（必需）
};
```

### 4. TokenProjectLogo

```typescript
export type TokenProjectLogo = {
    url: string;                    // Logo URL（必需）
};
```

### 5. SafetyLevel 枚举

```typescript
export enum SafetyLevel {
    BLOCKED = 'BLOCKED',
    MEDIUM_WARNING = 'MEDIUM_WARNING',
    STRONG_WARNING = 'STRONG_WARNING',
    VERIFIED = 'VERIFIED',
}
```

### 6. isSpam 类型

```typescript
export type isSpam = boolean;
```

---

## 🔍 前端使用方式

### 在 `tradingApiSwappableTokenToCurrencyInfo.ts` 中的使用

```typescript
export function tradingApiSwappableTokenToCurrencyInfo(
  token: GetSwappableTokensResponse['tokens'][0],
): CurrencyInfo | undefined {
  // 检查 project 是否存在
  if (!supportedChainId || !token.project) {
    return undefined
  }

  // 使用 project 字段
  const safetyLevel = toGqlSafetyLevel(token.project.safetyLevel)
  
  const currencyInfo: CurrencyInfo = {
    currency,
    currencyId: currencyId(currency),
    logoUrl: token.project.logo?.url,        // 使用可选链操作符
    isSpam: token.project.isSpam,            // 使用 project.isSpam
    safetyInfo: getCurrencySafetyInfo(safetyLevel ?? undefined),
  }

  return currencyInfo
}
```

**关键点**:

1. ✅ `token.project` 是**必需字段**，前端会检查 `!token.project`
2. ✅ `token.project.logo` 可以是 `null`，使用可选链 `token.project.logo?.url`
3. ✅ `token.project.safetyLevel` 是**必需字段**
4. ✅ `token.project.isSpam` 是**必需字段**（boolean）
5. ✅ `token.isSpam` 是**可选字段**（向后兼容）

---

## ✅ 后端实现检查

### 1. createSwappableToken 函数

```typescript
function createSwappableToken(
  address: string,
  chainId: number,
  decimals: number,
  symbol: string,
  name: string,
  project: {
    logo: Image | null
    safetyLevel: SafetyLevel
    isSpam: boolean
  },
): SwappableToken {
  return {
    address: address.toLowerCase() as SwappableToken['address'],
    chainId: chainId as SwappableToken['chainId'],
    name: finalName,
    symbol: finalSymbol,
    decimals: finalDecimals,
    project: {
      logo: project.logo,                    // ✅ 可以是 null
      safetyLevel: project.safetyLevel,       // ✅ 必需字段
      isSpam: project.isSpam,                // ✅ 必需字段
    },
    // 注意：根级别的 isSpam 未包含，但前端类型定义中是可选的
  }
}
```

**状态**: ✅ **基本匹配，但需要确保 project 字段始终存在**

### 2. getCrossChainNativeTokens 函数

```typescript
const nativeProject = await getTokenProject(
  frontendChainId,
  normalizeNativeAddress(targetChain, tokenAddressForProject)
)

return createSwappableToken(
  '0x0000000000000000000000000000000000000000',
  frontendChainId,
  targetChainNativeCurrency.decimals,
  targetChainNativeCurrency.symbol,
  tokenName,
  {
    logo: { url: nativeProject.logo?.url || 'https://uniswap.org/logo.png' },
    safetyLevel: nativeSafetyLevel,
    isSpam: nativeProject.isSpam,
  },
)
```

**潜在问题**:

- ⚠️ `nativeProject.logo?.url` 可能是 `undefined`，但代码使用 `||` 提供了默认值
- ⚠️ 需要确保 `nativeProject` 不为 `null` 或 `undefined`
- ⚠️ 需要确保 `nativeSafetyLevel` 是有效的 `SafetyLevel` 值

---

## 🔧 需要优化的地方

### 1. 确保 project 字段始终存在

**当前问题**: 如果 `getTokenProject` 返回 `null` 或 `undefined`，会导致 `project` 字段缺失。

**解决方案**: 添加默认值处理

```typescript
const nativeProject = await getTokenProject(...) || {
  logo: null,
  safetyLevel: SafetyLevel.VERIFIED,
  isSpam: false,
}
```

### 2. 确保 logo 格式正确

**当前问题**: `nativeProject.logo?.url` 可能是 `undefined`，但需要返回 `TokenProjectLogo | null`。

**解决方案**: 确保格式正确

```typescript
logo: nativeProject.logo?.url 
  ? { url: nativeProject.logo.url } 
  : null
```

### 3. 确保 safetyLevel 是有效的枚举值

**当前问题**: `nativeProject.safetyLevel` 可能不是有效的 `SafetyLevel` 枚举值。

**解决方案**: 添加验证和默认值

```typescript
const nativeSafetyLevel: SafetyLevel = 
  Object.values(SafetyLevel).includes(nativeProject.safetyLevel as SafetyLevel)
    ? (nativeProject.safetyLevel as SafetyLevel)
    : SafetyLevel.VERIFIED
```

---

## 📊 数据结构对比

| 字段 | 前端类型 | 后端实现 | 状态 |
| ------ | --------- | --------- | ------ |
| `project` | `TokenProject` (必需) | ✅ 已实现 | ✅ |
| `project.logo` | `TokenProjectLogo \| null` | ✅ 已实现 | ✅ |
| `project.logo.url` | `string` (必需) | ⚠️ 需要确保格式 | ⚠️ |
| `project.safetyLevel` | `SafetyLevel` (必需) | ⚠️ 需要验证枚举值 | ⚠️ |
| `project.isSpam` | `boolean` (必需) | ✅ 已实现 | ✅ |
| `isSpam` (根级别) | `boolean \| undefined` (可选) | ⚠️ 未包含 | ⚠️ |

---

## ✅ 验证清单

- [x] `project` 字段存在
- [x] `project.logo` 可以是 `null`
- [ ] `project.logo.url` 格式正确（当 logo 不为 null 时）
- [ ] `project.safetyLevel` 是有效的 `SafetyLevel` 枚举值
- [x] `project.isSpam` 是 boolean
- [ ] 根级别的 `isSpam` 字段（可选，向后兼容）

---

## 🎯 总结

**当前状态**: ✅ **基本匹配，但需要优化**

### 主要问题

1. ⚠️ 需要确保 `getTokenProject` 返回的数据格式正确
2. ⚠️ 需要验证 `safetyLevel` 是有效的枚举值
3. ⚠️ 需要确保 `logo` 格式正确（`{ url: string }` 或 `null`）
4. ⚠️ 考虑添加根级别的 `isSpam` 字段（向后兼容）

### 建议的优化

1. 添加默认值处理，确保 `project` 字段始终存在
2. 验证 `safetyLevel` 枚举值
3. 确保 `logo` 格式正确
4. 添加根级别的 `isSpam` 字段（可选）
