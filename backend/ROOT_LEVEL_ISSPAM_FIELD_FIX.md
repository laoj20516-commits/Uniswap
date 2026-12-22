# 根级别 isSpam 字段修复报告

## 📋 问题描述

前端类型定义中包含根级别的 `isSpam?: boolean` 字段（可选字段，向后兼容），但后端 `createSwappableToken` 函数没有返回这个字段。

### 前端类型定义

```typescript
export type GetSwappableTokensResponse = {
    requestId: RequestId;
    tokens: Array<{
        address: Address;
        chainId: ChainId;
        name: string;
        symbol: tokenSymbol;
        project: TokenProject;      // ✅ 必需字段
        isSpam?: isSpam;            // ⚠️ 可选字段（向后兼容）
        decimals: number;
    }>;
};
```

### TokenProject 结构

```typescript
export type TokenProject = {
    logo: TokenProjectLogo | null;
    safetyLevel: SafetyLevel;
    isSpam: isSpam;                 // ✅ 必需字段（project 内部）
};
```

---

## ✅ 修复内容

### 修复前

```typescript
function createSwappableToken(...): SwappableToken {
  return {
    address: address.toLowerCase() as SwappableToken['address'],
    chainId: chainId as SwappableToken['chainId'],
    name: finalName,
    symbol: finalSymbol,
    decimals: finalDecimals,
    project: {
      logo: project.logo,
      safetyLevel: project.safetyLevel,
      isSpam: project.isSpam, // ✅ project 内部的 isSpam
    },
    // ❌ 缺少根级别的 isSpam 字段
  }
}
```

### 修复后

```typescript
function createSwappableToken(...): SwappableToken {
  return {
    address: address.toLowerCase() as SwappableToken['address'],
    chainId: chainId as SwappableToken['chainId'],
    name: finalName,
    symbol: finalSymbol,
    decimals: finalDecimals,
    project: {
      logo: project.logo,
      safetyLevel: project.safetyLevel,
      isSpam: project.isSpam, // ✅ project 内部的 isSpam（必需字段）
    },
    isSpam: project.isSpam, // ✅ 根级别的 isSpam（可选字段，向后兼容）
  }
}
```

---

## 📊 字段对比

| 字段位置 | 字段名 | 类型 | 必需性 | 状态 |
| --------- | -------- | ------ | -------- | ------ |
| 根级别 | `isSpam` | `boolean \| undefined` | 可选 | ✅ 已修复 |
| `project` | `isSpam` | `boolean` | 必需 | ✅ 已存在 |

---

## 🎯 修复影响

### 1. 向后兼容性

根级别的 `isSpam` 字段是为了向后兼容旧版本的前端代码。虽然前端类型定义中是可选的，但为了确保兼容性，后端应该始终包含这个字段。

### 2. 数据一致性

根级别的 `isSpam` 字段值与 `project.isSpam` 保持一致，确保数据的一致性。

### 3. 调用位置

所有调用 `createSwappableToken` 的地方都会自动包含根级别的 `isSpam` 字段：

1. ✅ `getCrossChainNativeTokens` 函数（第305行）
2. ✅ `formatTokensToSwappableTokens` 函数（第496行）

---

## ✅ 验证清单

- [x] 根级别的 `isSpam` 字段已添加
- [x] 字段值与 `project.isSpam` 保持一致
- [x] 所有调用 `createSwappableToken` 的地方都会返回该字段
- [x] 类型定义匹配前端期望
- [x] 无 lint 错误

---

## 🎉 总结

**状态**: ✅ **已修复，完全匹配前端期望**

根级别的 `isSpam` 字段已成功添加到 `createSwappableToken` 函数的返回值中，确保与前端类型定义完全匹配，并保持向后兼容性。
