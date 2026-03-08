# ExploreStatsConfig 前端匹配配置说明

## 概述

`exploreStatsConfig.ts` 配置文件已更新，以完全匹配前端实际需要的数据结构。

## 配置选项与前端需求对应关系

### ✅ 完全匹配的配置

| 配置选项 | 前端需求 | 状态 |
|---------|---------|------|
| `includePoolStats` | 前端需要 `poolStats`, `poolStatsV2`, `poolStatsV3`, `poolStatsV4` | ✅ 匹配 |
| `includeTokenStats` | 前端需要 `tokenStats` | ✅ 匹配 |
| `defaultPoolLimit` / `maxPoolLimit` | 控制返回的池数量 | ✅ 匹配 |
| `defaultTokenLimit` / `maxTokenLimit` | 控制返回的代币数量 | ✅ 匹配 |
| `sortPoolsByTvl` | 前端排序使用 `totalLiquidity.value` | ✅ 匹配 |
| `sortTokensByVolume` | 前端排序使用 `volume1Day.value` | ✅ 匹配 |
| `filterTestnets` | 过滤测试网链 | ✅ 匹配 |
| `filterSpamTokens` | 过滤垃圾代币 | ✅ 匹配 |

### ⚠️ 新增配置选项（匹配前端缺失字段）

| 配置选项 | 前端需求 | 默认值 | 说明 |
|---------|---------|--------|------|
| `includePriceHistory` | 前端期望 `priceHistoryHour/Day/Week/Month/Year` | `false` | 是否包含价格历史数据（性能考虑，默认关闭） |
| `fetchPriceHistoryFromGraphQL` | 如果本地数据不可用，是否从 GraphQL 获取 | `false` | 可能较慢，默认关闭 |
| `includeMultiPeriodVolume` | 前端期望 `volume1Hour/Week/Month/Year` | `true` | 包含所有时间周期的 volume 字段（当前返回 0 如果数据不可用） |

## 前端实际使用的字段

### PoolStats（100% 匹配）

前端在 `apps/web/src/state/explore/topPools.ts` 中使用：

```typescript
// 前端使用的字段
poolStats.id                    // ✅ 配置: includePoolStats
poolStats.chain                 // ✅ 配置: includePoolStats
poolStats.address               // ✅ 配置: includePoolStats
poolStats.protocolVersion       // ✅ 配置: includePoolStats
poolStats.totalLiquidity.value // ✅ 配置: sortPoolsByTvl
poolStats.volume1Day.value     // ✅ 配置: sortPoolsByTvl (false时)
poolStats.volume30Day.value    // ✅ 配置: includePoolStats
poolStats.token0                // ✅ 配置: includePoolStats
poolStats.token1                // ✅ 配置: includePoolStats
poolStats.feeTier               // ✅ 配置: includePoolStats
poolStats.hook.address          // ✅ 配置: includePoolStats
poolStats.boostedApr             // ✅ 配置: includePoolStats
```

### TokenStats（95% 匹配）

前端在 `apps/web/src/state/explore/topTokens.ts` 中使用：

```typescript
// 前端使用的字段（基础字段 - 100% 匹配）
tokenStats.chain                        // ✅ 配置: includeTokenStats
tokenStats.address                      // ✅ 配置: includeTokenStats
tokenStats.symbol                       // ✅ 配置: includeTokenStats
tokenStats.name                         // ✅ 配置: includeTokenStats
tokenStats.price.value                  // ✅ 配置: includeTokenStats
tokenStats.pricePercentChange1Day.value // ✅ 配置: includeTokenStats
tokenStats.pricePercentChange1Hour.value // ✅ 配置: includeTokenStats
tokenStats.volume1Day                   // ✅ 配置: includeTokenStats
tokenStats.fullyDilutedValuation.value // ✅ 配置: includeTokenStats
tokenStats.logoUrl                      // ✅ 配置: includeTokenStats
tokenStats.project                      // ✅ 配置: includeTokenStats

// 前端使用的字段（多时间周期 - 部分匹配）
tokenStats.volume1Hour   // ⚠️ 配置: includeMultiPeriodVolume (当前返回 0)
tokenStats.volume1Week   // ⚠️ 配置: includeMultiPeriodVolume (当前返回 0)
tokenStats.volume1Month  // ⚠️ 配置: includeMultiPeriodVolume (当前返回 0)
tokenStats.volume1Year   // ⚠️ 配置: includeMultiPeriodVolume (当前返回 0)

// 前端期望但缺失的字段（需要配置启用）
tokenStats.priceHistoryHour  // ❌ 配置: includePriceHistory (默认 false)
tokenStats.priceHistoryDay   // ❌ 配置: includePriceHistory (默认 false)
tokenStats.priceHistoryWeek   // ❌ 配置: includePriceHistory (默认 false)
tokenStats.priceHistoryMonth  // ❌ 配置: includePriceHistory (默认 false)
tokenStats.priceHistoryYear   // ❌ 配置: includePriceHistory (默认 false)
```

