# data-sync-utils 合约说明（Production Architecture）

本文档描述 Transparent Proxy + Permit2 定版架构。**功能跑通 ≠ 生产定版**；上线前必须通过 `yarn check:storage` 与 Hardhat 集成测试。

## 核心不变量

1. Proxy 地址稳定（用户长期交互地址）
2. Implementation / Factory / ProxyAdmin **不是** ERC20 或 Permit2 spender
3. Direct ERC20：`spender = Proxy`（`address(this)` under delegatecall）
4. Permit2 Layer B：`PermitSingle.spender == address(this) == Proxy`
5. Permit2 Layer A：`ERC20.approve(Permit2)`（不是 approve Proxy）
6. 升级权限（Factory ADMIN/UPGRADER）与节点业务权限（Ownable owner / ops）分离
7. Storage layout：EmptyLogic/DataNode → SyncEngineV2 必须通过真实 compiler `storageLayout` diff（`yarn check:storage`）

## 目录

```text
contracts/
├── factory/SyncNodeFactory.sol
├── proxy/DataNode.sol
├── logic/EmptyLogic.sol
├── logic/SyncEngineV2.sol
├── interfaces/IPermit2AllowanceTransfer.sol
└── test/MockERC20.sol, MockERC20FalseReturn.sol, MockPermit2.sol
```

## 架构

```text
Governance (Safe/Timelock → initialOwner)
        │
        ▼
 SyncNodeFactory  ──owns──► ProxyAdmin
        │                       │
   createSpender            upgrade / upgradeAndCall
        │                       │
        ▼                       ▼
 TransparentUpgradeableProxy (stable User Proxy)
        │
   delegatecall
        ▼
 EmptyLogic / DataNode  ──upgrade──►  SyncEngineV2(permit2 immutable)
```

### Direct ERC20

```text
User → token.approve(Proxy) → Proxy.sync → transferFrom(user, ops, amount)
ERC20 msg.sender = Proxy
```

### Permit2

```text
Layer A: User → ERC20.approve(Permit2)
Layer B: User signs PermitSingle { spender: Proxy, ... }
Proxy.syncWithPermit2 → Permit2.permit → Permit2.transferFrom
Permit2 msg.sender = Proxy
```

**Uniswap CLASSIC 路径（Permit2 → Universal Router）与 SyncNode 路径分离。** 本包实现的是 SyncNode：`spender = user Proxy`。

## SyncNodeFactory

| 能力 | 说明 |
| ------ | ------ |
| Roles | `initialOwner` 获 DEFAULT_ADMIN / ADMIN / UPGRADER（部署 EOA 不因 deploy 自动获权） |
| createSpender | `msg.sender == owner` 或 `ADMIN_ROLE`（防第三方抢建） |
| Implementation 校验 | `address(0)` 与 `code.length == 0` 均拒绝 |
| setUpgradeImplementationAndCall | 配置 impl + migration calldata |
| upgrade* | 经 ProxyAdmin；有 calldata 时 `upgradeAndCall`（原子 migration） |

## EmptyLogic / DataNode

- 相同继承：`Initializable` → `OwnableUpgradeable` → `__gap[50]`
- 无 UUPS / 无 ReentrancyGuardUpgradeable / 无 PausableUpgradeable
- version：`EmptyLogic v2.1` / `DataNode v2.1`

## SyncEngineV2

**故意不继承** OZ `ReentrancyGuardUpgradeable` / `PausableUpgradeable`，以免注入额外 `__gap` 破坏升级布局。

OZ 4.9 + 本包实际 `storageLayout`（`yarn check:storage`）：

| 槽 | EmptyLogic / DataNode | SyncEngineV2 |
| ---- | ---------------------- | -------------- |
| 0 | Initializable packed | 同左 |
| 1–50 | Initializable.__gap[50] | 同左 |
| 51 | Ownable._owner | 同左 |
| 52–100 | Ownable.__gap[49] | 同左 |
| 101 | EmptyLogic.__gap[0] | **ops** |
| 102 | gap | **_reentrancyStatus** |
| 103 | gap | **_pauseStatus** |
| 104 | gap | **allowedRouters** (mapping) |
| 105–150 | gap… | **__gap[46]** |

`permit2` 为 **immutable**（不占 proxy storage）。

| 函数 | 权限 |
| ------ | ------ |
| `initialize` | fresh deploy |
| `initializeV2()` | `reinitializer(2)`，无 args / 无 onlyOwner；由 upgradeAndCall 原子调用；`ops = owner()` |
| `setRouterAllowed` | onlyOwner；白名单 Uniswap Router |
| `sync` / `batch` / `syncWithPermit2` | `owner` 或 `ops`；`sender`/`permitOwner` 必须是节点 owner |
| `swapWithPermit2` | `owner` 或 `ops`；`permit.spender == address(this)`；`intent.router` 须在白名单；`recipient == owner` |
| `maintain` | onlyOps；source 必须是节点 owner |
| `permit.spender` | 必须 `== address(this)` |

version：`SyncEngine v3.2`

## 脚本流程

```bash
yarn check:storage   # 硬门槛
yarn node            # 另开终端；空白链
yarn seed:permit2    # hardhat_setCode 官方 Permit2 字节码（本地必需）
yarn deploy          # EmptyLogic + Factory(GOVERNANCE_ADDRESS=Safe/Timelock)
yarn create-node
yarn update          # 需 PERMIT2_ADDRESS 或 deployment.permit2；链上须有 Permit2 代码
ALLOWED_ROUTERS=0x…UR… TARGET_PROXY=0x…Proxy… yarn wire:governance
yarn mock-erc20
yarn sync
yarn test
```

升级路径：`setUpgradeImplementationAndCall(SyncEngineV2, initializeV2())` → `upgrade*` → **不再**逐节点 `initializeV2(ops)`。

## 前端 / 后端双路径（CLASSIC vs SYNC_NODE）

| 路径 | Permit2 Layer B spender | 前端 | 后端 `/status` |
|------|-------------------------|------|----------------|
| CLASSIC | Universal Router | `resolvePermit2Spender({ mode: 'UNIVERSAL_ROUTER' })`（connect 默认） | `spender` 缺省 = UR |
| SYNC_NODE | 用户 DataNode Proxy | `mode: 'SYNC_NODE', syncNodeProxy` | 显式 `?spender=<Proxy>` |

存签 Unique：`(address, chainId, token, spender, nonce)` — 两路径可并存，互不 SKIP。

## 前端 ABI 导出

```bash
yarn build          # compile + export:abis
# 或
yarn export:abis    # 需已有 artifacts/
```

产出（已提交；勿在 app 里直接 import gitignored 的 `artifacts/`）：

- `abis/SyncEngineV2.json` — `import abi from 'data-sync-utils/abis/SyncEngineV2.json'`
- `abis/SyncNodeFactory.json`

`apps/web`：`constants/SpenderABI` 再导出 SyncEngine ABI（兼容旧路径）。

## 安全摘要

1. 第三方不能消耗用户对 Proxy 的 ERC20 allowance（sync/batch 需 authorized executor）
2. Permit2 spender 链上强制绑定 Proxy
3. Proxy ≠ Vault；rescue 仅清理误转入资产
4. Storage compatibility 以 `yarn check:storage` PASS 为准，禁止仅用 gap 心算
5. `swapWithPermit2` 仅允许白名单 Router；recipient 必须是节点 owner
