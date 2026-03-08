# 0xeeee 与 0x0000 的用途及「查询原生 → 包装币 → 输出」流程

## 一、两个地址的约定（与前端一致）

| 地址/常量 | 值 | 角色 | 使用场景 |
|-----------|-----|------|----------|
| **DEFAULT_NATIVE_ADDRESS** | `0xeeee...` | 表示「链原生货币」的占位地址 | GraphQL、链信息、前端 `nativeCurrency.address`、**内部/缓存** |
| **NATIVE_ADDRESS_FOR_TRADING_API** | `0x0000...` | Trading API 请求/响应中表示「原生货币」的约定地址 | **Trading API 请求入参、响应 route 中的原生代币** |

- **前端**：`packages/uniswap/src/features/chains/chainInfo.ts` 中 `nativeCurrency.address` = 各链的 0xeeee 或链特定地址；`packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` 中 `NATIVE_ADDRESS_FOR_TRADING_API = '0x0000...'`。
- **后端**：`server/src/constants/chainAddresses.ts` 定义上述两常量；`token(chain, undefined)` 与 `token(chain, 0x0000...)` 均视为该链 **NativeCurrency**，解析与缓存统一用 `getNativeAddress(chain)`（0xeeee...）。

因此：**0x0000 代表「查询/交易的是原生货币」**；后端收到后按「该链原生 → 该链包装原生（WETH 等）→ 池子/报价」处理，最终响应里原生仍用 0x0000 表示（out 到前端的仍是「ETH」语义）。

---

## 二、涉及文件与职责

### 1. `server/src/utils/convertNativeAddressInRoute.ts`

- **目的**：在**返回给客户端前**，把 route 里的 `0xeeee...`（或链原生地址）**替换为** `NATIVE_ADDRESS_FOR_TRADING_API`（0x0000...）。
- **原因**：缓存/内部用 0xeeee 保证 key 稳定；Trading API 约定**响应**里原生代币用 0x0000。
- **调用**：`server/src/index.ts`（URA quote）、`server/src/routes/tradingApi/index.ts`（Trading API quote）在返回前对 `quote.route` 调用 `convertNativeAddressesInRoute(route, chainId)`。

### 2. `server/src/constants/chainAddresses.ts`

- **getNativeAddress(chain)**：按链返回「原生代币」地址（对应前端 `nativeCurrency.address`，多为 0xeeee 或 Polygon/Celo/BNB 等链特定地址）。
- **getWrappedNativeAddressByChain(chain)** / **getWrappedNativeAddressByChainId(chainId)**：返回该链**包装原生**地址（WETH/WMATIC/WBNB 等）。
- **NATIVE_ADDRESS_FOR_TRADING_API**：0x0000，请求/响应中「原生」的约定。

### 3. `server/src/graphql/services/poolService.ts`

- **目的**：查池、匹配请求 (tokenIn, tokenOut) 时，**把原生（0xeeee）视为与 WETH 等包装币匹配**。
- **实现**：`poolMatchesRequest` 用 `AddressValidator.isNative(tokenIn/Out, chain)` 和 `AddressValidator.getWrappedNativeByChain(chain)`，使 ETH→USDC 请求能匹配 WETH-USDC 池；`transformLocalPoolToPoolInfo` / `transformLocalPoolToV2Pair` 输出时把 pool 的 token0/token1 写成**请求侧**的 tokenIn/tokenOut（即 0xeeee 等），供 route 构建使用。

### 4. `server/src/services/currencyForPools.ts`

- **resolveCurrencyForPoolLookup(chainId, tokenIn, tokenOut)**：  
  把**请求层**的 Currency（0xeeee / 0x0000 / NATIVE / "ETH" 等）映射成**查池用的 Token 地址**（该链的 wrapped native，如 WETH）。  
  即：**0x0000 / 0xeeee → 该链 getWrappedNativeAddress**，用于 `getPoolsFromSubgraph`。
- **mapPoolIdsToRequestCurrencies**：查池返回的 pool 里 token0/token1 是 WETH 等；这里把 id 再映射回**请求地址**（0xeeee），这样 `buildRouteAndQuote` 和 route 缓存看到的 tokenIn/tokenOut 与请求一致。

### 5. `server/src/services/quoteService.ts`

- 收到请求后调用 **resolveCurrencyForPoolLookup(tokenInChainId, tokenIn, tokenOut)** 得到 `tokenInForPools` / `tokenOutForPools`（原生→WETH）。
- 用 `tokenInForPools`/`tokenOutForPools` 去 **getPoolsFromSubgraph**；拿到的 pools 经 **mapPoolIdsToRequestCurrencies** 把 WETH 再映射回请求的 tokenIn/tokenOut（0xeeee/0x0000），再交给 **buildRouteAndQuote**。
- 因此：**查询 0x0000 时**，后端已实现「该链原生 → 该链包装原生（WETH）→ 池子/报价」，route 内仍用请求语义（原生）；最终通过 **convertNativeAddressesInRoute** 把 route 里原生**输出为 0x0000**（前端显示为 ETH）。

### 6. `server/src/services/quoteService.multihop.ts`

- **getIntermediateTokens** 等使用 **getWrappedNativeAddressByChainId(chainId)** 得到该链 WETH 等，作为多跳中间币。
- 多跳路径中 native 与 WETH 的等价由 **resolveCurrencyForPoolLookup** + **mapPoolIdsToRequestCurrencies** 及 pool 匹配逻辑统一处理。

### 7. `server/src/services/quoteService.blockchain.ts`

