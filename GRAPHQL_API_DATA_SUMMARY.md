# GraphQL API (`https://api.uniswap.org/v1/graphql`) 主要数据

## 📊 概述

`https://api.uniswap.org/v1/graphql` 是 Uniswap 的主要 GraphQL API 端点，提供链上数据查询服务。该 API 主要用于获取以下类型的数据：

---

## 🔑 主要数据类型

### 1. **Token（代币）数据** ⭐ 最常用

#### 基本信息

- 代币地址、符号、名称
- 链信息（Chain）
- 精度（decimals）
- 标准（ERC20/NATIVE）

#### 市场数据

- **价格**（Price）：当前价格（USD/ETH）
- **总锁仓量**（TVL）：Total Value Locked
- **交易量**（Volume）：24小时、7天、30天等
- **市值**（Market Cap）
- **完全稀释估值**（Fully Diluted Valuation）
- **价格变化**（Price Percent Change）：24小时、7天等
- **52周最高/最低价**（Price High/Low 52W）

#### 项目信息

- 项目名称、描述
- Logo URL
- 官方网站、Twitter
- 安全等级（Safety Level）
- 是否为垃圾代币（isSpam）

#### 保护信息

- 保护结果（Protection Result）
- 攻击类型（Attack Types）
- 费用数据（Fee Data）

**主要查询**：

```graphql
query Token($chain: Chain!, $address: String) {
  token(chain: $chain, address: $address) {
    id
    symbol
    name
    market(currency: USD) {
      price { value }
      totalValueLocked { value }
      volume24H: volume(duration: DAY) { value }
    }
    project {
      name
      logoUrl
      safetyLevel
    }
  }
}
```

---

### 2. **Pool（流动性池）数据**

#### V2 Pairs

- 池子地址
- 两个代币信息（token0, token1）
- 储备量（reserves）
- 总锁仓量（TVL）
- 交易量
- 交易历史

#### V3 Pools

- 池子地址
- 两个代币信息
- 费用层级（feeTier）
- 总锁仓量（TVL）
- Tick 数据
- 价格历史
- 交易历史

#### V4 Pools

- Pool ID
- 两个代币信息
- Hook 信息
- 奖励活动（Rewards Campaign）
- 价格历史
- 交易历史

**主要查询**：

```graphql
query TopV3Pools($chain: Chain!, $first: Int!) {
  topV3Pools(chain: $chain, first: $first) {
    id
    address
    token0 { symbol }
    token1 { symbol }
    totalLiquidity { value }
    cumulativeVolume(duration: DAY) { value }
  }
}
```

---

### 3. **Portfolio（资产组合）数据**

#### 用户资产

- 代币余额（Token Balances）
- NFT 余额（NFT Balances）
- 总资产价值（Total Denominated Value）
- 资产价值变化（Value Change）

#### 交易活动

- 资产活动历史（Asset Activities）
- 交易详情（Transaction Details）
- 交换订单（Swap Order Details）
- 链上/链下交易（OnRamp/OffRamp）

**主要查询**：

```graphql
query PortfolioBalances($ownerAddress: String!, $chains: [Chain!]!) {
  portfolios(ownerAddresses: [$ownerAddress], chains: $chains) {
    tokensTotalDenominatedValue { value }
    tokenBalances {
      quantity
      denominatedValue { value }
      token {
        symbol
        name
      }
    }
  }
}
```

---

### 4. **NFT 数据**

#### NFT 集合

- 集合信息（名称、描述、图片）
- 地板价（Floor Price）
- 交易量（Volume）
- 持有者数量（Owners）
- 是否验证（isVerified）

#### NFT 资产

- NFT 详情（名称、描述、图片）
- Token ID
- 合约地址
- 创建者信息
- 特征（Traits）
- 列表价格（Listings）

**主要查询**：

```graphql
query Nfts($ownerAddress: String!) {
  portfolios(ownerAddresses: [$ownerAddress]) {
    nftBalances {
      ownedAsset {
        name
        image { url }
        collection {
          name
          markets(currencies: [USD]) {
            floorPrice { value }
          }
        }
      }
    }
  }
}
```

---

### 5. **交易历史数据**

#### 交易详情

- 交易哈希（Hash）
- 交易状态（Status）
- 发送方/接收方（From/To）
- 资产变化（Asset Changes）
- 网络费用（Network Fee）
- 时间戳（Timestamp）

#### 交易类型

- 交换（SWAP）
- 发送/接收（SEND/RECEIVE）
- 批准（APPROVE）
- 质押/取消质押（STAKE/UNSTAKE）
- 链上/链下交易（ON_RAMP/OFF_RAMP）

**主要查询**：

```graphql
query TransactionList($address: String!, $chains: [Chain!]!) {
  portfolios(ownerAddresses: [$address], chains: $chains) {
    assetActivities(pageSize: 100) {
      timestamp
      details {
        ... on TransactionDetails {
          hash
          type
          status
          assetChanges {
            ... on TokenTransfer {
              asset { symbol }
              quantity
            }
          }
        }
      }
    }
  }
}
```

