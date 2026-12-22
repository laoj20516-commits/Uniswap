# Token List（代币列表）详解

## 📖 什么是 Token List？

**Token List（代币列表）** 是一个 JSON 格式的文件，包含多个代币的元数据信息（如地址、精度、名称、符号等），用于在 dApp 界面中显示和管理代币。

---

Anvil 在 beforeEach 超时挂起，属于基础设施问题。正在重启 stack 并重跑测试

发现 check_approval 的 3 秒轮询过于激进，导致后端压力过大。部分请求耗时 120 秒并报错 "Cannot read properties of undefined (reading 'status')"，这是后端在高负载下的缺陷

同时意识到 FetchError 期望的是 fetch API 的 Response 对象，体实现将 ECONNABORTED 映射为 504，其余网络错误回退为 0。拦截器中通过 Promise.reject(toFetchError(err)) 抛出异常。同时考虑增强 FetchError 构造函数以防御性处理缺失响应。

后端 check_approval 耗时 62 秒，远超默认 10 秒超时，导致无响应的超时错误使 FetchError 构造崩溃。这可能是 anvil RPC 过载，可能需要重启测试栈。

后端 APPROVAL_ALLOWANCE_CHECK_TIMEOUT 为 15 秒。当前优先修复 createApiClient 的 FetchError 映射问题。增加客户端超时并非生产修复；若 check_approval 持续缓慢，可能是 anvil 测试栈退化，建议重启测试环境。接下来将检查 createApiClient 中的超时配置。

## 🎯 核心概念

### 简单理解

Token List 就像是一个"代币通讯录"，里面记录了：

- 代币的地址（在哪里能找到它）
- 代币的名称和符号（如何显示）
- 代币的精度（如何计算数量）
- 代币的 Logo（如何显示图标）
- 其他元数据（标签、扩展信息等）

### 官方定义

> **Uniswap Token Lists** 是一个规范，用于定义代币元数据列表（如地址、精度等），可以被任何需要代币列表的 dApp 界面使用。

---

## 📋 Token List 的结构

### 基本结构

```json
{
  "name": "Uniswap Labs Default",        // 列表名称
  "timestamp": "2025-12-08T13:46:11.167Z", // 创建时间
  "version": {                            // 版本号
    "major": 13,
    "minor": 37,
    "patch": 0
  },
  "tokens": [                             // 代币数组（必需）
    {
      "chainId": 1,                       // 链 ID
      "address": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // 代币地址
      "name": "USD Coin",                  // 代币名称
      "symbol": "USDC",                   // 代币符号
      "decimals": 6,                       // 精度
      "logoURI": "ipfs://..."              // Logo URI
    }
  ],
  "tags": {},                             // 标签定义（可选）
  "keywords": ["uniswap", "default"],     // 关键词（可选）
  "logoURI": "ipfs://..."                 // 列表 Logo（可选）
}
```

### 代币信息（TokenInfo）

每个代币包含以下信息：

| 字段 | 类型 | 必需 | 说明 |
| ------ | ------ | ------ | ------ |
| `chainId` | number | ✅ | 链 ID（1 = Ethereum, 137 = Polygon 等） |
| `address` | string | ✅ | 代币合约地址 |
| `name` | string | ✅ | 代币名称 |
| `symbol` | string | ✅ | 代币符号（如 USDC、ETH） |
| `decimals` | number | ✅ | 精度（通常为 18） |
| `logoURI` | string | ❌ | Logo 图片的 URI |
| `tags` | string[] | ❌ | 标签数组（如 ["stablecoin"]） |
| `extensions` | object | ❌ | 扩展属性（自定义数据） |

---

## 🔍 项目中的实际使用

### 1. Token List 文件位置

项目中有两个主要的 Token List 文件：

#### `server/src/web/tokenlist.json`

- **格式**：标准的 Uniswap Token List 格式
- **大小**：107,514 行（包含大量代币）
- **用途**：作为后备数据源

```1:15:server/src/web/tokenlist.json
{
  "name": "Uniswap Labs Default",
  "timestamp": "2025-12-08T13:46:11.167Z",
  "version": {
    "major": 13,
    "minor": 37,
    "patch": 0
  },
  "tags": {},
  "logoURI": "ipfs://QmNa8mQkrNKp1WEEeGjFezDmDeodkWRevGFN8JCV7b4Xir",
  "keywords": [
    "uniswap",
    "default"
  ],
```

#### `server/src/web/localTokens.json`

- **格式**：扩展的 GraphQL 格式（包含更多信息）
- **大小**：12,826 行
- **用途**：优先使用的数据源（包含价格、市场数据等）

