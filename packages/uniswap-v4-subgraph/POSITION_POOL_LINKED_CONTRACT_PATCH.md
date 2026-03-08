# PositionPoolLinked 事件 - 实现说明

v4-periphery 已克隆到 `packages/v4-periphery`，并在 PositionManager 中实现了 `PositionPoolLinked(tokenId, poolId)` 事件。

## 1. 合约修改（已完成）

- **IPositionManager.sol**：新增事件 `event PositionPoolLinked(uint256 indexed tokenId, bytes32 indexed poolId);`
- **PositionManager.sol**：重写 `subscribe()`，在 `super.subscribe()` 成功后调用 `emit PositionPoolLinked(tokenId, PoolId.unwrap(poolKey.toId()));`

## 2. 构建与部署

需要安装 Foundry 并完成依赖安装：

```bash
# 安装 Foundry（如未安装）
curl -L https://foundry.paradigm.xyz | bash
foundryup

# 在 packages/v4-periphery 中
cd packages/v4-periphery
forge install  # 安装 v4-core 等依赖
forge build
```

部署后，将新合约地址更新到 subgraph 的 `networks.json` 及 `generate-subgraph` 配置。

## 3. Subgraph 端已支持

- ABI 已包含 `PositionPoolLinked(indexed uint256, indexed bytes32)`
- Subgraph 已监听该事件并调用 `handlePositionPoolLinked` 建立 Position–Pool 关联
- 部署包含此事件的 PositionManager 后，Subgraph 将自动索引该关联