---

### 6. **协议统计数据**

#### 历史数据

- 历史协议交易量（Historical Protocol Volume）
- 每日协议 TVL（Daily Protocol TVL）
- 按版本统计（V2/V3/V4）

#### 子图状态

- 子图是否过时（isV3SubgraphStale）

**主要查询**：

```graphql
query HistoricalProtocolVolume(
  $chain: Chain!
  $version: ProtocolVersion!
  $duration: HistoryDuration!
) {
  historicalProtocolVolume(
    chain: $chain
    version: $version
    duration: $duration
  ) {
    timestamp
    value
    currency
  }
}
```

---

### 7. **搜索和发现数据**

#### 代币搜索

- 按查询字符串搜索代币
- 支持多链搜索
- 返回匹配的代币列表

#### 热门代币

- 按 TVL 排序
- 按市值排序
- 按交易量排序
- 按受欢迎程度排序

**主要查询**：

```graphql
query SearchTokens($searchQuery: String!, $chains: [Chain!]!) {
  searchTokens(searchQuery: $searchQuery, chains: $chains) {
    symbol
    name
    address
    chain
    market {
      price { value }
    }
  }
}

query TopTokens($chain: Chain, $orderBy: TokenSortableField) {
  topTokens(chain: $chain, orderBy: $orderBy) {
    symbol
    name
    market {
      totalValueLocked { value }
      volume(duration: DAY) { value }
    }
  }
}
```

---

### 8. **价格历史数据**

#### 价格图表

- OHLC 数据（开高低收）
- 时间序列价格数据
- 支持多个时间框架（5分钟、1小时、1天、1周等）

#### 池子价格历史

- Token0 价格
- Token1 价格
- 时间戳

**主要查询**：

```graphql
query TokenPriceHistory($chain: Chain!, $address: String!) {
  token(chain: $chain, address: $address) {
    market(currency: USD) {
      priceHistory(duration: DAY) {
        timestamp
        value
      }
      ohlc(duration: DAY) {
        timestamp
        open { value }
        high { value }
        low { value }
        close { value }
      }
    }
  }
}
```

---

## 📈 数据使用场景

### 前端应用场景

1. **代币详情页**
   - 使用 `Token` 或 `TokenDetailsScreen` 查询
   - 显示代币基本信息、价格、市场数据、项目信息

2. **资产组合页面**
   - 使用 `PortfolioBalances` 查询
   - 显示用户持有的所有代币和 NFT

3. **交易历史页面**
   - 使用 `TransactionList` 查询
   - 显示用户的所有交易活动

4. **探索页面**
   - 使用 `TopTokens` 查询
   - 显示热门代币列表
   - 使用 `SearchTokens` 搜索代币

5. **价格图表**
   - 使用 `TokenPriceHistory` 查询
   - 显示代币价格历史图表

6. **池子详情页**
   - 使用 `V3Pool` 或 `V4Pool` 查询
   - 显示池子信息、流动性、交易历史

---

## 🔍 主要查询类型总结

| 查询类型 | 主要用途 | 返回数据 |
| **Token** | 获取代币信息 | 基本信息、价格、市场数据、项目信息 |
| **TopTokens** | 获取热门代币 | 按排序字段返回代币列表 |
| **SearchTokens** | 搜索代币 | 匹配查询字符串的代币列表 |
| **PortfolioBalances** | 获取用户资产 | 代币余额、NFT 余额、总价值 |
| **TransactionList** | 获取交易历史 | 交易详情、资产变化 |
| **TopV3Pools** | 获取热门池子 | V3 池子列表、TVL、交易量 |
| **Nfts** | 获取 NFT 资产 | NFT 详情、集合信息 |
| **TokenPriceHistory** | 获取价格历史 | 时间序列价格数据 |

---

## 💡 关键特点

1. **统一接口**：所有数据通过一个 GraphQL 端点获取
2. **灵活查询**：可以精确指定需要的字段，减少数据传输
3. **类型安全**：使用 TypeScript 类型定义，确保类型安全
4. **实时数据**：从链上子图获取最新数据
5. **多链支持**：支持 Ethereum、Polygon、Arbitrum、Optimism 等多个链

---

## 🎯 总结

`https://api.uniswap.org/v1/graphql` 主要提供：

1. ✅ **代币数据**（价格、市场数据、项目信息）- 最常用
2. ✅ **池子数据**（V2/V3/V4 流动性池信息）
3. ✅ **用户资产数据**（代币余额、NFT 余额）
4. ✅ **交易历史数据**（所有交易活动）
5. ✅ **NFT 数据**（集合、资产信息）
6. ✅ **协议统计数据**（历史交易量、TVL）
7. ✅ **搜索和发现数据**（代币搜索、热门代币）
8. ✅ **价格历史数据**（图表数据、OHLC 数据）

这些数据是 Uniswap 前端应用的核心数据源，用于构建代币详情页、资产组合、交易历史、探索页面等功能。
