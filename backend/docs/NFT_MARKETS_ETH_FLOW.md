# NFT markets(currencies: [ETH]) 数据流梳理

## 1. Schema 与前端查询

### Schema（server/src/graphql/schema.ts）

- **NftCollection**
  - `markets(currencies: [Currency!]!): [NftCollectionMarket!]`
- **NftCollectionMarket**
  - `floorPrice: TimestampedAmount`
  - `floorPricePercentChange(duration: HistoryDuration): TimestampedAmount`
  - `totalVolume`, `volume(duration)`, `sales`, `listings` 等
- **Currency** 枚举包含 `ETH`, `USD` 等。

### 前端使用 `markets(currencies: [ETH])` 的 GraphQL 文件

| 文件 | 用途 |
|------|------|
| `web/landing.graphql` | CollectionPromo：`markets(currencies: [ETH]) { floorPricePercentChange(duration: DAY) }` |
| `web/nft/CollectionSearch.graphql` | 集合搜索：`markets(currencies: [ETH]) { floorPrice { currency, value } }` |
| `web/nft/NftBalance.graphql` | 持仓：`collection.markets(currencies: [ETH]) { id, floorPrice { id, value } }` |
| `web/nft/TrendingCollections.graphql` | 热门集合：`markets(currencies: [ETH]) { floorPrice, volume, floorPricePercentChange, ... }` |
| `web/RecentlySearchedAssets.graphql` | 最近搜索：`markets(currencies: [ETH]) { floorPrice { currency, value } }` |

前端统一传 `currencies: [ETH]`，期望拿到以 **ETH** 计价的 floor 与涨跌幅。

---

## 2. 解析器层

**文件**: `server/src/graphql/resolvers/NftCollectionResolver.ts`

- **字段**: `NftCollection.markets`
- **参数**: `NftCollectionMarketsArgs` → `{ currencies: Currency[] }`（如 `['ETH']`）
- **逻辑**:
  1. 从 `parent.id` 或 `parent.collectionId` 取集合 ID。
  2. 调用 `getNftCollectionMarket(parent.id || parent.collectionId, currencies)`。
  3. 对返回的每个 market 做 `validateTimestampedAmount`（floorPrice、totalVolume、listings 等），过滤 NaN/Infinity/负数。
  4. 对异步字段（如 `floorPricePercentChange`）包一层 `createValidatedAsyncAmount`，保证返回格式符合 schema。
- **结果**: 返回 `NftCollectionMarket[]`，每个元素的 `floorPrice.currency` 与请求的某一 currency 一致（如 ETH）。

---

## 3. 服务层

### 3.1 nftService.getNftCollectionMarket(collectionId, currencies)

**文件**: `server/src/graphql/services/nftService.ts`

**流程**:

1. **解析 collectionId**  
   - 格式 `CHAIN:ADDRESS` 或单段 `ADDRESS`。  
   - 拆出 `chain`、`address`，缺 chain 时默认 `Chain.Ethereum`。

2. **取本地集合**  
   - `getLocalNftCollection(chain, address)`（localDataService，来自 localNfts.json 聚合）。  
   - 无集合则返回 `[]`。

3. **本地 floor 与货币**  
   - `floorPriceValue = localCollection.floorPrice?.value ?? 0`  
   - `floorPriceCurrency = normalizeNftCurrency(localCollection.floorPrice?.currency)`  
   - `normalizeNftCurrency`: 把 `"eth"`/`"ETH"` → `Currency.Eth`，`"usd"`/`"USD"` → `Currency.Usd`，缺省 `Currency.Eth`。

4. **按请求的每种货币各建一个 market**（`for (const requestedCurrency of currencies)`）  
   - **请求币 = 本地币**：`fpValue = floorPriceValue`，`fpCurrency = requestedCurrency`。  
   - **请求 ETH、本地 USD**：  
     - 调 `getPriceInUsdFromChainAndAddress(ChainEnum.Ethereum)` 得 ETH 的 USD 单价。  
     - `fpValue = floorPriceValue / ethPriceUsd`，`fpCurrency = Currency.Eth`。  
   - **请求 USD、本地 ETH**：  
     - 同上取 ETH 单价。  
     - `fpValue = floorPriceValue * ethPriceUsd`，`fpCurrency = Currency.Usd`。  
   - 其他货币组合当前跳过（`continue`）。

5. **每个 market 包含**  
   - `id`, `nftContracts`, `floorPrice`（TimestampedAmount，含 currency）, `owners`, `totalVolume`（totalVolume 的 currency 也经 `normalizeNftCurrency`）。  
   - `floorPricePercentChange(duration)`：调用 `getNftFloorPricePercentChange(chain, address, duration, fpCurrency, localCollection)`，保证返回的 `currency` 与该 market 的 `fpCurrency` 一致（ETH 或 USD）。  
   - `volume`, `volumePercentChange`, `sales`, `listings` 等暂无数据时返回 null 或空 async。

6. **ETH 单价复用**  
   - 同一请求内多次换算共用一个 `getEthPriceUsd()` 结果（内存缓存一次）。

**结果**: 返回的数组长度 = 能满足的 `currencies` 数量（如 `[ETH]` 且本地有 USD 或 ETH 则长度为 1，且 `floorPrice.currency === 'ETH'`）。

