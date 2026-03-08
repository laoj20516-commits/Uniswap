# Market Price 获取流程详解

本文档详细说明前端如何获取 `marketPrice`（市场价格）的完整流程。

---

## 📊 数据流概览

```
LimitPriceInputPanel 组件
    ↓
useLimitContext() → derivedLimitInfo
    ↓
useDerivedLimitInfo() → useMarketPriceAndFee()
    ↓
useRoutingAPITrade() × 2 (tradeA 和 tradeB)
    ↓
useGetQuoteQuery() → RTK Query
    ↓
routingApi.queryFn() → 构建请求
    ↓
POST ${UNISWAP_GATEWAY_DNS_URL}/quote
    ↓
后端路由 API / 网关
    ↓
返回 URAQuoteResponse
    ↓
transformQuoteToTrade() → 转换为 Trade 对象
    ↓
从 Trade.routes[0].midPrice 提取价格
    ↓
计算 marketPrice (Price 对象)
```

---

## 🔍 详细流程

### 1. 组件层调用

**文件**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`

```typescript
const {
  derivedLimitInfo: {
    marketPrice: tradeMarketPrice,  // ← 这里获取 marketPrice
    isMarketPriceLoading,
    marketPriceError,
  },
} = useLimitContext()
```

### 2. Hook 层：useDerivedLimitInfo

**文件**: `apps/web/src/state/limit/hooks.ts` (Line 134)

```typescript
const { marketPrice, fee: swapFee, isLoading: isMarketPriceLoading, error: marketPriceError } =
  useMarketPriceAndFee(inputCurrency, outputCurrency)
```

### 3. Hook 层：useMarketPriceAndFee

**文件**: `apps/web/src/state/limit/hooks.ts` (Line 252-443)

**核心逻辑**:

- 调用 `useRoutingAPITrade` **两次**：
  1. **tradeA**: `EXACT_OUTPUT` - 查询 `inputCurrency → ETH` 的价格
  2. **tradeB**: `EXACT_INPUT` - 查询 `ETH → outputCurrency` 的价格

```typescript
const {
  trade: tradeA,
  state: stateA,
} = useRoutingAPITrade(
  skip,
  TradeType.EXACT_OUTPUT,
  baseCurrencyAmount,  // 1 ETH (10^18 wei)
  inputCurrency,
  RouterPreference.API,
)

const {
  trade: tradeB,
  state: stateB,
} = useRoutingAPITrade(
  skip,
  TradeType.EXACT_INPUT,
  baseCurrencyAmount,  // 1 ETH (10^18 wei)
  outputCurrency,
  RouterPreference.API,
)
```

**价格计算**:

1. **如果输入货币是 ETH/WETH**:

   ```typescript
   const referencePrice = tradeB.routes[0]?.midPrice
   return new Price(inputCurrency, outputCurrency, ...)
   ```

2. **如果输出货币是 ETH/WETH**:

   ```typescript
   const referencePrice = tradeA.routes[0]?.midPrice
   return new Price(inputCurrency, outputCurrency, ...)
   ```

3. **如果都不是 ETH/WETH**:

   ```typescript
   const priceA = tradeA.routes[0]?.midPrice  // A → ETH
   const priceB = tradeB.routes[0]?.midPrice    // ETH → B
   return priceA.multiply(priceB)               // A → B
   ```

### 4. Hook 层：useRoutingAPITrade

**文件**: `apps/web/src/state/routing/useRoutingAPITrade.ts`

**功能**:

- 使用 RTK Query 的 `useGetQuoteQuery` 获取交易报价
- 返回交易对象和状态

```typescript
const { isError, data: tradeResult, error, currentData } = useGetQuoteQueryState(queryArgs)
useGetQuoteQuery(skipFetch || !isWindowVisible ? skipToken : queryArgs, {
  pollingInterval: routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE 
    ? ms(`1m`) 
    : AVERAGE_L1_BLOCK_TIME_MS,
  refetchOnMountOrArgChange: 2 * 60,
})
```

### 5. API 层：routingApi

**文件**: `apps/web/src/state/routing/slice.ts` (Line 156-315)

**API 端点定义**:

```typescript
export const routingApi = createApi({
  reducerPath: 'routingApi',
  baseQuery: fetchBaseQuery(),
  endpoints: (build) => ({
    getQuote: build.query<TradeResult, GetQuoteArgs>({
      queryFn(args, _api, _extraOptions, fetch) {
        // 自定义 queryFn，使用 fetch 直接调用 API
      }
    })
  })
})
```

**请求构建** (Line 179-194):

```typescript
const requestBody = {
  tokenInChainId,
  tokenIn,              // 代币地址
  tokenOutChainId,
  tokenOut,            // 代币地址
  amount,              // 数量
  sendPortionEnabled,
  type: 'EXACT_INPUT' | 'EXACT_OUTPUT',
  intent: QuoteIntent.Pricing | QuoteIntent.Quote,
  configs: getRoutingAPIConfig(args),  // 路由配置
  useUniswapX: args.routerPreference === RouterPreference.X,
  swapper: args.account,
}
```

**API 调用** (Line 198-206):

```typescript
const response = await fetch({
  method: 'POST',
  url: `${UNISWAP_GATEWAY_DNS_URL}/quote`,  // ← 实际 API 端点
  body: JSON.stringify(requestBody),
  headers: {
    'Content-Type': 'application/json',
    'x-request-source': 'uniswap-web',
  },
})
```

### 6. API URL 配置

**环境变量**: `REACT_APP_UNISWAP_GATEWAY_DNS`

**文件**: `apps/web/src/state/routing/slice.ts` (Line 28-31)

```typescript
const UNISWAP_GATEWAY_DNS_URL = process.env.REACT_APP_UNISWAP_GATEWAY_DNS
if (UNISWAP_GATEWAY_DNS_URL === undefined) {
  throw new Error(`UNISWAP_GATEWAY_DNS_URL must be defined environment variables`)
}
```

**可能的配置**:

- **生产环境**: `https://gateway.uniswap.org` 或类似的网关 URL
- **开发环境**: 可能通过 `setupProxy.js` 代理到本地后端

