# Trading API 与前端 api.json / __generated__ / types.ts 对照

本文档对照 `packages/uniswap/src/data/tradingApi/api.json`、`__generated__` 与 `types.ts`，确认后端 __完整实现** 前端 Trading API 定义。

## 数据源

- __OpenAPI 定义**：`packages/uniswap/src/data/tradingApi/api.json`
- __前端生成类型与客户端**：`packages/uniswap/src/data/tradingApi/__generated__/`（含 models、services）
- **前端额外类型__：`packages/uniswap/src/data/tradingApi/types.ts`（Gas 策略等内部类型）
- __后端类型同步**：`yarn sync:trading-api-types` 从 `__generated__/models` 生成 `backend/src/types/tradingApi.ts`

## api.json 路径与后端实现状态

| api.json path | method | operationId | 后端路由 | 状态 |
| `/check_approval` | POST | check_approval | POST /v1/check_approval | ✅ 已实现 |
| `/quote` | POST | aggregator_quote | POST /v1/quote | ✅ 已实现 |
| `/order` | POST | post_order | POST /v1/order | ✅ 已实现 |
| `/orders` | GET | get_order | GET /v1/orders | ✅ 已实现 |
| `/swap` | POST | create_swap_transaction | POST /v1/swap | ✅ 已实现 |
| `/swaps` | GET | get_swaps | GET /v1/swaps | ✅ 已实现 |
| `/indicative_quote` | POST | indicative_quote | POST /v1/indicative_quote | ✅ 已实现（已弃用） |
| `/send` | POST | create_send | POST /v1/send | ✅ 已实现 |
| `/swappable_tokens` | GET | get_swappable_tokens | GET /v1/swappable_tokens | ✅ 已实现 |
| `/swappable_tokens` | POST | get_swappable_tokens | POST /v1/swappable_tokens | ✅ 已实现 |
| `/limit_order_quote` | POST | get_limit_order_quote | POST /v1/limit_order_quote | ✅ 已实现 |
| `/lp/approve` | POST | check_approval_lp | POST /v1/lp/approve | ✅ 已实现 |
| `/lp/create` | POST | create_lp_position | POST /v1/lp/create | ✅ 已实现 |
| `/lp/increase` | POST | increase_lp_position | POST /v1/lp/increase | ✅ 已实现 |
| `/lp/decrease` | POST | decrease_lp_position | POST /v1/lp/decrease | ✅ 已实现 |
| `/lp/claim` | POST | claim_lp_fees | POST /v1/lp/claim | ✅ 已实现 |
| `/lp/migrate` | POST | migrate_lp_position | POST /v1/lp/migrate | ✅ 已实现 |
| `/lp/claim_rewards` | POST | claim_lp_rewards | POST /v1/lp/claim_rewards | ✅ 已实现 |
| `/wallet/encode_7702` | POST | wallet_encode_7702 | POST /v1/wallet/encode_7702 | ✅ 已实现 |
| `/wallet/check_delegation` | POST | wallet_check_delegation | POST /v1/wallet/check_delegation | ✅ 已实现 |
| `/swap_5792` | POST | create_swap_5792_transaction | POST /v1/swap_5792 | ✅ 已实现 |
| `/swap_7702` | POST | create_swap_7702_transaction | POST /v1/swap_7702 | ✅ 已实现 |

## 参数与 Header 对齐

- __GET /v1/orders__：支持 query 参数 `orderType`、`orderId`、`orderIds`、`orderStatus`、`swapper`、`filler`、`limit`、`cursor`、`sortKey`、`sort`，与 api.json parameters 一致。
- __GET /v1/swaps__：支持 query 参数 `txHashes`、`chainId`，与 api.json `transactionHashesParam`、`chainIdParam` 一致。
- __GET /v1/swappable_tokens__：支持 query 参数 `tokenIn`、`tokenInChainId`（或 POST body 同名字段），与 api.json 一致。
- __x-universal-router-version__：api.json 中 `/quote`、`/swap`、`/swap_5792`、`/swap_7702` 的可选 header。后端已读取并解析为 `'1.2' | '2.0'`，默认 `'2.0'`；该版本已传入 `generateQuote(..., { universalRouterVersion })`，用于 Universal Router 编码及 `getUniversalRouterAddress(chainId, version)` 返回对应合约地址；报价响应中 `quote.universalRouter` 含 `routerAddress`（当 enableUniversalRouter 且编码成功时）。创建 swap 时，若 `quote.universalRouter` 存在且 `routerAddress` 非空，`swapService.buildTransactionFromClassicQuote` 会优先用 Universal Router 建交易（`to=routerAddress`，`data=execute(commands,inputs,deadline)`，原生输入时 `value=quote.input.amount`），否则再走 v4Router 或 Reactor + methodParameters。

## 类型一致性

- 后端请求/响应类型通过 `backend/scripts/sync-trading-api-types.js` 从 `packages/uniswap/src/data/tradingApi/__generated__/models/` 同步到 `backend/src/types/tradingApi.ts`。
- 后端使用 `parseRequestBody(req.body, '<TypeName>')` 与 `validateAndLogResponse(response, '<TypeName>', operationId)` 与前端生成类型对齐。
- `packages/uniswap/src/data/tradingApi/types.ts` 中的 `FeeType`、`GasStrategy`、`GasEstimate` 等为前端内部/实验用类型，未在 OpenAPI 中定义；后端 Gas 策略在 `swapService` 等内部独立实现，与前端行为对齐即可，无需与 types.ts 逐字段一致。

## 结论

- __api.json__ 中所有 21 个 path+method 组合均在后端有对应实现。
- **__generated____ 中的 request/response 类型通过 sync-trading-api-types 与后端共用；前端生成的 Service 类调用的路径与后端路由一致（挂载在 `/api/trading` 下时为 `/api/trading/v1/...`）。
- __可选 header__ `x-universal-router-version` 已在 /quote、/swap、/swap_5792、/swap_7702 中解析并默认 2.0，满足 api.json 定义。

若更新 api.json，请：

1. 在 `packages/uniswap` 中运行 `yarn tradingapi:generate` 更新 __generated__。
2. 在 `backend` 中运行 `yarn sync:trading-api-types` 更新后端类型。
3. 若有新路径或新必填参数，在 `backend/src/routes/tradingApi/index.ts` 中补充或调整实现。