### 3.2 nftService.getNftCollectionFloorPrice(collectionId, currency)

**文件**: 同上

- 用于单次按币种查 floor（若其他地方直接调此接口）。  
- 逻辑与上面一致：本地 floor 的 currency 经 `normalizeNftCurrency`；若请求 currency 与本地不一致则用 `getPriceInUsdFromChainAndAddress(ETHEREUM)` 做 USD↔ETH 换算后返回。  
- 支持请求 `Currency.Eth` 且本地仅有 USD（或反之）。

### 3.3 nftFloorPriceService.getNftFloorPricePercentChange(chain, collectionAddress, duration, currency, localCollection?)

**文件**: `server/src/graphql/services/nftFloorPriceService.ts`

- 只负责「涨跌幅数值」；不关心计价币种换算，只把传入的 `currency` 原样写入返回的 `FloorPricePercentChangeResult.currency`。  
- 优先级：1）本地 `floorPricePercentChange`（按 duration 取 day/week/month）；2）Reservoir API（需 `RESERVOIR_API_KEY`）。  
- 由 `getNftCollectionMarket` 按每个 market 的 `fpCurrency`（ETH 或 USD）调用，保证前端拿到的 `floorPricePercentChange.currency` 与 `floorPrice.currency` 一致。

---

## 4. 本地数据来源

**文件**: `server/src/graphql/services/localDataService.ts`

- **getLocalNftCollections(chain)**  
  - 从 `getLocalNftsByChain(chain)` 聚合出集合；每个集合聚合 `floorPrice`（取各 NFT 的 floor 最小值）、`floorPricePercentChange` 等。  
  - 聚合时 `floorPrice.currency` 缺省为 `'ETH'`（与 NFT 场景常用 ETH 一致）。

- **getLocalNftCollection(chain, collectionId)**  
  - 在对应链的集合列表中按 `id` 或 `address` 查找，供 `getNftCollectionMarket` 使用。

---

## 5. 数据流小结（请求 markets(currencies: [ETH])）

```
前端 GraphQL
  markets(currencies: [ETH]) { floorPrice { value }, floorPricePercentChange(duration: DAY) { value } }
    ↓
NftCollectionResolver.markets
  getNftCollectionMarket(parent.id, ['ETH'])
    ↓
nftService.getNftCollectionMarket
  1. getLocalNftCollection(chain, address) → localCollection
  2. floorPriceCurrency = normalizeNftCurrency(local.floorPrice?.currency)  // ETH or USD
  3. requestedCurrency = ETH:
     - 若本地为 ETH → 直接使用 floor 值
     - 若本地为 USD → getPriceInUsdFromChainAndAddress(ETHEREUM) → floorETH = floorUSD / ethPriceUsd
  4. 每个 market 的 floorPricePercentChange(duration) 调用
     getNftFloorPricePercentChange(..., fpCurrency=ETH, localCollection)
    ↓
返回 [ NftCollectionMarket ]，其中 floorPrice.currency === 'ETH'，floorPricePercentChange.currency === 'ETH'
    ↓
NftCollectionResolver 做 validateTimestampedAmount / createValidatedAsyncAmount 后返回给前端
```

---

## 6. 优化与扩展（近期）

- **getBundle**：复用 `getRateToUsd(Currency.Eth)`，单一入口获取 ETH 价。
- **getPriceInUsdFromChainAndAddress**：Ethereum 与 **Polygon 原生币**在本地无价时均回退 CoinGecko 市场价。
- **getNftCollectionMarket**：通过 `getRateToUsd(requestedCurrency)` / `getRateToUsd(floorPriceCurrency)` 做任意货币换算，支持 **markets(currencies: [ETH])、[USD]、[MATIC]** 及组合；同请求内按 currency 缓存汇率，避免重复请求。
- **parseCollectionId**：统一解析 `collectionId`（`CHAIN:ADDRESS` 或 `ADDRESS`），减少重复逻辑。
- **normalizeNftCurrency**：支持 `MATIC`，与 schema Currency 对齐。

## 7. 关键点汇总

| 项目 | 说明 |
|------|------|
| **ETH 支持** | 请求 `currencies: [ETH]` 时，本地为 ETH 直接返回；本地为 USD 时用 ETH 单价换算成 ETH 后返回。 |
| **货币归一化** | 本地 JSON 可能为 `"eth"`/`"ETH"`/`"USD"`，统一用 `normalizeNftCurrency()` 转为 `Currency.Eth` / `Currency.Usd`。 |
| **ETH/MATIC 单价** | 统一走 `currencyService.getRateToUsd(Currency)`：优先本地，**无本地数据时自动回退 CoinGecko 实时市场价**。`getPriceInUsdFromChainAndAddress` 对 Ethereum/Polygon 原生币均有市场回退。 |
| **单请求多币种** | 支持一次请求 `[ETH, USD]`，返回两个 market，分别以 ETH、USD 计价（在支持 USD↔ETH 换算的前提下）。 |
| **floorPricePercentChange** | 百分比数值与币种无关；返回对象的 `currency` 由调用方传入的 `fpCurrency` 决定，与对应 market 的 floorPrice.currency 一致。 |
