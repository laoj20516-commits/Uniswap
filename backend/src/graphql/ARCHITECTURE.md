# GraphQL 架构说明

## 架构概览

```text
前端 (React App)
  ↓
  ├─→ /v1/graphql (Apollo Server) ← 我们创建的契约层
  │   ↓
  │   └─→ Resolvers (使用 graphql-tag 定义查询)
  │       ↓
  │       └─→ apolloClient (client.ts) ← 服务器端内部客户端
  │           ↓
  │           └─→ Subgraph (Graph Node)
  │
  └─→ 直接连接 Subgraph (可选，用于开发)
      ↓
      └─→ /subgraphs/* (代理到 Graph Node)
```

## 文件说明

### 1. `server/src/graphql/server.ts`

- **用途**: 创建 Apollo Server，提供 `/v1/graphql` 端点给前端
- **技术栈**: `@apollo/server` (Apollo Server v5)
- **作用**: 这是前端访问的 GraphQL API 入口

### 2. `server/src/graphql/schema.ts`

- **用途**: 定义前端期望的 GraphQL Schema
- **技术栈**: `graphql-tag` (使用 `{ gql }` 命名导出)
- **作用**: 定义契约层，匹配前端需求

### 3. `server/src/graphql/resolvers/*.ts`

- **用途**: 实现 GraphQL Resolvers
- **技术栈**:
  - `graphql-tag` 用于定义查询（使用 `{ gql }`）
  - `apolloClient` 用于执行查询
- **作用**: 将 subgraph 数据转换为前端需要的格式

### 4. `server/src/graphql/client.ts` ⭐

- **用途**: 服务器端内部客户端，用于查询 subgraph
- **技术栈**: `@apollo/client/core` (核心版本，不含 React)
- **作用**: 服务器端向 subgraph 发送 GraphQL 查询
- **为什么使用 `@apollo/client/core`**:
  - ✅ 服务器端不需要 React 相关的依赖
  - ✅ 更轻量，只包含核心功能
  - ✅ 这是服务器端使用 Apollo Client 的标准方式

## 前端配置

前端有两个 GraphQL 客户端配置：

### 1. `apps/web/src/graphql/data/apollo/client.ts`

- 使用 `REACT_APP_AWS_API_ENDPOINT` 环境变量
- 默认应该指向: `http://localhost:4000/v1/graphql` (我们的 Apollo Server)

### 2. `packages/uniswap/src/constants/urls.ts`

- 使用 `graphqlUrlOverride` 配置
- 默认: `getCloudflareApiBaseUrl()/v1/graphql`
- 本地开发时应该覆盖为: `http://localhost:4000/v1/graphql`

## 为什么保持现状是合理的？

### ✅ 服务器端 `client.ts` 使用 `@apollo/client/core` 是正确的

1. **服务器端最佳实践**:
   - `@apollo/client/core` 是专为服务器端设计的
   - 不包含 React、DOM 等浏览器相关依赖
   - 体积更小，性能更好

2. **前端使用完整版 `@apollo/client`**:
   - 前端需要 React hooks、缓存管理等功能
   - 使用完整版是标准做法

3. **架构清晰**:

   ```text

前端: @apollo/client (完整版) → /v1/graphql
服务器: Apollo Server → Resolvers → @apollo/client/core (核心版) → Subgraph

```text

### ⚠️ 需要注意的点

1. **环境变量配置**:
   - 前端 `REACT_APP_AWS_API_ENDPOINT` 应该指向服务器的 `/v1/graphql`
   - 或者使用 `graphqlUrlOverride` 覆盖默认配置

2. **开发环境**:
   - 本地开发时，前端应该连接: `http://localhost:4000/v1/graphql`
   - 而不是直接连接 subgraph (除非需要调试)

3. **生产环境**:
   - 生产环境应该使用我们创建的 `/v1/graphql` 端点
   - 这个端点提供了数据转换和聚合功能

## 总结

**保持现状是合理的**，因为：

1. ✅ `client.ts` 使用 `@apollo/client/core` 符合服务器端最佳实践
2. ✅ 架构清晰：前端 → Apollo Server → Resolvers → 内部客户端 → Subgraph
3. ✅ 技术栈选择正确：`graphql-tag` 用于查询定义，`@apollo/client/core` 用于服务器端查询
4. ✅ 与前端匹配：前端使用完整版 `@apollo/client` 连接我们的 `/v1/graphql` 端点

**唯一需要确保的是**：前端配置正确指向 `/v1/graphql` 端点。
