# 后端数据流检查摘要（Backend Data Flow Review）

按请求入口→解析→本地数据/价格 的顺序梳理，确保 chain/address 透传一致。**仅 chain 时只传 chain（不传第二个参数），不写 undefined。**

---

## 1. GraphQL `token(chain, address)` 查询

| 步骤 | 位置 | 行为 |
|------|------|------|
| 入参 | QueryResolver.token | `params = { chain, address }`，前端只传 chain 时 `address` 为 undefined |
| 解析 | AddressValidator.resolveGraphQLTokenAddress(validatedChain, address ?? undefined) | 得到 isNative、addressForLookup |
| 缓存键 | CacheKeys.query({ field: 'token', chain, address: address ?? undefined }) | 与请求一致，不把 undefined 写成 null |
| 本地数据 | getLocalToken(validatedChain, address ?? undefined) | 有 address 传两参，仅 chain 时可只传 getLocalToken(chain) |

结论：仅 chain 时按「只传 chain」查，不写 undefined。

---

## 2. 价格：getPriceInUsdFromChainAndAddress(chain, address?)

| 步骤 | 位置 | 行为 |
|------|------|------|
| 入口 | currencyService.getPriceInUsdFromChainAndAddress(chain, address?) | address 可选；仅 chain 时只传一个参数 getPriceInUsdFromChainAndAddress(chain) |
| 透传 | getLocalToken(chain, address ?? undefined) | 仅 chain 时内部 address 为 undefined（未传） |
| 日志 | address === undefined → "(not provided)"；address === null → "null" | 不把「只传 chain」写成 address=null |
| 调用方 | getBundle: getPriceInUsdFromChainAndAddress(Ethereum)；quoteService: getPriceInUsdFromChainAndAddress(tokenOutChain)；getTokenPriceUSDForQuote: 原生时 getPriceInUsdFromChainAndAddress(chain)，否则 (chain, tokenAddress) | 仅 chain 时只传 chain，不写 undefined |

结论：仅 chain 时按「只传 chain」查，不传第二个参数。

---

## 3. 本地数据：getLocalToken(chain, address: Maybe<string>)

| 步骤 | 位置 | 行为 |
|------|------|------|
| 入参 | localDataService.getLocalToken | address 为 Maybe<string>；undefined/null/'' 均表示「仅按 chain 查」 |
| 匹配 | requestAddress = address；addrToTryLower == null 时只匹配无 address 的 token（原生） | 与「仅 chain」语义一致 |
| 调用方 | QueryResolver、currencyService、quoteService、bridgeService、tokenBatchService、tokenMarketService、listPositionsService 等 | 传入的均为 chain + (string \| undefined)，或 tokenId 字符串（listPositions 等） |

结论：getLocalToken 按「实际请求参数」查，不私自把空转为 null。

---

## 4. 历史价格/成交量：getLocalHistoricalPrice、getLocalHistoricalVolume

| 步骤 | 位置 | 行为 |
|------|------|------|
| getLocalHistoricalPrice | localDataService | tokenAddress: Maybe<string>；内部 keyForLookup 为 string 或 undefined，查文件时用 (typeof keyForLookup === 'string' ? keyForLookup : '') |
| getLocalHistoricalVolume | localDataService | tokenAddress: Maybe<string>；先算 addressForLookup = string，再传 readJsonFile(..., addressForLookup) |

结论：readJsonFile 始终接收 string；getLocalHistoricalVolume 已修复为传入 addressForLookup，类型安全。

---

## 5. Convert / derivedETH

| 步骤 | 位置 | 行为 |
|------|------|------|
| getDerivedETH | convertDataApiService | address 空时用 wrappedAddress 查价；getPriceInUsdFromChainAndAddress(chain, addressNorm \|\| undefined) |
| resolveDerivedETHFromChainAndAddress | currencyService | getLocalToken(chain, undefined) 取原生；再 fallback wrapped；getLocalHistoricalPrice(chain, undefined) / (chain, wrappedAddr) |

结论：convert 层 native 用 undefined 或 wrapped 地址，无 address=null 误用。

---

## 6. Quote（classic / bridge）

| 步骤 | 位置 | 行为 |
|------|------|------|
| getTokenPriceUSDForQuote | quoteService.blockchain | isNative(tokenAddress, chain) ? undefined : tokenAddress → getPriceInUsdFromChainAndAddress(chain, addrForPrice) |
| nativeTokenPriceUSDPerETH | quoteService | getPriceInUsdFromChainAndAddress(tokenOutChain, undefined) |
| getTokenInfo | quoteService.blockchain | resolveAddressForBridgeInfoLookup(tokenAddress, chainId) → lookupAddress (string)，再 getLocalToken(chain, lookupAddress) |

结论：报价链路原生用 undefined，getTokenInfo 用解析后的 string 查本地。

---

## 7. 类型约定（Maybe / Nullable）

| 类型 | 含义 | 使用场景 |
|------|------|----------|
| Maybe&lt;T&gt; | T \| null \| undefined | 请求中「可能未传」的 address、symbol、chainId 等 |
| Nullable&lt;T&gt; | T \| null | 返回值「可为 null」如 sanitizeAddress、getPriceFetchAddress |

所有接收「可能未传」参数的函数已统一为 Maybe；返回「可为 null」的为 Nullable，避免中途把「仅 chain」写成 null。

---

## 8. 检查清单（自检用）

- [x] GraphQL token 查询：只传 chain 时 address 为 undefined，缓存键与 getLocalToken 一致
- [x] getPriceInUsdFromChainAndAddress：仅 chain 时只传 chain，不写 undefined；日志区分 "(not provided)" / "null"
- [x] getLocalToken / getLocalHistoricalPrice：第二参可选，仅 chain 时只传 chain
- [x] getLocalHistoricalVolume：内部转成 string 再调 readJsonFile，无 Maybe 直传
- [x] readJsonFile：仅被传入 string 或字面量，签名保持 (chain, address: string)
- [x] Quote/Convert/Bundle：原生价统一 getPriceInUsdFromChainAndAddress(chain)（只传 chain）

数据流按「实际查询参数」透传；仅 chain 时只传 chain（不传第二个参数），不私自转为 null。
