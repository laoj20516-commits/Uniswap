# V4 RewardsCampaign：Subgraph vs 外部 API 方案对比

## 问题

V4 subgraph 当前不包含 RewardsCampaign 实体，我们有两个选择：

1. **在 V4 subgraph 中添加 RewardsCampaign 实体**（修改 subgraph）
2. **使用外部 API 获取数据**（当前实现）

## 方案对比

### 方案 1：在 Subgraph 中添加 RewardsCampaign 实体 ✅ 推荐（长期）

#### 优点

1. **数据一致性**
   - 所有数据来自同一个数据源（subgraph）
   - 减少数据同步问题
   - 查询性能更好（单一 GraphQL 查询）

2. **架构统一**
   - 与 V3 等其他协议版本保持一致
   - 所有 pool 数据都在 subgraph 中

3. **性能优势**
   - 无需额外的 HTTP 请求
   - 可以在一次查询中获取 pool 和 rewards 数据
   - Subgraph 已经过优化，支持复杂查询

4. **可扩展性**
   - 可以轻松添加更多奖励相关字段
   - 支持历史奖励数据查询
   - 支持奖励统计和分析

#### 缺点

1. **实现复杂度**
   - 需要修改 subgraph schema 和 mappings
   - 需要处理奖励合约事件或外部数据源集成
   - 需要重新部署 subgraph

2. **数据来源**
   - 如果奖励数据不在链上，需要从外部 API 同步到 subgraph
   - 可能需要额外的数据同步服务

3. **维护成本**
   - 需要维护 subgraph 代码
   - 需要处理 subgraph 升级和迁移

#### 适用场景

- ✅ 有明确的奖励合约或事件
- ✅ 奖励数据来自链上
- ✅ 需要查询历史奖励数据
- ✅ 需要高性能和统一的数据源
- ✅ 长期维护和扩展

### 方案 2：使用外部 API（当前实现）✅ 推荐（短期）

#### 优点

1. **实现简单**
   - 无需修改 subgraph
   - 快速上线
   - 代码维护简单

2. **灵活性高**
   - 可以轻松切换数据源
   - 支持多种 API 格式
   - 可以聚合多个数据源

3. **独立部署**
   - 不影响 subgraph 的性能
   - 可以独立优化和扩展

#### 缺点

1. **性能开销**
   - 额外的 HTTP 请求
   - 需要额外的缓存层
   - 增加延迟

2. **数据一致性**
   - 多个数据源可能导致数据不一致
   - 需要处理 API 失败和降级

3. **依赖外部服务**
   - 依赖 Uniswap Pools API 的可用性
   - 可能受到速率限制

#### 适用场景

- ✅ 奖励数据不在链上
- ✅ 需要快速上线
- ✅ 数据源可能变化
- ✅ 奖励数据更新不频繁

## 推荐方案

### 短期（当前）：使用外部 API ✅

**理由**：

- 已实现并测试通过
- 无需修改 subgraph
- 可以快速支持前端需求
- 灵活性高，易于调整

### 长期（未来）：在 Subgraph 中添加实体 ✅

**理由**：

- 性能更好
- 数据一致性更高
- 架构更统一
- 更易于扩展

## 实现方案：在 Subgraph 中添加 RewardsCampaign

如果您决定在 subgraph 中添加 RewardsCampaign 实体，以下是实现步骤：

### 步骤 1: 修改 Schema

在 `packages/uniswap-v4-subgraph/schema.graphql` 中添加：

```graphql
type RewardsCampaign @entity(immutable: false) {
  # Campaign ID (poolId-campaignId or timestamp based)
  id: ID!
  # Pool this campaign is for
  pool: Pool!
  # Campaign start timestamp
  startTimestamp: BigInt!
  # Campaign end timestamp
  endTimestamp: BigInt
  # Boosted APR (annual percentage rate)
  boostedApr: BigDecimal!
  # Total reward allocation for this campaign
  totalRewardAllocation: BigDecimal!
  # Amount of rewards distributed so far
  distributedRewards: BigDecimal!
  # Campaign status: ACTIVE, ENDED, PAUSED
  status: String!
  # Created timestamp
  createdAtTimestamp: BigInt!
  # Updated timestamp
  updatedAtTimestamp: BigInt!
}

# Update Pool entity to include rewards campaign
type Pool @entity(immutable: false) {
  # ... existing fields ...
  # Active rewards campaign (if any)
  activeRewardsCampaign: RewardsCampaign
  # All rewards campaigns for this pool
  rewardsCampaigns: [RewardsCampaign!]! @derivedFrom(field: "pool")
}
```

