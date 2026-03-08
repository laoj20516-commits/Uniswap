# PositionManager 部署与 Subgraph 更新指南

本指南说明如何部署包含 `PositionPoolLinked` 事件的 PositionManager，并更新 Subgraph 以索引 Position–Pool 关联。

## 1. 部署合约

### 前置条件

- [Foundry](https://book.getfoundry.sh/getting-started/installation) 已安装
- 部署钱包有足够 ETH 用于 gas
- 目标链上的 PoolManager、Permit2 已部署（本脚本使用官方地址）

### 方式 A：使用环境变量（推荐）

脚本会根据当前链 ID 自动选择 PoolManager、WETH9 等地址：

```bash
cd packages/v4-periphery

# 设置环境变量
export RPC_URL="https://mainnet.base.org"   # 或 Base Sepolia: https://sepolia.base.org
export PRIVATE_KEY="0x..."                  # 部署者私钥

# 部署（自动检测 chainId）
forge script script/DeployPosm.s.sol:DeployPosm \
  --broadcast \
  --rpc-url $RPC_URL \
  --private-key $PRIVATE_KEY
```

### 方式 B：显式传参

```bash
forge script script/DeployPosm.s.sol:DeployPosm \
  --broadcast \
  --sig 'run(address,address,uint256,address,bytes32)' \
  --rpc-url $RPC_URL \
  --private-key $PRIVATE_KEY \
  <POOL_MANAGER> <PERMIT2> <UNSUBSCRIBE_GAS_LIMIT> <WETH9> <LABEL_HEX>
```

`LABEL_HEX` 为原生代币标签的 bytes32  hex，例如 ETH：`0x4554480000000000000000000000000000000000000000000000000000000000`。

### 环境变量覆盖

可选覆盖链默认配置：

- `POOL_MANAGER` – PoolManager 地址
- `PERMIT2` – Permit2 地址（默认 `0x000000000022D473030F116dDEE9F6B43aC78BA3`）
- `WETH9` – WETH9 地址
- `UNSUBSCRIBE_GAS_LIMIT` – 默认 `100000`

### 支持的网络

| Chain ID  | 网络              | PoolManager    | WETH9          |
| --------- | ----------------- | -------------- | -------------- |
| 8453      | Base              | 0x498581...    | 0x4200...0006  |
| 84532     | Base Sepolia      | 0x05E733...    | 0x4200...0006  |
| 11155111  | Sepolia           | 0xE03A10...    | 0xfFf997...    |
| 42161     | Arbitrum One      | 0x360E68...    | 0x82aF49...    |
| 1         | Mainnet           | 0x000000...    | 0xC02aaA...    |

### 部署输出

部署成功后会输出：

```text
PositionDescriptor 0x...
PositionManager 0x...
PositionManager deployed at block <BLOCK_NUMBER>
```

请记录 **PositionManager 地址** 和 **部署区块号**，用于更新 Subgraph。

---

## 2. 更新 Subgraph 配置

### 更新 networks.json

```bash
cd packages/uniswap-v4-subgraph

# 用法: yarn update-networks <network> <positionManagerAddress> [startBlock] [--regenerate]
yarn update-networks base 0x<NEW_POSM_ADDRESS> <DEPLOY_BLOCK> --regenerate
```

示例（Base 主网）：

```bash
yarn update-networks base 0x7C5f5A4bBd8fD63184577525326123B519429bDc 25350993 --regenerate
```

- `base`：目标网络（与 `networks.json` 中的 key 一致）
- 第二个参数：新 PositionManager 地址
- 第三个参数：`startBlock`（建议使用部署区块号，可省略则沿用旧值）
- `--regenerate`：同时重新生成 `subgraph.yaml`

`yarn update-networks` 会自动更新 `chains.ts` 中对应网络的 `positionManagerAddress`，用于 ModifyLiquidity 的同交易关联（`sender == positionManagerAddress`）。

### 手动编辑 networks.json（可选）

如需手动修改，编辑 `packages/uniswap-v4-subgraph/networks.json`：

```json
{
  "base": {
    "PoolManager": { "address": "...", "startBlock": ... },
    "PositionManager": {
      "address": "0x<NEW_POSM_ADDRESS>",
      "startBlock": <DEPLOY_BLOCK>
    }
  }
}
```

然后运行：

```bash
yarn generate-subgraph base
```

---

## 3. Subgraph 对 PositionPoolLinked 的支持

Subgraph 已支持：

1. **PositionPoolLinked 事件**：索引 `PositionPoolLinked(tokenId, poolId)`，建立 Position–Pool 关联
2. **同交易关联**：当 `ModifyLiquidity.sender == PositionManager` 时，通过同一交易中的 `Subscription` 日志建立关联
3. **Schema**：`Position.pool`、`ModifyLiquidity.position`、`Pool.positions` 等字段

### 部署 Subgraph

```bash
cd packages/uniswap-v4-subgraph
yarn build
yarn deploy:alchemy   # 或 graph deploy --node <NODE_URL> --ipfs <IPFS_URL>
```

---

## 4. 验证

1. 在区块浏览器上确认 PositionManager 合约已部署
2. 执行一次 `subscribe`，检查是否产生 `PositionPoolLinked` 事件
3. 部署 Subgraph 后，在 Graph Studio 或托管服务中查询 Position 与 Pool 的关联是否正确

---

## 参考

- [POSITION_POOL_LINKED_CONTRACT_PATCH.md](../uniswap-v4-subgraph/POSITION_POOL_LINKED_CONTRACT_PATCH.md) – 合约修改说明
- [DeployPosm.s.sol](script/DeployPosm.s.sol) – 部署脚本
