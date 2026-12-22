# ConnectRPC v2 端点列表

本文档列出了前端实际使用的所有 ConnectRPC v2 端点（基于 `uniswapUrls.apiBaseUrlV2`）。

## Base URL

- **开发环境**: `/v2` (通过 `setupProxy.js` 代理到 `http://localhost:4000`)
- **生产环境**: `https://interface.gateway.uniswap.org/v2`

## 官方快照 JSON（fixture 生成）

与 Chart 的 `data.json` 生成类似，可从官方 v2 网关拉取 Connect GET 响应并写入 `fixtures/generated/`：

- **清单**: `fixtures/connectRestFixtures.manifest.json`
- **脚本**: `yarn workspace uniswap generate:connect-rest-fixtures`（`--all` 含 ALL_NETWORKS，体积大）
- **说明**: `fixtures/README-connect-rest-fixtures.md`
- **运行时**: `REACT_APP_CONNECT_REST_EXPLORE_FIXTURE=true` + 将 JSON 放到 `apps/web/public/connect-rest-fixtures/`（见该目录 `README.md`），Explore 相关 hook 将 `fetch` 快照而非请求 `/v2`

## 端点列表

### 1. ExploreStatsService (`@uniswap/client-explore`)

#### 1.1 ExploreStats

- **端点路径**: `/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/exploreStats.ts`
- **Hook**: `useExploreStatsQuery`
- **用途**: 获取探索统计数据（顶级代币和资金池）
- **请求参数**: `ExploreStatsRequest` (包含 `chainId`)

#### 1.2 TokenRankings

- **端点路径**: `/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/tokenRankings.ts`
- **Hook**: `useTokenRankingsQuery`
- **用途**: 获取代币排名（按各种筛选条件预排序的顶级代币）
- **请求参数**: `TokenRankingsRequest` (包含 `chainId`, `limit`)

#### 1.3 ProtocolStats

- **端点路径**: `/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/protocolStats.ts`
- **Hook**: `useProtocolStatsQuery`
- **用途**: 获取协议统计数据（协议 TVL 和交易量图表数据）
- **请求参数**: `ProtocolStatsRequest` (包含 `chainId`)

### 2. PoolsService (`@uniswap/client-pools`)

#### 2.1 ListPositions

- **端点路径**: `/v2/pools.v1.PoolsService/ListPositions`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/getPositions.ts`
- **Hook**: `useGetPositionsQuery`, `useGetPositionsInfiniteQuery`
- **用途**: 列出用户的所有持仓
- **请求参数**: `ListPositionsRequest`（`address`, `chainIds`, `pageSize`, `pageToken` 等；分页 `nextPageToken` / `pageToken` 为 `page_0_<skip>` 稳定格式，见后端 `listPositionsService`）

#### 2.2 GetPosition

- **端点路径**: `/v2/pools.v1.PoolsService/GetPosition`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/getPosition.ts`, `packages/uniswap/src/data/rest/getPositions.ts`
- **Hook**: `useGetPositionQuery`, `useGetPositionsForPairs`
- **用途**: 获取特定持仓的详细信息
- **请求参数**: `GetPositionRequest` (包含 `chainId`, `protocolVersion`, `pairAddress`, `owner`)

#### 2.3 GetPair

- **端点路径**: `/v2/pools.v1.PoolsService/GetPair`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/getPair.ts`
- **Hook**: `useGetPair`
- **用途**: 获取交易对信息（已标记为可能返回过期数据，谨慎使用）
- **请求参数**: `GetPairRequest`

#### 2.4 ListPools

- **端点路径**: `/v2/pools.v1.PoolsService/ListPools`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/getPools.ts`
- **Hook**: `useGetPoolsByTokens`
- **用途**: 根据代币列出资金池
- **请求参数**: `ListPoolsRequest`

#### 2.5 GetPool

- **端点路径**: `/v2/pools.v1.PoolsService/GetPool`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/getPool.ts`
- **Hook**: `useGetPoolQuery`
- **用途**: 按 `chainId`、`poolId`、`protocolVersion` 获取单池（V3/V4；V2 请用 GetPair）
- **请求参数**: `GetPoolRequest`

#### 2.6 GetRewards

- **端点路径**: `/v2/pools.v1.PoolsService/GetRewards`
- **HTTP 方法**: GET
- **文件位置**: `packages/uniswap/src/data/rest/getPoolsRewards.ts`
- **Hook**: `useGetPoolsRewards`
- **用途**: 获取资金池奖励信息
- **请求参数**: `GetRewardsRequest`

### 3. SearchService (`@uniswap/client-search`)

#### 3.1 SearchTokens

- **端点路径**: `/v2/search.v1.SearchService/SearchTokens`
- **HTTP 方法**: POST
- **文件位置**: `packages/uniswap/src/data/rest/searchTokens.ts`
- **Hook**: `useSearchTokensQuery`
- **用途**: 搜索代币
- **请求参数**: `SearchTokensRequest` (包含 `searchQuery`, `chainIds`, `searchType`, `page`, `size`)
- **Transport**: `uniswapPostTransport` (使用 POST 方法)

### 4. EmbeddedWalletService (`@uniswap/client-embeddedwallet`)

#### 4.1 EmbeddedWallet 相关端点

- **文件位置**: `packages/uniswap/src/data/rest/embeddedWallet/requests.ts`
- **客户端**: `EMBEDDED_WALLET_CLIENT`
- **用途**: 嵌入式钱包相关操作
- **注意**: 使用独立的 transport (`enclaveTransport`)

### 5. ConversionProxyService (`conversionproxy.v1`)

#### 5.1 Proxy

- **端点路径**: `/v2/conversionproxy.v1.ConversionProxyService/Proxy`
- **HTTP 方法**: POST
- **文件位置**: `packages/uniswap/src/data/rest/conversionTracking/useConversionProxy.ts`
- **Hook**: `useConversionProxy`
- **用途**: 转换跟踪代理服务
- **请求参数**: 转换跟踪相关参数

## Transport 配置

### uniswapGetTransport

- **用途**: 用于 GET 请求的 ConnectRPC transport
- **配置**: `useHttpGet: true`
- **使用场景**: 大部分查询端点（ExploreStats, TokenRankings, ProtocolStats, ListPositions, GetPosition, GetPair, ListPools, GetRewards）

### uniswapPostTransport

- **用途**: 用于 POST 请求的 ConnectRPC transport
- **配置**: 默认配置（POST）
- **使用场景**: SearchTokens, ConversionProxy

## 总结

前端共使用 **10+ 个 ConnectRPC v2 端点**，分布在以下服务中：

1. **ExploreStatsService**: 3 个端点（ExploreStats, TokenRankings, ProtocolStats）
2. **PoolsService**: 6 个端点（ListPositions, GetPosition, GetPair, GetPool, ListPools, GetRewards）
3. **SearchService**: 1 个端点（SearchTokens）
4. **EmbeddedWalletService**: 多个端点（嵌入式钱包相关）
5. **ConversionProxyService**: 1 个端点（Proxy）

所有端点都通过 `uniswapUrls.apiBaseUrlV2` 作为基础 URL，在开发环境下会被代理到本地后端服务器。
