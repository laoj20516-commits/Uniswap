# Token 数据流终版梳理

完整梳理 `token(chain, address)` 从前端到后端、从请求到响应的数据流，作为最终检查依据。

---

## 一、前端 GraphQL 路径

```
currencyId (e.g. "1-0xeeee...")
    │
    ├─► currencyIdToChain(currencyId)        → chainId (number)
    ├─► currencyIdToGraphQLAddress(currencyId) → address (string | null)
    │       • 原生 ETH/Mainnet 等（非 Polygon/Celo）→ null
    │       • Polygon/Celo 原生 → 实际地址
    │       • ERC20 → address.toLowerCase()
    │
    └─► toGraphQLChain(chainId)             → chain (string, e.g. "ETHEREUM")
    │
    ▼
currencyIdToGraphQLTokenVariables(currencyId)
    → { chain, address }  (TokenQueryVariables)
    │
    ▼
useFragment({ from: { __typename: 'Token', ...variables } })
    → Apollo 发送 token(chain: $chain, address: $address)
```

**关键文件**：

- `packages/uniswap/src/utils/currencyId.ts` - currencyIdToGraphQLAddress
- `packages/uniswap/src/features/chains/utils.ts` - toGraphQLChain
- `packages/uniswap/src/data/graphql/uniswap-data-api/fragments.ts` - TokenQueryVariables, currencyIdToGraphQLTokenVariables

---

## 二、后端 GraphQL 入口

```
GraphQL 请求: token(chain: "ETHEREUM", address: null)
    │
    ▼
QueryResolver.token
    params = { chain, address }  (来自 args / extractFieldArguments)
    │
    ├─► validateChainWithWarning(chain)
    ├─► resolveGraphQLTokenAddress(chain, address)
    │       • address 为 null/undefined/'' → { isNative: true, addressForLookup: getNativeAddress(chain) }
    │       • 否则 normalizeTokenAddress → 识别 Polygon/Celo 原生等
    │
    ▼
    优先级 0: unifiedDataSourceStructure.tokens
    优先级 1: context.cacheDataSource (CacheKeys.token)
    优先级 2: batchQueryTokensSimple
```

**关键文件**：

- `backend/src/graphql/resolvers/QueryResolver.ts` - token resolver
- `backend/src/graphql/utils/validation.ts` - resolveGraphQLTokenAddress

---

## 三、tokenBatchService 流程

```
query = { chain, address }  (透传，不转换)
    │
    ├─► isNativeToken = !address || trim=='' || isNativeCurrency(currency)
    ├─► cacheKey = CacheKeys.token({ chain, address: address ?? undefined })
    │       • address 为 null → 键中 address 段为 ''
    │
    ├─► isChainOnlyForLookup(address) ?
    │       true  → getLocalToken(chain)           // 不传 address
    │       false → getLocalToken(chain, address)
    │
    └─► 返回 Token 时:
            addressForSchema = isNativeToken ? TokenStandard.Native : (cleanedToken.address || ...)
            __typename = GraphQLTypename.Token
```

**关键文件**：

- `backend/src/graphql/services/tokenBatchService.ts`

---

## 四、localDataService 流程

```
getLocalToken(chain, address?)
    │
    ├─► isChainOnly = address==null || trim=='' || trim.toLowerCase()=='native'
    ├─► effectiveAddress = isChainOnly ? undefined : address
    │
    ├─► addressesToTry:
    │       • 非 chainOnly → [lowerAddress]
    │       • chainOnly → [lowerAddress, wrapped.address, getNativeVariants...]
    │
    └─► 在 tokens 中匹配 chainId + address
```

**数据源**：unifiedDataSource.json, localTokens.json 等；原生 ETH 使用 `address: "0xeeee..."` (DEFAULT_NATIVE_ADDRESS) 存储。

**关键文件**：

- `backend/src/graphql/services/localDataService.ts`

---

## 五、缓存键规则

