# Token List（代币列表）详解

## 📖 什么是 Token List？

**Token List（代币列表）** 是一个 JSON 格式的文件，包含多个代币的元数据信息（如地址、精度、名称、符号等），用于在 dApp 界面中显示和管理代币。

---

## 🎯 核心概念

### 简单理解

Token List 就像是一个"代币通讯录"，里面记录了：
- 代币的地址（在哪里能找到它）
- 代币的名称和符号（如何显示）
- 代币的精度（如何计算数量）
- 代币的 Logo（如何显示图标）
- 其他元数据（标签、扩展信息等）

### 官方定义

> **Uniswap Token Lists** 是一个规范，用于定义代币元数据列表（如地址、精度等），可以被任何需要代币列表的 dApp 界面使用。

---

## 📋 Token List 的结构

### 基本结构

```json
{
  "name": "Uniswap Labs Default",        // 列表名称
  "timestamp": "2025-12-08T13:46:11.167Z", // 创建时间
  "version": {                            // 版本号
    "major": 13,
    "minor": 37,
    "patch": 0
  },
  "tokens": [                             // 代币数组（必需）
    {
      "chainId": 1,                       // 链 ID
      "address": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // 代币地址
      "name": "USD Coin",                  // 代币名称
      "symbol": "USDC",                   // 代币符号
      "decimals": 6,                       // 精度
      "logoURI": "ipfs://..."              // Logo URI
    }
  ],
  "tags": {},                             // 标签定义（可选）
  "keywords": ["uniswap", "default"],     // 关键词（可选）
  "logoURI": "ipfs://..."                 // 列表 Logo（可选）
}
```

### 代币信息（TokenInfo）

每个代币包含以下信息：

| 字段 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `chainId` | number | ✅ | 链 ID（1 = Ethereum, 137 = Polygon 等） |
| `address` | string | ✅ | 代币合约地址 |
| `name` | string | ✅ | 代币名称 |
| `symbol` | string | ✅ | 代币符号（如 USDC、ETH） |
| `decimals` | number | ✅ | 精度（通常为 18） |
| `logoURI` | string | ❌ | Logo 图片的 URI |
| `tags` | string[] | ❌ | 标签数组（如 ["stablecoin"]） |
| `extensions` | object | ❌ | 扩展属性（自定义数据） |

---

## 🔍 项目中的实际使用

### 1. Token List 文件位置

项目中有两个主要的 Token List 文件：

#### `server/src/web/tokenlist.json`
- **格式**：标准的 Uniswap Token List 格式
- **大小**：107,514 行（包含大量代币）
- **用途**：作为后备数据源

```1:15:server/src/web/tokenlist.json
{
  "name": "Uniswap Labs Default",
  "timestamp": "2025-12-08T13:46:11.167Z",
  "version": {
    "major": 13,
    "minor": 37,
    "patch": 0
  },
  "tags": {},
  "logoURI": "ipfs://QmNa8mQkrNKp1WEEeGjFezDmDeodkWRevGFN8JCV7b4Xir",
  "keywords": [
    "uniswap",
    "default"
  ],
```

#### `server/src/web/localTokens.json`
- **格式**：扩展的 GraphQL 格式（包含更多信息）
- **大小**：12,826 行
- **用途**：优先使用的数据源（包含价格、市场数据等）

```1:50:server/src/web/localTokens.json
[
  {
    "chainId": 1,
    "address": "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    "symbol": "ETH",
    "name": "Ether",
    "decimals": 18,
    "standard": "NATIVE",
    "price": 3261.67,
    "priceChange24h": -3.9216963796639903,
    "priceChange1h": -0.7746104014323376,
    "logoURI": "/web/token-logos/1_native.png",
    "project": {
      "id": "eth",
      "name": "Ether",
      "safetyLevel": "VERIFIED",
      "isSpam": false,
      ...
    },
    ...
  }
]
```

### 2. 数据加载逻辑

项目中的 `localDataService.ts` 负责加载 Token List：

```126:165:server/src/graphql/services/localDataService.ts
/**
 * Get all tokens from both tokenlist.json and localTokens.json
 * Priority: localTokens.json first, then tokenlist.json
 */
// Cache for getLocalTokens result to avoid repeated file reads and log spam
let cachedLocalTokens: { data: any[]; timestamp: number } | null = null
const GET_LOCAL_TOKENS_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

export function getLocalTokens(): any[] {
  // Check cache first
  const now = Date.now()
  if (cachedLocalTokens && now - cachedLocalTokens.timestamp < GET_LOCAL_TOKENS_CACHE_TTL) {
    return cachedLocalTokens.data
  }

  // First try localTokens.json (more complete GraphQL format)
  const localTokens = getTokensFromLocalTokens()
  if (localTokens.length > 0) {
    // Only log on first load or when VERBOSE_LOGS is enabled (to reduce log noise)
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      logger.debug('localDataService', 'getLocalTokens', `Loaded ${localTokens.length} tokens from localTokens.json`)
    }
    cachedLocalTokens = { data: localTokens, timestamp: now }
    return localTokens
  }

  // Fallback to tokenlist.json
  const tokenlistTokens = getTokensFromTokenList()
  if (tokenlistTokens.length > 0) {
    // Only log on first load or when VERBOSE_LOGS is enabled
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      logger.debug('localDataService', 'getLocalTokens', `Loaded ${tokenlistTokens.length} tokens from tokenlist.json`)
    }
    cachedLocalTokens = { data: tokenlistTokens, timestamp: now }
    return tokenlistTokens
  }

  cachedLocalTokens = { data: [], timestamp: now }
  return []
}
```