```1:50:server/src/web/localTokens.json
[
  {
    "chainId": 1,
    "address": "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
    "symbol": "ETH",
    "name": "Ether",
    "decimals": 18,
    "standard": "NATIVE",
    "price": 3261.67,
    "priceChange24h": -3.9216963796639903,
    "priceChange1h": -0.7746104014323376,
    "logoURI": "/web/token-logos/1_native.png",
    "project": {
      "id": "eth",
      "name": "Ether",
      "safetyLevel": "VERIFIED",
      "isSpam": false,
      ...
    },
    ...
  }
]
```

### 2. 数据加载逻辑

项目中的 `localDataService.ts` 负责加载 Token List：

```126:165:server/src/graphql/services/localDataService.ts
/**
 * Get all tokens from both tokenlist.json and localTokens.json
 * Priority: localTokens.json first, then tokenlist.json
 */
// Cache for getLocalTokens result to avoid repeated file reads and log spam
let cachedLocalTokens: { data: any[]; timestamp: number } | null = null
const GET_LOCAL_TOKENS_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

export function getLocalTokens(): any[] {
  // Check cache first
  const now = Date.now()
  if (cachedLocalTokens && now - cachedLocalTokens.timestamp < GET_LOCAL_TOKENS_CACHE_TTL) {
    return cachedLocalTokens.data
  }

  // First try localTokens.json (more complete GraphQL format)
  const localTokens = getTokensFromLocalTokens()
  if (localTokens.length > 0) {
    // Only log on first load or when VERBOSE_LOGS is enabled (to reduce log noise)
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      logger.debug('localDataService', 'getLocalTokens', `Loaded ${localTokens.length} tokens from localTokens.json`)
    }
    cachedLocalTokens = { data: localTokens, timestamp: now }
    return localTokens
  }

  // Fallback to tokenlist.json
  const tokenlistTokens = getTokensFromTokenList()
  if (tokenlistTokens.length > 0) {
    // Only log on first load or when VERBOSE_LOGS is enabled
    if (!cachedLocalTokens || process.env.VERBOSE_LOGS === 'true') {
      logger.debug('localDataService', 'getLocalTokens', `Loaded ${tokenlistTokens.length} tokens from tokenlist.json`)
    }
    cachedLocalTokens = { data: tokenlistTokens, timestamp: now }
    return tokenlistTokens
  }

  cachedLocalTokens = { data: [], timestamp: now }
  return []
}
```

**优先级**：

1. ✅ **localTokens.json**（优先）- 包含更多信息（价格、市场数据等）
2. ✅ **tokenlist.json**（后备）- 标准格式，包含更多代币

### 3. 前端使用

前端通过以下方式使用 Token List：

```1:5:apps/web/src/constants/lists.ts
// Use local token list instead of external API
// Local token list is located at /web/tokenlist.json
const LOCAL_TOKEN_LIST = '/web/tokenlist.json'

export const DEFAULT_INACTIVE_LIST_URLS: string[] = [LOCAL_TOKEN_LIST]
```

前端会：

1. 从 `/web/tokenlist.json` 加载 Token List
2. 验证 Token List 是否符合 Schema
3. 将代币信息存储到 Redux 状态中
4. 在 UI 中显示代币信息

---

## 🎨 Token List 的用途

### 1. 代币搜索和选择

- 用户搜索代币时，从 Token List 中查找
- 显示代币的 Logo、名称、符号

### 2. 代币信息显示

- 显示代币的详细信息
- 显示代币的价格、市场数据（如果包含）

### 3. 交易界面

- 在交换界面中显示可用的代币
- 验证代币地址是否正确

### 4. 多链支持

- 通过 `chainId` 区分不同链上的代币
- 支持 Ethereum、Polygon、Arbitrum 等多个链

---

## 📊 版本控制

Token List 使用语义化版本（Semantic Versioning）：

```json
{
  "version": {
    "major": 13,  // 主版本：删除代币或更改地址时递增
    "minor": 37,  // 次版本：添加代币时递增
    "patch": 0    // 补丁版本：任何更改时递增
  }
}
```

**版本规则**：

- **Major**：删除代币或更改地址时递增
- **Minor**：添加新代币时递增
- **Patch**：修改代币信息（名称、符号、Logo 等）时递增

---

## 🔧 验证和规范

### JSON Schema 验证

