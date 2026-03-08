# Functions 架构详解

## 1. 技术栈

| 技术                          | 用途                             |
| ----------------------------- | -------------------------------- |
| Cloudflare Pages Functions    | 请求级 Edge 函数                 |
| HTMLRewriter                  | 流式修改 HTML，注入 meta         |
| Apollo Client                 | GraphQL 请求（Token / Pool）     |
| @vercel/og (Satori)           | 将 HTML/JSX 转为 PNG             |
| Cloudflare Cache API          | 数据缓存                         |
| jpeg-js / png-ts              | 图片解析，用于提取主色           |

---

## 2. Data 接口

```typescript
interface Data {
  title: string       // og:title
  image: string       // og:image URL
  url: string         // og:url
  name?: string       // 名称
  ogImage?: string    // 原始 logo（Token 详情用）
  tokenData?: {       // Token 专用
    symbol: string
  }
  poolData?: {        // Pool 专用
    token0Symbol?: string
    token1Symbol?: string
    feeTier: string
    protocolVersion: ProtocolVersion
    token0Image?: string
    token1Image?: string
  }
}
```

---

## 3. 模块依赖关系

```text
[[index]].ts
  └── transformResponse
        ├── getRequest (当 data 为函数)
        │     ├── utils/cache
        │     └── getToken / getPool
        └── MetaTagInjector

explore/tokens/[[index]].ts
  └── transformResponse(request, response, () => getToken(...))

explore/pools/[[index]].ts
  └── transformResponse(request, response, () => getPool(...))

api/image/tokens/[[index]].tsx
  ├── getRequest(getToken)
  ├── ensurePngImageUrl
  ├── getRGBColor
  ├── getFont
  ├── getNetworkLogoURL
  └── ImageResponse (@vercel/og)

api/image/pools/[[index]].tsx
  ├── getRequest(getPool)
  ├── ensurePngImageUrl
  ├── getFont
  ├── getNetworkLogoURL
  └── ImageResponse (@vercel/og)
```

---

## 4. 路由匹配逻辑

主入口 `[[index]].ts` 中的 `doesMatchPath`：

- 从 `paths.ts` 读取应用路由列表
- 将动态段 `:param` 替换为 `[^/]+`，通配符 `*` 替换为 `.*`
- 若当前 `pathname` 匹配任一正则，则进行 meta 注入

示例：

- `/explore/tokens/ethereum/0x123...` → 匹配 `/explore/tokens/:chainName/:tokenAddress`
- `/`、`/swap`、`/pool` 等 → 匹配 paths 中对应项

---

## 5. 缓存策略

| 模块                | 缓存 key       | TTL              |
| ------------------- | -------------- | ---------------- |
| Cache (cache.ts)    | 请求 URL       | 7 天 (604800s)   |
| getRequest          | `request.url`  | 同 Cache         |

`getRequest` 流程：

1. `Cache.match(url)` 查缓存
2. 命中且 `validateData` 通过 → 直接返回
3. 未命中 → 调用 `getData()` → `Cache.put()` → 返回

---

## 6. Token 原生地址转换

`getToken.ts` 中 `convertTokenAddress`：

- 当 `tokenAddress === NATIVE_CHAIN_ID`（原生代币）时：
  - Celo: `0x471EcE3750Da237f93B8E339c536989b8978a438`
  - Polygon: `0x0000000000000000000000000000000000001010`
  - 其他链: `undefined`

用于在 GraphQL 中正确查询各链原生代币。

---

## 7. 图片生成限制

- **WebP**：Satori 暂不支持 WebP，通过 `ensurePngImageUrl` 将 WebP URL 转为 wsrv.nl 代理的 PNG URL
- **尺寸**：固定 1200×630，符合 Open Graph 推荐
- **字体**：从 `/fonts/Inter-normal.var.ttf` 加载

---

## 8. 错误处理

- `transformResponse`：异常时返回原始 `response`，不中断请求
- `getRequest`：异常时返回 `undefined`
- 图片 API：异常时返回 `Response`，status 500
