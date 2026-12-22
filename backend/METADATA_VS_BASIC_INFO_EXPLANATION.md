# Project vs 基本信息说明

## 📋 字段分类

### 1. Token 基本信息（链上数据）

这些字段是 token 的**基本属性**，通常可以从链上合约直接获取：

```typescript
{
  address: Address;              // ✅ Token 合约地址（链上数据）
  chainId: ChainId;              // ✅ 链 ID（链上数据）
  name: string;                   // ✅ Token 名称（链上数据）
  symbol: tokenSymbol;            // ✅ Token 符号（链上数据）
  decimals: number;               // ✅ Token 小数位数（链上数据）
}
```

**特点**:

- 可以从链上合约直接读取
- 不依赖于外部数据源
- 是 token 的**核心标识信息**

---

### 2. Project（项目信息）

只有 `project` 字段才是真正的 **project**（项目信息）：

```typescript
{
  project: TokenProject;         // ✅ 这是 project
}
```

**TokenProject 结构**:

```typescript
{
  logo: TokenProjectLogo | null;  // ✅ Logo 图片（project）
  safetyLevel: SafetyLevel;       // ✅ 安全级别（project）
  isSpam: boolean;                // ✅ 是否为垃圾代币（project）
}
```

**特点**:

- 需要从外部数据源获取（GraphQL API、本地数据服务等）
- 包含**展示和安全性信息**
- 不是链上数据，而是**项目级别的信息**

---

### 3. 向后兼容字段

```typescript
{
  isSpam?: boolean;               // ✅ 根级别的 isSpam（向后兼容）
}
```

**特点**:

- 可选字段
- 与 `project.isSpam` 值相同
- 用于向后兼容旧版本前端代码

---

## 🔍 前端使用方式

从 `tradingApiSwappableTokenToCurrencyInfo.ts` 可以看到，前端主要使用 `project` 字段来获取项目信息：

```typescript
export function tradingApiSwappableTokenToCurrencyInfo(
  token: GetSwappableTokensResponse['tokens'][0],
): CurrencyInfo | undefined {
  // ✅ 检查 project 是否存在
  if (!supportedChainId || !token.project) {
    return undefined
  }

  // ✅ 使用基本信息构建 Currency
  const currency = buildCurrency({
    chainId: supportedChainId,
    address: isNative ? getNativeAddress(supportedChainId) : token.address,
    decimals: token.decimals,
    symbol: token.symbol,
    name: token.name,
  })

  // ✅ 使用 project 构建 CurrencyInfo
  const currencyInfo: CurrencyInfo = {
    currency,
    currencyId: currencyId(currency),
    logoUrl: token.project.logo?.url,        // ✅ 来自 project
    isSpam: token.project.isSpam,            // ✅ 来自 project
    safetyInfo: getCurrencySafetyInfo(       // ✅ 来自 project
      toGqlSafetyLevel(token.project.safetyLevel)
    ),
  }

  return currencyInfo
}
```

---

## 📊 数据来源对比

| 字段 | 类型 | 数据来源 | 是否 project |
| ------ | ------ | --------- | -------------- |
| `address` | 基本信息 | 链上合约 | ❌ 否 |
| `chainId` | 基本信息 | 链上合约 | ❌ 否 |
| `name` | 基本信息 | 链上合约 | ❌ 否 |
| `symbol` | 基本信息 | 链上合约 | ❌ 否 |
| `decimals` | 基本信息 | 链上合约 | ❌ 否 |
| `project` | **project** | GraphQL API / 本地数据服务 | ✅ **是** |
| `project.logo` | **project** | GraphQL API / 本地数据服务 | ✅ **是** |
| `project.safetyLevel` | **project** | GraphQL API / 本地数据服务 | ✅ **是** |
| `project.isSpam` | **project** | GraphQL API / 本地数据服务 | ✅ **是** |
| `isSpam` (根级别) | 向后兼容 | 与 `project.isSpam` 相同 | ⚠️ 间接 project |

---

## 🎯 总结

### 回答你的问题

**不是所有字段都代表 project**。只有 `project` 字段才是真正的 project：

```typescript
{
  address: Address;              // ❌ 基本信息（链上数据）
  chainId: ChainId;              // ❌ 基本信息（链上数据）
  name: string;                   // ❌ 基本信息（链上数据）
  symbol: tokenSymbol;            // ❌ 基本信息（链上数据）
  decimals: number;               // ❌ 基本信息（链上数据）
  project: TokenProject;         // ✅ **这是 project**
  isSpam?: boolean;               // ⚠️ 向后兼容字段（间接 project）
}
```

### Project 包含的内容

```typescript
project: {
  logo: TokenProjectLogo | null;  // ✅ Logo 图片
  safetyLevel: SafetyLevel;       // ✅ 安全级别
  isSpam: boolean;                // ✅ 是否为垃圾代币
}
```

这些 project 字段用于：

- 🖼️ **展示**：Logo 图片
- 🛡️ **安全**：安全级别和垃圾代币标识
- 📊 **用户体验**：帮助用户识别和筛选代币