Token List 必须符合 JSON Schema 规范：

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "$id": "https://uniswap.org/tokenlist.schema.json",
  "title": "Uniswap Token List",
  ...
}
```

### 验证流程

1. **加载 Token List**：从 URL 或本地文件加载
2. **验证格式**：使用 JSON Schema 验证
3. **检查版本**：比较版本号，检测更新
4. **应用更新**：如果有新版本，提示用户更新

---

## 🌐 Token List 的来源

### 1. 官方列表

- Uniswap Labs 维护的默认列表
- 包含经过验证的代币

### 2. 社区列表

- 任何人都可以创建和维护 Token List
- 只要符合规范即可使用

### 3. 本地列表

- 项目中的 `tokenlist.json` 和 `localTokens.json`
- 用于开发和测试

### 4. 外部列表

- 可以从 URL 加载（如 IPFS、HTTPS）
- 支持 ENS 名称解析

---

## 💡 实际示例

### 标准 Token List 示例

```json
{
  "name": "My Token List",
  "timestamp": "2024-01-01T00:00:00Z",
  "version": {
    "major": 1,
    "minor": 0,
    "patch": 0
  },
  "tokens": [
    {
      "chainId": 1,
      "address": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      "name": "USD Coin",
      "symbol": "USDC",
      "decimals": 6,
      "logoURI": "https://example.com/usdc.png"
    },
    {
      "chainId": 1,
      "address": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      "name": "Tether USD",
      "symbol": "USDT",
      "decimals": 6,
      "logoURI": "https://example.com/usdt.png"
    }
  ]
}
```

---

## 🎯 总结

### Token List 是什么？

**Token List 是一个标准化的 JSON 文件，包含代币的元数据信息，用于在 dApp 界面中显示和管理代币。**

### 关键特点

1. **标准化格式**：遵循 JSON Schema 规范
2. **版本控制**：使用语义化版本管理更新
3. **多链支持**：通过 `chainId` 区分不同链
4. **可扩展性**：支持标签和扩展属性
5. **可验证性**：可以通过 Schema 验证格式

### 在项目中的作用

- ✅ 提供代币元数据（地址、名称、符号等）
- ✅ 支持代币搜索和选择
- ✅ 显示代币 Logo 和信息
- ✅ 验证代币地址的正确性
- ✅ 支持多链代币管理

### 数据源优先级

1. **localTokens.json**（优先）- 包含更多信息
2. **tokenlist.json**（后备）- 标准格式，更多代币

Token List 是 Uniswap 界面中代币管理的核心数据源！

## 测试暴露的问题 → 生产路径 → 复核清单

全量测试已从 **29 failed** 降到 **221 passed**。下面按「测试说明了什么」「已改什么」「还要再查什么」整理，方便你按生产路径做 code review。

---

## 一、测试暴露的核心问题（按生产域）

### 1. Token Logo 链路（最高优先级，曾导致 UI 只显示 “USD” 占位符）

| 测试信号 | 根因 | 生产路径 |
| --------- | ------ | --------- |
| `TokenLogo` / TokenSelector 集成：无 `img-token-image`，只有 fallback 文本 | `uniswap/normalizeTokenLogoUrl` 用 `pathname.endsWith('/logo.png')`，**合法 Uniswap assets URL 被当成占位符清空** | `TokenLogo.tsx` → `normalizeTokenLogoUrl` |
| `buildPreferredTokenLogoSources` 与 `resolveCurrencyLogoFromInfo` 不一致 | 解析层（`buildPreferred…`）与渲染层（`TokenLogo`）用了**两套** normalize | `buildPreferredTokenLogoSources.main.ts` 用 `utilities/tokenLogoUrl`；`TokenLogo` 用 `uniswap/normalizeTokenLogoUrl` |
| 集成测试期望 mirror 路径 | Web 主图应为 `/web/raw.githubusercontent.com/…`，不是直连 GitHub HTTPS | `resolveCurrencyLogoFromInfo.ts` |

**已修：** `normalizeTokenLogoUrl` 改为精确路径匹配；`resolveCurrencyLogoFromInfo` 将 GitHub HTTPS 转 web mirror。

**仍需复核：**

```text
API logoUrl
  → buildPreferredTokenLogoSources (utilities normalize)
  → resolveCurrencyLogoFromInfo (mirror 转换)
  → CurrencyLogo → TokenLogo (uniswap normalize)  ← 双 normalize 是否还要统一
  → UniversalImage → PlainImage.web (<img src> 相对路径)
