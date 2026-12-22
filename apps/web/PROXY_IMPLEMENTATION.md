# 代理实现说明

本文档说明项目中所有代理的实现状态和使用方式。

## 1. GraphQL 代理 (`/v1/graphql`)

### 实现状态

✅ **已实现**

### 配置位置

- **前端代理**: `apps/web/src/setupProxy.js` (Line 202-282)
- **后端服务**: `server/src/index.ts` (GraphQL API 路由)

### 功能

- 将前端的 GraphQL 请求代理到后端 Apollo Server
- 支持 NFT 数据查询 (`nftBalances` query)
- 自动处理 CORS 头
- **请求体**：`http-proxy-middleware` **流式转发**原始 body，不在 dev server 上解析为 `req.body`；开发日志用 `content-length` / `transfer-encoding` 推断 `hasRequestBody`（见 `resolveDevProxyRequestBodyLogFields`）

### 开发日志（`SETUP_PROXY_LOG`）

| 值 | 行为 |
| --- | --- |
| （默认） | `yarn start` → **verbose**（多字段对象）；Playwright E2E（`PLAYWRIGHT_E2E=1`）→ **compact**（单行 access log） |
| `compact` | 一行：`GraphQL POST /v1/graphql → backend \| body=1173B stream \| PortfolioBalances query` |
| `verbose` | 完整对象（含 `bodyForwarding: stream`） |
| `off` | 关闭 per-request 日志（错误/502 仍输出） |

示例（Playwright 终端）：

```text
[setupProxy] loaded | mode=compact | backend=http://127.0.0.1:4000 | graphql=/v1/graphql | origin=http://127.0.0.1:3000
[setupProxy] GraphQL POST /v1/graphql → http://127.0.0.1:4000/v1/graphql | body=1173B stream | PortfolioBalances query
[setupProxy] ConnectRPC POST ListAuthenticators → http://127.0.0.1:4000/v2/.../ListAuthenticators | body=523B stream
```

### 使用方式

```typescript
// 前端直接使用 GraphQL 客户端，会自动通过代理
import { useNftBalanceQuery } from 'graphql/data/nft/NftBalance'

const { data } = useNftBalanceQuery({
  variables: { ownerAddress, chains }
})
```

### 代理路径

- 前端: `/v1/graphql`
- 后端: `http://localhost:4000/v1/graphql`

### GraphQL 订阅（WebSocket）与 craco / setupProxy 顺序（集成说明）

浏览器里 `graphql-ws` 应连 **与页面同源** 的 `ws(s)://<dev-server-host>:<PORT>/v1/graphql`（例如 `:3000`），由 **webpack-dev-server** 把 HTTP `Upgrade` 转到后端 `:4000`，而不是让浏览器直连 `ws://…:4000`。

实现上分为两块（同一 `http-proxy-middleware` 实例）：

1. **`apps/web/src/setupProxy.js`**：`createProxyMiddleware({ ws: true, … })` 挂在 `app.use('/v1/graphql', …)`，并把 **`setupProxy.graphqlWsUpgrade = middleware.upgrade`** 供 Node 层转发 WebSocket。
2. **`apps/web/craco.config.cjs`**：`devServer.setupMiddlewares` 里 **`devServer.httpServer.on('upgrade', …)`**，仅当 `pathname === '/v1/graphql'` 时调用 **`setupProxy.graphqlWsUpgrade`**，避免抢走 HMR 的 `/ws`。

**顺序依赖（webpack-dev-server）**：在 `Server.setupMiddlewares()` 内部，会先调用 **`onBeforeSetupMiddleware`**（CRA 在这里 `require(setupProxy)(devServer.app)`），**之后**才调用用户配置的 **`setupMiddlewares`**（craco 注册 `upgrade`）。因此第二次 `require(setupProxy)` 读到的是已执行过 `setupProxy(app)` 的模块缓存，`graphqlWsUpgrade` 已为函数。若将来改成在 `setupProxy` 运行**之前**去读 `graphqlWsUpgrade`，会看到 `null` 并打印 craco 警告。

相关代码：`setupProxy.js` 中 `/v1/graphql` 与 `graphqlWsUpgrade` 赋值；`craco.config.cjs` 中 `devServer.setupMiddlewares` 的 `upgrade` 处理。