### 7. 开发环境代理

**文件**: `apps/web/src/setupProxy.js`

**注意**: `setupProxy.js` 中**没有** `/quote` 路径的代理配置。

这意味着：

- 如果 `REACT_APP_UNISWAP_GATEWAY_DNS` 指向生产网关，请求直接发送到生产环境
- 如果需要代理到本地后端，需要添加代理配置或修改环境变量

### 8. 响应处理

**文件**: `apps/web/src/state/routing/slice.ts` (Line 276-282)

```typescript
const uraQuoteResponse = response.data as URAQuoteResponse
const tradeResult = await transformQuoteToTrade(
  args,
  uraQuoteResponse,
  QuoteMethod.ROUTING_API,
)
```

**响应格式**: `URAQuoteResponse`

```typescript
{
  routing: string,
  quote: {
    blockNumber: string,
    amount: string,
    quote: string,
    route: Route,  // 包含路由信息
  },
  allQuotes: [...]
}
```

### 9. 价格提取

**文件**: `apps/web/src/state/routing/utils.ts` (transformQuoteToTrade)

从 `URAQuoteResponse` 转换为 `ClassicTrade`，其中包含：

- `routes[0].midPrice` - 中间价格（Price 对象）

**文件**: `apps/web/src/state/limit/hooks.ts` (Line 298, 314, 335-336)

```typescript
const referencePrice = tradeB.routes[0]?.midPrice  // 从路由中提取价格
const priceA = tradeA.routes[0]?.midPrice
const priceB = tradeB.routes[0]?.midPrice
```

---

## 🌐 API 端点

### 实际调用的端点

**URL**: `${UNISWAP_GATEWAY_DNS_URL}/quote`

**方法**: `POST`

**请求体示例**:

```json
{
  "tokenInChainId": 1,
  "tokenIn": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",  // WETH
  "tokenOutChainId": 1,
  "tokenOut": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",  // USDC
  "amount": "1000000000000000000",  // 1 ETH (18 decimals)
  "type": "EXACT_INPUT",
  "intent": "pricing",
  "configs": [
    {
      "protocols": ["V2", "V3", "MIXED"],
      "routingType": "CLASSIC",
      "enableUniversalRouter": true,
      "enableFeeOnTransferFeeFetching": true
    }
  ],
  "useUniswapX": false,
  "swapper": "0x..."
}
```

**响应示例**:

```json
{
  "routing": "CLASSIC",
  "quote": {
    "blockNumber": "12345678",
    "amount": "1000000000000000000",
    "quote": "3500000000",  // 3500 USDC (6 decimals)
    "route": [
      {
        "type": "v3-pool",
        "address": "0x...",
        "tokenIn": "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
        "tokenOut": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
        "fee": "500",
        "liquidity": "...",
        "sqrtPriceX96": "...",
        "tick": 12345
      }
    ]
  },
  "allQuotes": [...]
}
```

---

## 🔄 完整调用链

### 调用链 1: tradeA (EXACT_OUTPUT)

```
useMarketPriceAndFee()
  ↓
useRoutingAPITrade(EXACT_OUTPUT, inputCurrency)
  ↓
useGetQuoteQuery({
  tokenIn: ETH,
  tokenOut: inputCurrency,
  amount: 1 ETH,
  type: EXACT_OUTPUT
})
  ↓
POST ${UNISWAP_GATEWAY_DNS_URL}/quote
  ↓
返回: ETH → inputCurrency 的价格
  ↓
tradeA.routes[0].midPrice
```

### 调用链 2: tradeB (EXACT_INPUT)

