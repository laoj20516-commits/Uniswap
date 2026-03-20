# Cloudflare Functions 文档

基于 Cloudflare Pages Functions 的 Edge 函数，用于服务端注入 Open Graph 等 meta 标签，以及动态生成 Token / Pool 分享图，提升社交平台与搜索引擎的抓取与预览体验。

---

## 目录

- [背景与目的](#背景与目的)
- [目录结构](#目录结构)
- [功能概览](#功能概览)
- [路由与入口](#路由与入口)
- [核心模块说明](#核心模块说明)
- [数据流](#数据流)
- [环境变量](#环境变量)
- [本地开发与测试](#本地开发与测试)
- [部署](#部署)
- [相关资源](#相关资源)

---

## 背景与目的

### 为什么需要服务端 Meta 注入？

搜索引擎和社交平台爬虫通常只解析**初始 HTML**，不执行 JavaScript。若 meta 标签由客户端动态插入，爬虫可能无法识别，导致：

- 链接分享时无法展示正确的标题、描述和缩略图
- SEO 效果差

因此，对关键页面（Token、Pool 详情等）在**服务端**注入 Open Graph 等 meta 标签。

### 与客户端的关系

服务端注入的 meta 标签在 **react-router 客户端导航** 时不会自动更新。为此，客户端另有逻辑（`src/pages/metatags.ts`）负责在 SPA 内切换时更新 meta，以支持例如 Safari 原生分享等功能。

---

## 目录结构

```text
functions/
├── [[index]].ts                    # 主入口：全局 meta 注入（匹配 paths 的路由）
├── client.ts                       # Apollo GraphQL 客户端
├── constants.ts                    # 常量（水印 URL 等）
├── README.md                       # 本文档
├── docs/
│   └── ARCHITECTURE.md             # 架构与数据流详解
├── components/
│   └── metaTagInjector.ts          # HTMLRewriter 处理器，向 <head> 注入 meta
├── utils/
│   ├── cache.ts                    # Cache API 封装（7 天 TTL）
│   ├── getRequest.ts               # 带缓存的请求封装
│   ├── transformResponse.ts        # Meta 注入入口
│   ├── getToken.ts                 # Token 元数据（GraphQL）
│   ├── getPool.ts                  # Pool 元数据（GraphQL）
│   ├── getNetworkLogoURL.ts        # 链 Logo URL 映射
│   ├── getRGBColor.ts              # 从图片提取主色
│   └── getFont.ts                  # 字体加载（图片生成用）
├── explore/
│   ├── tokens/[[index]].ts         # /explore/tokens/:chain/:address
│   └── pools/[[index]].ts          # /explore/pools/:chain/:address
├── tokens/[[index]].ts             # /tokens/:chain/:address
└── api/image/
    ├── tokens/[[index]].tsx        # Token 分享图（1200×630）
    └── pools/[[index]].tsx         # Pool 分享图（1200×630）
```

---

## 功能概览

- **Meta 注入**：向 HTML `<head>` 注入 `og:title`、`og:image`、`og:description`、`twitter:card` 等
- **动态图片生成**：使用 `@vercel/og`（Satori）生成 1200×630 的 Token / Pool 预览图
- **缓存**：使用 Cloudflare Cache API，TTL 7 天

---

## 路由与入口

### 1. 主入口 `[[index]].ts`

- **触发**：任意请求
- **逻辑**：根据 `paths.ts` 判断 `pathname` 是否匹配
- **匹配时**：注入默认 meta（Uniswap Interface 通用）
- **不匹配**：直接透传 `next()` 响应

### 2. Token 页面 meta

| 路由                                        | 入口文件                        | 说明                 |
| ------------------------------------------- | ------------------------------- | -------------------- |
| `/explore/tokens/:chainName/:tokenAddress`  | `explore/tokens/[[index]].ts`   | Token 详情页 meta    |
| `/tokens/:chainName/:tokenAddress`          | `tokens/[[index]].ts`           | Token 详情页 meta    |

### 3. Pool 页面 meta

| 路由                                       | 入口文件                       | 说明                |
| ------------------------------------------ | ------------------------------ | ------------------- |
| `/explore/pools/:chainName/:poolAddress`   | `explore/pools/[[index]].ts`   | Pool 详情页 meta    |

### 4. 动态图片 API

| 路由                                  | 入口文件                          | 说明           |
| ------------------------------------- | --------------------------------- | -------------- |
| `/api/image/tokens/:chain/:address`   | `api/image/tokens/[[index]].tsx`  | Token 分享图   |
| `/api/image/pools/:chain/:address`    | `api/image/pools/[[index]].tsx`   | Pool 分享图    |

---

## 核心模块说明

### `transformResponse(request, response, data)`

- **职责**：在 HTML 响应中注入 meta
- **data** 支持：
  - `Data` 对象：直接使用
  - `() => Promise<Data | undefined>`：先请求，再注入（会走缓存）

### `MetaTagInjector`

- **职责**：实现 `HTMLRewriterElementContentHandlers`，在 `<head>` 中追加 meta
- **输出**：`og:*`、`twitter:*`、`description` 等

### `getToken` / `getPool`

- **职责**：调用 Uniswap GraphQL 获取 Token / Pool 元数据
- **返回**：`Data` 结构（title、image、url、tokenData/poolData 等）

### `getRequest(url, getData, validateData)`

- **职责**：带缓存的请求封装
- **流程**：先查 cache → 命中则返回 → 未命中则调用 `getData()` → 写入 cache → 返回

### 后端驱动 Meta（GET /api/meta）

当配置 `BACKEND_META_API_URL` 时，前端 functions 可改为只传 URL，由后端解析 URL、查 pool/token、拼好 `Data` 并返回，前端仅做 `Cache.match(url)` / `Cache.put(data, url)`：

- **接口**：`GET /api/meta?url=...`（后端提供）
- **返回**：与 `cache.ts` 的 `Data` 一致（`title`、`image`、`url`、`poolData?`、`tokenData?`）
- **后端缓存**：Redis key `meta:url:${normalizedUrl}`，TTL 1 周，与前端 Cache API 形态一致
- **前端**：`getDataFromBackend(requestUrl, backendOrigin)` 请求该接口；explore/tokens、explore/pools、api/image 在存在 `BACKEND_META_API_URL` 时优先使用此后端数据源

### `getRGBColor(imageUrl, checkDistance?)`

- **职责**：根据图片 URL 计算主色（PNG/JPEG）
- **用途**：作为 Token 分享图背景色

### `getNetworkLogoURL(network, origin)`

- **职责**：根据链名返回对应 Logo 的完整 URL

---

## 数据流

### Meta 注入流程

```text
请求 → [[index]] / explore/* / tokens/*
  → next() 获取 HTML
  → getToken/getPool（或缓存）拉取 Data
  → transformResponse
  → HTMLRewriter + MetaTagInjector 注入 <head>
  → 返回修改后的 HTML
```

### 图片生成流程

```text
请求 /api/image/tokens|pools/:chain/:address
  → getRequest(getToken|getPool) 拉取 Data（含缓存）
  → getRGBColor 取主色、getFont 加载字体
  → ImageResponse（Satori）渲染 1200×630 图片
  → 返回 PNG Response
```

---

## 环境变量

GraphQL 端点由 `client.ts` 使用，优先级：

1. `context.env`（来自 `.dev.vars` 或 Cloudflare 控制台）
2. `process.env`（Node 环境存在时）
3. 默认：`https://interface.gateway.uniswap.org/v1/graphql`

### 本地开发：`.dev.vars`

在 `apps/web` 下创建 `.dev.vars`（已加入 .gitignore），Wrangler 本地开发时会注入：

```bash
# 复制示例并编辑
cp .dev.vars.example .dev.vars

# .dev.vars 内容示例（连接本地后端）：
GRAPHQL_URL_OVERRIDE=http://localhost:4000/v1/graphql
```

### 可选：后端 Meta API（`BACKEND_META_API_URL`）

若后端提供 `GET /api/meta?url=...`，可在 `.dev.vars` 或 Cloudflare 环境变量中配置：

```bash
BACKEND_META_API_URL=https://your-backend.example.com
```

配置后，Token/Pool meta 与分享图将优先从该接口拉取 `Data`，再写入前端 Cache，实现前后端共享同一 meta 形态与缓存约定（后端 Redis key：`meta:url:${url}`，TTL 1 周）。

### 生产：Cloudflare 控制台

Pages 项目 → Settings → Environment variables，添加 `GRAPHQL_URL_OVERRIDE`、`BACKEND_META_API_URL` 等。

---

## 本地开发与测试

### 启动本地环境

```bash
yarn start:cloud
```

- 启动 wrangler 和 Miniflare 代理
- wrangler 端口：3000
- 应用端口：3001
- 退出后如需释放端口：`kill $(lsof -t -i:3001)`（macOS/Linux）

### 运行测试

```bash
yarn test:cloud
```

- 使用 `functions/jest.config.json`
- 依赖 `NODE_OPTIONS=--experimental-vm-modules`

> TODO(WEB-5914): 本地测试通过，CI 上可能仍有问题，详见相关 issue。

---

## 部署

部署到 Cloudflare Pages 后，上述路由会按配置自动关联对应 function，无需额外配置。

---

## 相关资源

- [Open Graph Protocol](https://ogp.me/)
- [Vercel OG Image Generation](https://vercel.com/docs/concepts/functions/edge-functions/og-image-generation)
- [Cloudflare Workers](https://developers.cloudflare.com/workers/)
- [HTML Rewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/)
- [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/)