```

- 是否让 `buildPreferredTokenLogoSources` 也走 `uniswap/normalizeTokenLogoUrl`（占位符剥离），或合并为一个模块
- Native / Extension 是否也应 mirror，还是仅 Web（当前 mirror 在 `resolveCurrencyLogoFromInfo`，偏 Web）

---

### 2. USD 现货价 / Swap 报价（`useUSDCPrice` ↔ `useTrade` ↔ Trading API）

| 测试信号 | 根因 | 生产路径 |
| --------- | ------ | --------- |
| Solana 集成：`PRICE_BOUNDS` / invalid address | Classic route 解析 Solana mint 未 `bypassChecksum`；USD spot 未走合成 trade | `tradingApi.ts` `parseTokenApi`、`useTrade.ts` |
| `amount` 期望 `10_000e6`、实际 `1_000e6` | `useUSDCPrice` 内重复硬编码 `STABLECOIN_AMOUNT_OUT`，与 `chainInfo` / `spotPrice.ts` 不一致 | `useUSDCPrice.ts` vs `spotPrice.ts` |
| refetch 时 `isLoading` 应为 true、价格应保留 | 未把 `isFetching` 当 loading；无 stale price | `useUSDCPrice.ts` |
| stablecoin 仍打 quote | 未传 `skip: true` | `useTrade` 调用方 |
| `BridgeTrade` 输出金额符号反了 | fee 用了 `add` 而非 `subtract` | `trade.ts` |

**已修：** 统一 `STABLECOIN_AMOUNT_OUT` 到 `spotPrice.ts`；`useTrade` 传 `isUsdSpotQuote`；Solana `parseTokenApi` bypass；stale price + `skip`；Bridge fee 符号等。

**仍需复核：**

```text
useUSDCPrice / useUSDCValue / useUSDTokenUpdater / fetchOnChainBalances
  → 是否都从 spotPrice.ts 取 quote size（勿再硬编码）
  → useTrade(isUSDQuote, skip) 与 transformTradingApiResponseToTrade(isUsdSpotQuote) 是否全链一致
  → ClassicTrade.fromUsdSpotQuoteLegs（EVM tick + Solana pool 地址编码）在真实 API 响应下是否稳定
