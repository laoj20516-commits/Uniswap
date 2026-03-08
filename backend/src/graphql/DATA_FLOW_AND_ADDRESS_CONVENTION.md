# GraphQL 数据流与地址约定说明

## 一、核心原则

**「查询参数里面请求什么就跟着实际的参数去找什么」**

- 整条数据流（Resolver → Service → 数据层）**仅使用实际查询参数**进行缓存键生成与数据查找。
- **原生代币**在请求中表示为 `address: null`、`address: undefined` 或 `address: ''`，在缓存与数据层中**统一用空字符串 `''`** 表示，**不做** `getNativeAddress(chain)` 等约定转换。
- 数据源（如 `unifiedDataSource.json`、`localTokens.json`、`historicalPrice.json` 等）由维护方按**实际请求的 key**（如原生用 `''`）修正，服务端不在业务层做「请求 → 内部约定地址」的转换。
- 若后续需要「原生 → 原生货币」等展示或换算，由**专门工具函数**负责，不混入通用数据查找路径。

---

## 二、数据流概览

```
GraphQL 请求 token(chain, address)
    ↓
QueryResolver.token
  - 缓存键: CacheKeys.token({ chain, address })  → 原生时 address 为 undefined/''，键中为 ''
  - 查数据: batchQueryTokensSimple([{ chain, address }])  → 透传 address
    ↓
tokenBatchService
  - 结果 key: addressForKey = isNative ? '' : (query.address || '')
  - 查数据: getLocalToken(chain, address)  → 透传
    ↓
localDataService.getLocalToken(chain, address)
  - requestAddress = (address == null || trim === '') ? '' : address
  - addressesToTry = [lowerAddress]  → 仅用请求参数，不注入 getNativeAddress
    ↓
数据源 (JSON / 本地文件)
  - 按 (chain, requestAddress) 匹配，原生对应 key 为 ''
```

---

## 三、各层约定

### 3.1 缓存键（CacheKeyBuilder）

- **统一方法**：`addressForGraphQLCacheKey(chain, address)`
  - `address == null` 或 `''` 或 `isNativePlaceholder` 或 `isNative(address, chain)` → 返回 `''`
  - 否则：Solana 保持原样，EVM 小写。
- **使用处**：Token、TokenProject、TokenMarket、FeeData、ProtectionInfo、Pool 相关、Transaction 相关等所有「按 chain + address 建键」的缓存。
- **禁止**：在请求镜像类缓存键中使用 `normalizeAddress(chain, address)`（会转成 getNativeAddress，与约定不符）。

### 3.2 数据层（localDataService）

| 方法 | 入参 | 行为 |
|------|------|------|
| `getLocalToken(chain, address)` | `address: string \| null \| undefined` | `requestAddress = (address == null \|\| trim === '') ? '' : address`，仅用 `requestAddress` 查，不转 getNativeAddress。 |
| `getLocalHistoricalPrice(chain, tokenAddress)` | 同上 | `requestAddress = (tokenAddress == null \|\| trim === '') ? '' : tokenAddress`，用 `requestAddress` 查。 |
| `getLocalFeeData(chain, tokenAddress)` | `tokenAddress: string` | `addressesToTry = [lowerAddress]`，仅用传入地址，不注入 getNativeAddress 变体。 |

数据源中「原生」对应的 key 需与上述约定一致（如用 `''`），由数据源维护方保证。

### 3.3 服务层

