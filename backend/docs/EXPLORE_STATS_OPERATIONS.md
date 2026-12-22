# Explore Stats 运维说明：性能收窄与单链 vs ALL_NETWORKS

面向自建/本地全量 JSON 场景。官方托管环境负载模型不同，但 **缓存分桶** 与 **请求形态** 仍适用。

## 单链（如 `chainId=1`）与 `ALL_NETWORKS` 对比

| 维度 | 单链 | `ALL_NETWORKS` |
|------|------|----------------|
| **本地池 / 代币数据量** | 仅一条链的 `localPools` / `localTokens` | 聚合多主网（`ALL_NETWORKS_AGGREGATION_CHAINS`），**列表更长** |
| **CPU** | 池排序、代币过滤、协议聚合等与数据量线性相关 | **明显更高**（更多池、更多 top token、更多循环） |
| **价格历史** | top token 数 × 5 个周期 × 批处理 | 同公式但 **N 更大**，总耗时常长一个数量级 |
| **Boosted APR** | 每池一次 rewards 查询（分批并行） | **池数更多** → 批次数与总等待增加 |
| **交易快照** | `collectTransactionsForExploreSnapshot(chainId, false)` | **`isAllNetworks=true`**：多链合并、去重、排序 → **更重** |
| **内存峰值** | 单链响应体 | 全量响应体更大；进程内缓存条目也可能更大 |
| **Explore 缓存键** | `exploreStats:<numericChainId>[:hash…]`（见 `CacheKeyBuilder.exploreStats`） | `exploreStats:ALL_NETWORKS[:hash…]`，**与单链分桶、互不覆盖** |
| **Explore 默认 TTL** | `EXPLORE_STATS_CACHE_TTL` → 默认约 **30 分钟**（`CACHE_TTL.EXPLORE_STATS`） | **更长**：`EXPLORE_STATS_CACHE_TTL_ALL_NETWORKS` → 默认约 **1 小时**（`CACHE_TTL.EXPLORE_STATS_ALL_NETWORKS`），减轻重复全量计算 |
| **Protocol stats 缓存** | 单链 `protocolStats:<chainId>` | `protocolStats:ALL_NETWORKS`，TTL 同理见 `getProtocolStatsTTLMs` / `PROTOCOL_STATS_CACHE_TTL_ALL_NETWORKS` |

结论：**同一台机器上，`ALL_NETWORKS` 的冷路径与缓存未命中路径通常比单链更吃 CPU、时间与内存**；**缓存命中**时主要成本在序列化/网络，仍可能大于单链。

## 单次 `getExploreStats` 与本地池读取

- 每个请求内 **`getLocalPoolsByChainId(effectiveChainId)` 只调用一次**，得到的 `localPools` 同时用于：
  - 顶部池 / 代币统计构建；
  - **嵌入协议图**（`loadExplorerEmbeddedProtocolCharts` → `getProtocolStats(..., { preloadedPools })`），在 **协议统计缓存未命中** 时 **不再第二次扫本地池**。
- 单链与 `ALL_NETWORKS` **都遵循上述「一次读池 + 复用快照」**；差异在于 **读出来的数组规模**，不是「ALL 多读一遍池子」。

## 缓解手段（按侵入性从低到高）

1. **保持缓存与 SWR**（默认）：`EXPLORE_STATS_ENABLE_CACHE=true`、`EXPLORE_STATS_STALE_WHILE_REVALIDATE=true`，减轻 TTL 到期后的阻塞。
2. **调长 ALL_NETWORKS TTL**（若可接受数据新鲜度）：`EXPLORE_STATS_CACHE_TTL_ALL_NETWORKS`。
3. **收窄功能**（立竿见影）：`EXPLORE_STATS_INCLUDE_PRICE_HISTORY=false`、`EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL=false`、`EXPLORE_STATS_INCLUDE_BOOSTED_APR=false`。
4. **本地分档**：`LOCAL_DATA_TIER=B` 与 `LOCAL_DATA_TIER_B_SKIP_PRICE_HISTORY` 等，见 [LOCAL_DATA_TIERS.md](./LOCAL_DATA_TIERS.md)。
5. **批大小**（吞吐 vs 限流）：`EXPLORE_STATS_PRICE_HISTORY_TOKEN_BATCH_SIZE`、`EXPLORE_STATS_REWARDS_BATCH_SIZE`（见 `.env.defaults` 注释与 `exploreStatsService.ts` 上限）。
6. **排查慢在哪一段**：`EXPLORE_STATS_LOG_COMPUTE_PHASES=true`（或 `ALL_NETWORKS` 请求下自带的阶段日志）查看 `getExploreStats: compute phase` 的 `elapsedMs`。

## 相关代码与配置

- `backend/src/services/exploreStatsService.ts` — 主流程、阶段日志、批处理。
- `backend/src/services/config/exploreStatsConfig.ts` — `loadExploreStatsConfig()` / env 映射。
- `backend/src/services/routeCacheTTL.ts` — `getExploreStatsTTLMs`（单链 vs ALL_NETWORKS）。
- `backend/src/graphql/utils/CacheTTL.ts` — `EXPLORE_STATS` / `EXPLORE_STATS_ALL_NETWORKS` 默认毫秒值。
- `backend/src/services/protocolStatsService.ts` — `getProtocolStats` 与可选 `preloadedPools`。

仓库根 **`.env.defaults`** 中 **「📊 Explore Stats」** 一节为默认变量与简短运维注释；生产以实际环境变量为准。
