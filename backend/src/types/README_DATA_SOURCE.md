# 数据源结构接口文档

## 概述

本文档说明了如何确定最终数据源结构，以及如何使用 `dataSource.types.ts` 中定义的接口。

## 确定数据源结构的三层架构

```text
┌─────────────────────────────────────────┐
│  1. GraphQL Schema (权威定义)           │
│     server/src/graphql/schema.ts        │
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│  2. 前端查询需求 (实际需求)              │
│     packages/uniswap/.../token.graphql   │
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│  3. Resolver 转换能力 (数据映射)         │
│     server/src/graphql/resolvers/        │
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│  最终数据源结构 (本地 JSON 文件)         │
│     server/src/web/*.json                │
└─────────────────────────────────────────┘
```

## 接口定义说明

### LocalTokenDataSource

这是 `localTokens.json` 文件中每个 Token 对象的完整结构。

**关键字段说明：**

1. **基础字段** (对应 GraphQL `Token` 类型)
   - `id`: Token 唯一标识符，格式 `"chainId:address"`
   - `chainId` / `chain`: 链信息
   - `address`: Token 地址
   - `symbol`, `name`, `decimals`, `standard`: Token 基本信息

2. **project 字段** (对应 GraphQL `TokenProject`)
   - Resolver 会从 `_localData.project` 读取
   - 如果存在，直接使用；否则调用 `getTokenProjectData` 服务

3. **market 字段** (对应 GraphQL `TokenMarket`)
   - Resolver 会从 `_localData.market` 读取
   - 所有金额字段会被验证和清理（`cleanFloatValue`）
   - 如果不存在，会调用 `getTokenMarketData` 服务

4. **feeData 字段** (对应 GraphQL `FeeData`)
   - Resolver 会从 `_localData.feeData` 读取
   - 如果不存在，会调用 `getTokenFeeData` 服务

5. **protectionInfo 字段** (对应 GraphQL `ProtectionInfo`)
   - Resolver 会从 `_localData.protectionInfo` 读取
   - 如果不存在，会调用 `getTokenProtectionInfo` 服务

## 使用示例

### 1. 创建符合接口的 Token 数据

```typescript
import type { LocalTokenDataSource } from './types/dataSource.types.js'

const tokenData: LocalTokenDataSource = {
  id: '1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
  chainId: 1,
  chain: 'ETHEREUM',
  address: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
  symbol: 'ETH',
  name: 'Ether',
  decimals: 18,
  standard: 'NATIVE',
  logoURI: '/web/token-logos/1_native.png',
  
  // 快速访问字段
  price: 3261.67,
  priceChange24h: -3.92,
  
  // 项目数据
  project: {
    id: 'eth',
    name: 'Ether',
    safetyLevel: 'VERIFIED',
    isSpam: false,
    description: 'Ether is a cryptocurrency token',
    homepageUrl: 'https://ethereum.org',
    twitterName: 'ETH',
    logoURI: '/web/token-logos/1_native.png',
    tokens: [{
      id: '1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      chain: 'ETHEREUM',
      address: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    }],
  },
  
  // 市场数据
  market: {
    id: '1:0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee:market',
    price: {
      value: 3261.67,
      currency: 'USD',
    },
    totalValueLocked: {
      value: 16406993021.25,
      currency: 'USD',
    },
    volume24H: {
      value: 3077648902.85,
      currency: 'USD',
    },
    priceHigh52W: {
      value: 3308.70,
      currency: 'USD',
    },
    priceLow52W: {
      value: 3202.82,
      currency: 'USD',
    },
    fullyDilutedValuation: {
      value: 71360010343.6,
      currency: 'USD',
    },
    marketCap: {
      value: 43633539910.09,
      currency: 'USD',
    },
    priceSource: 'SUBGRAPH_V3',
  },
  
  // 费用数据
  feeData: {
    buyFeeBps: '0',
    sellFeeBps: '0',
  },
  
  // 保护信息
  protectionInfo: {
    result: 'BENIGN',
    attackTypes: [],
    blockaidFees: {
      buy: 0,
      sell: 0,
      transfer: 0,
    },
  },
}
```