```
CacheKeys.token({ chain, address })
    │
    ├─► addressForKey:
    │       • null / undefined / '' → ''
    │       • NATIVE / native → addressForGraphQLCacheKey 内 isNativeCurrency → ''
    │       • 非原生 → Solana 保持 / EVM 小写
    │
    └─► 结果: "TOKEN:ETHEREUM:" (原生) | "TOKEN:ETHEREUM:0xabc..." (ERC20)
```

**关键文件**：

- `backend/src/graphql/utils/CacheKeyBuilder.ts` - token(), addressForGraphQLCacheKey()

---

## 六、REST / TokenWeb 路径

```
URL: /tokens/ETHEREUM 或 /tokens/ETHEREUM/native 或 /tokens/ETHEREUM/0xabc...
    │
    ▼
tokens.ts / explore/tokens.ts
    parsed.data = { chain, address? }
    address || 'NATIVE'  → 传 queryTokenWeb(chain, address || 'NATIVE', url)
    │
    ▼
queryTokenWeb(networkName, tokenAddress, url)
    │
    ├─► convertTokenAddress(networkName, tokenAddress)
    │       • NATIVE/native + CELO → '0x471...'
    │       • NATIVE/native + POLYGON → '0x000...1010'
    │       • NATIVE/native + 其他 → undefined
    │       • 非 NATIVE → 返回 tokenAddress
    │
    ├─► addressForLocal = convertedAddress ?? (NATIVE ? undefined : tokenAddress)
    ├─► 本地优先: getLocalDataSourceApi().tokenDataForMeta(chain, addressForLocal)
    │
    └─► GraphQL 请求 variables: { chain: uppercaseNetworkName, address: convertedAddress ?? null }
            • 原生 ETH → address: null ✅
            • Polygon/Celo 原生 → address: 实际地址 ✅
```

**关键文件**：

- `backend/src/utils/tokenWeb.ts` - queryTokenWeb, convertTokenAddress
- `backend/src/routes/functions/tokens.ts`, `explore/tokens.ts`

---

## 七、响应格式

```
Token 对象必须包含:
    __typename: 'Token'
    id: "chain:address" 或 "chain:" (原生)
    chain: Chain 枚举
    address: TokenStandard.Native ('NATIVE') 或 规范化地址

前端 gqlTokenToCurrencyInfo 通过 token.address === TokenStandard.Native 识别原生。
```

---

## 八、对齐检查表

| 检查项 | 前端 | 后端 | 状态 |
|--------|------|------|------|
| 参数名 | chain, address | chain, address | ✅ |
| 原生 ETH address | null | null（透传） | ✅ |
| Polygon/Celo 原生 | 传实际地址 | resolveGraphQLTokenAddress 识别 | ✅ |
| 缓存键 address 段 | - | null→'' | ✅ |
| getLocalToken 调用 | - | 原生时只传 chain | ✅ |
| Token 返回 address | - | TokenStandard.Native | ✅ |
| Token 返回 __typename | - | GraphQLTypename.Token | ✅ |
| REST native 表示 | - | NATIVE/native → GraphQL null | ✅ |

---

## 九、数据流示意

```
[前端]
  currencyId ──► currencyIdToGraphQLTokenVariables ──► { chain, address }
                                                              │
                                                              ▼
[GraphQL]                              token(chain, address) ◄──┘
                                                              │
[QueryResolver] ──► resolveGraphQLTokenAddress ──► { isNative, addressForLookup }
                                                              │
         ┌────────────────────────────────────────────────────┼─────────────────────────────────┐
         ▼                                                    ▼                                 ▼
  unifiedDataSource                                    CacheKeys.token                    batchQueryTokensSimple
         │                                                    │                                 │
         └────────────────────────────────────────────────────┼─────────────────────────────────┘
                                                              ▼
                                                    getLocalToken(chain, address?)
                                                              │
                                                              ▼
                                                    Token { __typename, id, chain, address }
                                                              │
                                                              ▼
[响应]                                                  GraphQL Response
```

---

## 十、结论

数据流已梳理完毕，前后端约定一致，符合 fragments.ts 与 FRAGMENTS_BACKEND_ALIGNMENT.md 要求。
