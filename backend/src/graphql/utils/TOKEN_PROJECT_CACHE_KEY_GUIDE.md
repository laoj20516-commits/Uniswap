# TokenProject 缓存键实现指南

## 概述

TokenProject 缓存键已增强，支持跨链查询和所有 schema.ts (1002-1015) 字段定义。

## Schema 字段映射

### TokenProject Schema (schema.ts:1002-1015)

```graphql
type TokenProject {
  id: ID!
  name: String
  tokens: [Token!]!
  description: String
  descriptionTranslations: DescriptionTranslations
  twitterName: String
  homepageUrl: String
  logoUrl: String @deprecated(reason: "use logo")
  logo: Image
  smallLogo: Image @deprecated(reason: "use logo")
  isSpam: Boolean
  spamCode: Int
  safetyLevel: SafetyLevel
  markets(currencies: [Currency!]!): [TokenProjectMarket]
}
```

### 缓存键字段映射

| Schema 字段 | 缓存键表示方式 | 说明 |
|------------|---------------|------|
| `id: ID!` | `projectId` 或 `chain:address` | 项目唯一标识符 |
| `name: String` | 通过 `projectId` 查询 | 项目名称 |
| `tokens: [Token!]!` | `chains` 参数影响结果 | 跨链查询时，`chains` 参数决定返回哪些链的 tokens |
| `description: String` | 通过 `projectId` 查询 | 项目描述 |
| `descriptionTranslations: DescriptionTranslations` | 通过 `projectId` 查询 | 多语言描述 |
| `twitterName: String` | 通过 `projectId` 查询 | Twitter 用户名 |
| `homepageUrl: String` | 通过 `projectId` 查询 | 主页 URL |
| `logoUrl: String` | 通过 `projectId` 查询 | Logo URL（已废弃） |
| `logo: Image` | 通过 `projectId` 查询 | Logo 图片对象 |
| `smallLogo: Image` | 通过 `projectId` 查询 | 小 Logo（已废弃） |
| `isSpam: Boolean` | 通过 `projectId` 查询 | 是否为垃圾代币 |
| `spamCode: Int` | 通过 `projectId` 查询 | 垃圾代币代码 |
| `safetyLevel: SafetyLevel` | 通过 `projectId` 查询 | 安全级别 |
| `markets(currencies: [Currency!]!)` | `currency` 参数 | 市场数据，通过 `currency` 参数区分 |

## 支持的主链

### 14 个主链（按前端 SUPPORTED_CHAIN_IDS 顺序）

1. **Ethereum** (1) - `Chain.Ethereum`
2. **Unichain** (130) - `Chain.Unichain`
3. **Polygon** (137) - `Chain.Polygon`
4. **Arbitrum** (42161) - `Chain.Arbitrum`
5. **Optimism** (10) - `Chain.Optimism`
6. **Base** (8453) - `Chain.Base`
7. **BNB** (56) - `Chain.Bnb`
8. **Blast** (81457) - `Chain.Blast`
9. **Avalanche** (43114) - `Chain.Avalanche`
10. **Celo** (42220) - `Chain.Celo`
11. **World Chain** (480) - `Chain.Worldchain`
12. **Soneium** (1868) - `Chain.Soneium`
13. **Zora** (7777777) - `Chain.Zora`
14. **ZkSync** (324) - `Chain.Zksync`

**注意**：前端还包括 Solana (101)，但后端不使用 subgraph，所以不包含在 TokenProject 缓存键中。

## 缓存键格式

### 1. TokenProject 缓存键 (`CacheKeys.tokenProject`)

#### 单链查询
```
tokenProject:CHAIN:ADDRESS:currency:USD
```

**示例**：
```typescript
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD'
})
// 结果: tokenProject:ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2:currency:USD
```

#### 跨链查询（指定链列表）
```
tokenProject:CHAIN:ADDRESS:currency:USD:chains:ETHEREUM,POLYGON,ARBITRUM
```

**示例**：
```typescript
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  supportedChains: ['ETHEREUM', 'POLYGON', 'ARBITRUM']
})
// 结果: tokenProject:ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2:currency:USD:chains:ARBITRUM,ETHEREUM,POLYGON
```

#### 所有主链查询
```
tokenProject:CHAIN:ADDRESS:currency:USD:chains:ALL
```

**示例**：
```typescript
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  includeAllChains: true
})
// 结果: tokenProject:ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2:currency:USD:chains:ALL
```

### 2. TokenProject.tokens 缓存键 (`CacheKeys.tokenProjectTokens`)

#### 单链查询
```
tokenProjectTokens:tokens:CHAIN:ADDRESS:currency:USD
```

**示例**：
```typescript
CacheKeys.tokenProjectTokens({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD'
})
// 结果: tokenProjectTokens:tokens:ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2:currency:USD
```

#### 跨链查询（指定链列表）
```
tokenProjectTokens:tokens:CHAIN:ADDRESS:currency:USD:chains:ETHEREUM,POLYGON,ARBITRUM
```

**示例**：
```typescript
CacheKeys.tokenProjectTokens({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  supportedChains: ['ETHEREUM', 'POLYGON', 'ARBITRUM']
})
// 结果: tokenProjectTokens:tokens:ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2:currency:USD:chains:ARBITRUM,ETHEREUM,POLYGON
```

