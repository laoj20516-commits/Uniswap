# Trading API 数据流梳理

基于 `backend/src/routes/tradingApi/index.ts` 的完整请求→响应数据流说明。  
路由挂载：`backend/src/index.ts` 中 `app.use('/api/trading', tradingApiRouter)`，故实际路径为 `/api/trading/v1/*`。

---

## API 约定：tokenIn/tokenOut 与 token0/token1

| 场景 | 命名 | 说明 |
|------|------|------|
| **Quote / 交易**（请求、响应、路由） | **tokenIn / tokenOut**（或 input.token / output.token） | 表示交易方向：用户卖出的代币（in）、买到的代币（out）。请求体、报价响应中的 input/output、路由中每一跳的 tokenIn/tokenOut 均只暴露此语义。 |
| **GetPair / 池子信息** | **token0 / token1** | 与合约/子图一致：池子实体按地址排序的固定顺序（token0 小于 token1）。GetPair 响应、LP 相关请求/响应中的「哪一侧」沿用 token0/token1。 |
| **内部实现** | 池结构用 token0/token1，方向逻辑用 tokenIn/tokenOut | 池子、子图、本地 pool 结构继续使用 token0/token1；报价、路由、手续费等与方向相关的逻辑只用 tokenIn/tokenOut，需要时再与 pool.token0/token1 做映射（例如从池中取某代币的 priceUSD）。 |

---

## 0. 前端→后端 Quote 请求核对（确保请求能到达后端）

| 环节 | 说明 |
|------|------|
| **前端入口** | `useTrade`（`packages/uniswap/src/features/transactions/swap/hooks/useTrade.ts`）构建 `quoteRequestArgs`，经 `useTradingApiQuoteQuery` 调用 `fetchQuote(params)`（`TradingApiClient.ts`）。 |
| **请求 URL** | `__request` 使用 `url = OpenAPI.BASE + '/quote'`。开发环境在 `initOpenAPI.ts` 中若 `config.tradingApiUrlOverride` 为 `/api/trading`，则 `OpenAPI.BASE = '/api/trading/v1'`，最终请求 **POST `/api/trading/v1/quote`**（相对路径）。 |
| **请求体字段** | 与后端 `QuoteRequestSchema` 一致：`type`、`amount`（字符串）、`tokenIn`、`tokenOut`、`tokenInChainId`、`tokenOutChainId`（数字）、`swapper`、`routingPreference`（跨链时为 `BEST_PRICE`）、`protocols`（可选）、`urgency`、`slippageTolerance`/`autoSlippage` 等。 |
| **开发代理** | `apps/web/src/setupProxy.js` 将 `/api/trading` 代理到 `http://localhost:4000`，且 `pathRewrite` 保留完整路径 `/api/trading/v1/quote`，确保请求到达后端。 |
| **环境变量** | `env.defaults` 中 `REACT_APP_TRADING_API_URL_OVERRIDE=/api/trading`，保证开发时走相对路径并经由代理到后端。 |
| **后端接收** | `router.post('/v1/quote', ...)` 使用 `parseRequestBody(req.body, 'QuoteRequest')` 得到 `requestBody`。BRIDGE 与前端完全一致：仅当请求体字段 `routingPreference === 'BEST_PRICE'`（或未传）且 `tokenInChainId !== tokenOutChainId` 时设 `routingType = 'BRIDGE'`，使用与前端相同的字段名与取值，再调用 `generateQuote` → 桥接报价（含 Across 等）。 |

---

## 1. 入口与中间件

| 阶段 | 说明 |
|------|------|
| **挂载路径** | `/api/trading` → 所有路由前缀为 `/api/trading/v1/...` 或 `/api/trading/csrf-token` |
| **Body 解包中间件** | `router.use(...)`：若 `req.body` 为 `{ body: string \| object }`（代理/中间件包装），则解包为 `req.body`；若为 string 则 `JSON.parse`，失败返回 400 |
| **请求体验证** | 各 POST 使用 `parseRequestBody(req.body, 'XxxRequest')`，失败统一返回 400 + `RequestValidationError` |
| **响应体验证** | `NODE_ENV=development` 或 `VALIDATE_RESPONSES=true` 时，对响应做 `validateAndLogResponse(response, 'XxxResponse', 'operationId')` |

