# 服务端 Meta 注入

本模块在**服务端**（Express）注入 Open Graph 等 meta 标签，对应 `apps/web/functions` 的 Cloudflare Pages Functions 逻辑。

## 为什么需要服务端注入？

搜索引擎和社交平台爬虫通常只解析**初始 HTML**，不执行 JavaScript。若 meta 由客户端动态插入，爬虫无法识别，导致：

- 链接分享时无法展示正确的标题、描述和缩略图
- SEO 效果差

因此，对关键页面（Token、Pool 详情、 Positions 等）在服务端返回 HTML 前注入 meta。

## 目录结构

```text
functions/
├── index.ts              # 路由聚合
├── defaultMeta.ts        # 兜底：paths 默认 meta
├── explore/
│   ├── tokens.ts         # /explore/tokens/:chain/:address (TokenWeb)
│   └── pools.ts          # /explore/pools/:chain/:address (V3Pool + V2Pair)
├── tokens.ts             # /tokens/:chain/:address（同 explore/tokens）
├── positions/
│   ├── v2.ts             # /positions/v2/:chain/:pairAddress
│   ├── v3.ts             # /positions/v3/:chain/:tokenId
│   └── v4.ts             # /positions/v4/:chain/:tokenId
├── api/
│   └── image/
│       ├── tokens.ts     # /api/image/tokens/:network/:address 分享图
│       └── pools.ts      # /api/image/pools/:network/:address 分享图
├── utils/
│   ├── keys.ts           # 路径常量、缓存 key、URL 构建
│   └── helpers.ts        # buildMetaTags、injectMetaIntoHtml、fetchIndexHtml
└── types.ts              # 类型定义
```

## 核心逻辑

- **buildMetaTags**（`utils/helpers.ts`）：根据 data 生成 `og:title`、`og:image`、`og:description`、`twitter:card` 等 meta 标签
- **injectMetaIntoHtml**：将 meta 标签插入 HTML 的 `</head>` 前
- **fetchIndexHtml**：拉取 `index.html`（META_PAGE_BASE_URL 或本地 build）

## 与 Cloudflare Functions 的关系

- **Cloudflare**（`apps/web/functions`）：部署到 CF Pages 时，由 Edge Functions 注入 meta
- **Express**（本模块）：本地开发或自托管时，由 Node 服务注入 meta

二者路由与行为保持一致，确保同一 URL 在不同部署方式下均能获得正确的 meta。