**优先级**：
1. ✅ **localTokens.json**（优先）- 包含更多信息（价格、市场数据等）
2. ✅ **tokenlist.json**（后备）- 标准格式，包含更多代币

### 3. 前端使用

前端通过以下方式使用 Token List：

```1:5:apps/web/src/constants/lists.ts
// Use local token list instead of external API
// Local token list is located at /web/tokenlist.json
const LOCAL_TOKEN_LIST = '/web/tokenlist.json'

export const DEFAULT_INACTIVE_LIST_URLS: string[] = [LOCAL_TOKEN_LIST]
```

前端会：
1. 从 `/web/tokenlist.json` 加载 Token List
2. 验证 Token List 是否符合 Schema
3. 将代币信息存储到 Redux 状态中
4. 在 UI 中显示代币信息

---

## 🎨 Token List 的用途

### 1. 代币搜索和选择
- 用户搜索代币时，从 Token List 中查找
- 显示代币的 Logo、名称、符号

### 2. 代币信息显示
- 显示代币的详细信息
- 显示代币的价格、市场数据（如果包含）

### 3. 交易界面
- 在交换界面中显示可用的代币
- 验证代币地址是否正确

### 4. 多链支持
- 通过 `chainId` 区分不同链上的代币
- 支持 Ethereum、Polygon、Arbitrum 等多个链

---

## 📊 版本控制

Token List 使用语义化版本（Semantic Versioning）：

```json
{
  "version": {
    "major": 13,  // 主版本：删除代币或更改地址时递增
    "minor": 37,  // 次版本：添加代币时递增
    "patch": 0    // 补丁版本：任何更改时递增
  }
}
```

**版本规则**：
- **Major**：删除代币或更改地址时递增
- **Minor**：添加新代币时递增
- **Patch**：修改代币信息（名称、符号、Logo 等）时递增

---

## 🔧 验证和规范

### JSON Schema 验证

Token List 必须符合 JSON Schema 规范：

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "$id": "https://uniswap.org/tokenlist.schema.json",
  "title": "Uniswap Token List",
  ...
}
```

### 验证流程

1. **加载 Token List**：从 URL 或本地文件加载
2. **验证格式**：使用 JSON Schema 验证
3. **检查版本**：比较版本号，检测更新
4. **应用更新**：如果有新版本，提示用户更新

---

## 🌐 Token List 的来源

### 1. 官方列表
- Uniswap Labs 维护的默认列表
- 包含经过验证的代币

### 2. 社区列表
- 任何人都可以创建和维护 Token List
- 只要符合规范即可使用

### 3. 本地列表
- 项目中的 `tokenlist.json` 和 `localTokens.json`
- 用于开发和测试

### 4. 外部列表
- 可以从 URL 加载（如 IPFS、HTTPS）
- 支持 ENS 名称解析

---

## 💡 实际示例

### 标准 Token List 示例

```json
{
  "name": "My Token List",
  "timestamp": "2024-01-01T00:00:00Z",
  "version": {
    "major": 1,
    "minor": 0,
    "patch": 0
  },
  "tokens": [
    {
      "chainId": 1,
      "address": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      "name": "USD Coin",
      "symbol": "USDC",
      "decimals": 6,
      "logoURI": "https://example.com/usdc.png"
    },
    {
      "chainId": 1,
      "address": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      "name": "Tether USD",
      "symbol": "USDT",
      "decimals": 6,
      "logoURI": "https://example.com/usdt.png"
    }
  ]
}
```

---

## 🎯 总结

### Token List 是什么？

**Token List 是一个标准化的 JSON 文件，包含代币的元数据信息，用于在 dApp 界面中显示和管理代币。**

### 关键特点

1. **标准化格式**：遵循 JSON Schema 规范
2. **版本控制**：使用语义化版本管理更新
3. **多链支持**：通过 `chainId` 区分不同链
4. **可扩展性**：支持标签和扩展属性
5. **可验证性**：可以通过 Schema 验证格式

### 在项目中的作用

- ✅ 提供代币元数据（地址、名称、符号等）
- ✅ 支持代币搜索和选择
- ✅ 显示代币 Logo 和信息
- ✅ 验证代币地址的正确性
- ✅ 支持多链代币管理

### 数据源优先级

1. **localTokens.json**（优先）- 包含更多信息
2. **tokenlist.json**（后备）- 标准格式，更多代币

Token List 是 Uniswap 界面中代币管理的核心数据源！