---

## 2. 路由与数据流总览

### 2.1 报价与订单（Quote / Order）

| 方法 | 路径 | 操作 | 请求体/Query | 服务/依赖 | 响应 |
|------|------|------|----------------|-----------|------|
| POST | `/v1/quote` | 聚合报价 | `QuoteRequest` | `generateQuote(quoteServiceRequest)`（`quoteService.js`）；链校验 `SUPPORTED_CHAINS_FOR_LOCAL_DATA`；滑点 `validateSlippageTolerance`；地址 `AddressValidator.normalizeToken/normalizeNative`；WRAP/UNWRAP/BRIDGE/CLASSIC/DUTCH_V2/DUTCH_V3/PRIORITY 路由类型 | `QuoteResponse`（含 `requestId`, `quote`, `routing`, `permitData`） |
| POST | `/v1/order` | 提交 UniswapX 订单 | `OrderRequest` | `createOrderService(requestBody)`（`orderService.js`） | 201 + `OrderResponse` |
| GET | `/v1/orders` | 查询订单 | query: `orderType`, `orderId`, `orderIds`, `orderStatus`, `swapper`, `filler`, `limit`, `cursor`, `sortKey`, `sort` | `getOrdersService({...})`（`orderService.js`） | `GetOrdersResponse` |

### 2.2 交易构建（Swap / Send）

| 方法 | 路径 | 操作 | 请求体/Query | 服务/依赖 | 响应 |
|------|------|------|----------------|-----------|------|
| POST | `/v1/swap` | 创建 Swap 交易 calldata | `CreateSwapRequest` | `validateDeadline`；`createSwapService(requestBody)`（`swapService.js`） | `CreateSwapResponse` |
| GET | `/v1/swaps` | 查询 Swap/桥接状态（轮询） | query: `txHashes`（数组或逗号分隔）, `chainId`（必填） | `MAX_TX_HASHES_PER_REQUEST`（`swapsConfig.js`）；`AddressValidator.validateChainFromChainId`；`getSwapHistoryService(txHashesArray, validatedChainId)`（`swapHistoryService.js`） | `GetSwapsResponse`（`requestId`, `swaps[]`：`swapType`, `status`, `txHash`, `swapId`） |
| POST | `/v1/send` | 创建 Send 交易 calldata | `CreateSendRequest` | 校验 token/sender/recipient/amount；`AddressValidator.isValid`；`createSendService(requestBody)`（`sendService.js`） | `CreateSendResponse` |

### 2.3 可兑换代币（Swappable Tokens）

**查询参数名与前端严格一致，仅 `tokenIn`、`tokenInChainId`，不得使用本地或自定义名称。**

| 方法 | 路径 | 操作 | 请求体/Query | 服务/依赖 | 响应 |
|------|------|------|----------------|-----------|------|
| GET | `/v1/swappable_tokens` | 按 tokenIn + tokenInChainId 返回可兑换/可桥接代币 | query: `tokenIn`（必填）, `tokenInChainId`（必填）；与前端 SwappableTokensParams 一致，无其他 query | `parseSwappableTokensParams(req.query)` 仅读 `source.tokenIn`、`source.tokenInChainId`；`getSwappableTokensService({ tokenIn, tokenInChainId })`；响应与前端 GetSwappableTokensResponse 一致（requestId, tokens[]） | `GetSwappableTokensResponse`（`requestId`, `tokens[]`） |
| POST | `/v1/swappable_tokens` | 同上 | body: `tokenIn`（必填）, `tokenInChainId`（必填）；同上 | `parseSwappableTokensParams(req.body)` 仅读 `source.tokenIn`、`source.tokenInChainId`；其余同 GET | 同上 |

### 2.4 授权（Approval）

| 方法 | 路径 | 操作 | 请求体/Query | 服务/依赖 | 响应 |
|------|------|------|----------------|-----------|------|
| POST | `/v1/check_approval` | 检查/获取 ERC20 授权 | `ApprovalRequest` | `checkApprovalService(requestBody)`（`approvalService.js`） | `ApprovalResponse` |

### 2.5 LP（流动性）