---

## 2. API 代理 (`/api/*`)

### 实现状态

✅ **已实现**

### 配置位置

- **前端代理**: `apps/web/src/setupProxy.js` (Line 326-419)
- **后端路由**: `server/src/routes/*`

### 功能

- 统一管理所有 `/api/*` 路径的请求
- 包括图片代理、Cloudflare Gateway 代理等
- 自动处理 CORS 和错误

### 支持的 API 路径

- `/api/image-proxy` - 图片代理
- `/api/unitags` - Unitags API
- `/api/scantastic` - Scantastic API
- `/api/for` - FOR API
- `/api/metrics` - Metrics API
- `/api/gating` - Gating API
- `/api/walletconnect-pulse` - WalletConnect Pulse Analytics

### 代理路径

- 前端: `/api/*`
- 后端: `http://localhost:4000/api/*`

---

## 3. 图片代理 (`/api/image-proxy`)

### 实现状态

✅ **已实现**

### 配置位置

- **前端代理**: `apps/web/src/setupProxy.js` (Line 326-419, 包含在 `/api/*` 中)
- **后端路由**: `server/src/routes/imageProxy.ts`
- **工具函数**: `packages/uniswap/src/utils/getProxiedImageUrl.ts`

### 功能

- 解决图片 CORS 问题
- 支持 IPFS URL 转换
- 图片缓存（24小时）
- 自动处理 DNS 解析失败

### 使用方式

#### 方式 1: 使用工具函数（推荐）

```typescript
import { getProxiedImageUrl } from 'uniswap/src/utils/getProxiedImageUrl'

const proxiedUrl = getProxiedImageUrl(originalImageUrl)
// 返回: /api/image-proxy?url=encoded_url
```

#### 方式 2: 直接构建 URL

```typescript
const encodedUrl = encodeURIComponent(imageUrl)
const proxiedUrl = `/api/image-proxy?url=${encodedUrl}`
```

### NFT 图片代理

✅ **已实现** - NFT 图片现在自动通过代理加载

**实现位置**: `apps/web/src/nft/components/card/utils.tsx`

```typescript
import { getProxiedImageUrl } from 'uniswap/src/utils/getProxiedImageUrl'

function getAssetImageUrl(asset: GenieAsset | WalletAsset) {
  const originalUrl = asset.imageUrl || asset.smallImageUrl
  // 使用图片代理解决 CORS 问题
  return getProxiedImageUrl(originalUrl) || originalUrl
}

function getAssetMediaUrl(asset: GenieAsset | WalletAsset) {
  // 动画 URL（视频/音频）也需要通过代理
  return getProxiedImageUrl(asset.animationUrl) || asset.animationUrl
}
```

### 代理路径

- 前端: `/api/image-proxy?url=<encoded_url>`
- 后端: `http://localhost:4000/api/image-proxy?url=<encoded_url>`

### 支持的图片源

- HTTP/HTTPS 图片 URL
- IPFS URL (`ipfs://...`)
- 本地图片路径（自动跳过代理）

---

## 4. ConnectRPC v2 代理

### 实现状态

✅ **已实现**

### 配置位置

- **前端代理**: `apps/web/src/setupProxy.js` (Line 22-165)

### 支持的端点

- `/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`
- `/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings`
- `/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats`
- `/v2/pools.v1.PoolsService/ListPositions`
- `/v2/pools.v1.PoolsService/GetPosition`
- `/v2/pools.v1.PoolsService/GetPair`
- `/v2/pools.v1.PoolsService/ListPools`
- `/v2/pools.v1.PoolsService/GetRewards`
- `/v2/search.v1.SearchService/SearchTokens`
- `/v2/conversionproxy.v1.ConversionProxyService/Proxy`

### 代理路径

- 前端: `/v2/<service>`
- 后端: `http://localhost:4000/v2/<service>`

---

## 代理配置总结

