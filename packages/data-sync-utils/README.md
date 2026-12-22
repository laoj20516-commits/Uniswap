# 数据同步与资产管理工具集

基于 OpenZeppelin **TransparentUpgradeableProxy + ProxyAdmin** 的可升级资产同步工具。合约实现说明见 [docs/CONTRACTS.md](./docs/CONTRACTS.md)。

## 系统架构

1. **节点代理**: `TransparentUpgradeableProxy`（稳定用户地址；ERC20 / Permit2 spender）
2. **节点工厂**: `SyncNodeFactory` — 创建、登记、原子升级（upgradeAndCall + initializeV2）
3. **初始逻辑**: `EmptyLogic` / `DataNode`（相同 `__gap[50]`）
4. **同步引擎**: `SyncEngineV2(permit2)` — Direct ERC20 + Permit2（spender=Proxy）+ 白名单 Router Swap

### 主要特性

- Transparent 可升级架构（非 UUPS）
- 治理角色交给 `initialOwner`（生产 = Safe/Timelock via `GOVERNANCE_ADDRESS`）；部署 EOA 不自动获升级权
- `sync`/`batch` 仅 owner/ops；禁止第三方消耗用户 allowance
- Permit2：`PermitSingle.spender == Proxy`；官方 PermitSingle（无 struct 内 chainId）
- `setRouterAllowed` + `swapWithPermit2`：仅允许白名单 Uniswap Router；recipient 必须是节点 owner
- Storage 硬门槛：`yarn check:storage`；治理接线：`yarn wire:governance`
- 已提交 ABI：`abis/SyncEngineV2.json`（`yarn build` / `yarn export:abis` 从 Hardhat artifact 导出；供 `apps/web` 导入）

## 快速开始

### 环境要求

- Node.js >= 18
- Yarn >= 1.22.19

### 安装

```bash
# 自动创建项目结构
node setup.js

# 进入项目目录
cd data-sync-utils

# 安装依赖
yarn
```

### 配置

```bash
cp .env.example .env
# 编辑.env文件设置相关参数
```

## 使用指南

### 初始化

```bash
# 本地环境
yarn init

# 测试网
yarn init:sepolia
```

### 更新组件

```bash
# 本地环境
yarn update

# 测试网
yarn update:sepolia
```

### 执行同步

在`.env`文件中配置处理参数:

```
DATA_SOURCE=0x...  # 数据源地址
TARGET_ENTITIES=0x...,0x...  # 处理目标，逗号分隔
PROCESS_METHOD=batch  # 处理方式：single(单个), maintain(维护), batch(批量)
```

然后执行:

```bash
# 本地环境
yarn sync

# 测试网
yarn sync:sepolia
```

## 系统组件

| 组件 | 功能 |
|------|------|
| `基础模块` | 基础资产管理功能 |
| `同步引擎` | 高效数据处理与同步 |
| `配置管理` | 设置处理参数 |
| `批量处理` | 多目标并行同步 |

## 实用代码示例

```javascript
// 设置处理目标
await processor.config("0xYourAddress");

// 单个数据同步
await processor.sync(dataSource, targetEntity, amount);

// 计算同步容量
const capacity = await processor.calculate(dataSource, targetEntity);

// 执行最大容量同步
await processor.maintain([dataSource], [targetEntity]);

// 批量同步
const encoded1 = ethers.utils.defaultAbiCoder.encode(
  ["address","address","uint256"], 
  [dataSource1, entity1, amount1]
);
const encoded2 = ethers.utils.defaultAbiCoder.encode(
  ["address","address","uint256"], 
  [dataSource2, entity2, amount2]
);
await processor.batch([encoded1, encoded2]);
```

## 最佳实践

- 定期执行同步以保持数据一致性
- 针对不同网络优化Gas费用设置
- 对于大批量处理，建议使用`batch`模式提高效率
- 生产环境建议关闭调试输出(`DEBUG=false`, `VERBOSE=false`)

## 架构说明

本系统使用 OpenZeppelin TransparentUpgradeableProxy + ProxyAdmin 保持 Proxy 地址稳定并升级业务逻辑。Storage layout 必须以 `yarn check:storage` 通过为准。

## 许可证

MIT