| 方法 | 路径 | 操作 | 服务 | 响应 |
|------|------|------|------|------|
| POST | `/v1/lp/approve` | LP 授权检查 | `checkApprovalLPService` | `CheckApprovalLPResponse` |
| POST | `/v1/lp/create` | 创建 LP 头寸 | `createLPPositionService` | `CreateLPPositionResponse` |
| POST | `/v1/lp/increase` | 增加 LP 头寸 | `increaseLPPositionService` | `IncreaseLPPositionResponse` |
| POST | `/v1/lp/decrease` | 减少 LP 头寸 | `decreaseLPPositionService` | `DecreaseLPPositionResponse` |
| POST | `/v1/lp/claim` | 领取 LP 费用 | `claimLPFeesService` | `ClaimLPFeesResponse` |
| POST | `/v1/lp/migrate` | 迁移 LP 头寸 | `migrateLPPositionService` | `MigrateLPPositionResponse` |
| POST | `/v1/lp/claim_rewards` | 领取 LP 奖励 | `claimLPRewardsService` | `ClaimLPRewardsResponse` |

### 2.6 钱包（Wallet）

| 方法 | 路径 | 操作 | 服务 | 响应 |
|------|------|------|------|------|
| POST | `/v1/wallet/encode_7702` | EIP-7702 编码 | `encode7702Service` | `Encode7702ResponseBody` |
| POST | `/v1/wallet/check_delegation` | 检查委托 | `walletCheckDelegationService` | `WalletCheckDelegationResponseBody` |

### 2.7 其他报价与 Swap 变体

| 方法 | 路径 | 操作 | 说明 |
|------|------|------|------|
| POST | `/v1/limit_order_quote` | 限价单报价 | `generateQuote` + `generateLimitOrderQuote`（`quoteService.orderUtils.js`） |
| POST | `/v1/swap_5792` | EIP-5792 Swap | `createSwapService` 等（5792 路径） |
| POST | `/v1/swap_7702` | EIP-7702 Swap | 对应 7702 编码/交易构建 |

### 2.8 链信息与安全

| 方法 | 路径 | 操作 | 服务/依赖 | 响应 |
|------|------|------|-----------|------|
| GET | `/csrf-token` | 获取 CSRF Token | `randomBytes(32).toString('hex')`；Set-Cookie + x-csrf-token header + body `{ token }` | `{ token }` |
| POST | `/v1/screen` | TRM 地址筛查 | `screenAddress`（`trmService.js`），请求体 `ScreenRequest` | TRM 筛查结果 |
| GET | `/v1/chains` | 全部支持链 | `getAllSupportedChainsInfo()`（`chainInfoService.js`） | `{ chains: UniverseChainInfo[] }` |
| GET | `/v1/chains/:chainId` | 单链信息 | `getChainInfoFromChainId(chainId)` | 单条 `UniverseChainInfo` 或 404 |

---

## 3. 完整数据流（端到端，确保功能闭环）

### 3.0 Quote → 路由 → 响应 → Swap 全链路

