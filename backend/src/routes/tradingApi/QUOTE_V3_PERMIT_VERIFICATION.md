# POST /v1/quote：DUTCH_V3 与 permitData 逐行核对与单测思路

## 一、DUTCH_V3 分支逐行核对（约 589–620 行）

<!-- markdownlint-disable MD060 -->
| 行号     | 代码/逻辑 | 核对要点 |
| -------- | -------- | -------- |
| 589      | `if (routingEnum === Routing.DUTCH_V3)` | 仅当 quoteService 返回 `DUTCH_V3` 时进入，与 `convertRoutingType` 一致。 |
| 591      | `const v3Internal = quoteServiceResponse.quote as DutchOrderV3QuoteData` | 分支内可安全断言为 `DutchOrderV3QuoteData`。 |
| 592–593  | `v3Order` / `v3FirstOutput` | 仅用于读 `input.startAmount`、`outputs[0].startAmount`、`outputs.map`，与内部 orderInfo 同源，无类型漂移。 |
| 595–599  | `mapV3OrderInfoToDutchOrderInfoV3(...)` | chainId 来自请求的 tokenInChainId；input.token 来自请求的 tokenIn；返回类型为 DutchOrderInfoV3。 |
| 600–602  | `orderId` / `orderInfo` / `quoteId` | orderId 取 quoteId \|\| orderHash；orderInfo 使用 mapper 结果；quoteId 直接透传。 |
| 603–606  | `portionBips`、`portionAmount`、… | 从 v3Internal 透传；slippageTolerance 转为 number。 |
| 609–610  | `expectedAmountIn` / `expectedAmountOut` | 来自 v3Order.input 与 v3FirstOutput，与内部结构一致。 |
| 611–616  | `aggregatedOutputs` | 从 v3Order.outputs 映射 token、startAmount、recipient、可选 minAmount。 |
| 617      | `classicGasUseEstimateUSD` | 可选展开，仅当内部有值时写入。 |
<!-- markdownlint-enable MD060 -->

### mapV3OrderInfoToDutchOrderInfoV3 内部（约 128–151 行）

- `chainId`: 由参数 `chainIdNum` 传入，与请求 `tokenInChainId` 一致。
- `input`: `...orderInfo.input` 并补全 `token: inputToken`，满足 API `DutchInputV3`（内部类型无 `token`）。
- `outputs`: 逐项展开并保留 `minAmount`，与 `DutchOutputV3` 形状一致。
- 未设置 `cosigner`（API 可选），其余必填与可选字段均已映射。

---

## 二、permitData 与 response 逐行核对（约 675–682 行）

<!-- markdownlint-disable MD060 -->
| 行号     | 代码/逻辑 | 核对要点 |
| -------- | --------- | -------- |
| 676–678  | `requestId: getRequestIdFromQuote(...) ?? 'req_...'` | 有 requestId 则用内部值，否则生成默认。 |
| 681      | `permitData: getPermitDataFromQuote(...)` | 返回类型为 QuoteResponse['permitData']，调用处无需再断言。 |
<!-- markdownlint-enable MD060 -->

### getPermitDataFromQuote（约 117–122 行）

- 若 quote 上无 `permitData` 属性（如部分 CLASSIC 结构），返回 `null`。
- 若有则 `quote.permitData ?? null`，再断言为 `QuoteResponse['permitData']`，满足 API 契约。

---

## 三、单测思路

### 1. 单元测试（建议抽离为可测模块后再测）

若将 `toChainIdNumber`、`getRequestIdFromQuote`、`getPermitDataFromQuote`、`mapV3OrderInfoToDutchOrderInfoV3` 抽到例如 `quoteHandlerHelpers.ts` 并导出，可单独做单元测试：

- **toChainIdNumber**
  - 传入 `number` 返回相同数字；传入 `ChainId` 枚举值返回对应数字。
- **getRequestIdFromQuote**
  - 传入带 `requestId` 的 quote（如 `DutchOrderV3QuoteData`）返回该值；传入无 `requestId` 的 quote（如仅含 `route` 的 ClassicQuoteData）返回 `undefined`。
- **getPermitDataFromQuote**
  - 传入带 `permitData` 的 quote 返回该对象（或 `null` 若值为 undefined）；传入无 `permitData` 的 quote 返回 `null`。
- **mapV3OrderInfoToDutchOrderInfoV3**
  - 给定一份 `UnsignedV3DutchOrderInfoJSON` + `chainIdNum` + `inputToken`，断言返回对象：
    - `chainId` === `chainIdNum`；
    - `input.token` === `inputToken`；
    - `nonce`、`reactor`、`swapper`、`deadline`、`input.startAmount`/`maxAmount`/`curve`、`outputs`、`startingBaseFee` 等与入参 orderInfo 一致。

### 2. 集成测试（POST /api/trading/v1/quote）

在现有 `quote.integration.test.ts` 的 DUTCH_V3 用例中补充：

- **orderInfo 与请求一致**
  - `body.quote.orderInfo.chainId` === 请求中的 `tokenInChainId`（如 1）。
  - `body.quote.orderInfo.input.token` === 请求中的 `tokenIn`（如 `'0xeeee...'`）。
- **permitData 与 requestId**
  - `body.permitData` 与 mock 的 internal quote 的 `permitData` 一致（或为 null，当 internal 无 permitData 时）。
  - 当 internal quote 有 `requestId` 时，`body.requestId` === 该值；否则为生成的 `req_...` 格式。

可再加一条用例：internal 为 DUTCH_V3 但 **无** `permitData`（或 `permitData: null`），断言 `body.permitData === null`，以覆盖 getPermitDataFromQuote 的边界。

---

## 四、小结

- **DUTCH_V3**：通过 `mapV3OrderInfoToDutchOrderInfoV3` 显式映射，补全 `chainId` 与 `input.token`，与 API `DutchOrderInfoV3` 一致，无需双断言。
- **permitData**：通过 `getPermitDataFromQuote` 统一返回 `QuoteResponse['permitData']`，调用处类型正确且无断言。
- **单测**：单元测 helpers（需先抽离），集成测 DUTCH_V3 的 chainId/input.token 以及 response 的 permitData/requestId 与边界（无 permitData）。
