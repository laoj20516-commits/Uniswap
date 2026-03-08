# 前端数据流与存储梳理

## 一、数据来源与流向

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ 数据源                                                                   │
├─────────────────────────────────────────────────────────────────────────┤
│ • 后端 API：Trading API (quote/swap)、Quick Route、FiatOnRamp、GraphQL   │
│ • 链上 RPC：wagmi/viem、getQuicknodeEndpointUrl → /api/rpc 或 QuickNode  │
│ • 用户输入：表单、钱包连接、设置                                         │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 缓存/状态层                                                              │
├─────────────────────────────────────────────────────────────────────────┤
│ • Redux (interfaceReducer)：全局 UI 状态 + 部分持久化                    │
│ • RTK Query：routingApi、quickRouteApi、fiatOnRampAggregatorApi（内存）  │
│ • React Query (SharedQueryClient)：持久化到 localStorage                 │
│ • Jotai (atomWithStorage)：少量 key 存 sessionStorage/localStorage       │
│ • Wagmi：wagmi.store → localStorage                                     │
└─────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 持久化介质（当前定义见 state/index.ts）                                  │
├─────────────────────────────────────────────────────────────────────────┤
│ • redux-persist：localForage.createInstance({ name: 'redux', driver:     │
│                 localForage.LOCALSTORAGE }) → 实际为 localStorage        │
│ • key: 'interface' → 存为 persist:interface                              │
│ • migrations：state/migrations.ts 与 index 同源读取                       │
└─────────────────────────────────────────────────────────────────────────┘
```

## 二、当前「已持久化」内容

### 2.1 Redux persist（localStorage，key: persist:interface）

**来自 packages/uniswap uniswapPersistedStateList：**

| Slice | 说明 |
| ----- | ---- |
| favorites | 收藏 |
| portfolio | 资产组合相关 |
| searchHistory | 搜索历史 |
| tokens | 代币相关状态 |
| transactions | 交易记录状态 |
| uniswapBehaviorHistory | 行为历史 |
| userSettings | 用户设置 |
| visibility | 可见性/折叠等 |
| swapSettings | Swap 链筛选（filteredChainIds） |
| transactionSettings | 交易设置（滑点、期限、协议选择等） |
| delegation | Smart Wallet 委托状态 |

**来自 apps/web interfacePersistedStateList 额外：**

| Slice | 说明 |
| ----- | ---- |
| user | 用户（含 selectedWallet 等） |
| localWebTransactions | 本地交易记录 |
| signatures | 签名记录 |
| lists | Token 列表（byUrl 等） |
| fiatOnRampTransactions | 法币入金交易 |
| walletCapabilities | 钱包能力缓存 |
| application | 应用状态（chainId、openModal、suppressedPopups） |
| wallets | 已连接钱包列表（connectedWallets、switchingChain） |

### 2.2 未加入 persist 的 Redux（仅内存）

| Slice / API | 说明 |
| ----------- | ---- |
| routingApi | Quote/路由结果，ignoredPaths 不序列化，不持久化（含 trade 等非序列化结构） |
| quickRouteApi | Quick Route 缓存，同上 |
| fiatOnRampAggregatorApi | RTK Query，仅内存 |
| mint / mintV3 | 添加流动性相关（临时表单状态） |
| logs | 日志（调试用） |

### 2.3 React Query 持久化（PersistQueryClient）

- **位置**：`components/PersistQueryClient.tsx`
- **介质**：`createSyncStoragePersister({ storage: localStorage })`
- **用途**：SharedQueryClient 的查询结果写入 localStorage，刷新后可复用
- **配置**：buster `v0`，maxAge 由 `MAX_REACT_QUERY_CACHE_TIME_MS` 控制

### 2.4 其它前端存储（与 Redux 分离）

| 用途 | 介质 | Key/说明 |
| ---- | ---- | -------- |
| 钱包连接状态 | localStorage | wagmi.store（useConnect） |
| Permit2 相关 | localStorage | STORAGE_KEY（Permit2Context） |
| LP Incentive Banner 已读 | localStorage | LP_INCENTIVE_BANNER_STORAGE_KEY |
| 禁用 NFT 路由 | sessionStorage | shouldDisableNFTRoutes |
| 分析开关 | localStorage | ALLOW_ANALYTICS_ATOM_KEY |
| BroadcastChannel 降级 | localStorage | 跨标签通信 |

## 三、是否「还需要存储」什么

### 3.1 已覆盖、无需新增

- **用户与钱包相关**：user、signatures、localWebTransactions、lists、wagmi.store 已持久化或单独存。
- **偏好与 UI**：userSettings、visibility、favorites、searchHistory、tokens、portfolio 已 persist。
- **接口数据**：React Query 已做整体持久化，用于快速加载。

### 3.2 有意不持久化的（保持现状即可）

- **routingApi / quickRouteApi**：Quote 与路由结果有时效性、且含复杂/非序列化对象，persist 易出现序列化或过期问题，适合仅内存缓存。
- **mint / mintV3**：多为当前表单与临时状态，刷新可接受。
- **logs**：调试用，不必持久化。

### 3.3 可选增强（已实现）

- **Token 列表**：已迁移至 TanStack Query（WEB-3839），由 `ListsQueryUpdater` 通过 `useDefaultTokenListQuery` 拉取并缓存；持久化走 React Query 的 `persistQueryClient`。当配置了 `REACT_APP_BACKEND_BASE_URL` 时，默认列表 URL 指向后端 `GET /api/lists/default`（后端 `backend/src/services/listsStore.ts` 从 tokenlist.json 或 default-token-list 读取，可后续接 Redis）。
- **GraphQL 查询缓存**：已实现 Apollo cache 持久化（`apollo3-cache-persist` → localStorage），二次进入/刷新时先恢复缓存再发请求。见 `graphql/data/apollo/ApolloPersistProvider.tsx`。
- **路由/Quote 的「短时缓存」**：已实现短 TTL（默认 15s）localStorage 摘要缓存，刷新后短时间内可展示上次 quote 占位并后台 refetch。见 `state/routing/quoteCache.ts` 与 `useRoutingAPITrade`。

## 四、与 migrations 的对应关系

- **persist 的 storage** 在 `state/index.ts` 中定义为：`name: INDEXED_DB_REDUX_TABLE_NAME`（'redux'），`driver: localForage.LOCALSTORAGE`。
- **migrations**（`state/migrations.ts`）中 `dbInstance` 已与上述一致（同 name + LOCALSTORAGE），从同一 storage 读 `persist:interface`，做版本迁移与 legacy 兼容。
- **当前 PERSIST_VERSION**：25。Migration 25 为新增的 swapSettings、transactionSettings、delegation、application、wallets 提供默认值，便于从 v24 升级。
- 新增需要持久化的 Redux 状态时：在 `interfacePersistedStateList`（或 uniswap 的 `uniswapPersistedStateList`）中加入对应 slice 名，并在 `state/migrations/` 中新增一版 migration，在 `migrations.ts` 中注册并 bump `PERSIST_VERSION`。

---

**总结**：当前数据流中，用户相关、偏好、列表、交易记录及 React Query 缓存均已持久化；路由/Quote 等有意仅内存。若需「再存点什么」，优先确认是否已在上述列表中，再考虑 GraphQL 或 Quote 的短时缓存等可选增强。