| 阶段 | 前端 | 后端 | 状态 |
|------|------|------|------|
| **1. 请求报价（终态）** | `useTrade` → `quoteRequestArgs`（同链显式 `routingPreference: BEST_PRICE` + `protocols`）→ `fetchQuote` → POST `/api/trading/v1/quote` | `parseRequestBody(QuoteRequest)` → WRAP/UNWRAP/BRIDGE/CLASSIC/DUTCH_* → `generateUnifiedRoutingQuote` | ✅ 已实现 |
| **1b. 预览报价（快）** | `useIndicativeTrade` → 同 token 字段 + `routingPreference: FASTEST`（**不传 protocols**）→ POST `/v1/quote`；映射为 `IndicativeTrade` 预览 | 官方：`FASTEST` **不考虑 UniswapX**，同链 → CLASSIC（AMM）；已下线 `/v1/indicative_quote` | ✅ 已实现 |
| **2. 同链 CLASSIC** | 同上，`tokenInChainId === tokenOutChainId`，`routingParams` 含 `protocols` + `BEST_PRICE` | `routingType = 'CLASSIC'`，`buildRouteAndQuote` → 池子路由 → `Quote`（含 `route`） | ✅ 已实现 |
| **3. 跨链 BRIDGE** | 同上，`tokenInChainId !== tokenOutChainId`，`useQuoteRoutingParams` 返回 `routingPreference: 'BEST_PRICE'` | `routingType = 'BRIDGE'`（仅当 `routingPreference === 'BEST_PRICE'` 或未传 + 跨链）；`getBridgeQuoteWithFallback`（Across → 占位回退）→ `BridgeQuoteData` → `QuoteResponse.routing = BRIDGE`, `quote = BridgeQuote` | ✅ 已实现 |
| **4. 前端解析报价** | `transformTradingApiResponseToTrade`：`data.routing === BRIDGE` → `BridgeTrade`；CLASSIC → `ClassicTrade`；DUTCH_* / PRIORITY → UniswapX 系列 | — | ✅ 已实现 |
| **5. 创建 Swap（同链 CLASSIC）** | 调用 POST `/api/trading/v1/swap`，body 含 `quote`（ClassicQuote） | `createSwapService` → `buildTransactionFromClassicQuote`（Permit2/Universal Router 等） | ✅ 已实现 |
| **5b. UniswapX DUTCH_V2 成交（本地 Anvil）** | 签 Permit2 witness → `submitOrder` → POST `/v1/order`；轮询 `/api/orders` 至 FILLED | `settleLocalDutchV2AfterTradingApiOrder` → cosign（`UNISWAPX_LOCAL_COSIGNER`）→ `scheduleLocalUniswapXV2Fill`（`UNISWAPX_LOCAL_FILL_*`，依赖 Anvil cheat；公网 Sepolia 不填） | ✅ 已实现 |
| **6. 创建 Swap（跨链 Bridge）** | 同上，body 含 `quote`（BridgeQuote） | `createSwapService` → `buildTransactionFromBridgeQuote` → `getBridgeTransactionRequest` 调用 Across `/swap/approval` 获取 swapTx，构建可执行交易；无则回退占位 | ✅ 已实现闭环 |

**BRIDGE 判定与前端完全一致**：后端仅当请求体字段 `tokenInChainId !== tokenOutChainId` 且 `routingPreference === 'BEST_PRICE'`（或未传）时设 `routingType = 'BRIDGE'`，与前端 `useQuoteRoutingParams` 跨链时发送的字段名、取值一致。

**Bridge 报价来源**：`bridgeService.getBridgeQuoteWithFallback` → 优先本地数据 → 再试 Across（`fetchQuoteFromAcross`，GET Across API `/swap/approval`）→ 全部失败则占位 1:1+decimals；Across 使用 `ACROSS_ETHEREUM_SPOKE_POOL` 与配置的 apiUrl/integratorId。

---

## 4. 关键数据流细节

### 4.1 Quote 路由类型与链校验（与前端请求字段完全一致）

- **链校验**：`AddressValidator.validateChainFromChainId(chainId, 'tokenInChainId')`；若不在 `SUPPORTED_CHAINS_FOR_LOCAL_DATA`（如 Solana）则直接 400。
- **地址规范化**：`AddressValidator.normalizeToken` / `normalizeNative`，支持原生占位符、原生符号（ETH/MATIC/BNB/AVAX/MON）、稳定币符号。
- **路由类型**（与前端请求体字段名、取值一致）：
  - WRAP / UNWRAP：原生↔包装原生 → `routingType` WRAP/UNWRAP。
  - **BRIDGE**：仅当 `requestBody.tokenInChainId !== requestBody.tokenOutChainId` **且** `requestBody.routingPreference === 'BEST_PRICE'`（或未传）时设 `routingType = 'BRIDGE'`（与前端跨链时发送的 `routingPreference: 'BEST_PRICE'` 完全一致）。
  - `requestBody.routingPreference === 'FASTEST'` → **CLASSIC only**（官方：不考虑 UniswapX；用于快速预览）。
  - `BEST_PRICE`（或未传）+ `protocols` 含 `UNISWAPX_V2`/`UNISWAPX_V3` → DUTCH_V2/V3；失败同 SLA 回退 CLASSIC。
  - `'UNISWAPX'` → DUTCH_V3；AMM-only protocols → CLASSIC。
- **报价服务**：`generateQuote(quoteServiceRequest)` 返回 URA 风格结果，再按 `routing` 映射为 Trading API 的 `Quote` / `DutchQuoteV3` / `PriorityQuote` / `BridgeQuote`；CLASSIC 时对 `route` 做 `convertNativeAddressesInRouteUtil`。