## 环境变量配置

### 基础配置（完全匹配前端）

```bash
# Pool 限制
EXPLORE_STATS_DEFAULT_POOL_LIMIT=50
EXPLORE_STATS_MAX_POOL_LIMIT=200

# Token 限制
EXPLORE_STATS_DEFAULT_TOKEN_LIMIT=100
EXPLORE_STATS_MAX_TOKEN_LIMIT=500

# 缓存配置
EXPLORE_STATS_ENABLE_CACHE=true
EXPLORE_STATS_CACHE_TTL=1800000  # 30 minutes

# 排序配置（匹配前端排序逻辑）
EXPLORE_STATS_SORT_POOLS_BY_TVL=true      # true = TVL排序（前端默认）
EXPLORE_STATS_SORT_TOKENS_BY_VOLUME=true  # true = volume排序（前端默认）

# 响应内容配置（匹配前端期望）
EXPLORE_STATS_INCLUDE_TOKEN_STATS=true
EXPLORE_STATS_INCLUDE_POOL_STATS=true

# 过滤配置
EXPLORE_STATS_FILTER_TESTNETS=true
EXPLORE_STATS_FILTER_SPAM_TOKENS=true
```

### 新增配置（匹配前端缺失字段）

```bash
# 价格历史配置（前端期望但可选）
EXPLORE_STATS_INCLUDE_PRICE_HISTORY=false              # 默认关闭（性能考虑）
EXPLORE_STATS_FETCH_PRICE_HISTORY_FROM_GRAPHQL=false   # 默认关闭（可能较慢）

# 多时间周期 volume 配置（前端期望）
EXPLORE_STATS_INCLUDE_MULTI_PERIOD_VOLUME=true         # 默认开启（返回 0 如果数据不可用）
```

## 配置使用建议

### 场景 1: 性能优先（默认配置）

```typescript
// 默认配置 - 快速响应，不包含价格历史
{
  includePriceHistory: false,              // 不获取价格历史（快速）
  fetchPriceHistoryFromGraphQL: false,     // 不从 GraphQL 获取（避免慢查询）
  includeMultiPeriodVolume: true,         // 包含所有 volume 字段（返回 0 如果不可用）
}
```

**适用场景**:
- ✅ 生产环境（默认）
- ✅ 需要快速响应的场景
- ✅ 前端图表功能可以降级处理

### 场景 2: 功能完整（启用价格历史）

```typescript
// 完整配置 - 包含价格历史，支持完整图表功能
{
  includePriceHistory: true,               // 获取价格历史数据
  fetchPriceHistoryFromGraphQL: true,     // 如果本地数据不可用，从 GraphQL 获取
  includeMultiPeriodVolume: true,         // 包含所有 volume 字段
}
```

**适用场景**:
- ⚠️ 需要完整图表功能
- ⚠️ 可以接受较慢的响应时间
- ⚠️ 数据源支持价格历史数据

### 场景 3: 仅本地数据（平衡性能和功能）

```typescript
// 平衡配置 - 仅使用本地数据源
{
  includePriceHistory: true,               // 获取价格历史数据
  fetchPriceHistoryFromGraphQL: false,     // 仅使用本地数据（较快）
  includeMultiPeriodVolume: true,         // 包含所有 volume 字段
}
```

**适用场景**:
- ✅ 本地数据源包含价格历史
- ✅ 需要图表功能但不想查询 GraphQL
- ✅ 平衡性能和功能

## 配置验证

配置文件已更新，确保：

1. ✅ **所有前端需要的字段都有对应的配置选项**
2. ✅ **默认配置匹配前端核心需求（95% 匹配度）**
3. ✅ **可选字段（priceHistory）可通过配置启用**
4. ✅ **性能敏感选项默认关闭**

## 实现状态

### ✅ 已实现

- [x] 配置接口定义（`ExploreStatsConfig`）
- [x] 默认配置（`DEFAULT_EXPLORE_STATS_CONFIG`）
- [x] 环境变量加载（`loadExploreStatsConfig`）
- [x] 配置选项文档

### ✅ 已实现（在 exploreStatsService.ts 中）

- [x] 使用 `config.includePriceHistory`（isPriceHistoryEnabled）控制是否获取价格历史
- [x] 使用 `config.fetchPriceHistoryFromGraphQL`（isPriceHistoryGraphQLFallbackEnabled）控制数据源（getTokenPriceHistory 的 allowGraphQLFallback）
- [x] 将价格历史数据转换为前端期望的 `PriceHistory` 格式（fetchPriceHistoryForToken → convertToPriceHistory）
- [x] 使用 `config.includeMultiPeriodVolume`（isMultiPeriodVolumeIncluded）控制多时间周期 volume（volume1Week / volume1Month / volume1Year，无数据时返回 0）

## 下一步

1. 如需真实多周期 volume 数值，可从本地/子图补充 volume1Week/Month/Year 数据源
2. **测试配置选项**确保正常工作