### 步骤 2: 实现 Mappings

创建 `packages/uniswap-v4-subgraph/src/mappings/rewards.ts`:

```typescript
import { BigInt, BigDecimal } from "@graphprotocol/graph-ts"
import { RewardsCampaign, Pool } from "../../generated/schema"

export function createOrUpdateRewardsCampaign(
  poolId: string,
  campaignId: string,
  startTimestamp: BigInt,
  endTimestamp: BigInt | null,
  boostedApr: BigDecimal,
  totalAllocation: BigDecimal,
  distributed: BigDecimal
): RewardsCampaign {
  const id = `${poolId}-${campaignId}`
  let campaign = RewardsCampaign.load(id)
  
  if (campaign == null) {
    campaign = new RewardsCampaign(id)
    campaign.pool = poolId
    campaign.createdAtTimestamp = BigInt.fromI32(Date.now() / 1000)
    campaign.status = "ACTIVE"
  }
  
  campaign.startTimestamp = startTimestamp
  campaign.endTimestamp = endTimestamp
  campaign.boostedApr = boostedApr
  campaign.totalRewardAllocation = totalAllocation
  campaign.distributedRewards = distributed
  campaign.updatedAtTimestamp = BigInt.fromI32(Date.now() / 1000)
  
  // Update status based on timestamps
  const now = BigInt.fromI32(Date.now() / 1000)
  if (endTimestamp != null && now.gt(endTimestamp)) {
    campaign.status = "ENDED"
  } else {
    campaign.status = "ACTIVE"
  }
  
  campaign.save()
  
  // Update pool's active campaign
  let pool = Pool.load(poolId)
  if (pool != null) {
    pool.activeRewardsCampaign = id
    pool.save()
  }
  
  return campaign
}
```

### 步骤 3: 数据源选择

#### 选项 A: 从链上合约获取（如果存在）

如果 Uniswap V4 有奖励合约，监听合约事件：

```typescript
// In subgraph.yaml
dataSources:
  - source:
      abi: RewardsContract
      address: "0x..."  # Rewards contract address
      startBlock: 21688329
    name: RewardsContract
    network: mainnet
    kind: ethereum/contract
    mapping:
      kind: ethereum/events
      apiVersion: 0.0.7
      language: wasm/assemblyscript
      file: ./src/mappings/rewards.ts
      entities:
        - RewardsCampaign
      abis:
        - name: RewardsContract
          file: ./abis/RewardsContract.json
      eventHandlers:
        - event: CampaignCreated(indexed bytes32,indexed uint256,uint256,uint256)
          handler: handleCampaignCreated
        - event: RewardsDistributed(indexed bytes32,indexed uint256,uint256)
          handler: handleRewardsDistributed
```

#### 选项 B: 从外部 API 同步到 Subgraph（推荐）

创建一个同步服务，定期从 Uniswap Pools API 获取数据并写入 subgraph：

```typescript
// server/src/graphql/services/subgraphRewardsSync.ts
import { createChainApolloClient } from '../client.js'
import { gql } from 'graphql-tag'

const UPDATE_REWARDS_MUTATION = gql`
  mutation UpdateRewardsCampaign(
    $poolId: ID!
    $campaignId: String!
    $startTimestamp: BigInt!
    $endTimestamp: BigInt
    $boostedApr: BigDecimal!
    $totalAllocation: BigDecimal!
    $distributed: BigDecimal!
  ) {
    updateRewardsCampaign(
      poolId: $poolId
      campaignId: $campaignId
      startTimestamp: $startTimestamp
      endTimestamp: $endTimestamp
      boostedApr: $boostedApr
      totalAllocation: $totalAllocation
      distributed: $distributed
    ) {
      id
      status
    }
  }