### 4.2 Swappable Tokens 数据流与参数约定

- **参数名与前端一致**：前端 `SwappableTokensParams`（useTradingApiSwappableTokensQuery.ts / TradingApiClient.fetchSwappableTokens）仅使用 `tokenIn`、`tokenInChainId`。后端 `parseSwappableTokensParams(source)` 仅从 source 读取 `tokenIn`、`tokenInChainId`，不得使用 `token_in`、`chainId` 等本地或自定义名称。
- **数据流**：前端 GET query 或 POST body `{ tokenIn, tokenInChainId }` → 后端 `parseSwappableTokensParams(req.query)` 或 `parseSwappableTokensParams(req.body)` → `handleSwappableTokensRequest` → `parseAndValidateChainId(chainIdParam, 'tokenInChainId')` → 原生判断（含 `tokenIn === NATIVE_ADDRESS_FOR_TRADING_API`，与 bridging/hooks/chains.ts 一致）→ `getSwappableTokensService({ tokenIn, tokenInChainId })` → 原生且 chainId=1 时按 `configuredSubgraphChainIds` 返回每条配置链的原生代币 → `GetSwappableTokensResponse`。
- **「用主网原生 ETH 查询可桥接链」返回数据**：请求 `tokenIn=0x0000...`、`tokenInChainId=1`（前端 ChainId._1）时，响应为 `GetSwappableTokensResponse`，其中 `tokens` 前段 = 每条配置链一条原生代币：`{ address: '0x0000...', chainId, symbol, name, decimals, project }`，`chainId` 即可桥接链 ID（与 `configuredSubgraphChainIds` 顺序一致）；前端从 `response.tokens` 取 `chainId` 得到 `useBridgingSupportedChainIds()`。
- **前端对齐**：React Query key 为 `[TradingApi, path, { tokenIn, tokenInChainId }]`，后端缓存键与之一致：
  - 原生 tokenIn：`CacheKeys.swappableTokensByRequest({ tokenIn: 0x0000..., tokenInChainId })`（按请求维度）。
  - 非原生 tokenIn：`CacheKeys.swappableTokensByRequest({ tokenIn, tokenInChainId })`。
- **请求参数**：仅 `tokenIn`、`tokenInChainId` 必填；无 `limit`/`maxLimit`/`cache`/`cacheTTL` 等 query，返回条数与缓存由服务内常量（`SWAPPABLE_TOKENS_RESPONSE_LIMIT`、`SWAPPABLE_TOKENS_CACHE_ENABLED`）与 `CacheTTL` 决定。

### 4.3 GET /v1/swaps（桥接/报价轮询）

- **入参**：`txHashes` 必填（数组或逗号分隔），`chainId` 必填；`txHashes` 数量不超过 `MAX_TX_HASHES_PER_REQUEST`（`swapsConfig.ts`）。
- **链校验**：`AddressValidator.validateChainFromChainId(parsedChainId, 'chainId')`，再通过 `CHAIN_TO_CHAIN_ID` 得到 `validatedChainId` 传入服务。
- **服务**：`getSwapHistoryService(txHashesArray, validatedChainId)` 返回 `GetSwapsResponse`（与前端类型一致）。

### 4.4 错误与状态码

- **400**：请求体验证失败（`RequestValidationError`）、链不支持、参数格式错误等。
- **404**：仅用于如 `GET /v1/chains/:chainId` 链不存在。
- **500**：服务内部错误（`InternalServerError`）；部分端点会根据 `error.message` 映射更具体的错误码。

### 4.5 代币信息（decimals/symbol/name）统一数据流

所有需要「代币 decimals/symbol/name」的路径统一按以下优先级，避免 RPC 超时刷屏：

