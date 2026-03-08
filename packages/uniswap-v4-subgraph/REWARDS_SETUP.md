# V4 Subgraph RewardsCampaign 设置说明

## ⚠️ 重要提示

**在首次使用前，必须先运行 `yarn codegen` 生成 TypeScript 类型文件！**

当前的 lint 错误是正常的，因为类型文件 (`src/types/schema.ts`) 需要从 `schema.graphql` 生成。

## 快速开始

### 步骤 1: 生成类型文件

```bash
cd packages/uniswap-v4-subgraph
yarn codegen
```

这会根据 `schema.graphql` 生成 `src/types/schema.ts`，包含 `RewardsCampaign` 和更新后的 `Pool` 类型。

### 步骤 2: 验证

运行 codegen 后，lint 错误应该消失。如果还有错误，检查：

1. `schema.graphql` 中的 `RewardsCampaign` 实体定义是否正确
2. `Pool` 实体是否包含 `activeRewardsCampaign` 和 `rewardsCampaigns` 字段

### 步骤 3: 构建和部署

```bash
# 构建
yarn build

# 部署（如果需要）
yarn deploy
```

## 已实现的功能

✅ **Schema 更新**:

- 添加了 `RewardsCampaign` 实体
- 更新了 `Pool` 实体，添加奖励活动关系

✅ **Mapping 文件**:

- `src/mappings/rewards.ts` - 核心函数（已实现）
- `src/mappings/rewards.mapping.ts` - 事件处理器（已实现）

✅ **Subgraph 配置**:

- `subgraph.yaml` 中已添加 RewardsContract 数据源
- `generate-subgraph.ts` 中已包含 RewardsContract 模板

✅ **合约 ABI**:

- `abis/RewardsContract.json` 已存在

## 下一步

1. **部署奖励合约后**，更新 `networks.json` 中 base 的 `RewardsContract.address` 和 `RewardsContract.startBlock`
2. 运行 `yarn generate-subgraph base` 重新生成 subgraph.yaml，或手动修改 subgraph.yaml

详见 `REWARDS_CAMPAIGN_IMPLEMENTATION.md`