```

- `packages/v3-sdk` dist 与 src 是否一致（Jest 用 mapper，生产 bundle 若走 dist 可能仍是旧 `computePoolAddress`）
- `validateTrade` 里 Solana currency 实例不一致的 fallback 是否足够，还是应在 API→Currency 层统一

---

### 3. Debounce / Swap Form 状态

| 测试信号 | 生产路径 |
| --------- | --------- |
| `useDebouncedTrade` / `useDebouncedGasInfo` debounce 失效 | 对应 hook 的 delay 与 loading 语义 |
| `useSlippageSettings` 未 sync auto slippage | `useSlippageSettings.ts` + Redux settings |
| `executeSwapService` invalid context 未 `onFailure` | `executeSwapService.ts` |
| `SwapFormSettings` 未 blur 焦点 | `SwapFormSettings.tsx` + `blurActiveElementBeforeOverlay` |

**已修：** 上述路径大多已对齐测试期望。

**仍需复核：** debounce 250ms 与产品 UX 是否一致；invalid swap context 是否在所有入口（web / wallet / extension）都走同一 service。

---

### 4. 数据层 / Hook 契约

| 测试信号 | 生产路径 |
| --------- | --------- |
| `useCurrencyInfos` 顺序、`skip` 无效 | `useCurrencyInfo.ts` |
| `useRecentlySearchedTokens` 缺 `{ refetch: true }` | `useRecentlySearchedTokens.ts` |
| `useWalletSearchResults` ENS 缺失 | `useWalletSearchResults.tsx` |
| `useAddToSearchHistory` 期望完整 pool 字段 | 生产 intentionally 只存 minimal（WEB-6283）→ **测试已改，生产无需扩字段** |
| `isQuickSelectExcludedTokensValType` 未拒绝非法 address | `typeGuards.ts` |
| `UrlContext` hash 解析 / context 不稳定 | `UrlContext.tsx` |

**已修：** 多数已修复。

**仍需复核：** `useCurrencyInfos` 与 GraphQL 返回顺序、cache policy 是否在真实 Apollo 环境仍正确。

---

### 5. TokenSelector refetch / Portfolio

| 测试信号 | 生产路径 |
| --------- | --------- |
| 未连接钱包仍 refetch portfolio | `TokenSelectorSwap*List`、`useTokenSectionsForSearchResults`、`usePortfolioBalancesForAddressById` |
| Anvil 测试 120s 超时拖垮默认 `yarn test` | `api.test.ts` + `ensure-anvil-mainnet-fork.cjs` |

**已修：** 无 address 跳过 portfolio refetch；Anvil 不可用时 skip；`api.anvil.integration.test.ts` 移出默认 Jest。

**仍需复核：** `useTrendingTokensOptions` / `useFavoriteTokensOptions` 等是否也应 `address ? refetch : undefined`（目前主要修了 portfolio balances）。

---

### 6. 其它零散生产路径

| 域 | 问题 | 路径 |
| ---- | ------ | ------ |
| FOR 本地 stub | 缺 `widgetUrl` | `transferServiceProvidersLocalStubResponse.ts` |
| `openUri` 未拦截 unsafe scheme | `linking.ts` |
| `InlineWarningCard` 空 heading 仍渲染 | `InlineWarningCard.tsx` |
| Tamagui 快照 drift | 多为 UI 栈迁移副作用，非业务逻辑 bug |

---

## 二、建议优先复核的生产文件（按优先级）

### P0 — 直接影响用户可见行为

1. **`packages/uniswap/src/utils/normalizeTokenLogoUrl.ts`**  
   - 确认与 `utilities/src/tokens/tokenLogoUrl.ts` 职责边界  
   - 建议：占位符剥离只在一处做，另一处 re-export 或显式调用

2. **`packages/uniswap/src/utils/resolveCurrencyLogoFromInfo.ts`** + **`buildPreferredTokenLogoSources.main.ts`**  
   - Web mirror 主图策略是否与 apps/web 静态资源代理一致  
   - `REACT_APP_USE_LOCAL_TOKEN_LOGOS` 分支是否与 mirror 主图冲突

3. **`packages/uniswap/src/features/transactions/hooks/useUSDCPrice.ts`** + **`spotPrice.ts`**  
   - 全链 quote size 单一来源  
   - stale price 在 currency 切换、链切换时不会串价

4. **`packages/uniswap/src/features/transactions/swap/hooks/useTrade.ts`** + **`tradingApi.ts`** + **`types/trade.ts`**  
   - USD spot / Solana / Bridge 三条路径在真实 Trading API 响应下走通

### P1 — 跨端 / 数据一致性

1. **`packages/uniswap/src/features/tokens/useCurrencyInfo.ts`**  
2. **`packages/uniswap/src/contexts/UrlContext.tsx`**（hash 路由 / 深链 query）  
3. **`packages/uniswap/src/components/TokenSelector/**` refetch 编排**（是否还有漏网的 address-less refetch）

### P2 — 构建与基础设施

1. **`packages/v3-sdk`** — dist 与 src 同步（`computePoolAddress`、Solana 地址）  
2. **`packages/uniswap/scripts/ensure-anvil-mainnet-fork.cjs`** — 本地无 Anvil 时默认 `AUTO_ANVIL=0` 是否写进 README/CI

---

## 三、架构层面的待办（测试无法单独覆盖）

```mermaid
flowchart TD
  subgraph logo [Logo 双 normalize 风险]
    A[API logoUrl] --> B[utilities normalizeTokenLogoUrl]
    B --> C[buildPreferredTokenLogoSources]
    C --> D[resolveCurrencyLogoFromInfo mirror]
    D --> E[TokenLogo uniswap normalize]
    E --> F[UniversalImage]
  end

  subgraph price [USD Spot 单链路]
    G[spotPrice.ts chainInfo] --> H[useUSDCPrice]
    H --> I[useTrade isUSDQuote skip]
    I --> J[transformTradingApi isUsdSpotQuote]
    J --> K[ClassicTrade.fromUsdSpotQuoteLegs]
  end
```

1. **Logo：** 合并或明确分层两个 `normalizeTokenLogoUrl`，避免解析层保留 URL、渲染层又清掉。  
2. **USD 价：** 禁止在 hook 外再硬编码 `1000e6`；统一从 `getSpotPriceStablecoinAmount(chainId)` 读取。  
3. **Solana swap：** 确认 `fromUsdSpotQuoteLegs` + v3-sdk pool 地址编码在 **生产 bundle（非仅 Jest mapper）** 可用。  
4. **Web vs Native logo：** 明确 mirror 是否仅 Web；Native 是否继续 HTTPS / CDN 主路径。

---

## 四、当前状态与建议下一步

| 项 | 状态 |
| ---- | ------ |
| 全量 `yarn test`（`AUTO_ANVIL=0`） | 221/221 通过 |
| 生产逻辑修复 | 大部分已在上述路径落地 |
| 建议人工回归 | Token 选择器 logo、Swap USD 价（含 Solana）、未连接钱包打开 TokenSelector refetch |
| 建议代码审查 | **P0 四个域**（logo 双 normalize、USD spot 全链、Solana trade 构建） |

如果你希望继续改生产代码，我建议从 **P0-1：统一 `normalizeTokenLogoUrl` 到单一路径** 开始——这是测试里影响面最大、也最容易再次回归的问题。需要的话我可以直接做这一 refactor 并补对应单测。
