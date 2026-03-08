# convert：derivedETH + bundle 公式与调用链

本文档基于 `convertDataApiService.ts` 与 `currencyService.ts` 的实现，列出 **协议级 convert 模型**、**具体公式** 与 **完整调用链**。

---

## 〇、分层模型（为什么 convert 不能用 routing）

| 层级 | 含义 | 属性 |
|------|------|------|
| **Routing** | 执行层 | 受流动性、滑点、金额影响；可执行价格 |
| **Convert** | 行情层 | 稳定、快速、无滑点、与池子瞬时流动性无关；大额不改变价格 |

convert 的语义是：**在当前行情价格下，fromAmount 等值于多少 toCurrency**。

- ❌ 不是可执行价格，不考虑滑点、路径、流动性。
- ✅ 使用 derived 价格体系，纯价格解析器。

```
          ┌──────────────┐
          │   Routing    │  ← 执行层
          └──────────────┘
                 ▲
                 │
          ┌──────────────┐
          │   Convert    │  ← 行情层
          └──────────────┘
                 ▲
                 │
          ┌──────────────┐
          │ derivedETH   │  ← 价格核心（convert 真正只依赖此）
          └──────────────┘
                 ▲
                 │
          ┌──────────────┐
          │   Pools      │  ← 链上/本地真实数据
          └──────────────┘
```

---

## 一、设计前提

- **Data API 模型**：`tokenPriceUSD = token.derivedETH × bundle.ethPriceUSD`。
- **convert 核心公式（加密货币 ↔ 加密货币）**：`toAmount = fromAmount × (fromDerivedETH / toDerivedETH)`；**ethPriceUSD 在比例中约掉**，convert 真正只依赖 `token.derivedETH`。
- **Native**：在 Data 层统一成 WrappedNative 查 derivedETH（否则体系断裂）；WETH.derivedETH = 1。
- **稳定币**：不硬编码 1 USD，`derivedETH = priceUSD/ethPriceUSD`（≈ 1/ethPriceUSD），或由池子/数据得出。
- **bundle**：用于在 **解析** derivedETH 时（priceUSD/ethPriceUSD）；法币路径仍经 USD 中转。

---

## 二、derivedETH 定义（resolveDerivedETH）

**语义**：1 单位该货币等价多少 ETH（`tokenPriceUSD = derivedETH × ethPriceUSD`）。

| 条件 | derivedETH |
|------|------------|
| **USD / 法币** | `0`（走法币分支，不参与 derivedETH 比例） |
| **Native**（ETH/MATIC 或 chain 有且 address 空） | 用 **WrappedNative 地址** 查价：`getWrappedNativeAddressByChain(chain)` → `getPriceInUsdFromChainAndAddress(chain, wrappedAddr)` → `priceUSD/ethPriceUSD`；无价格时回退 `1`（WETH ≈ 1） |
| **ERC20/稳定币**（chain + address） | `priceUSD / ethPriceUSD`；稳定币即 ≈ 1/ethPriceUSD；无价格或 ≤0 则 `0` |
| **其他法币枚举** | `0` |

**无 chain 时**：ETH → Ethereum，MATIC → Polygon，再按上表用 WrappedNative 查价。

**代码位置**：`server/src/graphql/services/convertDataApiService.ts` 的 `resolveDerivedETH()`。

---

## 三、具体公式

记：

- `fromAmount = { currency, value, chain?, address? }`
- `toCurrency`（及可选的 `toChain`, `toAddress`）
- `ethPriceUSD = Number(bundle.ethPriceUSD)`
- `fromDerivedETH = resolveDerivedETH(fromAmount.currency, ethPriceUSD, fromAmount.chain, fromAmount.address)`
- `toDerivedETH = resolveDerivedETH(toCurrency, ethPriceUSD, toChain, toAddress)`

### 3.1 from → USD（fromUSD）

| 分支 | 公式 |
|------|------|
| **from 为 USD** | `fromUSD = fromAmount.value` |
| **fromDerivedETH === 0**（法币） | `fiatUsdPerUnit = getFiatUsdPerUnit(fromAmount.currency)`；有有效值则 `fromUSD = fromAmount.value * fiatUsdPerUnit`，否则 `fromUSD = 0` |
| **from 为加密货币**（fromDerivedETH > 0） | `fromUSD = fromAmount.value * fromDerivedETH * ethPriceUSD` |

即：

- **USD**：直接用金额。
- **法币**：金额 × 法币兑 USD 汇率。
- **加密货币**：金额 × derivedETH × ETH 单价（USD）。

### 3.2 USD → to（toValue）

| 分支 | 公式 |
|------|------|
| **to 为 USD** | `toValue = fromUSD` |
| **toDerivedETH === 0**（法币） | `fiatUsdPerUnit = getFiatUsdPerUnit(toCurrency)`；有有效值则 `toValue = fromUSD / fiatUsdPerUnit`，否则 `toValue = 0` |
| **to 为加密货币**（toDerivedETH > 0） | `toValue = fromUSD / (toDerivedETH * ethPriceUSD)` |

即：

- **目标为 USD**：结果就是 fromUSD。
- **目标为法币**：fromUSD ÷ 法币兑 USD 汇率。
- **目标为加密货币**：fromUSD ÷ (toDerivedETH × ETH 单价)。

### 3.3 小结（纯加密货币 ↔ 加密货币）

当 from/to 均为加密货币（`fromDerivedETH > 0` 且 `toDerivedETH > 0`）时，**实现直接使用比例**，不经过 USD：

```
toValue = fromAmount.value × (fromDerivedETH / toDerivedETH)
```

