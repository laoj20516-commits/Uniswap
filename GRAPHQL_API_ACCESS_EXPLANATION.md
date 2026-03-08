# GraphQL API 访问说明

## 🔍 关键问题：生产环境能否查询官方 API？

**简短回答**：

- ❌ **不能直接查询**生产环境的官方 GraphQL API (`https://api.uniswap.org/v1/graphql`)
- ✅ **可以通过本地服务器查询**，本地服务器会从子图获取数据

---

## 📊 三种数据源的区别

### 1. 生产环境官方 API（受限）

**端点**: `https://api.uniswap.org/v1/graphql`

**状态**: ❌ **有访问限制**

**特点**:

- 返回 `ACCESS_DENIED` 错误
- 需要认证（API Key）
- 需要正确的请求头（Origin）
- 可能有 IP 白名单
- 主要用于 Uniswap 官方前端应用

**为什么不能直接查询**:

- 这是 Uniswap 官方的内部 API
- 为了保护服务器资源，限制外部访问
- 只允许来自 `app.uniswap.org` 的请求

---

### 2. 本地 GraphQL 服务器（可用）✅

**端点**: `http://localhost:4000/v1/graphql`

**状态**: ✅ **可以查询**

**数据来源**:

1. **优先使用本地 JSON 文件**:
   - `server/src/web/localTokens.json` - 代币数据
   - `server/src/web/localPools.json` - 池子数据

2. **回退到子图查询**:
   - 如果本地数据不够，会查询子图（Subgraph）
   - 子图是公开的，可以查询

**工作原理**:

```typescript
// 1. 优先使用本地数据
const localToken = getLocalToken(chain, address)
if (localToken) {
  return localToken  // 直接返回，无需网络请求
}

// 2. 如果本地数据不够，查询子图
const subgraphClient = createChainApolloClient(chain, 'V3')
const result = await subgraphClient.query({ ... })
```

**优势**:

- ✅ 无访问限制
- ✅ 完全控制
- ✅ 可以自定义数据源
- ✅ 适合开发环境

---

### 3. 子图（Subgraph）（公开可用）✅

**端点示例**:

- V3 Ethereum: `https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3-ethereum`
- V3 Polygon: `https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3-polygon`
- V2 Ethereum: `https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v2`

**状态**: ✅ **公开可用**

**特点**:

- 是链上数据的索引服务
- 由 The Graph 协议提供
- 公开访问，无需认证
- 本地服务器会查询这些子图获取数据

**配置位置**:

```typescript
// server/src/config/graphql.ts
export const SUBGRAPH_URLS = {
  V3: {
    ETHEREUM: 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3-ethereum',
    POLYGON: 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3-polygon',
    // ...
  }
}
```

---

## 🔄 数据流图

### 场景 1：查询本地服务器（推荐）

前端请求
  ↓
<http://localhost:4000/v1/graphql>
  ↓
本地 GraphQL 服务器
  ↓
┌─────────────────────────────────┐
│ 1. 检查本地 JSON 文件           │
│    - localTokens.json          │
│    - localPools.json           │
└─────────────────────────────────┘
  ↓ (如果本地数据不够)
┌─────────────────────────────────┐
│ 2. 查询子图（Subgraph）         │
│    - api.thegraph.com/...       │
│    - 公开可用，无需认证         │
└─────────────────────────────────┘
  ↓
返回数据给前端

### 场景 2：直接查询生产 API（受限）

前端请求
  ↓
<https://api.uniswap.org/v1/graphql>
  ↓
Cloudflare Gateway
  ↓
检查 Origin 头、API Key、IP 白名单
  ↓
❌ ACCESS_DENIED（如果没有认证）

---

## 💡 实际使用建议

### ✅ 推荐做法：使用本地服务器

```bash
# 1. 启动本地服务器
npm run dev

# 2. 前端配置为使用本地服务器
# 在 .env 文件中设置：
REACT_APP_UNISWAP_BASE_API_URL=http://localhost:4000

# 3. 查询本地 GraphQL API
# 前端会自动使用 http://localhost:4000/v1/graphql
```

**优势**:

- ✅ 无访问限制
- ✅ 数据来源：
  - 本地 JSON 文件（快速）
  - 子图（公开可用，无需认证）
- ✅ 完全控制
- ✅ 适合开发和测试

### ❌ 不推荐：直接查询生产 API

```bash
# 直接查询生产 API（会失败）
curl https://api.uniswap.org/v1/graphql
# 返回: { "errorCode": "ACCESS_DENIED" }
```

**为什么失败**:

- 需要认证（API Key）
- 需要正确的 Origin 头
- 可能有 IP 白名单

---

## 🎯 总结

### 问题：生产环境就不能查询官方的了吗？

**答案**：

1. **不能直接查询生产环境的官方 GraphQL API**
   - `https://api.uniswap.org/v1/graphql` 有访问限制
   - 返回 `ACCESS_DENIED` 错误

2. **但可以通过本地服务器查询**
   - `http://localhost:4000/v1/graphql` 可以查询
   - 本地服务器会从以下来源获取数据：
     - ✅ 本地 JSON 文件（优先）
     - ✅ 子图（Subgraph）- 公开可用，无需认证

3. **子图是公开的**
   - 子图（Subgraph）是链上数据的索引服务
   - 由 The Graph 协议提供
   - 公开访问，无需认证
   - 本地服务器会查询子图获取数据

### 关键点

| 数据源 | 是否可用 | 是否需要认证 | 数据来源 |
| **生产官方 API** | ❌ 受限 | ✅ 需要 | Uniswap 官方服务器 |
| **本地服务器** | ✅ 可用 | ❌ 不需要 | 本地 JSON + 子图 |
| **子图（Subgraph）** | ✅ 公开 | ❌ 不需要 | The Graph 协议 |

### 推荐方案

**使用本地服务器进行开发**：

- 启动本地服务器：`npm run dev`
- 配置前端使用本地 API：`REACT_APP_UNISWAP_BASE_API_URL=http://localhost:4000`
- 本地服务器会自动从子图获取数据（子图是公开的）

这样既能获取数据，又避免了生产环境的访问限制。
