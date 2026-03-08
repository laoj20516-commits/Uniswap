# V4 Subgraph RewardsCampaign 实现指南

## 概述

本文档说明如何在 V4 subgraph 中实现 RewardsCampaign 实体支持。

## 已完成的实现

### 1. Schema 更新 ✅

在 `schema.graphql` 中已添加：

- **RewardsCampaign 实体**: 包含所有奖励活动相关字段
- **Pool 实体更新**: 添加了 `activeRewardsCampaign` 和 `rewardsCampaigns` 关系

### 2. Mapping 文件 ✅

已创建以下文件：

- **`src/mappings/rewards.ts`**: 核心奖励活动管理函数（已实现）
- **`src/mappings/rewards.mapping.ts`**: 事件处理器（已实现）

### 3. Subgraph 配置 ✅

- `subgraph.yaml` 中已添加 RewardsContract 数据源（当前为占位：address `0x0`、startBlock `0`）
- **占位语义**：address 为 `0x0` 时，该数据源不会产生任何事件，**不影响** PoolManager、PositionManager 等其他数据源；部署 RewardsContract 后更新 address 与 startBlock 即可开始索引奖励事件
- `scripts/generate-subgraph.ts` 中已包含 RewardsContract 模板；当 `networks.json` 中某网络的 RewardsContract 地址为 `0x0` 时，生成 subgraph 时会**跳过**该数据源，避免多余占位
- `networks.json` 中 base 网络已配置 RewardsContract（占位地址 `0x0`，部署后需更新）

### 4. 合约 ABI ✅

- `abis/RewardsContract.json` 已包含 CampaignCreated、RewardsDistributed、CampaignEnded、CampaignPaused、CampaignCancelled 事件定义

## 使用方式

### 方式 1: 从链上合约获取（已实现，需更新地址）

奖励合约数据源已配置，事件处理器已实现。**部署奖励合约后**需要：

1. **更新 `subgraph.yaml` 和 `networks.json`**:
   - 将 RewardsContract 的 `address` 改为实际部署地址
   - 将 `startBlock` 改为合约部署区块号

2. **或运行 generate-subgraph**（需先在 networks.json 中更新 RewardsContract 的 address 和 startBlock）:

   ```bash
   yarn generate-subgraph base
   ```

### 方式 2: 从外部 API 同步（可选备用方案）

如果没有链上合约，可以通过外部服务同步数据：

1. **创建同步服务** (在 server 端):

   ```typescript
   // server/src/graphql/services/subgraphRewardsSync.ts
   import { createChainApolloClient } from '../client.js'
   import { fetchV4PoolRewardsCampaign } from './rewardsService.js'
   
   export async function syncRewardsToSubgraph(
     chain: Chain,
     poolId: string
   ): Promise<void> {
     // 1. 从外部 API 获取奖励数据
     const rewardsData = await fetchV4PoolRewardsCampaign(chain, poolId)
     if (!rewardsData) return
     
     // 2. 通过 GraphQL mutation 或直接写入 subgraph
     // 注意: 这需要 subgraph 支持 mutations 或使用外部索引服务
   }
   ```

2. **定期同步**:
   使用 cron job 定期同步奖励数据到 subgraph

## 核心函数说明

### `createOrUpdateRewardsCampaign`

创建或更新奖励活动：

```typescript
createOrUpdateRewardsCampaign(
  poolId: string,              // Pool ID
  campaignId: string,           // 活动 ID
  startTimestamp: BigInt,       // 开始时间
  endTimestamp: BigInt,         // 结束时间（ZERO_BI 表示无结束）
  boostedApr: BigDecimal,      // 提升的 APR
  totalAllocation: BigDecimal, // 总分配量
  distributed: BigDecimal,     // 已分配量
  rewardToken: string,         // 奖励代币地址（'' 表示无）
  blockNumber: BigInt,         // 区块号
  timestamp: BigInt            // 时间戳
): RewardsCampaign
```

### `endRewardsCampaign`

结束奖励活动：

```typescript
endRewardsCampaign(
  campaignId: string,
  blockNumber: BigInt,
  timestamp: BigInt
): void
```

### `updateDistributedRewards`

更新已分配的奖励数量：

```typescript
updateDistributedRewards(
  campaignId: string,
  additionalDistributed: BigDecimal,
  blockNumber: BigInt,
  timestamp: BigInt
): void
```

## 查询示例

### GraphQL 查询

```graphql
query GetPoolWithRewards($poolId: ID!) {
  pool(id: $poolId) {
    id
    token0 {
      symbol
    }
    token1 {
      symbol
    }
    activeRewardsCampaign {
      id
      boostedApr
      startTimestamp
      endTimestamp
      totalRewardAllocation
      distributedRewards
      status
      rewardToken
    }
    rewardsCampaigns(
      where: { status: ACTIVE }
      orderBy: startTimestamp
      orderDirection: desc
    ) {
      id
      boostedApr
      startTimestamp
      endTimestamp
    }
  }
}
```

## 部署步骤

1. **生成类型**:

   ```bash
   cd packages/uniswap-v4-subgraph
   yarn codegen
   ```

2. **构建 subgraph**:

   ```bash
   yarn build
   ```

3. **部署 subgraph**:

   ```bash
   yarn deploy
   ```

## 注意事项

1. **v4-periphery 与 RewardsContract**：本仓库的 `packages/v4-periphery` 中**不包含** RewardsContract 合约实现；奖励合约由其他项目部署或后续提供。Subgraph 端 ABI、mapping、schema 已就绪，部署合约后更新地址即可。

2. **类型生成**: 添加新的实体后，需要运行 `yarn codegen` 生成 TypeScript 类型

3. **向后兼容**: 现有的 Pool 查询仍然有效，`activeRewardsCampaign` 和 `rewardsCampaigns` 是可选的

4. **占位数据源 (0x0)**：RewardsContract 为 `0x0`、startBlock 为 0 时，Graph 不会从该合约索引任何事件，其它数据源（PoolManager、PositionManager 等）不受影响，可正常生产使用。

5. **数据同步**: 如果没有链上合约，需要实现外部数据同步机制

6. **性能**: 奖励数据更新不频繁，可以设置较长的缓存时间

## 下一步

- [x] 添加合约 ABI 和事件处理器（已完成）
- [ ] 部署奖励合约后，更新 `networks.json` 和 `subgraph.yaml` 中的 address 和 startBlock
- [ ] （可选）实现外部 API 到 subgraph 的数据同步服务
- [ ] （可选）添加单元测试
