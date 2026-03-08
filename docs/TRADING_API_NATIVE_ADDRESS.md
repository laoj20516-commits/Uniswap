# 前端交易查询中 0x0000... 地址的使用

## 约定

| 场景 | 原生代币表示 | 说明 |
|------|--------------|------|
| **链信息 / GraphQL / UI** | `0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee` | `chainInfo.nativeCurrency.address`（DEFAULT_NATIVE_ADDRESS） |
| **Trading API 请求与响应** | `0x0000000000000000000000000000000000000000` | `NATIVE_ADDRESS_FOR_TRADING_API`，报价、可兑换代币、check_approval 等均用此值 |

前端在链上/GraphQL 里用 `0xeeee...` 表示原生币，请求 Trading API 时统一转成 `0x0000...`；后端返回的 native 也用 `0x0000...`，前端再转回 `0xeeee...` 用于展示和 currencyId。

---

## 常量定义

**文件**: `packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts`

```ts
export const NATIVE_ADDRESS_FOR_TRADING_API = '0x0000000000000000000000000000000000000000'
```

---

## 转换函数

### 1. 请求 API 时：把「链上的 native」转成 `0x0000...`

**`getTokenAddressForApi(currency)`**（同文件）

- 入参：`Currency`（含 `currency.isNative`）
- 逻辑：`currency.isNative ? NATIVE_ADDRESS_FOR_TRADING_API : currency.address`
- 用途：报价、check_approval 等请求里的 `tokenIn` / `tokenOut` / `token`

**`getTokenAddressFromChainForTradingApi(address, chainId)`**（同文件）

- 入参：链上地址 + chainId（链上 native 为 `getChainInfo(chainId).nativeCurrency.address`，即 `0xeeee...`）
- 逻辑：若 `address === nativeCurrency.address` 则返回 `NATIVE_ADDRESS_FOR_TRADING_API`，否则返回原 address
- 用途：可兑换代币查询、桥接默认 tokenIn、onSelect 时构造 API 参数等

### 2. 响应处理：把 API 返回的 `0x0000...` 转回前端 native

**`tradingApiSwappableTokenToCurrencyInfo`**（`packages/uniswap/src/data/apiClients/tradingApi/utils/tradingApiSwappableTokenToCurrencyInfo.ts`）

- 当 `token.address === NATIVE_ADDRESS_FOR_TRADING_API` 时，用 `getNativeAddress(supportedChainId)`（即 `0xeeee...`）作为展示用 address，保证 currencyId /  UI 一致。

---

## 使用位置（交易相关）

| 功能 | 文件 | 用法 |
|------|------|------|
| **报价请求** | `packages/uniswap/src/features/transactions/swap/hooks/useTrade.ts` | `tokenInAddress = getTokenAddressForApi(currencyIn)`，`tokenOutAddress = getTokenAddressForApi(currencyOut)` → 作为 quote 请求的 `tokenIn` / `tokenOut`（若为 native 则为 `0x0000...`） |
| **Check 授权** | `packages/uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo.ts` | `getTokenAddressForApi(currencyIn)` 作为 `token` / `tokenIn`，native 时为 `0x0000...` |
| **可兑换代币** | `packages/uniswap/src/data/apiClients/tradingApi/useTradingApiSwappableTokensQuery.ts` | `getTokenAddressFromChainForTradingApi(input.address, input.chainId)` 作为请求的 `tokenIn` |
| **选择币种** | `packages/uniswap/src/features/transactions/swap/form/hooks/useOnSelectCurrency.ts` | `getTokenAddressFromChainForTradingApi(input.address, input.chainId)` 得到 `tokenIn`，对 output 同理得到 `tokenOut` |
| **桥接** | `packages/uniswap/src/features/bridging/hooks/tokens.ts` | 默认 `tokenIn: NATIVE_ADDRESS_FOR_TRADING_API`；比较 `token.address === NATIVE_ADDRESS_FOR_TRADING_API` 判断是否为 native |
| **桥接链** | `packages/uniswap/src/features/bridging/hooks/chains.ts` | 默认 `tokenIn: NATIVE_ADDRESS_FOR_TRADING_API`，`tokenInChainId: ChainId._1` |
| **响应转 Trade** | `packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` | `getTokenAddressForApi(currencyOut)` 与 quote 的 output token 比较；内部用 `tokenIn.address === NATIVE_ADDRESS_FOR_TRADING_API` 等判断 native |

---

## 后端实现（与前端对齐）

后端已约定并实现：**收到 tokenIn / tokenOut 为 `0x0000000000000000000000000000000000000000` 时，按请求的 chainId 当作该链原生币，并转成该链 WETH 做池子查询**。

| 位置 | 说明 |
|------|------|
| **常量** | `server/src/constants/chainAddresses.ts`：`NATIVE_ADDRESS_FOR_TRADING_API = '0x0000000000000000000000000000000000000000'` |
| **识别 native** | `server/src/graphql/utils/validation.ts`：`isNativeTokenAddress(address)` 对 `0x0000...` 返回 true；`parseCurrency(chain, input)` 对 native 返回 `{ isNative: true, address: getNativeAddress(chain) }` |
| **池子查询前转 WETH** | `server/src/services/currencyForPools.ts`：`resolveCurrencyForPoolLookup(chainId, tokenIn, tokenOut)` 用 `parseCurrency(chain, token).isNative` 判断，native 时返回该链 `getWrappedNativeAddressByChain(chain)`，即池子查询始终用 WETH 地址 |
| **报价入口** | `server/src/services/quoteService.ts`：先调 `resolveCurrencyForPoolLookup(tokenInChainId, tokenIn, tokenOut)` 得到 `tokenInForPools` / `tokenOutForPools`，再 `getPoolsFromLocalData(tokenInChainId, tokenInForPools, tokenOutForPools)` |
| **Token 信息** | `server/src/services/quoteService.blockchain.ts`：`getTokenInfo(tokenAddress, chainId)` 用 `parseCurrency(chain, tokenAddress)` 得到规范化 address（0x0000... → getNativeAddress(chain)），再查本地/缓存 |
| **可兑换代币** | `server/src/routes/tradingApi/services/swappableTokensService.ts`：支持 `tokenIn` 为 0x0000...，通过 `AddressValidator.normalizeToken` / `normalizeNative` 等处理 |

因此：前端发 `tokenIn`/`tokenOut` = `0x0000...` 时，后端会按对应 chainId 视为该链原生币，池子查询用该链 WETH，token 信息用该链 native 地址（0xeeee...）查本地数据，与前端用法一致。

---

## 小结

- **前端发往 Trading API 的「原生币」一律用 `0x0000000000000000000000000000000000000000`**（quote、swappable tokens、check_approval、桥接默认值等）。
- **后端**：识别该地址为 native，按请求的 chainId 解析为对应链原生币，池子查询时转为该链 WETH；前端收到 `token.address === 0x0000...` 时再转成当前链的 `getNativeAddress(chainId)`（`0xeeee...`）用于展示与路由。
