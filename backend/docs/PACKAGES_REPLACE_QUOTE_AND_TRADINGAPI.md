# packages 目录下可替换 quoteService / tradingApi 的现有包

说明：packages 下的包为本地包，可从**源文件**直接导入实现精准对齐。  
本文档针对 `server/src/services/quoteService.ts` 与 `server/src/routes/tradingApi/index.ts` 中使用的服务/数据，列出哪些可由现有包**直接替换**或**从源导入**。

---

## 一、已从 packages 来的（可直接从源导入）

| 用途 | server 当前 | 包/源路径 | 说明 |
|------|-------------|-----------|------|
| **Trading API 类型** | `server/src/types/tradingApi.ts` | `packages/uniswap/src/data/tradingApi/__generated__/models/*` | 已通过 sync 从 uniswap 生成类型同步；可改为直接从包源导入，保证与前端一致。 |
| **ChainId / Currency** | 部分用 `@laotl5342/sdk-core` | `packages/sdk-core`（或 `@laotl5342/sdk-core`） | orderService、exploreStatsService 等已用；quote 相关链/币解析可从 sdk-core 源导入统一。 |

---

## 二、可直接用包替换的服务/数据源

### 1. token-list-bridge-utils（@laotl5342/token-list-bridge-utils）

| 替换对象 | server 当前 | 包内实现 | 说明 |
|----------|-------------|----------|------|
| **quote 用 token 数据** | `quoteService.blockchain` 里 `getTokenInfo` 用 `getLocalToken(chain, lookupAddress)` | `getTokenList(path)` + 按 `chainId`/`address` 过滤 | 与 swappable/bridgeInfo 一致：**只从 chainified list（tokenlist.json）取**；server 已在 `swappableTokensSameChain` 用该包，可抽成「quote 用 token 服务」仅依赖此包 + chainified list 路径。 |
| **swappable tokens 列表** | `swappableTokensSameChain` 已用 | `getTokenList(path)` | 已实现，无需再改。 |
| **bridgeInfo** | `bridgeInfo.ts` 已用 `getTokenFromChainifiedListByAddress`（内部用该包 getTokenList） | 同上 | 已实现。 |

**结论**：quote 所需的「按 chainId+address 取 token（decimals/symbol/name）」可由**独立服务**从 `token-list-bridge-utils` 的 `getTokenList` + 同一 chainified list 路径构建，**不再依赖 localDataService.getLocalToken**。

### 2. packages/uniswap 源文件（与前端单源一致）

| 替换对象 | server 当前 | 包内源路径 | 说明 |
|----------|-------------|-----------|------|
| **NATIVE_ADDRESS_FOR_TRADING_API** | `server/constants/chainAddresses.js` | `packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` | 前端同一常量；server 可从 uniswap 源导入，保证请求/响应语义一致。 |
| **链地址 / WETH 等** | `server/constants/chainAddresses.js`、`quoteService.addresses` | `packages/uniswap/src/features/chains/chainInfo.ts` 等 | 若需与前端链配置完全一致，可从 uniswap 源导入 getNativeAddress、getWrappedNativeAddress 等（注意 server 为 Node、uniswap 含 React/浏览器依赖，可只抽离纯数据/工具再在 server 用）。 |

**注意**：uniswap 包含 UI/React 依赖，server 通常只适合做**类型 + 常量 + 纯工具**的从源导入；链信息若在 uniswap 里耦合了前端环境，可保留 server 自己的 `chainAddresses`，仅对齐常量（如 NATIVE_ADDRESS_FOR_TRADING_API）。

---

## 三、不能由 packages「替换」的部分（server 独有实现）

| 模块 | 说明 |
|------|------|
| **generateQuote / buildRouteAndQuote** | 服务端**实现**报价与路由；packages/uniswap 的 `TradingApiClient` 是**调用**该 API 的客户端，不能反过来替换 server 逻辑。 |
| **quoteService.orderUtils**（订单编码、Dutch/Priority 等） | 服务端订单生成与编码，无对等包可替换。 |
| **quoteService.addresses**（Permit2、Reactor、Cosigner 等链上地址） | 服务端配置与链地址，可与前端对齐常量来源，但实现仍在 server。 |
| **poolService / getPoolsFromLocalData / fetchPoolsFromSubgraph** | 池子数据来源为 server 子图/本地数据，无包可替代。 |
| **currencyService / getPriceInUsdFromChainAndAddress** | 价格与 derivedETH 逻辑在 server，无包可替代。 |
| **tradingApi/index.ts 路由与 handler** | Express 路由、请求校验、调用 generateQuote 等，必须保留在 server。 |

---

## 四、建议的「替换」实施顺序（✅ 1 已实现）

1. **quote 用 token 数据** — **已实现**  
   - 已新建 `server/src/services/quoteDataService.ts`，**仅**依赖：  
     - `getTokenFromChainifiedListByAddress` / `getAllTokensFromChainifiedList`（swappableTokensSameChain，同 chainified list 路径）  
     - `resolveAddressForBridgeInfoLookup`（bridgeInfo）  
   - `quoteService.blockchain.getTokenInfo` 优先级 1 已改为调用 `quoteDataService.getTokenInfoForQuote`，**不再使用 getLocalToken**。  
   - `quoteService.ts` 桥接报价中 tokenOut 价格已改为仅用 `getTokenPriceUSDForQuote`，**不再使用 getLocalToken**。  
   - `quoteService.addresses.getActualChainIdForWormholeToken` 已改为调用 `quoteDataService.getTokensForQuote()`，**不再使用 getLocalTokens**。

2. **常量与类型**  
   - `NATIVE_ADDRESS_FOR_TRADING_API`：从 `packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` 导入（或通过 server 的 sync 脚本同步该常量）。  
   - Trading API 类型：已从 `packages/uniswap/.../__generated__` 同步；可统一改为从包名/源路径直接 import，避免重复定义。

3. **链/币解析**  
   - 需要与前端完全一致时，ChainId/Currency 相关逻辑从 `@laotl5342/sdk-core` 或 packages 对应源导入；注意 server 已有 `chainAddresses` 与 `currencyResolver`，可只替换「与前端约定一致」的部分。

---

## 五、包与路径速查

| 包名 | 路径 | 常用导出 |
|------|------|----------|
| **@laotl5342/token-list-bridge-utils** | `packages/token-list-bridge-utils` | `getTokenList`, `chainify`, `verifyExtensions` |
| **@laotl5342/token-lists** | `packages/token-lists` | TokenList / TokenInfo 类型 |
| **@laotl5342/sdk-core** | `packages/sdk-core` | ChainId, Currency, Token 等 |
| **packages/uniswap Trading API** | `packages/uniswap/src/data/tradingApi/__generated__` | QuoteRequest, QuoteResponse, ChainId 等 |
| **packages/uniswap 前端常量** | `packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` | NATIVE_ADDRESS_FOR_TRADING_API |

以上包均为本地包，可从**源文件**直接 import（例如 `from '@laotl5342/token-list-bridge-utils'` 或相对路径到 `packages/xxx/src/...`）实现精准一致。
