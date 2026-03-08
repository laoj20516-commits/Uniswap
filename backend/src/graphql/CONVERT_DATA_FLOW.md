# convert 查询：数据返回执行链路

`convert(fromAmount: CurrencyAmountInput!, toCurrency: Currency!): Amount` 从请求到返回，依次经过以下文件。

---

## 设计：以 USD 为锚点

- **每个 Currency 只需与 USD 换算即可**；USD = USDC/USDT（稳定币 1:1），作为唯一锚点。
- **换算路径**：任意 from → 先折成 USD（fromUSD）→ 再折成 to。因此可覆盖：
  - 各链**原生货币**（如 ETH、MATIC，通过 bundle.ethPriceUSD / 链默认）
  - **包装货币**（如 WETH，通过 chain + address 取 priceUSD，再经 USD 换算）
  - **常用法币**（schema 中 Currency 枚举：USD、EUR 等；当前实现中法币以 USD 为基准）
- 实现位置：`convertDataApiService.ts` 中 `fromUSD` / `toValue`：法币经 `getFiatUsdPerUnit`（currencyService，含 DEFAULT_FIAT_TO_USD 回退），加密货币经 derivedETH + bundle。

---

## value 由谁提供？

返回的 `Amount.value`（转换后的数值）来源：

| 场景 | 提供方 | 说明 |
|------|--------|------|
| **缓存命中** | `QueryResolver.ts` 从内存缓存取出 | 之前某次计算后缓存的 `Amount.value`，当时的值来自下方「缓存未命中」路径 |
| **缓存未命中** | **`convertDataApiService.ts`** | **`convertUsingDerivedETHAndBundle()`** 根据 derivedETH + bundle 算出 `toValue`，返回 `{ currency, value: toValue }` |

**计算逻辑（convertDataApiService.ts 内）：**

1. `getBundle()`（currencyService）→ `ethPriceUSD`
2. `resolveDerivedETH(from...)`、`resolveDerivedETH(to...)` → 加密货币/链原生/代币用 `getPriceInUsdFromChainAndAddress()` 推 derivedETH；法币为 0
3. **from → USD**：若 from 为 USD 则 `fromUSD = fromAmount.value`；若 `fromDerivedETH === 0` 则用法币汇率 `getFiatUsdPerUnit(fromCurrency)` → `fromUSD = value * fiatUsdPerUnit`；否则 `fromUSD = value * fromDerivedETH * ethPriceUSD`
4. **USD → to**：若 to 为 USD 则 `toValue = fromUSD`；若 `toDerivedETH === 0` 则用法币汇率 `getFiatUsdPerUnit(toCurrency)` → `toValue = fromUSD / fiatUsdPerUnit`；否则 `toValue = fromUSD / (toDerivedETH * ethPriceUSD)`
5. 返回 `{ currency: toCurrency, value: toValue }`

**小结：value 由 `convertUsingDerivedETHAndBundle()` 完成；法币汇率由 `currencyService.getFiatUsdPerUnit()`（缓存/API 或 DEFAULT_FIAT_TO_USD），加密货币由 `getBundle()`、`getPriceInUsdFromChainAndAddress()`。**

---

## 1. 接收请求并执行 GraphQL

| 步骤 | 文件 | 说明 |
|------|------|------|
| 接收 HTTP POST | `server/src/graphql/server.ts` | `getApolloMiddleware()` 返回的中间件：只处理 `POST /v1/graphql`（约 349–369 行） |
| 构建 context | `server/src/graphql/server.ts` | 构建 `graphQLContext`（unifiedDataSource、cacheDataSource、requestId 等）（约 422–448 行） |
| 执行 GraphQL | `server/src/graphql/server.ts` | `server.executeHTTPGraphQLRequest({ httpGraphQLRequest: { body, headers, ... }, context })`（约 465–473 行） |

Apollo Server 根据 `body.query` 和 `resolvers` 解析出要调用的字段（如 `convert`），并调用对应 resolver。

---

## 2. 解析 convert 字段并返回数据（真正“执行返回”的地方）

| 步骤 | 文件 | 说明 |
|------|------|------|
| 路由到 Query | `server/src/graphql/resolvers/index.ts` | `resolvers.Query = QueryResolvers.Query`，包含 `convert`（约 84 行） |
| **执行 convert 并返回数据** | **`server/src/graphql/resolvers/QueryResolver.ts`** | **`convert` 字段的 resolver（约 6193–6382 行）**：读缓存或调 `convertUsingDerivedETHAndBundle`，构造 `Amount { id, currency, value }` 并 return |
| 计算转换结果 | `server/src/graphql/services/convertDataApiService.ts` | `convertUsingDerivedETHAndBundle()`：用 derivedETH + bundle 算转换后的 value（QueryResolver 在 cache miss 时调用） |
| 价格数据 | `server/src/graphql/services/currencyService.ts` | `getBundle()`、`getPriceInUsdFromChainAndAddress()`：为 convert 提供 ETH 价格等（convertDataApiService 内部调用） |

也就是说：**“数据返回”是由 `QueryResolver.ts` 里的 `convert` resolver 执行并 return 的**；convert 的数值由 `convertDataApiService.ts` 和 `currencyService.ts` 提供。

---

## 3. 把结果写回 HTTP 响应

| 步骤 | 文件 | 说明 |
|------|------|------|
| 写状态码与 body | `server/src/graphql/server.ts` | `httpGraphQLResponse.body.kind === 'complete'` 时 `res.send(httpGraphQLResponse.body.string)`（约 506–510 行） |

Apollo 会把 resolver 的返回值序列化成 GraphQL 的 `data.convert`，再交给上面这段代码通过 Express 的 `res` 发回客户端。

---

## 总结：数据是在哪个文件“执行返回”的？

- **执行并决定返回内容**：`server/src/graphql/resolvers/QueryResolver.ts` 中的 **`convert` resolver**（约 6193–6382 行）。这里 return 的 `Amount` 就是最终返回给客户端的 `data.convert`。
- **请求入口与 HTTP 响应**：`server/src/graphql/server.ts`（接收请求、执行 GraphQL、发送响应）。
- **convert 数值计算**：`server/src/graphql/services/convertDataApiService.ts`；价格来源：`server/src/graphql/services/currencyService.ts`。