### 2. 验证数据源结构

```typescript
import { DataSourceValidator } from './types/dataSource.types.js'

const token = { /* ... */ }
const validation = DataSourceValidator.validateToken(token)

if (!validation.valid) {
  console.error('Validation errors:', validation.errors)
}

if (validation.warnings.length > 0) {
  console.warn('Validation warnings:', validation.warnings)
}
```

### 3. 在 Resolver 中使用

```typescript
// QueryResolver.ts
const localToken = getLocalToken(chain, address)
if (localToken) {
  const token = {
    id: localToken.id || `${chainId}:${address}`,
    chain: validatedChain,
    address: tokenAddress,
    symbol: localToken.symbol || null,
    name: localToken.name || null,
    decimals: localToken.decimals || 18,
    standard: localToken.standard || 'ERC20',
    // 包含原始数据供 Resolver 使用
    _localData: localToken,
  }
  return token
}
```

## 字段映射关系

### Token 基础字段

| GraphQL Schema | 前端查询 | 本地JSON字段 | Resolver转换 |
| -------------- | ------- | ----------- | ------------ |
| `id: ID!` | ✅ | `id` 或 `chainId:address` | 直接使用或组合生成 |
| `chain: Chain!` | ✅ | `chain` 或 `chainId` | 从 chainId 转换或直接使用 |
| `address: String` | ✅ | `address` | 直接映射 |
| `symbol: String` | ✅ | `symbol` | 直接映射 |
| `name: String` | ✅ | `name` | 直接映射 |
| `decimals: Int` | ✅ | `decimals` | 直接映射，默认 18 |
| `standard: TokenStandard` | ✅ | `standard` | 直接映射，默认 'ERC20' |

### Token.project 字段

| GraphQL Schema | 前端查询 | 本地JSON字段 | Resolver转换 |
| -------------- | ------- | ----------- | ------------ |
| `id: ID!` | ✅ | `project.id` | 直接使用或从 chain:address 生成 |
| `name: String` | ✅ | `project.name` | 直接映射 |
| `description: String` | ✅ | `project.description` | 直接映射 |
| `homepageUrl: String` | ✅ | `project.homepageUrl` | 直接映射 |
| `twitterName: String` | ✅ | `project.twitterName` | 直接映射 |
| `logo: Image` | ✅ | `project.logoURI` 或 `project.logo` | 转换为 Image 对象 |
| `safetyLevel: SafetyLevel` | ❌ | `project.safetyLevel` | 直接映射，默认 'VERIFIED' |
| `tokens: [Token!]!` | ✅ | `project.tokens` | 直接映射 |
| `markets: [TokenProjectMarket!]!` | ✅ | `project.markets` | 直接映射 |

### Token.market 字段

| GraphQL Schema | 前端查询 | 本地JSON字段 | Resolver转换 |
| -------------- | ------- | ----------- | ------------ |
| `price: Amount` | ✅ | `market.price` | 验证并清理（cleanFloatValue） |
| `totalValueLocked: Amount` | ✅ | `market.totalValueLocked` | 验证并清理（cleanFloatValue） |
| `volume(duration): Amount` | ✅ (DAY) | `market.volume24H` | 验证并清理（cleanFloatValue） |
| `priceHighLow(...): PriceHighLow` | ✅ (YEAR, HIGH) | `market.priceHigh52W` | 验证并清理（cleanFloatValue） |
| `priceHighLow(...): PriceHighLow` | ✅ (YEAR, LOW) | `market.priceLow52W` | 验证并清理（cleanFloatValue） |
| `fullyDilutedValuation: Amount` | ✅ | `market.fullyDilutedValuation` | 验证并清理（cleanFloatValue） |
| `marketCap: Amount` | ✅ | `market.marketCap` | 验证并清理（cleanFloatValue） |

