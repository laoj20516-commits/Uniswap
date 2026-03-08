# 从前端到 server/src/index.ts 的 Quote 请求流程

本文档顺理 **Unified Routing API Quote** 从前端发起到 `server/src/index.ts` 处理完毕的整条链路。

---

## 一、前端入口

- **路由状态 / 报价触发**：`apps/web/src/state/routing/slice.ts`、`useRoutingAPITrade.ts`
- **请求格式**：Unified Routing API 格式（必须包含 `configs` 字段）
- **请求目标**：`POST /api/quote`（相对当前域名，如 `http://localhost:4000/api/quote` 或通过 env 配置的 API 基址）

请求体示例：

```json
{
  "tokenIn": "0x0000... 或 0xeeee... 或 NATIVE 或 ETH 或合约地址",
  "tokenOut": "...",
  "tokenInChainId": 1,
  "tokenOutChainId": 1,
  "amount": "1000000000000000000",
  "type": "EXACT_INPUT",
  "intent": "Quote",
  "configs": [ ... ]
}
```

---

## 二、后端入口：server/src/index.ts

### 1. 应用与中间件（main 内）

| 步骤 | 说明 |
|------|------|
| Express 创建 | `const app = express()` |
| 请求日志 | `app.use(requestLogger)` |
| 安全与日志 | helmet、morgan(dev) |
| Body 解析 | `app.use(express.json())` → `req.body` 为对象 |
| CORS | 允许 web/mobile 等配置的 origin |
| Trading API | `app.use('/api/trading', tradingApiRouter)` → 处理 `/api/trading/v1/*` |
| **Unified Quote** | **`app.post('/api/quote', ...)`** → 本文档主流程 |
| 其他路由 | ConnectRPC、GraphQL、图片代理、Cloudflare 代理等 |

### 2. POST /api/quote 处理顺序

请求进入 `app.post('/api/quote', async (req, res) => { ... })` 后，按以下顺序执行。

---

#### 步骤 1：Body 与格式校验

| 项 | 行为 | 失败时 |
|----|------|--------|
| Body 类型 | 若 `req.body` 是字符串，则 `JSON.parse` 为对象 | 解析失败 → 400 "Invalid JSON in request body" |
| Body 存在 | `requestBody` 必须非空 | 空 → 400 "Request body is required" |
| Unified 格式 | 必须存在 `configs` 字段 | 无 configs → 400 "Unified Routing API request must include configs field" |
| configs 类型 | `configs` 必须为非空数组 | 否则 → 400 "configs must be a non-empty array" |
| 必需字段 | 必须存在 `tokenIn`, `tokenOut`, `amount`, `type` | 缺任一 → 400 "Missing required fields: tokenIn, tokenOut, amount, type" |

---

#### 步骤 2：ChainId 规范化与链支持校验

| 项 | 行为 | 失败时 |
|----|------|--------|
| 规范化 | `tokenInChainId` / `tokenOutChainId` 用 `normalizeChainIdFromRequest()` 解析：空、null、undefined 或非数字 → 1，否则 Number(value) | - |
| 链信息 | `getBackendChainInfoFromChainId(tokenInChainId)` 等得到 `tokenInChainInfo` / `tokenOutChainInfo` | - |
| 支持性 | 要求 `tokenInChainInfo?.chain` 和 `tokenOutChainInfo?.chain` 存在 | 不支持的 chainId → 400 "Unsupported chain ID: ..." |

此处保证后续使用的链是后端支持的链。

---

#### 步骤 3：tokenIn / tokenOut 解析与规范化

