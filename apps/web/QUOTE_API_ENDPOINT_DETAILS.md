# /quote API 端点详细说明

本文档详细说明 `${UNISWAP_GATEWAY_DNS_URL}/quote` 请求路径的完整配置和流程。

---

## 📍 请求路径配置

### 前端代码位置

**文件**: `apps/web/src/state/routing/slice.ts` (Line 200)

```typescript
url: `${UNISWAP_GATEWAY_DNS_URL}/quote`,
```

### 环境变量配置

**文件**: `env.defaults` (Line 207)

```bash
REACT_APP_UNISWAP_GATEWAY_DNS=/api
```

### 实际请求 URL

根据环境变量配置，实际请求的 URL 是：

```
POST /api/quote
```

---

## 🔄 完整请求流程

### 1. 前端发起请求

**代码位置**: `apps/web/src/state/routing/slice.ts` (Line 198-206)

```typescript
const response = await fetch({
  method: 'POST',
  url: `${UNISWAP_GATEWAY_DNS_URL}/quote`,  // = /api/quote
  body: JSON.stringify(requestBody),
  headers: {
    'Content-Type': 'application/json',
    'x-request-source': 'uniswap-web',
  },
})
```

**请求 URL**: `POST /api/quote`

### 2. 开发环境代理

**文件**: `apps/web/src/setupProxy.js` (Line 326-348)

**代理配置**:

```javascript
app.use(
  '/api',
  createProxyMiddleware({
    target: 'http://localhost:4000',
    changeOrigin: true,
    pathRewrite: function (path, req) {
      // path 是剩余部分，例如 /quote
      // 需要在前面加上 /api，变成 /api/quote
      const newPath = '/api' + path
      return newPath
    },
  })
)
```

**代理行为**:

- 前端请求: `POST /api/quote`
- 匹配 `/api` 代理规则
- `pathRewrite`: `/quote` → `/api/quote`
- 转发到: `POST http://localhost:4000/api/quote`

### 3. 后端处理

**文件**: `server/src/index.ts` (Line 115-235)

**端点定义**:

```typescript
app.post('/api/quote', async (req: Request, res: Response) => {
  logger.debug('POST /api/quote received (Unified Routing API)', {
    body: req.body,
    headers: req.headers,
  })
  
  // 处理请求...
})
```

**后端路径**: `POST /api/quote`

---

## 📊 请求路径映射

### 开发环境

```
前端代码
  ↓
POST /api/quote
  ↓ (setupProxy.js)
代理转发
  ↓
POST http://localhost:4000/api/quote
  ↓ (后端 Express)
server/src/index.ts
  ↓
app.post('/api/quote', ...)
```

### 生产环境

```
前端代码
  ↓
POST ${UNISWAP_GATEWAY_DNS_URL}/quote
  ↓
POST https://gateway.uniswap.org/quote
  ↓ (直接调用)
Uniswap 路由 API 网关
```

---

## 🔍 代码位置总结

### 前端

1. **环境变量**: `env.defaults` (Line 207)

   ```bash
   REACT_APP_UNISWAP_GATEWAY_DNS=/api
   ```

2. **URL 构建**: `apps/web/src/state/routing/slice.ts` (Line 28-31, 200)

   ```typescript
   const UNISWAP_GATEWAY_DNS_URL = process.env.REACT_APP_UNISWAP_GATEWAY_DNS
   url: `${UNISWAP_GATEWAY_DNS_URL}/quote`  // = /api/quote
   ```

3. **代理配置**: `apps/web/src/setupProxy.js` (Line 326-348)

   ```javascript
   app.use('/api', createProxyMiddleware({...}))
   ```

### 后端

1. **端点定义**: `server/src/index.ts` (Line 115)

   ```typescript
   app.post('/api/quote', async (req: Request, res: Response) => {...})
   ```

2. **请求处理**: `server/src/index.ts` (Line 115-235)
   - 接收 Unified Routing API 请求
   - 调用 `generateQuote()` 生成报价
   - 返回 `URAQuoteResponse`

---

## 📝 请求示例

### 请求

```http
POST /api/quote HTTP/1.1
Host: localhost:3000
Content-Type: application/json
x-request-source: uniswap-web

{
  "tokenInChainId": 1,
  "tokenIn": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  "tokenOutChainId": 1,
  "tokenOut": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  "amount": "1000000000000000000",
  "type": "EXACT_INPUT",
  "intent": "pricing",
  "configs": [...],
  "useUniswapX": false,
  "swapper": "0x..."
}
```

### 代理转发

```http
POST http://localhost:4000/api/quote HTTP/1.1
Host: localhost:4000
Content-Type: application/json
x-request-source: uniswap-web

{...相同请求体...}
```

---

## 🎯 关键配置

### 环境变量

| 环境变量 | 值 | 说明 |
|---------|-----|------|
| `REACT_APP_UNISWAP_GATEWAY_DNS` | `/api` | 开发环境：相对路径，通过代理转发 |

### 代理配置

| 前端路径 | 代理目标 | 后端路径 |
|---------|---------|---------|
| `/api/quote` | `http://localhost:4000` | `/api/quote` |

### 后端端点

| 路径 | 方法 | 处理函数 |
|------|------|---------|
| `/api/quote` | POST | `app.post('/api/quote', ...)` |

---

## ✅ 总结

**请求路径**: `${UNISWAP_GATEWAY_DNS_URL}/quote`

**实际 URL**:

- **开发环境**: `/api/quote` → 通过 `setupProxy.js` 代理到 `http://localhost:4000/api/quote`
- **生产环境**: `https://gateway.uniswap.org/quote` (或配置的网关 URL)

**后端端点**: `POST /api/quote` (在 `server/src/index.ts` 中定义)

**数据流**:

```
前端代码 → POST /api/quote → setupProxy.js → POST http://localhost:4000/api/quote → 后端处理
```