| 服务 | 缓存键 / 查库用地址 | 说明 |
|------|---------------------|------|
| **tokenBatchService** | 结果 key：`addressForKey = isNative ? '' : (query.address \|\| '')`；查库透传 `address`。 | 与 CacheKeys.token 一致。 |
| **tokenProjectService** | `addressForCacheKey`：原生为 `''`；`getLocalProjectData(chain, tokenAddress)` 透传。 | 原生用 `''`。 |
| **tokenMarketService** | `addressForKey = addressForCacheKey(chain, tokenAddress)`（原生→`''`）；**数据查找**用 `addressForKey` 调 `getLocalTokenWithVariants(chain, addressForKey, ...)`。 | 缓存与查库统一用 `addressForKey`，避免 parent.address 为 "NATIVE" 时用错误 key 查。 |
| **feeDataService** | `addressForKey`：空/`'NATIVE'`→`''`，否则小写；缓存与 `fetchFeeDataFromLocalData` 均用 `addressForKey`。 | 支持原生 `''`，不做 0x 校验、不请求外部 API。 |
| **currencyService** | 查原生价格时用 `getLocalToken(chain, '')`、`getLocalHistoricalPrice(chain, '')`。 | 按实际请求语义用 `''`。 |

### 3.4 Resolver 层

- **QueryResolver.token**：透传 `address` 做缓存键与 `batchQueryTokensSimple`；pool fallback 用 `normalizedAddress = isNativeToken ? '' : (...)`；basic token 用 `getLocalToken(validatedChain, address)`，缓存键用 `addressForCacheKeyBasic`（原生为 `''`）。
- **Token 解析器（market / feeData / protection 等）**：传入的 `parent.address` 可能为 `NATIVE_CHAIN_ID` 或合约地址；`getTokenMarketData` / `getTokenFeeData` 内部已按「原生→`''`」处理缓存与查库，无需在解析器里再转。
- **TokenProjectsQueryResolver**：popular native 列表使用 `{ chain, address: '' }`，不再用 `getNativeAddress(chain)`。

### 3.5 取价用地址（Price Lookup）

- **统一工具**：`AddressValidator.getPriceAddress(chain, address)`（即 validation 中的 `getPriceFetchAddress`）。
- **语义**：根据「实际查询参数」(chain, address) 判断是否原生；原生时返回该链 wrapped native 地址（用于价格 API），非原生返回原 address。
- **使用处**：Token 解析器中 `validateAndNormalizeAddress` 等需要「取价用地址」的逻辑，仅通过 `getPriceAddress` 得到结果，不再直接使用 `getNativeAddress(chain)`。
- **注意**：取价用地址仅用于**调用价格相关 API**，不改变「按实际请求参数查缓存/本地数据」的约定。

---

## 四、validation 工具角色

- `resolveGraphQLTokenAddress`、`normalizeToken`、`getNativeAddress`、`getPriceFetchAddress` 等仍作为**通用工具**存在。
- **数据查找与缓存键**：不依赖 `getNativeAddress` 做「请求 → 查库 key」的转换，仅用实际请求参数（原生即 `''`）。
- **响应展示**：如需将原生表示为 NATIVE_CHAIN_ID 或其它前端约定，在返回前由业务层或专门工具处理，与查库 key 解耦。

---

## 五、相关文件索引

| 用途 | 文件 |
|------|------|
| 缓存键规则与 addressForGraphQLCacheKey | `utils/CacheKeyBuilder.ts` |
| 数据层 getLocalToken / getLocalHistoricalPrice / getLocalFeeData | `services/localDataService.ts` |
| Token 批量查询与 key 约定 | `services/tokenBatchService.ts` |
| Token 市场数据与 addressForKey 查库 | `services/tokenMarketService.ts` |
| FeeData 与 addressForKey | `services/feeDataService.ts` |
| Token 解析器与 getPriceAddress | `resolvers/Token_implements_IContract_Resolver.ts` |
| Query token / pool fallback / basic token | `resolvers/QueryResolver.ts` |
| getPriceFetchAddress | `utils/validation.ts` |

---

## 六、小结

- **缓存**：所有按 (chain, address) 的键统一用 `addressForGraphQLCacheKey`，原生为 `''`。
- **查数据**：整条链只用「实际查询参数」（null/空→`''`），不在中间层转成 getNativeAddress。
- **取价**：仅「取价用地址」走 `getPriceFetchAddress`，不改变查询方向与数据查找约定。
- **数据源**：由维护方按实际请求的 key（如原生 `''`）修正，与上述约定一致。