ethPriceUSD 被约掉，**convert 核心只依赖 derivedETH**。法币或 USD 参与时仍经 USD 中转（见 3.1、3.2）。

---

## 四、完整调用链

### 4.1 从 GraphQL 到 convert resolver

```
HTTP POST /v1/graphql
  → server/src/graphql/server.ts (Apollo executeHTTPGraphQLRequest)
  → resolvers.Query.convert
  → server/src/graphql/resolvers/QueryResolver.ts 的 convert (约 6231–6431 行)
```

在 `QueryResolver.convert` 内（缓存未命中时）：

```
QueryResolver.convert
  → convertUsingDerivedETHAndBundle(conversionInput)
  → server/src/graphql/services/convertDataApiService.ts 的 convertUsingDerivedETHAndBundle()
```

### 4.2 convertDataApiService.convertUsingDerivedETHAndBundle 内部

```
convertUsingDerivedETHAndBundle(input)
├── fromAmount.value === 0  → return { currency: toCurrency, value: 0 }
├── getBundle()  → ethPriceUSD（用于 resolveDerivedETH 内 priceUSD/ethPriceUSD）
├── resolveDerivedETH(from...) 与 resolveDerivedETH(to...)
├── 若 fromDerivedETH > 0 且 toDerivedETH > 0  → toValue = fromAmount.value × (fromDerivedETH / toDerivedETH)  （纯比例，行情层）
├── 否则（含 USD/法币）→ 经 USD 中转，getFiatUsdPerUnit 等
└── return { currency: toCurrency, value: toValue }
```

### 4.3 resolveDerivedETH 内部（convertDataApiService）

```
resolveDerivedETH(currency, ethPriceUSD, chain?, address?)
├── currency === USD  → return 0
├── 无 chain 时  → getDefaultChainAndAddressForCurrency(currency) 得到 effectiveChain / effectiveAddress
├── Native（链原生）→ getWrappedNativeAddressByChain(chain)  → getPriceInUsdFromChainAndAddress(chain, wrappedAddr)
│   └── 有有效 priceUSD  → return priceUSD/ethPriceUSD；否则 return 1
├── chain + address 均有  → getPriceInUsdFromChainAndAddress(chain, address)  → return priceUSD/ethPriceUSD 或 0
└── 其他法币  → return 0
```

### 4.4 currencyService 提供的三个入口

| 函数 | 作用 | 被谁调用 |
|------|------|----------|
| **getBundle()** | 返回 `{ ethPriceUSD: string }`；仅用现有计算逻辑（本地/市场数据），无市场价时 return null（不注入默认值）；有缓存 | convertUsingDerivedETHAndBundle |
| **getPriceInUsdFromChainAndAddress(chain, address)** | 按链+地址返回该代币/原生币的 USD 单价；原生无价时用 config 默认 | resolveDerivedETH（当 chain+address 存在时） |
| **getFiatUsdPerUnit(currency)** | 1 单位法币 = X USD；USD 返回 1，ETH/MATIC 返回 null；其余优先缓存/API，否则 DEFAULT_FIAT_TO_USD | convertUsingDerivedETHAndBundle（from/to 为法币时） |

**getBundle 内部**（`currencyService.ts`）：

```
getBundle()
├── 读缓存 CacheKeyBuilder.CURRENCY_ETH_BUNDLE_KEY（currency:ETH，与 schema Currency(ETH)、前端 address: 'ETH' 对齐）→ 有则 return
├── getCryptoPriceFromLocalData(Currency.Eth)  → 本地 ETH 价（getLocalToken + market.price.value）
├── 若无 → getPriceInUsdFromChainAndAddress(ChainEnum.Ethereum, null)  → 同上，原生 ETH 价
├── 若有有效 ethPrice → setCached + return { ethPriceUSD: String(ethPrice) }
└── 否则 return null（不注入默认值，convert 会 PRICE_NOT_AVAILABLE）
```

**getPriceInUsdFromChainAndAddress 内部**：

```
getPriceInUsdFromChainAndAddress(chain, address?)
├── AddressValidator.parseCurrency(chain, address)  → 得到 tokenAddress、isNative
├── getLocalToken(chain, tokenAddress)  → localDataService
├── 有 localToken 且 market?.price?.value 或 price 有效 → return 该 price
└── 若无价格则 return null（不注入默认值）
```

---

## 五、数据流小结

1. **bundle.ethPriceUSD**：仅用于 **解析** derivedETH（`priceUSD/ethPriceUSD`）及法币↔USD 路径；加密货币↔加密货币时比例中约掉。
2. **加密货币 derivedETH**：`resolveDerivedETH` → Native 用 WrappedNative 地址查价；代币/稳定币用 `getPriceInUsdFromChainAndAddress(...) / ethPriceUSD`。
3. **convert 核心**：当双方均为加密货币时 `toValue = fromAmount.value × (fromDerivedETH / toDerivedETH)`；含 USD/法币时经 USD 中转。
4. **返回值**：`QueryResolver.convert` 将结果包装成 `Amount { id, currency, value }` 并写回 convert 缓存（含 TTL）。

以上即协议级「convert = 行情层、只依赖 derivedETH」的公式与调用链。

---

## 六、可选增强（行情层专业化）

若需将 convert 提升至 DEX Aggregator 级行情层，可考虑：

- 价格缓存（5–10 秒）— 已有短期缓存，可调 TTL。
- 低流动性池过滤：解析 derivedETH 时排除低 TVL 池。
- 多池加权均价：同一代币多池时按流动性加权。
- TWAP 平滑：对 derivedETH 做时间加权平均，减少瞬时波动。
