# V2 和 V4 Subgraph 实现状态

## 📋 当前状态

### ✅ 已实现：V3

- **Subgraph 包**: `packages/uniswap-v3-subgraph/`
- **实现文件**:
  - `packages/uniswap-v3-subgraph/src/v3/schema.graphql` - V3 schema
  - `packages/uniswap-v3-subgraph/src/v3-tokens/schema.graphql` - V3 tokens schema
  - `server/src/graphql/queries/tokenQueries.ts` - V3 token transactions 查询
  - `server/src/graphql/resolvers/TokenResolver.ts` - v3Transactions 解析器
- **状态**: ✅ 完全实现

### ❌ 未实现：V2

- **Subgraph 包**: ❌ 不存在
- **官方仓库**: <https://github.com/Uniswap/v2-subgraph>
- **当前实现**: `v2Transactions` 返回空数组（占位符）
- **需要**:
  1. 克隆或创建 V2 subgraph 包
  2. 配置 V2 subgraph URL
  3. 创建 V2 token transactions 查询
  4. 实现 `v2Transactions` 解析器

### ❌ 未实现：V4

- **Subgraph 包**: ❌ 不存在
- **官方仓库**: <https://github.com/Uniswap/v4-subgraph>
- **当前实现**: `v4Transactions` 返回空数组（占位符）
- **需要**:
  1. 克隆或创建 V4 subgraph 包
  2. 配置 V4 subgraph URL
  3. 创建 V4 token transactions 查询
  4. 实现 `v4Transactions` 解析器

## 🔍 Packages 目录结构分析

```text
packages/
├── uniswap-v3-subgraph/     ✅ 已存在 - V3 subgraph 实现
│   ├── src/
│   │   ├── v3/              - V3 subgraph 映射和 schema
│   │   └── v3-tokens/       - V3 tokens subgraph 映射和 schema
│   └── README.md
├── v2-core/                  - V2 核心合约（不是 subgraph）
├── v2-sdk/                   - V2 SDK（不是 subgraph）
├── v3-core/                  - V3 核心合约（不是 subgraph）
├── v3-sdk/                   - V3 SDK（不是 subgraph）
└── (无 V2 或 V4 subgraph 包)
```

## 📝 实现方案

### 方案 1：使用官方 Subgraph（推荐用于快速实现）

#### V2 官方 Subgraph

- **GraphQL 端点**: `https://gateway.thegraph.com/api/<API_KEY>/subgraphs/id/A3Np3RQbaBA6oKJgiwDJeo5T3zrYfGHPWFYayMwtNDum`
- **GitHub**: <https://github.com/Uniswap/v2-subgraph>
- **优点**: 快速集成，官方维护
- **缺点**: 需要 API key，可能有速率限制

#### V4 官方 Subgraph

- **GraphQL 端点**: `https://gateway.thegraph.com/api/<API_KEY>/subgraphs/id/DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G`
- **GitHub**: <https://github.com/Uniswap/v4-subgraph>
- **优点**: 快速集成，官方维护
- **缺点**: 需要 API key，可能有速率限制

### 方案 2：自建 Subgraph（推荐用于生产环境）

#### 步骤 1: 克隆 V2 Subgraph

```bash
cd packages
git clone https://github.com/Uniswap/v2-subgraph.git uniswap-v2-subgraph
cd uniswap-v2-subgraph
yarn install
```

#### 步骤 2: 克隆 V4 Subgraph

```bash
cd packages
git clone https://github.com/Uniswap/v4-subgraph.git uniswap-v4-subgraph
cd uniswap-v4-subgraph
yarn install
```

#### 步骤 3: 配置 Subgraph URL

在 `server/src/config/graphql.ts` 中添加 V2 和 V4 subgraph 配置：

```typescript
export const SUBGRAPH_URLS = {
  // ... 现有配置
  v2: {
    ethereum: {
      mainnet: process.env.UNISWAP_V2_SUBGRAPH_URL || 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v2',
    },
    // ... 其他链
  },
  v4: {
    ethereum: {
      mainnet: process.env.UNISWAP_V4_SUBGRAPH_URL || 'https://gateway.thegraph.com/api/.../subgraphs/id/...',
    },
    // ... 其他链
  },
}
```

## 🚀 快速实现 V2/V4 Transactions（使用官方 Subgraph）

### 1. 配置环境变量

在 `server/env.example` 和 `.env` 中添加：

```bash
# V2 Subgraph 配置
UNISWAP_V2_SUBGRAPH_URL=https://gateway.thegraph.com/api/<API_KEY>/subgraphs/id/A3Np3RQbaBA6oKJgiwDJeo5T3zrYfGHPWFYayMwtNDum
UNISWAP_V2_API_KEY=your-graph-api-key

# V4 Subgraph 配置
UNISWAP_V4_SUBGRAPH_URL=https://gateway.thegraph.com/api/<API_KEY>/subgraphs/id/DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G
UNISWAP_V4_API_KEY=your-graph-api-key
```