| 优先级 | 数据源 | 说明 |
|--------|--------|------|
| 0 | **tokenInfoFromRpc.json** | `services/tokenInfoFromRpcLoader.js`（`getTokenInfoFromRpcFile`）；键格式 `{chainId}_{address小写}`；**不依赖 chain 校验**，任意 chainId 均可命中；缺失用脚本 `generateTokenInfoFromRpc.ts` 补齐。 |
| 1 | Quote 专用缓存 | `quoteService.blockchain.getTokenInfo` 内 `quote:tokenInfo:{chainId}:{address}`。 |
| 2 | chainified list / GraphQL 缓存 / chainAddresses | `getTokenInfo` 内 quoteDataService、CacheKeys.token、tokenBatchService、ERC20_ADDRESSES。 |
| 3 | **RPC** | `onChainAnalysis.getTokenInfoOnChain` 或 `swappableTokensService.getTokenInfoOnChain`；**原生/0x0 地址不调 RPC**，直接返回 null。 |

- **入口**：`quoteService.blockchain.getTokenInfo`（多数调用方）、`swappableTokensService.getTokenInfoOnChain`（QueryResolver 池子 token 补全）、`onChainAnalysis.getTokenInfoOnChain`（ProtectionInfo、Trading API tokenIn/tokenOut 校验、getTokenInfo 的 RPC 回退）。
- **两处 getTokenInfoOnChain** 均在调用 RPC 前先查 `getTokenInfoFromRpcFile`，再查 `getTokenInfo`（若支持 chainId），最后才 RPC；`getTokenInfo` 在 chain 校验前先查文件，避免未支持 chainId 直接抛错。
- **若文件/list 均未命中仍大量 RPC 超时**：数据源（tokenlist + ERC20 + **localTokens + localPools**）未覆盖到的 token 会走 RPC；可设 **`USE_TOKEN_INFO_FROM_FILE_ONLY=true`**，文件未命中时**不再打 RPC**（直接返回 null，前端显示地址缩写），避免超时刷屏；同时用 `yarn report:token-info-missing` / `yarn fill:token-info-missing`（数据源已含 localTokens/localPools）补齐文件。

---

## 5. 依赖与配置摘要

| 类型 | 来源 | 用途 |
|------|------|------|
| 类型定义 | `backend/src/types/tradingApi.ts`（对齐前端 `packages/uniswap/.../__generated__/models/`） | 请求/响应类型 |
| 链/地址 | `constants/chainAddresses.js`（`SUPPORTED_CHAINS_FOR_LOCAL_DATA`, `getNativeAddress`, `getWrappedNativeAddressByChainId`, `getChainAddressInfo` 等） | 链校验、原生/包装地址 |
| 校验 | `graphql/utils/validation.js`（`AddressValidator`）；`utils/validateTradingApiResponse.js`（响应校验）；`utils/parseQueryParams.ts`（`parseAndValidateChainId`） | 地址、chainId、响应形状 |
| 报价 | `services/quoteService.js`（`generateQuote`）；`quoteService.addresses.js`（`getChainAddresses`）；`quoteService.orderUtils.js`（`generateLimitOrderQuote`） | 报价与订单报价 |
| 配置 | `routes/tradingApi/config/swappableTokensConfig.ts`（`loadSwappableTokensConfig`）；`routes/tradingApi/config/swapsConfig.ts`（`MAX_TX_HASHES_PER_REQUEST`） | swappable_tokens、swaps 限制 |
| 缓存键 | `graphql/utils/CacheKeyBuilder.ts`（`CacheKeys.swappableTokensNative`, `CacheKeys.swappableTokensByRequest`）；`graphql/utils/CacheTTL.js`（按 key 前缀 TTL） | swappable_tokens 缓存 |

---

## 6. 文件索引（按职责）

| 职责 | 文件 |
|------|------|
| 路由入口 | `backend/src/routes/tradingApi/index.ts` |
| 服务层 | `services/approvalService.js`, `swapService.js`, `swapHistoryService.ts`, `swappableTokensService.ts`, `orderService.js`, `sendService.js`, `lpService.js`, `walletEncode7702Service.js`, `walletCheckDelegationService.js`, `trmService.js` |
| 配置 | `config/swappableTokensConfig.ts`, `config/swapsConfig.ts`, `config/approvalConfig.ts` 等 |
| 报价/链 | `backend/src/services/quoteService.js`, `quoteService.addresses.js`, `quoteService.orderUtils.js`；`backend/src/services/chainInfoService.js` |
| 类型与校验 | `backend/src/types/tradingApi.ts`；`backend/src/graphql/utils/validation.js`；`backend/src/utils/validateTradingApiResponse.js`；`backend/src/routes/tradingApi/utils/parseQueryParams.ts` |
| 缓存 | `backend/src/graphql/utils/CacheKeyBuilder.ts`, `graphQLcache.js`, `CacheTTL.js` |

