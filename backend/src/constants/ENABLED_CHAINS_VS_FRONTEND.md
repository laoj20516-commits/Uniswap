# enabledChains.ts 与前端对应实现对比

后端：`server/src/constants/enabledChains.ts`  
前端：`packages/uniswap/src/features/chains/types.ts`、`utils.ts`、`chainInfo.ts`，以及 `packages/uniswap/src/data/rest/base.ts`。

---

## 1. 数据源与约定

| 项目 | 前端 | 后端 | 是否一致 |
|------|------|------|----------|
| **链 ID 列表的 Source of truth** | `types.ts`: `SUPPORTED_CHAIN_IDS` / `SUPPORTED_TESTNET_CHAIN_IDS` / `ALL_CHAIN_IDS` | `@laotl5342/sdk-core`（主网顺序 `SUPPORTED_MAINNET_CHAIN_IDS_ORDER`）→ `backend/src/constants/universeChains.ts` → `chainAddresses.ts` 导入并 re-export | ✅ 单一数据源 |
| **GQL Chain 列表** | `chainInfo.ts`: `GQL_MAINNET_CHAINS` / `GQL_TESTNET_CHAINS` 由 `UNIVERSE_CHAIN_INFO` 按 testnet/isSecondaryChain 过滤 | `enabledChains.ts`: 由 token-list-bridge-utils 的 `GQL_MAINNET_CHAIN_IDS` / `GQL_TESTNET_CHAIN_IDS` + `getGqlChainName` 映射到 Chain | ✅ 完全一致 |
| **「全部网络」参数** | `rest/base.ts`: `ALL_NETWORKS_ARG = 'ALL_NETWORKS'` | `enabledChains.ts`: `ALL_NETWORKS_ARG = 'ALL_NETWORKS'` | ✅ 一致 |

---

## 2. SUPPORTED_CHAIN_IDS / SUPPORTED_TESTNET_CHAIN_IDS 顺序与取值

**前端** `types.ts`:

```ts
SUPPORTED_CHAIN_IDS = [
  Mainnet, Unichain, Polygon, ArbitrumOne, Optimism, Base, Bnb, Blast,
  Avalanche, Celo, WorldChain, Soneium, Zora, Zksync, Solana
]
SUPPORTED_TESTNET_CHAIN_IDS = [Sepolia, UnichainSepolia, MonadTestnet, Solana]
```

**后端**：`chainAddresses.ts` 从 `@laotl5342/token-list-bridge-utils` 的 `SUPPORTED_CHAIN_IDS` / `SUPPORTED_TESTNET_CHAIN_IDS` / `ALL_CHAIN_IDS` 导入并 cast 为 `ChainId[]`。  
链 ID 数值与顺序与前端一致，✅ 对齐。

---

## 3. GQL_MAINNET_CHAINS / GQL_TESTNET_CHAINS 的推导方式

| 项目 | 前端 `chainInfo.ts` | 后端 `enabledChains.ts` |
|------|---------------------|-------------------------|
| **主网 GQL** | `Object.values(UNIVERSE_CHAIN_INFO).filter(!testnet && !isSecondaryChain).map(chain => chain.backendChain.chain)` | `SUPPORTED_CHAIN_IDS` → `mapTradingApiChainIdToGraphqlChain` → 过滤掉 `UnknownChain`、`EthereumGoerli`、`isTestnetChain(chain)` |
| **测试网 GQL** | `filter(chain.testnet && !isSecondaryChain)` | `SUPPORTED_TESTNET_CHAIN_IDS` → 映射到 Chain → 只保留 `isTestnetChain(chain)` 的 |

后端 `isTestnetChain(chain)`（`graphql/client.ts`）按链名：`GOERLI` / `SEPOLIA` / `TESTNET`。  
前端按 `UNIVERSE_CHAIN_INFO[id].testnet`。  
对当前已配置的链，主网/测试网划分一致，✅ 语义对齐。

---

## 4. getEnabledChains 行为

| 项目 | 前端 `utils.ts` | 后端 `enabledChains.ts` |
|------|-----------------|-------------------------|
| **入参** | `isTestnetModeEnabled`, `featureFlaggedChainIds: UniverseChainId[]`（必传）, `connectedWalletChainIds?: UniverseChainId[]` | `isTestnetModeEnabled`, `featureFlaggedChainIds: ChainId[]`（必传，与前端一致）, `connectedWalletChainIds?: ChainId[]` |
| **测试网** | `chains = SUPPORTED_TESTNET_CHAIN_IDS.filter(featureFlagged && (无 wallet 或 wallet 包含))` | `chains = SUPPORTED_TESTNET_CHAIN_IDS.filter(isUniverseChainId && includeChain)`，`includeChain` 同下 |
| **主网** | `chains = SUPPORTED_CHAIN_IDS.filter(featureFlagged && (无 wallet 或 wallet 包含))` | `chains = SUPPORTED_CHAIN_IDS.filter(isUniverseChainId && includeChain)` |
| **includeChain** | 等价于 `featureFlaggedChainIds.includes(chainId) && (connectedWalletChainIds ? includes(chainId) : true)` | `featureFlagged.some(id=>Number(id)===Number(chainId)) && (connectedWalletChainIds?.length ? connectedWalletChainIds.some(...) : true)` |
| **gqlChains** | 测试网用 `GQL_TESTNET_CHAINS`；主网用 `GQL_MAINNET_CHAINS.filter(chain => supportedChainIds.includes(fromGraphQLChain(chain)))` | 同理：测试网用 `GQL_TESTNET_CHAINS`；主网用 `GQL_MAINNET_CHAINS` 再按 `supportedChainIds` 过滤 |
| **defaultChainId** | 主网 `UniverseChainId.Mainnet`，测试网 `UniverseChainId.Sepolia` | 主网 `MAINNET_CHAIN_ID` (1)，测试网 `ChainId._11155111` |
| **返回值类型** | `EnabledChainsInfo`（chains, gqlChains, defaultChainId, isTestnetModeEnabled） | 同结构 |

