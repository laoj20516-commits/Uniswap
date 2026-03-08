# useUSDCPrice 与后端 Quote 返回结构对照

本文档说明前端 **useUSDCPrice** 所依赖的报价链路与后端 **POST /v1/quote**（CLASSIC 路由）返回的数据结构是否一致。

---

## 1. 前端 useUSDCPrice 数据流

**位置**：`packages/uniswap/src/features/transactions/hooks/useUSDCPrice.ts`

- **用途**：按「某币种 → 稳定币」的 EXACT_OUTPUT 报价算出该币种的 USDC 价格。
- **调用链**：
  1. `useUSDCPrice(currency)` → `useTrade({ amountSpecified: quoteAmount, otherCurrency: currency, tradeType: EXACT_OUTPUT, isUSDQuote: true })`
  2. `useTrade` → `useTradingApiQuoteQuery` → `fetchQuote(params)` → **POST `/v1/quote`**
  3. 响应类型：`DiscriminatedQuoteResponse`；对 USDC 价格只用 **CLASSIC** 报价（`isClassic(trade)`）。
  4. `transformTradingApiResponseToTrade` 在 `data.routing === Routing.CLASSIC` 时用 `computeRoutes(..., data)` 得到 `routes`，再构造 `ClassicTrade`。
  5. **useUSDCPrice 使用**：`trade.routes[0].midPrice` 的 `numerator` / `denominator`，构造 `Price(currency, stablecoin, denominator, numerator)`。

因此前端依赖的响应结构为：

- `QuoteResponse`: `{ requestId, quote, routing, permitData }`
- `routing === 'CLASSIC'`
- `quote`: **ClassicQuote**，且至少包含：
  - `quote.route`: `Array<Array<V2PoolInRoute | V3PoolInRoute | V4PoolInRoute>>`
  - 每条 route 中：**第一跳** 要有 `tokenIn`、`amountIn`，**最后一跳** 要有 `tokenOut`、`amountOut`
  - 每个 pool 的 `tokenIn` / `tokenOut`: `TokenInRoute`（`address`, `chainId`, `symbol`, `decimals` 等）

---

## 2. 前端 computeRoutes 对 quote 的假设

**位置**：`packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` → `computeRoutes`

- 仅当 `quoteResponse?.routing === Routing.CLASSIC` 且 `quote.route` 非空时继续。
- 从 `quote.route[0][0].tokenIn` 与 `quote.route[0][last].tokenOut` 取 token 信息（chainId、address、decimals、symbol）。
- **inputAmount / outputAmount**：`route[0].amountIn`、`route[route.length - 1].amountOut`（用于构造 Route 与 midPrice）。
- 要求：`route[0].amountIn` 与 `route[route.length - 1].amountOut` 存在且可解析，否则抛错。

即后端 CLASSIC 的 `quote.route` 必须满足：每条子 route 的第一跳有 `amountIn`，最后一跳有 `amountOut`，且首尾 pool 带完整 `tokenIn`/`tokenOut`。

---

## 3. 后端 Quote 端点与 CLASSIC 构造

| 层级 | 位置 | 说明 |
|------|------|------|
| 入口 | `backend/src/routes/tradingApi/index.ts` → **POST `/v1/quote`** | 解析 body → `generateQuote(quoteServiceRequest)`，得到 `quoteServiceResponse`；`routing === 'CLASSIC'` 时 `quoteForResponse = quote`（ClassicQuoteData），并做 `convertNativeAddressesInRoute`。 |
| 报价 | `backend/src/services/quoteService.ts` → `generateQuote` | 同链时走 `buildRouteAndQuote`，得到 `ClassicQuoteData`（含 `route`、`quote`、`blockNumber` 等）。 |
| 路由构建 | `backend/src/services/quoteService.routeUtils.ts` | `buildRouteAndQuote` 使用 `buildV3PoolInRoute` / `buildV2PoolInRoute` 填充每条 hop。 |
| 单跳结构 | `backend/src/services/quoteService.types.ts` → `V3PoolInRoute` / `V2PoolInRoute` | 每个 pool 含 `type`、`tokenIn`、`tokenOut`（`address`, `chainId`, `symbol`, `decimals`）、`amountIn`、`amountOut`（可选但会填）。 |

后端 **V3PoolInRoute / V2PoolInRoute** 与前端生成的 **V3PoolInRoute / V2PoolInRoute** 对齐：`tokenIn`/`tokenOut` 含 `address`、`chainId`、`symbol`、`decimals`；`buildV3PoolInRoute` / `buildV2PoolInRoute` 传入并设置 **amountIn、amountOut**，满足 `computeRoutes` 对首跳 amountIn、末跳 amountOut 的要求。

---

## 4. 字段级对照（CLASSIC 与 useUSDCPrice）

| 前端期望 | 后端来源 | 一致 |
|----------|----------|------|
| `data.routing === 'CLASSIC'` | `convertRoutingType(quoteServiceResponse.routing)` → `QuoteResponse.routing` | ✅ |
| `data.quote` 为 ClassicQuote | `quoteForResponse = quote`（ClassicQuoteData），且 `backend` 类型引用前端 `ClassicQuote` | ✅ |
| `data.quote.route` 为 route 数组 | `ClassicQuoteData.route` 来自 `buildRouteAndQuote`，结构为 `Array<(V3PoolInRoute \| V2PoolInRoute)[]>` | ✅ |
| 每跳 `tokenIn`/`tokenOut`（address, chainId, symbol, decimals） | `buildV3PoolInRoute` / `buildV2PoolInRoute` 中显式设置 tokenIn/tokenOut 对象 | ✅ |
| `route[0].amountIn`、`route[last].amountOut` | 同上，参数 `amountIn`/`amountOut` 传入并写入 pool 对象 | ✅ |
| `trade.routes[0].midPrice`（numerator/denominator） | 由 RouterSDK 从 route 的 inputAmount/outputAmount 推导；input/output 来自 `amountIn`/`amountOut` | ✅ |

---

## 5. 结论

- **useUSDCPrice** 依赖的仅为 **CLASSIC** 报价路径，且只用到 `trade.routes[0].midPrice`，其上游是 `computeRoutes` 解析的 `quote.route` 与首尾 `amountIn`/`amountOut`。
- 后端 **POST /v1/quote** 在 CLASSIC 分支返回的 `QuoteResponse.quote`（ClassicQuote）由 `quoteService` + `quoteService.routeUtils` 构建，route 中每跳均含 `tokenIn`、`tokenOut` 及 `amountIn`/`amountOut`，与前端 **computeRoutes** 及 **ClassicTrade.routes[0].midPrice** 的假设一致。
- 后端类型与校验：`backend/src/types/tradingApi.ts` 直接引用前端生成的 `ClassicQuote`；响应在开发/校验环境下经 `validateAndLogResponse(response, 'QuoteResponse', 'aggregator_quote')` 校验。

**无需调整**：当前后端 CLASSIC Quote 的返回结构与 useUSDCPrice 所依赖的 Trading API Quote 结构一致。