- **getTokenInfo**：若传入 0x0000 或原生符号（如 ETH），先**规范化为该链 getNativeAddress(chain)**（0xeeee 或链特定地址），再查本地/缓存；返回的 decimals/symbol/name 即该链原生币（如 ETH）。

### 8. `server/src/services/quoteService.routeUtils.ts`

- **normalizeTokenForRouteCacheKey**：缓存 key 里把原生统一为 **getNativeAddress(chain)**，避免 0x0000/0xeeee 混用导致缓存分裂。
- **buildRouteAndQuote** 使用的 tokenIn/tokenOut 已是「请求侧」地址（经 mapPoolIdsToRequestCurrencies 映射后），route 中可为 0xeeee；最终由 **convertNativeAddressesInRoute** 在响应里改为 0x0000。

### 9. `server/src/services/quoteService.calculations.ts`

- 仅做 V2/V3 数学计算，不直接处理 0xeeee/0x0000；入参的 amount/reserve 等已由上游用 WETH 等地址取好池子数据。

---

## 三、前端对应关系

- **packages/uniswap/src/features/chains/chainInfo.ts**：  
  `UniverseChainInfo.nativeCurrency.address`（0xeeee 或链特定）、`wrappedNativeCurrency.address`（WETH 等）。
- **packages/uniswap/src/features/chains/types.ts**：  
  `UniverseChainId`、`UniverseChainInfo` 等类型，不直接写死 0xeeee/0x0000，但 chainInfo 提供 native/wrapped 地址。
- **packages/uniswap/src/constants/addresses.ts**：  
  `getNativeAddress(chainId)` = `getChainInfo(chainId).nativeCurrency.address`；`getWrappedNativeAddress(chainId)` = `getChainInfo(chainId).wrappedNativeCurrency.address`。
- **packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts**：  
  `NATIVE_ADDRESS_FOR_TRADING_API = '0x0000...'`；发请求时 native 用 0x0000；解析响应时 0x0000 视为原生（ETH）。

---

## 四、「查询 0x0000 → 链原生 → 包装币 → out 到 ETH」的完整流程

1. **请求**：前端用 `tokenIn: 0x0000`（或 tokenOut: 0x0000）表示「用该链原生币（如 ETH）查询/交易」。
2. **解析**：后端把 0x0000 视为该链 **NativeCurrency**，等价于 `getNativeAddress(chain)`（0xeeee 或链特定）。
3. **查池/报价**：  
   - **resolveCurrencyForPoolLookup**：0x0000/0xeeee → 该链 **getWrappedNativeAddress**（WETH 等）。  
   - 用 WETH 查池、算报价；**mapPoolIdsToRequestCurrencies** 把池子里的 WETH 再映射回请求的 tokenIn/tokenOut（0xeeee），保证 route 语义是「原生」。
4. **路由构建**：buildRouteAndQuote 用上述 tokenIn/tokenOut 构建 route（内部可为 0xeeee）。
5. **响应**：**convertNativeAddressesInRoute** 把 route 中所有「该链原生」地址替换为 **NATIVE_ADDRESS_FOR_TRADING_API**（0x0000），前端收到即「ETH」或该链原生。

因此：**0x0000 表示「查询/交易原生货币」；后端已实现「该链原生 → 该链包装原生（WETH）→ 池子与报价 → 输出仍为原生（0x0000，前端显示为 ETH）」**。

---

## 五、按 chainId 的扩展（native→wrapped 与展示语义）

以下扩展保证在 **getChainFromChainId(chainId) 为 null** 或本地/缓存未命中时，仍能按 chainId 正确解析 native→wrapped 并返回该链原生币的展示信息，响应里原生仍用 0x0000。

### 1. `server/src/constants/chainAddresses.ts`

- **WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID**：chainId → wrapped native 地址的同步映射（主网 + 测试网），与 WRAPPED_NATIVE_CURRENCY_ADDRESSES + CHAIN_TO_CHAIN_ID 对齐。
- **getWrappedNativeAddressByChainIdSync(chainId)**：同步返回该 chainId 的包装原生地址；未知链回退到 DEFAULT_WRAPPED_NATIVE_ADDRESS。
- **NATIVE_CURRENCY_BY_CHAIN_ID**：chainId → { symbol, name, decimals }，用于 getTokenInfo 展示回退（ETH、POL、BNB、AVAX、CELO、SOL 等）。
- **getNativeDisplayByChainId(chainId)**：返回该 chainId 的原生币展示信息，未知链默认 { symbol: 'ETH', name: 'Ether', decimals: 18 }。
- **getWrappedNativeAddressByChainId(chainId)**：异步版本在 Chain 枚举解析失败时，改为调用 getWrappedNativeAddressByChainIdSync(chainId) 作为回退。

### 2. `server/src/services/currencyForPools.ts`

- **isNativeAddressOrPlaceholder(token)**：不依赖 chain，判断是否为 0x0000 / 0xeeee / NATIVE。
- **resolveCurrencyForPoolLookup**：当 chain 为 null 且 token 为原生占位时，使用 getWrappedNativeAddressByChainIdSync(chainId) 作为查池地址。

### 3. `server/src/services/quoteService.blockchain.ts`

- **getTokenInfo**：在本地/缓存/batch/RPC 均未命中后，若请求地址为 0x0000/0xeeee/NATIVE，则使用 getNativeDisplayByChainId(chainId) 返回该链原生币的 symbol/name/decimals 并缓存，不再抛错。

响应中 route 里的原生代币仍通过 convertNativeAddressesInRoute 统一为 0x0000，前端显示为对应链原生（ETH/POL/BNB 等）。