#### 所有主链查询
```
tokenProjectTokens:tokens:CHAIN:ADDRESS:currency:USD:chains:ALL
```

**示例**：
```typescript
CacheKeys.tokenProjectTokens({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  includeAllChains: true
})
// 结果: tokenProjectTokens:tokens:ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2:currency:USD:chains:ALL
```

## TypeScript 接口

### TokenProjectCacheKeyParams

```typescript
export interface TokenProjectCacheKeyParams {
  /** 项目 ID（格式: "CHAIN:ADDRESS"） */
  projectId?: string
  /** 链名称（单个链） */
  chain?: Chain
  /** 代币地址 */
  address?: string
  /** 货币类型（默认: USD） */
  currency?: string
  /** 支持的主链列表（用于跨链查询） */
  supportedChains?: Chain[]
  /** 是否包含所有主链（默认: false，仅查询指定链） */
  includeAllChains?: boolean
}
```

## 使用示例

### 示例 1: 单链 TokenProject 查询

```typescript
import { CacheKeys } from '../utils/CacheKeyBuilder.js'

// 查询 Ethereum 链上的 WETH TokenProject
const cacheKey = CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD'
})
```

### 示例 2: 跨链 TokenProject 查询（高频链）

```typescript
import { CacheKeys } from '../utils/CacheKeyBuilder.js'

// 查询 WETH 在多个高频链上的 TokenProject
const cacheKey = CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  supportedChains: [
    'ETHEREUM',
    'POLYGON',
    'ARBITRUM',
    'BASE',
    'OPTIMISM',
    'BNB',
    'AVALANCHE',
    'CELO'
  ]
})
```

### 示例 3: 所有主链 TokenProject 查询

```typescript
import { CacheKeys } from '../utils/CacheKeyBuilder.js'

// 查询 WETH 在所有支持的主链上的 TokenProject
const cacheKey = CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  includeAllChains: true
})
```

### 示例 4: TokenProject.tokens 跨链查询

```typescript
import { CacheKeys } from '../utils/CacheKeyBuilder.js'

// 查询 TokenProject.tokens，包含多个链的 tokens
const cacheKey = CacheKeys.tokenProjectTokens({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  supportedChains: ['ETHEREUM', 'POLYGON', 'ARBITRUM', 'BASE']
})
```

## 缓存键规范化

### 链名称规范化

所有链名称都会通过 `CacheKeyBuilder.normalizeChain()` 规范化：
- 转换为大写
- 确保与 `CHAIN_TO_CHAIN_ID` 映射一致

### 地址规范化

所有地址都会通过 `CacheKeyBuilder.normalizeAddress()` 规范化：
- 转换为小写
- 处理原生代币地址（`0x0000...`, `0xeeee...`, `NATIVE` 等）

### 链列表规范化

跨链查询时，链列表会：
- 每个链名称规范化
- 按字母顺序排序
- 用逗号连接

**示例**：
```typescript
supportedChains: ['POLYGON', 'ethereum', 'Arbitrum']
// 规范化后: 'ARBITRUM,ETHEREUM,POLYGON'
```

## 最佳实践

### 1. 优先使用 `chain` 和 `address` 参数

```typescript
// ✅ 推荐：使用 chain 和 address（自动规范化）
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD'
})

// ⚠️ 可用但不推荐：使用 projectId（需要手动规范化）
CacheKeys.tokenProject({
  projectId: 'ETHEREUM:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD'
})
```

### 2. 跨链查询时明确指定链列表

```typescript
// ✅ 推荐：明确指定需要查询的链
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  supportedChains: ['ETHEREUM', 'POLYGON', 'ARBITRUM']
})

// ⚠️ 谨慎使用：查询所有主链（性能开销大）
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD',
  includeAllChains: true
})
```

### 3. 使用一致的 currency 参数

```typescript
// ✅ 推荐：始终指定 currency（即使默认是 USD）
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  currency: 'USD'  // 明确指定
})

// ⚠️ 可用：使用默认 currency（USD）
CacheKeys.tokenProject({
  chain: 'ETHEREUM',
  address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
  // currency 默认为 'USD'
})
```

## 相关文件

- **Schema 定义**: `server/src/graphql/schema.ts` (line 1001-1016)
- **缓存键构建**: `server/src/graphql/utils/CacheKeyBuilder.ts`
  - `tokenProject()` (line 432-519)
  - `tokenProjectTokens()` (line 525-600)
- **类型定义**: `server/src/graphql/utils/CacheKeyBuilder.ts`
  - `TokenProjectCacheKeyParams` (line 118-130)
- **支持的主链配置**: 
  - `server/src/routes/tradingApi/config/swappableTokensConfig.ts`
  - `server/src/utils/chainValidation.ts`

## 更新日志

- **2024-01-XX**: 初始实现，支持单链查询
- **2024-01-XX**: 增强支持跨链查询和所有主链
- **2024-01-XX**: 添加 `TokenProjectCacheKeyParams` 接口
- **2024-01-XX**: 添加 schema 字段映射文档