| 代理类型 | 前端路径 | 后端路径 | 状态 | 用途 |
| --------- | --------- | --------- | ------ | ------ |
| GraphQL | `/v1/graphql` | `http://localhost:4000/v1/graphql` | ✅ | NFT 数据查询 |
| API 通用 | `/api/*` | `http://localhost:4000/api/*` | ✅ | 统一 API 管理 |
| 图片代理 | `/api/image-proxy` | `http://localhost:4000/api/image-proxy` | ✅ | 解决 CORS |
| ConnectRPC | `/v2/*` | `http://localhost:4000/v2/*` | ✅ | ConnectRPC 服务 |
| Trading API | `/api/trading/*` | `http://localhost:4000/api/trading/*` | ✅ | 交易相关 API |

---

## 开发环境配置

### 前端开发服务器

- 端口: `3000`
- 代理配置: `apps/web/src/setupProxy.js`

### 后端服务器

- 端口: `4000`
- 所有代理请求都会转发到这里

### 启动顺序

1. 启动后端服务器 (`npm run dev` 在 `server/` 目录)
2. 启动前端开发服务器 (`npm start` 在 `apps/web/` 目录)

---

## 生产环境

在生产环境中，代理配置由部署环境（如 Nginx）处理，不需要 `setupProxy.js`。

所有代理路径在生产环境中应该：

- 使用相对路径（如 `/api/image-proxy`）
- 由反向代理服务器（Nginx）处理路由
- 后端服务器处理实际请求

---

## 注意事项

1. **图片代理**: NFT 图片现在自动通过代理加载，无需手动处理
2. **CORS**: 所有代理都自动设置 CORS 头，允许跨域请求
3. **错误处理**: 代理失败时会返回适当的错误响应
4. **缓存**: 图片代理使用 24 小时缓存，提高性能
5. **IPFS**: IPFS URL 会自动转换为 HTTP URL 并通过代理加载

---

## 本地开发：`/__dev/web-vitals`（仅 webpack-dev-server / `setupProxy.js`）

### 端点

- **`POST /__dev/web-vitals`**：接收 JSON 样本（开发里一般由 `UserPropertyUpdater` 经 `sendBeacon` / `fetch` 上报），追加到进程内环形缓冲。
- **`GET /__dev/web-vitals`**：返回 `count`、`limit`、`samples`，以及聚合字段 **`summary.byMetric`**。

### 环境变量

- **`SETUP_PROXY_WEB_VITALS_HISTORY_LIMIT`**：环形缓冲最大条数（默认 `100`）。

### `summary.byMetric` 中 `p50` / `p75` 的定义（严格 nearest-rank）

对每个 `metric`，先把该指标下所有可用数值（优先 `delta`，否则 `value`，可解析的数字字符串也算）**升序排序**得到长度为 \(n\) 的数组 `sorted`，再对分位参数 \(p \in [0,1]\)（`p50` 即 \(p=0.5\)，`p75` 即 \(p=0.75\)）计算：

1. \(p' = \min(1,\max(0,p))\)
2. \(\text{rank} = \lceil p' \cdot n \rceil\)，再限制到 \([1,n]\)
3. 分位值 \(= \texttt{sorted[rank - 1]}\)（**不做线性插值**）

因此与 Excel `PERCENTILE.INC`、SciPy 默认分位等**可能不一致**；小样本下这是刻意的「读数友好」定义。

**示例**（与实现一致）：

- \(n=5\)，`sorted = [100,200,300,400,500]\)：\(\lceil 0.75 \times 5 \rceil = 4\) → **p75 = 400**。
- \(n=4\)，`sorted = [100,200,300,400]\)：\(\lceil 0.75 \times 4 \rceil = 3\) → **p75 = 300**（若为插值会得到 325，这里不会）。

**`max`**：即该指标排序后的最后一个元素。无有效数值的 `metric` 不会出现在 `byMetric` 中。

实现位置：`apps/web/src/setupProxy.js` 内 `percentileNearestRank` / `buildWebVitalsSummary`。

---

## 相关文件

- `apps/web/src/setupProxy.js` - 前端代理配置（含 `/__dev/web-vitals` 与分位聚合）
- `apps/web/src/pages/App/utils/UserPropertyUpdater.tsx` - 开发环境向 `/__dev/web-vitals` 上报 web-vitals
- `server/src/routes/imageProxy.ts` - 图片代理后端实现
- `server/src/index.ts` - 后端路由注册
- `packages/uniswap/src/utils/getProxiedImageUrl.ts` - 图片代理工具函数
- `apps/web/src/nft/components/card/utils.tsx` - NFT 图片代理集成