```
useMarketPriceAndFee()
  ↓
useRoutingAPITrade(EXACT_INPUT, outputCurrency)
  ↓
useGetQuoteQuery({
  tokenIn: ETH,
  tokenOut: outputCurrency,
  amount: 1 ETH,
  type: EXACT_INPUT
})
  ↓
POST ${UNISWAP_GATEWAY_DNS_URL}/quote
  ↓
返回: ETH → outputCurrency 的价格
  ↓
tradeB.routes[0].midPrice
```

### 最终计算

```
如果 inputCurrency 是 ETH/WETH:
  marketPrice = tradeB.routes[0].midPrice

如果 outputCurrency 是 ETH/WETH:
  marketPrice = tradeA.routes[0].midPrice

如果都不是:
  marketPrice = tradeA.routes[0].midPrice × tradeB.routes[0].midPrice
```

---

## 📍 关键代码位置

### 1. Hook 层

- **`apps/web/src/state/limit/hooks.ts`**
  - `useMarketPriceAndFee()` (Line 252) - 获取市场价格
  - `useDerivedLimitInfo()` (Line 118) - 派生信息，包含 marketPrice

### 2. 路由 API 层

- **`apps/web/src/state/routing/useRoutingAPITrade.ts`**
  - `useRoutingAPITrade()` - 调用路由 API

- **`apps/web/src/state/routing/slice.ts`**
  - `routingApi` - RTK Query API 定义
  - `getQuote` endpoint - 实际 API 调用

### 3. 组件层

- **`apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`**
  - 使用 `derivedLimitInfo.marketPrice`

---

## 🔧 环境配置

### 环境变量

**`.env` 文件**:

```bash
REACT_APP_UNISWAP_GATEWAY_DNS=https://gateway.uniswap.org
```

或开发环境：

```bash
REACT_APP_UNISWAP_GATEWAY_DNS=http://localhost:3000
```

### 代理配置（开发环境）

如果需要代理到本地后端，可以在 `setupProxy.js` 中添加：

```javascript
app.use(
  '/quote',
  createProxyMiddleware({
    target: 'http://localhost:4000',
    changeOrigin: true,
    pathRewrite: { '^/quote': '/api/trading/v1/quote' },
  })
)
```

---

## 📊 数据流图

```
┌─────────────────────────────────────────────────────────┐
│  LimitPriceInputPanel Component                         │
│  - 使用 useLimitContext()                               │
│  - 获取 derivedLimitInfo.marketPrice                    │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  useDerivedLimitInfo()                                  │
│  - 调用 useMarketPriceAndFee()                          │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  useMarketPriceAndFee()                                 │
│  - 调用 useRoutingAPITrade() × 2                        │
│    ├─ tradeA: EXACT_OUTPUT (ETH → inputCurrency)       │
│    └─ tradeB: EXACT_INPUT (ETH → outputCurrency)        │
│  - 从 trade.routes[0].midPrice 提取价格                │
│  - 计算最终 marketPrice                                 │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  useRoutingAPITrade()                                   │
│  - 使用 useGetQuoteQuery() (RTK Query)                 │
│  - 返回 trade 对象和 state                              │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  routingApi.getQuote (RTK Query)                        │
│  - queryFn 构建请求体                                   │
│  - 调用 fetch() 发送 POST 请求                          │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  POST ${UNISWAP_GATEWAY_DNS_URL}/quote                 │
│  - 环境变量: REACT_APP_UNISWAP_GATEWAY_DNS              │
│  - 生产: https://gateway.uniswap.org/quote             │
│  - 开发: 可能通过代理或直接调用                          │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  后端路由 API / 网关                                     │
│  - 处理交易路由查询                                      │
│  - 返回 URAQuoteResponse                                │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  transformQuoteToTrade()                                │
│  - 转换响应为 ClassicTrade 对象                          │
│  - 提取 routes[0].midPrice                              │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│  marketPrice (Price 对象)                               │
│  - 用于显示和计算限价                                    │
└─────────────────────────────────────────────────────────┘
```

---

## 🎯 总结

### marketPrice 的来源

1. **API 端点**: `${UNISWAP_GATEWAY_DNS_URL}/quote`
   - 环境变量: `REACT_APP_UNISWAP_GATEWAY_DNS`
   - 生产环境: Uniswap 路由 API 网关
   - 开发环境: 可能通过代理或直接调用

2. **调用方式**: 
   - 使用 RTK Query (`useGetQuoteQuery`)
   - 自定义 `queryFn` 使用 `fetch()` 发送 POST 请求

3. **数据提取**:
   - 从 `URAQuoteResponse` 转换为 `ClassicTrade`
   - 从 `trade.routes[0].midPrice` 提取价格
   - 如果货币对不涉及 ETH，需要组合两个价格

4. **使用位置**:
   - `LimitPriceInputPanel` 组件
   - 用于计算限价调整百分比
   - 用于显示市场价格

### 关键文件

- ✅ **Hook**: `apps/web/src/state/limit/hooks.ts`
- ✅ **API**: `apps/web/src/state/routing/slice.ts`
- ✅ **组件**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`
