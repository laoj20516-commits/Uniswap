# 文件速查

## 入口与路由

- **`[[index]].ts`** — 所有匹配 `paths` 的路由 → 注入默认 Uniswap meta
- **`explore/tokens/[[index]].ts`** — `/explore/tokens/:chain/:address` → Token 详情 meta
- **`explore/pools/[[index]].ts`** — `/explore/pools/:chain/:address` → Pool 详情 meta
- **`tokens/[[index]].ts`** — `/tokens/:chain/:address` → Token 详情 meta
- **`api/image/tokens/[[index]].tsx`** — `/api/image/tokens/:chain/:address` → Token 分享图 PNG
- **`api/image/pools/[[index]].tsx`** — `/api/image/pools/:chain/:address` → Pool 分享图 PNG

## 核心逻辑

- **`client.ts`** — Apollo GraphQL 客户端，查询 Token / Pool
- **`utils/transformResponse.ts`** — 将 Data 注入 HTML 的主入口
- **`utils/getRequest.ts`** — 带缓存的请求封装
- **`utils/cache.ts`** — Cache API 封装，Data 结构定义
- **`components/metaTagInjector.ts`** — HTMLRewriter 处理器，注入 meta

## 数据获取

- **`utils/getToken.ts`** — GraphQL TokenWebQuery → Data
- **`utils/getPool.ts`** — GraphQL V3Pool / V2Pair → Data

## 辅助工具

- **`utils/ensurePngImageUrl.ts`** — WebP URL 转 PNG 代理 URL（Satori 兼容）
- **`utils/getNetworkLogoURL.ts`** — 链名 → Logo URL
- **`utils/getRGBColor.ts`** — 图片 URL → 主色 { red, green, blue }
- **`utils/getFont.ts`** — 加载 Inter 字体 ArrayBuffer
- **`constants.ts`** — getWatermarkUrl 等常量