接口与语义完全一致：`featureFlaggedChainIds` 两端均为必传；需要「全部链」时由调用方传入 `ALL_CHAIN_IDS`。✅ 对齐。

---

## 5. ALL_NETWORKS 与 REST 聚合

| 项目 | 前端 | 后端 |
|------|------|------|
| **常量** | `rest/base.ts`: `ALL_NETWORKS_ARG = 'ALL_NETWORKS'` | `enabledChains.ts`: `ALL_NETWORKS_ARG = 'ALL_NETWORKS'` ✅ |
| **请求约定** | REST 请求 `chainId` 为数字字符串或 `'ALL_NETWORKS'` 表示「全部网络」 | `normalizeChainIdForRest(chainId)`：未传/空/`'ALL_NETWORKS'` → 返回 `ALL_NETWORKS_ARG` ✅ |
| **聚合范围** | 预期为 SUPPORTED_CHAIN_IDS 对应主网 | `ALL_NETWORKS_AGGREGATION_CHAINS = GQL_MAINNET_CHAINS`，与主网 GQL 链一致 ✅ |

ExploreStats / ProtocolStats / TokenRankings 等 REST 的「全部网络」语义前后端一致。

---

## 6. NetworkLayer (L1 / L2)

前端：`UNIVERSE_CHAIN_INFO[id].networkLayer`（`types.ts` 的 `NetworkLayer.L1` / `L2`）。  
后端：`enabledChains.ts` 的 `NETWORK_LAYER_BY_CHAIN_ID`、`getNetworkLayerByChainId(chainId)`。  
注释标明与 `chainInfo.ts` 的 `UNIVERSE_CHAIN_INFO[id].networkLayer` 一一对应，链 ID 与 L1/L2 划分一致，✅ 对齐。

---

## 7. EnabledChainsInfo 类型

两端均为：

- `chains`: 主网或测试网的链 ID 列表（前端 `UniverseChainId[]`，后端 `ChainId[]`，数值一致）
- `gqlChains`: `GqlChainId[]`
- `defaultChainId`: 主网 1 或测试网 11155111
- `isTestnetModeEnabled`: boolean

✅ 一致。

---

## 8. 小结

- **链列表**：后端 `chainAddresses` 的 `SUPPORTED_CHAIN_IDS` / `SUPPORTED_TESTNET_CHAIN_IDS` / `ALL_CHAIN_IDS` 与前端 `types.ts` 的取值和顺序一致。
- **GQL 主网/测试网**：后端由上述 ID 列表 + `isTestnetChain(chain)` 推导，与前端 `UNIVERSE_CHAIN_INFO` 的 `testnet` / `isSecondaryChain` 语义一致。
- **getEnabledChains**：入参/返回值结构一致；后端对 `featureFlaggedChainIds` 有默认值，行为兼容。
- **ALL_NETWORKS**：常量与 REST 规范化、聚合范围一致。
- **NetworkLayer**：与前端 `chainInfo.ts` 的 L1/L2 配置一致。

---

## 9. 前端链配置变更时的同步清单

当 **前端** 在 `packages/uniswap/src/features/chains/types.ts` 或 `chainInfo.ts` 中 **增删链、改顺序或改 testnet/isSecondaryChain** 时，按下列顺序同步：

1. **@laotl5342/sdk-core**（`packages/sdk-core/src/chains.ts`）
   - 若主网顺序变更：更新 `SUPPORTED_MAINNET_CHAIN_IDS_ORDER` 数组，与前端 `packages/uniswap/src/constants/supportedChainIds.ts` 保持一致。

2. **backend/src/constants/universeChains.ts**
   - 主网顺序来自 sdk-core；若有新链或 testnet 变更，更新 `CHAIN_ID_TO_GQL_NAME`、测试网条目，及 `UNIVERSE_CHAIN_CONFIG_ENTRIES` 的派生逻辑。
   - `SUPPORTED_CHAIN_IDS` / `SUPPORTED_TESTNET_CHAIN_IDS` 由上述 config 派生；若前端 testnet 列表为手写（如含 Solana），则保持与前端 `types.ts` 的数组一致。

3. **backend/src/constants/chainAddresses.ts**
   - 无需改内容：已从 universeChains 导入 `SUPPORTED_CHAIN_IDS`、`SUPPORTED_TESTNET_CHAIN_IDS`、`ALL_CHAIN_IDS`，会随 universeChains/sdk-core 更新自动一致。

4. **backend/src/constants/chainAddresses.ts**（Chain ↔ chainId：mapTradingApiChainIdToGraphqlChain / mapGraphqlChainToTradingApiChainId）
   - 若有 **新链** 或 **Chain 枚举变更**：在本文件 `CHAIN_ID_TO_CHAIN`（及派生的 `CHAIN_TO_CHAIN_ID`）中增删/修改对应 chainId ↔ `Chain` 的映射。
   - 若前端新增 GQL Chain 名，需确认 `backend/src/types/graphql.ts` 的 `Chain` 枚举已同步（或由 codegen 生成）。

5. **backend/src/types/graphql.ts**（若使用手写 Chain 枚举）
   - 新增链时在 `Chain` 枚举中增加对应项，保证与前端 GQL 的 Chain 一致。

按此清单操作后，后端链列表、GQL 主网/测试网列表及 Trading API 映射与前端保持完全一致。
