# 子图探活与 Bundle 价格接入说明

本文档说明哪些脚本适合加入「子图探活」或「读 bundle 价格」步骤，以及建议的插入位置与实现方式。

---

## 一、子图探活（Probe）

在大量拉取数据前，先用轻量查询确认子图可用，失败时可跳过该链或提前告警，避免长时间超时。

### 1. `generateLocalPoolsData.ts`

| 项目 | 说明 |
|------|------|
| **建议位置** | `fetchPoolsForChain()` 内，在 `createChainApolloClient(chain, protocolVersionEnum)` 之后、第一次 `chainClient.query(GET_TOP_V2_PAIRS_QUERY)` 之前 |
| **探活对象** | 仅 **V2** 时：用 `GET_V2_FACTORIES_AND_BUNDLES_*_QUERY`（见 protocolQueries.ts）`variables: { first: 1 }` 探活；V3/V4 无 factories/bundles，可用 `GET_SUBGRAPH_META_QUERY`（_meta.block）或直接拉 pools，失败再按现有逻辑处理 |
| **实现要点** | 若 V2 探活失败：`logger.debug('V2 subgraph probe failed for ' + chain)` 并返回 `[]`，避免后续 GET_TOP_V2_PAIRS 长时间挂起 |

### 2. `generateLocalTransactionsData.ts`

| 项目 | 说明 |
|------|------|
| **建议位置** | `fetchTransactionsForChain()` 内，在 `createChainApolloClient(chain, ProtocolVersionEnum.V2)` 之后、`fetchV2Transactions()` 之前 |
| **探活对象** | 仅对 **V2**：用 `GET_V2_FACTORIES_AND_BUNDLES_*_QUERY`（variables: { first: 1 }）探活；V3/V4 可用 `GET_SUBGRAPH_META_QUERY` 或保持现状 |
| **实现要点** | V2 探活失败则跳过该链 V2 拉取，不阻塞 V3/V4 |

### 3. `generateHistoricalVolumeData.ts` / `generateHistoricalTVLData.ts` / `generateHistoricalPriceData.ts`

| 项目 | 说明 |
|------|------|
| **建议位置** | 主循环「按 chain 处理」前，对该 chain 的 V3 client 执行一次轻量查询 |
| **探活对象** | V3 子图无 factories/bundles，用 `GET_SUBGRAPH_META_QUERY`（_meta { block { number } }）即可 |
| **实现要点** | 探活失败可记入 `subgraphErrorCount` 或直接跳过该链，避免对不可用子图反复重试 |

### 4. `updateStablecoinTVL.ts`

| 项目 | 说明 |
|------|------|
| **建议位置** | `for (const [chain, tokens] of tokensByChain.entries())` 内，在 `createChainApolloClient(chain)` 之后、`findTokenIdForVolume` 之前 |
| **探活对象** | 使用 V3 子图时用 `GET_SUBGRAPH_META_QUERY`；若该链有 V2 且需从 V2 取数，可用 `GET_V2_FACTORIES_AND_BUNDLES_*_QUERY` |
| **实现要点** | 探活失败则 `continue` 该 chain，避免整链超时 |

### 5. `syncFromSubgraphToUnified.ts` / `consolidateDataSource.ts`

| 项目 | 说明 |
|------|------|
| **建议位置** | 每个 chain 创建 client 后、大批量 query 前 |
| **探活对象** | 与上述一致：V2 用 factories+bundles，V3/V4 用 _meta |
| **实现要点** | 探活失败可跳过该链或打日志，防止长时间卡住 |

---

## 二、读 Bundle 价格（V2 原生币 USD 价）

仅 **V2 子图** 有 `bundles { ethPriceUSD | nativePriceUSD | maticPriceUSD }`。需要「链原生币 USD 价格」且希望从子图取的脚本可接入。

### 1. `updateStablecoinTVL.ts`

| 项目 | 说明 |
|------|------|
| **是否需要** | 可选。当前用 CoinGecko 等取 native 价格；若希望部分链改用子图，可对 V2 链调用 `GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY`（或 NATIVE/MATIC 按链选）读 `bundles[0].ethPriceUSD` 等 |
| **建议位置** | 在「按 chain 处理」时，若需该链原生币价格且未从 CoinGecko 拿到，再调一次 V2 子图 bundle 查询 |
| **链与字段** | Polygon → `GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY`；Unichain Sepolia / 以太坊等 → `GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY`；其余可用 `GET_V2_FACTORIES_AND_BUNDLES_NATIVE_QUERY`（若子图支持） |

### 2. `generateLocalPoolsData.ts`

| 项目 | 说明 |
|------|------|
| **是否需要** | 一般不需要。池数据已有 reserveUSD/volumeUSD；仅当后续要「用原生币价格做额外换算」时再考虑读 bundle |

### 3. 其他脚本

`generateHistoricalVolumeData` / `generateHistoricalTVLData` / `generateHistoricalPriceData` 使用 V3 子图（tokenDayDatas 等），不涉及 V2 bundles；若未来有脚本需要「仅从 V2 子图取原生币价格」再在对应脚本内按链选用上述三个 GET_V2_FACTORIES_AND_BUNDLES_* 查询之一即可。

---

## 三、查询与链对应关系

### V2 Bundle

- **protocolQueries.ts** 已提供：
  - **factories 子图**：`GET_V2_FACTORIES_AND_BUNDLES_ETH_QUERY`、`GET_V2_FACTORIES_AND_BUNDLES_NATIVE_QUERY`、`GET_V2_FACTORIES_AND_BUNDLES_MATIC_QUERY`
  - **uniswapFactories 子图**（fallback）：`GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_ETH_QUERY`、`GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_NATIVE_QUERY`、`GET_V2_UNISWAP_FACTORIES_AND_BUNDLES_MATIC_QUERY`
