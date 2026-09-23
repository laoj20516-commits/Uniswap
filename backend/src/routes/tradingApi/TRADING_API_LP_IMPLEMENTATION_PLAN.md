# Trading API LP 端点实现计划

本文档描述 LP 相关端点（create / increase / decrease / claim_fees / claim_rewards / migrate）的完整实现方案，供后续开发按优先级落地。

## 1. 端点与请求/响应概要

| 端点 | 请求类型 | 响应类型 | 核心逻辑 |
|------|----------|----------|----------|
| POST /v1/lp/create | CreateLPPositionRequest | CreateLPPositionResponse | 编码 V3/V4 mint 交易 |
| POST /v1/lp/increase | IncreaseLPPositionRequest | IncreaseLPPositionResponse | 编码 increaseLiquidity |
| POST /v1/lp/decrease | DecreaseLPPositionRequest | DecreaseLPPositionResponse | 编码 decreaseLiquidity + collect |
| POST /v1/lp/claim_fees | ClaimLPFeesRequest | ClaimLPFeesResponse | 编码 collect (fees) |
| POST /v1/lp/claim_rewards | ClaimLPRewardsRequest | ClaimLPRewardsResponse | 编码奖励领取 |
| POST /v1/lp/migrate | MigrateLPPositionRequest | MigrateLPPositionResponse | 编码迁移流程 |

请求/响应字段以 `server/src/utils/validateTradingApiResponse.ts` 中的 Zod schema 及 OpenAPI 生成类型为准。

## 2. 依赖与编码方案

### 2.1 可选方案

- **方案 A（推荐）**：在 server 中引入 `@laotl5342/v3-sdk`、`@uniswap/v4-sdk`（与 packages/uniswap、apps/web 版本一致），使用 SDK 的 `NonfungiblePositionManager` / Pool 等编码方法生成 calldata，再通过 `@ethersproject/contracts` 或现有 RPC 封装组交易（to, data, value, gas 等）。
- **方案 B**：不引入 SDK，仅使用 `@ethersproject/contracts` + 各链 NonfungiblePositionManager / Pool 的 ABI，手写编码逻辑（工作量大，易与前端不一致）。
- **方案 C**：若存在外部「LP 编码服务」，可在此通过 HTTP 调用并转换为 Trading API 响应格式（需统一错误与超时）。

### 2.2 当前 server 依赖

- `server/package.json` 当前**未**包含 `@laotl5342/v3-sdk`、`@uniswap/v4-sdk`。
- 已包含 `@ethersproject/contracts`、`@ethersproject/providers`，可用于构建交易与估算 gas。

若采用方案 A，需在 server 中增加：

```json
"@laotl5342/v3-sdk": "3.25.2",
"@uniswap/v4-sdk": "1.21.2"
```

（版本与根目录 / packages/uniswap 保持一致。）

## 3. 服务层结构建议

- 在 `server/src/routes/tradingApi/services/` 下为 LP 单独建服务，与现有 `swapService.ts`、`swappableTokensService.ts` 并列，例如：
  - `lpService.ts`：统一入口，根据 protocol (V2/V3/V4) 和操作类型分发。
  - `lpService.v3.ts`：V3 的 create / increase / decrease / collect 编码（NonfungiblePositionManager）。
  - `lpService.v4.ts`：V4 的对应逻辑（若 API 支持 V4）。
- 各端点 handler 在 `index.ts` 中：校验请求 → 调用 `lpService.createLPPosition(request)` 等 → 将返回结果映射为 `CreateLPPositionResponse` 等类型并返回；错误统一映射为 Trading API 错误码与 HTTP 状态码。

## 4. 实现步骤建议（按优先级）

1. **create_lp_position**  
   - 解析 pool（token0, token1, fee, tickLower/tickUpper 等）、amount0/amount1、slippage、deadline。  
   - 使用 V3/V4 SDK 或 ABI 编码 `mint`（或等价）calldata。  
   - 组装 TransactionRequest（to = NPM 地址，data, value, chainId），可选 `simulateTransaction` 走 gas 估算。  
   - 返回 response 中至少包含 `requestId`、编码后的交易字段（与 OpenAPI 一致）。

2. **increase_lp_position**  
   - 解析 tokenId、amount0/amount1 或 independentAmount + dependentAmount、slippage、deadline。  
   - 编码 `increaseLiquidity`。  
   - 组装交易并返回。

3. **decrease_lp_position**  
   - 解析 tokenId、liquidityPercentageToDecrease 或 liquidity0/liquidity1、slippage、collectAsWETH、deadline。  
   - 编码 `decreaseLiquidity` + `collect`。  
   - 组装交易并返回。

4. **claim_lp_fees**  
   - 解析 tokenId、expectedTokenOwed0/1、collectAsWETH。  
   - 编码 `collect`。  
   - 组装交易并返回。

5. **claim_lp_rewards**  
   - 解析 chainId、tokens、distributor 等。  
   - 编码奖励合约的 claim 调用（依赖具体奖励合约 ABI）。  
   - 组装交易并返回。

6. **migrate_lp_position**  
   - 解析输入/输出 position、amounts、slippage、deadline 等。  
   - 编码「从旧池子退仓 + 在新池子 mint」或协议提供的迁移接口。  
   - 组装交易并返回。

## 5. 与现有代码的衔接

- **链与地址**：复用 `server/src/constants/chainAddresses.ts`、`server/src/services/quoteService.addresses.ts` 等获取每链 NPM 地址、WETH、router 等。  
- **RPC**：复用 `getRpcProviderByChainId` 等现有 provider 封装进行 gas 估算与链上查询。  
- **校验**：继续使用 `parseRequestBody` 与 `validateTradingApiResponse.ts` 中的 schema 做请求校验；响应结构需符合 OpenAPI 生成类型，便于前端与文档一致。

## 6. 当前占位行为

- 各 LP 端点在未完成上述实现前，可返回 **501 Not Implemented**，并在 body 中提供 `code: 'NOT_IMPLEMENTED'` 与 `message` 指向本文档（或同一 repo 下的实现计划链接），便于前端区分「未实现」与其它错误。

完成上述步骤后，再移除 501 占位，改为正常 200 与完整响应体。
