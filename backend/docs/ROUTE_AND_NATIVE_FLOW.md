# 路由与原生货币数据流梳理

## 一、设计原则

1. **原生货币 = 链专属身份**：不再用 `0x0000...` 作为「通用原生」占位；请求体已有 `tokenInChainId`/`tokenOutChainId`，可解析为「哪种原生」（Ethereum ETH、Arbitrum ETH、AVAX 等），与 `chainInfo.nativeCurrency` 一致。
2. **路由缓存**：live 流（链上刷新池）与默认流用**独立缓存 key**（`:live` 后缀），避免第一次命中的是未刷新池写入的旧缓存。
3. **查池用 WETH**：子图/本地池以 WETH 地址存储；请求侧用 `getNativeAddress(chain)` 表示原生，查池前通过 `resolveCurrencyForPoolLookup` 转为该链 WETH。

---

## 二、请求 → 报价 数据流

```
POST /api/quote
  tokenIn, tokenOut, tokenInChainId, tokenOutChainId, amount, type, configs
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. 入口解析 (index.ts)                                                   │
│    rawTokenIn/Out 可为: 0x0000、NATIVE、ETH、0xeee、链专属原生地址等        │
│    currencyFromChainAndAddress(chain, raw) → isNativeCurrency?            │
│    isTokenInNative? → tokenIn = getNativeAddress(tokenInChain)           │
│    isTokenOutNative? → tokenOut = getNativeAddress(tokenOutChain)        │
│    ✅ 下游拿到的已是链专属原生地址（如 Mainnet 0xeee、Polygon 0x1010）       │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 2. 报价引擎 (quoteService.generateQuote)                                 │
│    resolveCurrencyForPoolLookup(chainId, tokenIn, tokenOut)              │
│      → tokenInForPools / tokenOutForPools（原生 → 该链 WETH）             │
│    getPoolsForQuote(chainId, tokenInForPools, tokenOutForPools)          │
│    refreshPoolsStateFromChain(chainId, poolsRaw)                         │
│    mapPoolIdsToRequestCurrencies(poolsRaw, tokenIn, tokenOut,            │
│                                  tokenInForPools, tokenOutForPools)       │
│      → 池子里的 WETH 再映射回 tokenIn/tokenOut（请求格式）                 │
│    buildRouteAndQuote(pools, ..., useLivePoolState: true)                 │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 3. 路由与缓存 (quoteService.routeUtils.buildRouteAndQuote)              │
│    routeCacheBaseKey = generic('route', { tokenIn, tokenOut, amount... }) │
│    normalizeTokenForCacheKey(tokenIn, chainId) → getNativeAddress(chain) │
│    routeCacheKey = skipRouteCache ? baseKey + ':live' : baseKey          │
│    hasCached(routeCacheKey) → getRouteCached(routeCacheKey) 或 计算后写入   │
│    写入 TTL: useLivePoolState ? 15s (live) : 60s (默认)                   │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 4. 响应 (index.ts)                                                       │
│    convertNativeAddressesInRoute(route, tokenInChainId)                  │
│      → route 中原生 token 替换为该链 WETH 的 address/symbol/decimals        │
│    res.status(200).json(uraResponse)                                     │
│    （quote 内 input/output 的 token 仍为 getNativeAddress(chain)，未再改） │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 三、关键文件与职责

| 文件 | 职责 |
|------|------|
| **index.ts** | 解析请求 tokenIn/tokenOut；原生 → `getNativeAddress(chain)`；调 generateQuote；响应前 route 内原生 → WETH。 |
| **quoteService.ts** | `resolveCurrencyForPoolLookup` → tokenInForPools/tokenOutForPools；getPoolsForQuote；refreshPoolsStateFromChain；mapPoolIdsToRequestCurrencies；buildRouteAndQuote(useLivePoolState: true)。 |
| **currencyForPools.ts** | re-export resolveCurrencyForPoolLookup；mapPoolIdsToRequestCurrencies（池 WETH → 请求 tokenIn/Out）。 |
| **currencyResolver.ts** | currencyFromChainIdAndAddress；resolveCurrencyForPoolLookup（原生 → 该链 WETH）。 |
| **quoteService.routeUtils.ts** | routeCacheKey = baseKey / baseKey+:live；读/写路由缓存；buildRouteAndQuote。 |
| **validation.ts** | isNativeTokenAddress（0x0000、DEFAULT_NATIVE、getNativeAddress(chain) 等）；normalizeTokenForCacheKey → **getNativeAddress(chain)**（缓存键用链专属原生）。 |
| **chainAddresses.ts** | getNativeAddress(chain)、NATIVE_ADDRESSES、WRAPPED_NATIVE_CURRENCY_ADDRESSES；NATIVE_ADDRESS_FOR_TRADING_API 仅作请求接受/占位用。 |
| **convertNativeAddressInRoute.ts** | 响应里 route 中原生 → 该链 WETH 信息（前端 parseTokenApi 需要）。 |

---

## 四、原生判断：不再写死 0x0000 的用法

- **入口**：`tokenIn`/`tokenOut` = `getNativeAddress(chain)`，不再传 0x0000 进 quoteService。
- **缓存键**：`normalizeTokenForCacheKey` 对原生返回 `getNativeAddress(chain)`，同一链原生键一致（如 Mainnet 0xeee）。
- **Trading API 响应**：get_swappable_tokens、finalTokenIn 等原生时用 `getNativeAddress(finalChain)`。
- **LP V4**：sortPoolCurrencies 用 `getNativeAddress(chain)` 表示原生；isNative 用 `isNativeTokenAddress(currency, chain)`；sweep 用 `getNativeAddress(chain)`。
- **utils/tradingApi.ts**：`isNativeAddressForTradingApi(address, chainId?)` 在提供 chainId 时也认 `getNativeAddress(chain)`。

仍使用 `NATIVE_ADDRESS_FOR_TRADING_API`（0x0000）的场景：**请求仍可接受** 0x0000/NATIVE/符号，由入口解析为链专属地址；**占位语义**（无 swapper/无 recipient/无合约地址）保持不变。

---

## 五、路由缓存策略小结

| 项目 | 说明 |
|------|------|
| **key** | baseKey = route + normalizeTokenForCacheKey(tokenIn) + tokenOut + chainIds + isExactInput + amount；live 流用 baseKey + `:live`。 |
| **读** | enableRouteCache 时先查 routeCacheKey；live 与默认 key 隔离，不会互相命中。 |
| **写** | 直接路由/多跳/零报价写缓存时用同一 routeCacheKey；useLivePoolState 时 TTL = 15s，否则 60s。 |
| **第一次请求** | 对某 :live key 首次请求必 miss，计算后写入 15s；后续 15s 内同参数 hit。 |

---

## 六、常量与约定

- **getNativeAddress(chain)**：与前端 `chainInfo.nativeCurrency.address` 一致（如 Mainnet 0xeee、Polygon 0x1010）。
- **NATIVE_ADDRESS_FOR_TRADING_API**：`0x0000...`，仅用于请求接受、占位、兼容旧客户端；内部不再用其表示「原生 token 身份」。
- **resolveCurrencyForPoolLookup**：输入任意原生表示（0x0000、0xeee、符号等）→ 输出该链 WETH 地址用于查池。