以上为基于 `index.ts` 的 Trading API 完整数据流梳理，便于后续改接口或排查请求链路。

---

## 7. 前端与后端 GET 查询参数对齐

以下 GET 接口的 query 与前端调用保持一致（前端类型/调用见 `packages/uniswap/src/data/apiClients/tradingApi/`）：

| 路径 | 前端入参（类型/来源） | 后端要求与处理 |
|------|------------------------|----------------|
| **GET /v1/swappable_tokens** | `SwappableTokensParams`：`tokenIn: Address`、`tokenInChainId: ChainId`（`useTradingApiSwappableTokensQuery.ts`；`TradingApiClient.fetchSwappableTokens` 传 query 仅此二者） | `tokenIn`、`tokenInChainId` 均必填，无后端默认；无其他 query（limit/cache 由服务内常量与 CacheTTL 决定） |
| **GET /v1/swaps** | `{ txHashes: TransactionHash[]; chainId: ChainId }`（`TradingApiClient.fetchSwaps`） | `txHashes` 必填（支持数组 `txHashes=0x1&txHashes=0x2` 或逗号分隔 `txHashes=0x1,0x2`）；`chainId` 必填；数量上限 `MAX_TX_HASHES_PER_REQUEST` |
| **GET /v1/orders** | `{ orderIds: string[] }` → 实际发送 `query.orderIds = orderIds.join(',')`（`TradingApiClient.fetchOrders`） | `orderIds` 可选；支持逗号字符串或数组，后端统一为逗号字符串再传 `getOrdersService`；其余可选：`orderId`、`orderStatus`、`swapper`、`filler`、`limit`、`cursor`、`sortKey`、`sort`、`orderType` |

POST 类接口的 body 类型与前端一致：`parseRequestBody(req.body, 'XxxRequest')` 与 `backend/src/types/tradingApi.ts`（及前端 `__generated__/models`）中的请求类型对应。

---

## 8. 最后检查清单（Bridge 闭环）

| 检查项 | 位置 | 结论 |
|--------|------|------|
| 前端跨链发送 `routingPreference: 'BEST_PRICE'` | `packages/uniswap/.../tradingApi.ts` `useQuoteRoutingParams` | ✅ `tokenInChainId !== tokenOutChainId` 时返回 `{ routingPreference: RoutingPreference.BEST_PRICE }` |
| 后端 BRIDGE 判定使用同一字段与取值 | `backend/src/routes/tradingApi/index.ts` | ✅ `requestBody.routingPreference === 'BEST_PRICE' \|\| undefined` 且 `tokenInChainId !== tokenOutChainId` → `routingType = 'BRIDGE'` |
| Quote 请求体与 schema 一致 | `QuoteRequestSchema`（validateTradingApiResponse.ts） | ✅ 含 type, amount, tokenIn, tokenOut, tokenInChainId, tokenOutChainId, routingPreference, protocols 等 |
| 开发请求到达后端 | setupProxy.js + initOpenAPI + env | ✅ `/api/trading` → localhost:4000；`REACT_APP_TRADING_API_URL_OVERRIDE=/api/trading` |
| Bridge 报价来源与 swapTx 解析 | `bridgeService.ts` | ✅ `fetchQuoteFromAcross` 解析 `data.swapTx` → `BridgeQuoteResponse.transaction`；`getBridgeQuoteWithFallback` 含 Across 与占位回退 |
| POST /v1/swap 使用 Across 交易 | `swapService.ts` `buildTransactionFromBridgeQuote` | ✅ `getBridgeTransactionRequest(quote 参数)` → 用 swapTx 构建 TransactionRequest；无则占位 |
| BridgeQuote 含 output.recipient | `quoteService.types.ts` + `quoteService.orderUtils.ts` | ✅ `BridgeQuoteData.output.recipient`；`generateBridgeQuote` 设 `recipient: swapper` |
| 无 Lint 错误 | bridgeService / swapService / index | ✅ 已通过 |