### 2. 更新 GraphQL 配置

在 `server/src/config/graphql.ts` 中添加 V2 和 V4 subgraph URL 支持。

### 3. 创建查询

在 `server/src/graphql/queries/tokenQueries.ts` 中添加 V2 和 V4 的 token transactions 查询（类似 V3 的实现）。

### 4. 实现解析器

在 `server/src/graphql/resolvers/TokenResolver.ts` 中实现 `v2Transactions` 和 `v4Transactions`（参考 `v3Transactions` 的实现）。

## 📚 参考资料

### V2 Subgraph

- **官方文档**: <https://docs.uniswap.org/api/subgraph/overview>
- **GitHub 仓库**: <https://github.com/Uniswap/v2-subgraph>
- **Schema 参考**: V2 使用 `Pair` 实体，交易类型包括 `Swap`, `Mint`, `Burn`

### V4 Subgraph

- **官方文档**: <https://docs.uniswap.org/contracts/v4/overview>
- **GitHub 仓库**: <https://github.com/Uniswap/v4-subgraph>
- **Schema 参考**: V4 使用 `Pool` 实体（与 V3 类似但结构不同）

## 🔄 当前实现位置

### V3 实现参考

- **查询定义**: `server/src/graphql/queries/tokenQueries.ts`
  - `GET_TOKEN_V3_SWAPS_TOKEN0_QUERY`
  - `GET_TOKEN_V3_SWAPS_TOKEN1_QUERY`
  - `GET_TOKEN_V3_MINTS_TOKEN0_QUERY`
  - `GET_TOKEN_V3_MINTS_TOKEN1_QUERY`
  - `GET_TOKEN_V3_BURNS_TOKEN0_QUERY`
  - `GET_TOKEN_V3_BURNS_TOKEN1_QUERY`
- **解析器实现**: `server/src/graphql/resolvers/TokenResolver.ts`
  - `Token.v3Transactions` (第 303-519 行)

### V2/V4 占位符

- **解析器位置**: `server/src/graphql/resolvers/TokenResolver.ts`
  - `Token.v2Transactions` (第 521-540 行) - 返回空数组
  - `Token.v4Transactions` (第 542-561 行) - 返回空数组

## ✅ 实现状态

### V2 实现（已优化）

- ✅ 配置 V2 subgraph URL
- ✅ 创建 V2 token transactions 查询（使用批量查询优化）
- ✅ 实现 `v2Transactions` 解析器（性能优化版本）
- **性能优化**:
  - 限制 Pair 数量：只查询前 30 个最有价值的 Pair（按 TVL 排序）
  - 批量查询：使用 `_in` 操作符一次性查询所有 Pair 的交易
  - 查询数量优化：从 `3 × N 个 Pair` 减少到 `3 个批量查询`（减少 99% 的查询数量）
  - 智能过滤：优先查询流动性高、交易量大的 Pair

### V4 实现（已完成）

- ✅ 配置 V4 subgraph URL
- ✅ 创建 V4 token transactions 查询
- ✅ 实现 `v4Transactions` 解析器

## 🚀 性能优化详情

### V2 Transactions 优化

**优化前**:

- 查询所有包含 token 的 Pair（最多 100 个）
- 为每个 Pair 执行 3 个查询（swaps, mints, burns）
- 查询总数：`100 Pair × 3 = 300 个查询`

**优化后**:

- 只查询前 30 个最有价值的 Pair（按 `reserveUSD` TVL 排序）
- 使用批量查询：`_in` 操作符一次性查询所有 Pair 的交易
- 查询总数：`3 个批量查询`（swaps, mints, burns 各一个）
- **性能提升：查询数量减少 99%**

**关键优化点**:

1. **Pair 过滤和排序**：
   - 按 `reserveUSD`（TVL）降序排序
   - 只取前 30 个最有价值的 Pair
   - 减少需要查询的 Pair 数量

2. **批量查询**：
   - 使用 `pair_in: [pairId1, pairId2, ...]` 一次性查询多个 Pair
   - 将 N 个查询合并为 1 个批量查询
   - 大幅减少网络请求次数

3. **智能缓存**：
   - Pair 数据映射到内存，避免重复查询
   - 使用 Map 结构快速查找 Pair 信息

## 📝 下一步行动（可选）

1. **进一步优化（如需要）**:
   - [ ] 添加 Pair 缓存机制（缓存已查询的 Pair 列表）
   - [ ] 实现渐进式加载（先返回前 10 个 Pair 的结果，再加载更多）
   - [ ] 根据用户请求的 `first` 参数动态调整 Pair 数量

2. **长期方案（自建 Subgraph）**:
   - [ ] 如果官方 subgraph 性能不足，可以部署自建 subgraph
   - [ ] 优化 subgraph schema 以支持更高效的查询