- 按链选用：Polygon → MATIC；Unichain Sepolia (196) / 以太坊等 → ETH；其余子图若只暴露 nativePriceUSD 则用 NATIVE。
- **schema 匹配**：部分 V2 子图暴露 `uniswapFactories` 而非 `factories`。探活与 bundle 读取均采用 try-fallback：先试 `factories`，失败则试 `uniswapFactories`，保证兼容两种 schema。

### Uni V2 Base（特殊 schema）

- Base V2 使用 Uni V2 Base 子图 `5uduUsDuECn5mnBptTr9DLXendQ8JZip5Tzwuv4pWrBr`
- 使用 `uniswapFactories` + `launchedTokens`（无 bundles）
- 探活查询：`GET_V2_UNI_BASE_FACTORIES_AND_LAUNCHED_TOKENS_QUERY`

### V3 / V4 探活与 Bundle

| 版本 | 探活对象 | 查询 |
|------|----------|------|
| **V3** | factories + bundles | `GET_V3_FACTORIES_AND_BUNDLES_ETH_QUERY` |
| **V4** | poolManagers + bundles | `GET_V4_POOL_MANAGERS_AND_BUNDLES_ETH_QUERY` |

- V3 子图示例：`https://gateway.thegraph.com/api/subgraphs/id/5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV`
- V4 子图示例（Base）：`https://gateway.thegraph.com/api/subgraphs/id/DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G`

### Volume Mainnet

- 独立子图：`6NkLKJQbjtpYir45Pvj61gvTkLeunEeEBFXGwisC35TB`
- Schema：pools (id, address, platform { id }, name) + dailyPoolSnapshots (virtualPrice, lpPriceUSD)
- 查询：`GET_VOLUME_MAINNET_POOLS_AND_SNAPSHOTS_QUERY`
- 配置：`VOLUME_MAINNET_SUBGRAPH_URL` 或 `graphQLConfig.VOLUME_MAINNET_SUBGRAPH_URL`
- 生成数据源：`npm run generate:volume-mainnet-data-source` → `backend/src/web/volume-mainnet-subgraph-data.json`

---

## 四、实现顺序建议

1. **先做探活**：在 `generateLocalPoolsData.ts`、`generateLocalTransactionsData.ts` 的 V2 分支加入 factories+bundles 探活（或 _meta 用于 V3/V4），再视需要扩展到其他脚本。
2. **再选做 bundle 价格**：仅在 `updateStablecoinTVL.ts`（或其它明确需要「子图原生币价格」的脚本）中按链选用上述 GET_V2_FACTORIES_AND_BUNDLES_* 查询并读 `bundles[0].*PriceUSD`。

---

## 五、主网 API：chains 与 DID ↔ 非 EVM 地址映射

若需调用主网/网关 API 获取链列表及 DID 与非 EVM 地址的映射，请使用统一查询与类型，与主网 API 的 schema 保持一致。

| 项目 | 说明 |
|------|------|
| **查询** | `backend/src/graphql/queries/chainQueries.ts`：`GET_CHAINS_AND_DID_MAPPINGS_QUERY` |
| **结构** | `chains(first: $firstChains)`：`id`, `chainName`, `didToNonEvmAddress { id }`, `nonEvmAddressToDid { id }`；`didToNonEvmAddresses(first: $firstDidMappings)`：`id`, `did`, `nonEvmAddress`, `chain { id }` |
| **类型** | `backend/src/graphql/types.ts`：`GetChainsAndDidMappingsQuery` |
| **使用** | 创建指向主网 API 的 Apollo client 后，`client.query({ query: GET_CHAINS_AND_DID_MAPPINGS_QUERY, variables: { firstChains: 5, firstDidMappings: 5 } })`；主网 API 的 base URL 需在环境或配置中单独配置。 |
| **主网子图** | The Graph 主网子图示例：`https://gateway.thegraph.com/api/subgraphs/id/BTX7DrsE7WiDrHPpZZsCrBxVCBs3hUQGiNkJWVjR44mC`；需在 URL 中填入 API Key（否则返回 `auth error: missing authorization header`），即 `https://gateway.thegraph.com/api/<THEGRAPH_API_KEY>/subgraphs/id/BTX7DrsE7WiDrHPpZZsCrBxVCBs3hUQGiNkJWVjR44mC`。 |
| **生成数据源** | 运行 `npx tsx backend/src/scripts/generateChainsDidMappingsDataSource.ts` 从主网子图拉取 chains + didToNonEvmAddresses 并写入 `backend/src/web/chains-and-did-mappings.json`（可选，供离线/备用场景；当前 backend 不再加载该文件）。 |

### 需要使用该查询的代码位置

| 文件 | 用途 |
|------|------|
| **定义** | |
| `backend/src/graphql/queries/chainQueries.ts` | 查询定义 `GET_CHAINS_AND_DID_MAPPINGS_QUERY` |
| `backend/src/graphql/types.ts` | 类型 `GetChainsAndDidMappingsQuery` |
| **主网 API 客户端** | 已移除 `mainnetApiClient.ts`。Wormhole chainId 143 解析现仅依赖 `quoteService.addresses.ts` 中 chainified list 的 bridgeInfo。 |
| `backend/src/routes/tradingApi/services/swapService.ts` | 依赖 `resolveExecutionChainId`（143 → 实际链）；若主网 API 提供链/DID 映射，可在此处或 quoteService 中接入 |
| `backend/src/routes/tradingApi/services/swappableTokensService.ts` | chainId 143 / 桥接代币处理；可选用主网 API 的 chain 列表或 DID 映射做展示或校验 |