## 数据源文件位置

所有数据源文件位于 `server/src/web/` 目录：

- `localTokens.json`: Token 数据数组 `LocalTokenDataSource[]`
- `tokenlist.json`: Token 列表 `TokenListDataSource`
- `localPools.json`: Pool 数据数组 `LocalPoolDataSource[]`
- `localPortfolios.json`: Portfolio 数据数组 `LocalPortfolioDataSource[]`
- `historicalPrice.json`: 历史价格数据
- `historicalTVL.json`: 历史 TVL 数据

## 最佳实践

1. **必需字段优先**: 确保所有 GraphQL Schema 中标记为 `!` 的字段都有值
2. **类型安全**: 使用 TypeScript 接口确保类型安全
3. **验证数据**: 使用 `DataSourceValidator` 验证数据
4. **字段命名**: 遵循 GraphQL Schema 的字段命名约定
5. **嵌套结构**: 如果前端查询了嵌套字段，确保本地 JSON 包含相应数据
6. **金额格式**: 所有金额字段使用 `Amount` 接口格式 `{ value: number, currency: Currency }`

## 基于前端 GraphQL 查询的完善

数据源结构已根据 `packages/uniswap/src/data/graphql` 目录下的所有前端查询进行了完善：

### 主要查询文件覆盖

1. **Token 相关查询**
   - `web/token.graphql` - TokenWeb, TokenProjectWeb
   - `web/search.graphql` - SearchTokensWeb, SearchPopularTokensWeb
   - `web/SimpleToken.graphql` - SimpleTokenDetails fragment
   - `web/tokenCharts.graphql` - TokenPrice, TokenHistoricalVolumes, TokenHistoricalTvls
   - `queries.graphql` - TokenParts, TokenMarketParts, TokenProjectMarketsParts 等 fragments

2. **Pool 相关查询**
   - `web/pool.graphql` - V3Pool, V4Pool, V2Pair, PoolPriceHistory, PoolVolumeHistory
   - `web/topPools.graphql` - Top pools 查询

3. **Portfolio 相关查询**
   - `web/portfolios.graphql` - QuickTokenBalancesWeb, PortfolioTokenBalanceParts

### 新增/完善的字段

基于前端查询需求，以下字段已添加到数据源结构：

1. **TokenProjectMarket**
   - `price` - 当前价格（来自 TokenProjectMarketsParts）
   - `priceHigh52W` - 52周最高价
   - `priceLow52W` - 52周最低价
   - `currency` - 货币类型

2. **LocalPoolDataSource**
   - `poolId` - V4 Pool ID
   - `hook` - V4 Hook 信息
   - `totalLiquidityPercentChange24h` - 24小时流动性变化
   - `volume24h` - 24小时交易量
   - `historicalVolume` - 历史交易量时间序列
   - `priceHistory` - 价格历史时间序列
   - `rewardsCampaign` - V4 奖励活动信息

3. **PortfolioTokenBalance**
   - `tokenProjectMarket` - Token 项目市场数据（用于显示价格变化）
   - `isHidden` - 是否隐藏

## 相关文件

- **GraphQL Schema**: `server/src/graphql/schema.ts`
- **前端查询目录**: `packages/uniswap/src/data/graphql/uniswap-data-api/`
  - `web/token.graphql` - Token 详细查询
  - `web/pool.graphql` - Pool 查询
  - `web/portfolios.graphql` - Portfolio 查询
  - `web/search.graphql` - Token 搜索查询
  - `queries.graphql` - 通用 fragments
- **Resolver 实现**:
  - `server/src/graphql/resolvers/QueryResolver.ts` (token 查询)
  - `server/src/graphql/resolvers/TokenResolver.ts` (Token 字段解析)
- **数据服务**: `server/src/graphql/services/localDataService.ts`