| 项 | 行为 |
|----|------|
| 原始值 | `rawTokenIn` / `rawTokenOut` = 请求体中的 `tokenIn` / `tokenOut` 转字符串、trim、小写 |
| 解析为 Currency | `currencyIn = currencyFromChainAndAddress(tokenInChain, rawTokenIn)`，同理 `currencyOut` |
| 是否原生 | `isTokenInNative`：若为 0x0000 / DEFAULT_NATIVE_ADDRESS、NATIVE、或原生符号（如 ETH）等，则为 true；`isTokenOutNative` 同理 |
| 统一原生表示 | 若判定为原生，则 `tokenIn` / `tokenOut` 设为 `NATIVE_ADDRESS_FOR_TRADING_API`（0x0000...），否则保留请求体原值 |

“哪种原生”由 **tokenInChainId / tokenOutChainId** 决定，不是由地址字面量单独决定。

---

#### 步骤 4：地址解析失败时提前 400

| 条件 | 行为 |
|------|------|
| `rawTokenIn` 有值 且 未识别为原生 且 `currencyIn === null` | 400 "tokenIn could not be resolved for chain ..." |
| `rawTokenOut` 有值 且 未识别为原生 且 `currencyOut === null` | 400 "tokenOut could not be resolved for chain ..." |

与「不支持的 chain 直接 400」一致，避免无效请求进入报价逻辑。

---

#### 步骤 5：调用报价

```ts
uraResponse = await generateQuote({
  tokenIn,
  tokenInChainId,
  tokenOut,
  tokenOutChainId,
  amount: requestBody.amount,
  type: requestBody.type,
  intent: requestBody.intent || 'Quote',
  configs: requestBody.configs,
})
```

此处传入的 `tokenIn` / `tokenOut` 已是规范化后的值（原生统一为 0x0000...）。

---

#### 步骤 6：响应后处理

| 项 | 行为 |
|----|------|
| 空路由告警 | 若为 CLASSIC 且 quote 为 '0' 且 route 为空，打日志；仍返回 200，由前端按 NOT_FOUND 处理 |
| Route 中原生地址替换 | 若为 CLASSIC 且 route 非空，用 `convertNativeAddressesInRoute(route, tokenInChainId)` 将 route 中的原生占位（0x0000/0xeeee 等）替换为该链 WETH，以便前端 `parseTokenApi` 能解析 |
| 返回 | `res.status(200).json(uraResponse)` |

---

#### 步骤 7：异常

- 上述任意 400 条件命中即 `return res.status(400).json({ errorCode: 'RequestValidationError', detail, ... })`
- 未捕获异常 → 500 "InternalServerError"

---

## 三、数据流小结

```
前端 (slice / useRoutingAPITrade)
  → POST /api/quote
  → express.json() 解析 body
  → 校验 body、configs、必填字段
  → 校验 tokenInChainId / tokenOutChainId 支持
  → rawTokenIn/Out 从 requestBody 取出
  → currencyFromChainAndAddress(chain, raw) 解析
  → 判定原生 → 原生则 tokenIn/Out = NATIVE_ADDRESS_FOR_TRADING_API
  → 解析不到且非原生 → 400
  → generateQuote(tokenIn, tokenOut, ...)
  → 可选：convertNativeAddressesInRoute(route)
  → 200.json(uraResponse)
```

---

## 四、与 Trading API 的区别

| 项目 | POST /api/quote (index.ts) | Trading API (/api/trading/v1/*) |
|------|----------------------------|----------------------------------|
| 注册位置 | `server/src/index.ts` 内直接 `app.post('/api/quote', ...)` | `server/src/routes/tradingApi/index.ts` 挂到 `app.use('/api/trading', tradingApiRouter)` |
| 用途 | 前端 Swap 报价（Unified Routing API，含 configs） | Trading API 的 quote、swappable_tokens 等独立端点 |
| 原生表示 | 入口处统一为 NATIVE_ADDRESS_FOR_TRADING_API（0x0000）后传入 generateQuote | 各路由自行解析 tokenIn/tokenOut，同样会规范化到 0x0000 或合约地址 |

两者在「链 + 地址」解析与原生识别上共用同一套逻辑（如 `currencyResolver`、`validation`、`chainAddresses`），区别在于挂载路径与请求形态。