`

export async function syncRewardsToSubgraph(
  chain: Chain,
  poolId: string,
  rewardsData: RewardsCampaignData
): Promise<void> {
  // Fetch from API
  const apiData = await fetchV4PoolRewardsCampaign(chain, poolId)
  if (!apiData) return
  
  // Update subgraph via GraphQL mutation (if supported)
  // Or use direct subgraph indexing if available
  const subgraphClient = createChainApolloClient(chain, 'V4')
  
  // Note: This requires subgraph to support mutations
  // Alternatively, use a cron job to sync data periodically
}
```

### 步骤 4: 更新 Resolver

修改 `server/src/graphql/resolvers/V4PoolResolver.ts`:

```typescript
rewardsCampaign: async (parent: any, _: any, context: any) => {
  const poolId = parent.pool?.id || parent.id || parent.poolId
  const chain = (context?.chain || parent?.chain || 'ETHEREUM') as Chain
  
  try {
    // Try to fetch from subgraph first
    const chainClient = createChainApolloClient(chain, 'V4')
    const result = await chainClient.query({
      query: gql`
        query GetRewardsCampaign($poolId: ID!) {
          pool(id: $poolId) {
            activeRewardsCampaign {
              id
              boostedApr
              startTimestamp
              endTimestamp
              totalRewardAllocation
              distributedRewards
              status
            }
          }
        }
      `,
      variables: { poolId },
      fetchPolicy: 'network-only',
    })
    
    const subgraphRewards = result.data?.pool?.activeRewardsCampaign
    if (subgraphRewards) {
      // Transform subgraph data to RewardsCampaignData format
      return {
        id: subgraphRewards.id,
        boostedApr: parseFloat(subgraphRewards.boostedApr),
        startTimestamp: parseInt(subgraphRewards.startTimestamp),
        endTimestamp: subgraphRewards.endTimestamp 
          ? parseInt(subgraphRewards.endTimestamp) 
          : undefined,
        totalRewardAllocation: subgraphRewards.totalRewardAllocation.toString(),
        distributedRewards: subgraphRewards.distributedRewards.toString(),
      }
    }
    
    // Fallback to external API if subgraph doesn't have data
    return await fetchV4PoolRewardsCampaign(chain, poolId)
  } catch (error) {
    // Fallback to external API on error
    logger.debug('Error fetching rewards from subgraph, falling back to API', {
      error: error instanceof Error ? error.message : String(error),
      poolId,
      chain,
    })
    return await fetchV4PoolRewardsCampaign(chain, poolId)
  }
}
```

## 迁移策略

如果您决定从外部 API 迁移到 subgraph：

### 阶段 1: 并行运行（过渡期）

```typescript
// 同时查询 subgraph 和 API，优先使用 subgraph
const [subgraphData, apiData] = await Promise.all([
  fetchFromSubgraph(poolId),
  fetchFromAPI(poolId), // Fallback
])

return subgraphData || apiData
```

### 阶段 2: 完全迁移

- 确保 subgraph 数据完整性
- 移除 API 依赖（保留作为备用）
- 更新文档和测试

## 最终建议

### 当前阶段：继续使用外部 API ✅

**理由**：

1. ✅ 已实现并测试通过
2. ✅ 无需修改 subgraph
3. ✅ 快速支持前端需求
4. ✅ 灵活性高

### 未来阶段：考虑迁移到 Subgraph ✅

**条件**：

- 如果 Uniswap V4 有官方的奖励合约
- 如果需要查询大量历史奖励数据
- 如果需要更好的查询性能
- 如果奖励数据变得复杂

**建议时间点**：

- 当有明确的奖励合约或事件时
- 当外部 API 成为性能瓶颈时
- 当需要支持更复杂的奖励查询时

## 总结

| 方案 | 适用阶段 | 实现复杂度 | 性能 | 维护成本 |
|------|---------|-----------|------|---------|
| 外部 API | 短期/快速上线 | ⭐ 低 | ⭐⭐ 中等 | ⭐ 低 |
| Subgraph | 长期/生产环境 | ⭐⭐⭐ 高 | ⭐⭐⭐ 高 | ⭐⭐ 中等 |

**推荐路径**：先用外部 API 快速上线，再根据实际需求决定是否迁移到 subgraph。
