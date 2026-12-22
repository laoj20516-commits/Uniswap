# data-sync-utils 合约说明

本文档根据 `packages/data-sync-utils/contracts` 当前实现整理，描述 Transparent 代理架构、各合约职责、存储布局与推荐操作流程。

## 目录结构

```text
contracts/
├── factory/
│   └── SyncNodeFactory.sol      # 部署 / 登记 / 升级节点代理
├── proxy/
│   └── DataNode.sol               # 与 EmptyLogic 同形态的初始实现（含 receive）
├── logic/
│   ├── EmptyLogic.sol             # 工厂默认初始实现（占位）
│   └── SyncEngineV2.sol           # 升级后的业务引擎（sync / batch / maintain）
└── test/
    ├── MockERC20.sol              # 测试用可 mint ERC20
    └── MockERC20FalseReturn.sol   # transferFrom 恒返回 false（测 returndata 校验）
```

> 注意：`contracts/proxy/DataNode.sol` **不是** Transparent 代理本身，而是代理背后的一种**实现合约**。链上的 proxy 地址由 `SyncNodeFactory.createSpender` 部署 `TransparentUpgradeableProxy` 时生成。

---

## 架构总览

采用 OpenZeppelin **TransparentUpgradeableProxy + ProxyAdmin**（非 UUPS）：

| 角色 | 合约 / 地址 | 说明 |
|------|-------------|------|
| 工厂 | `SyncNodeFactory` | 创建节点、登记 proxy、经 ProxyAdmin 升级 |
| 代理管理员 | `ProxyAdmin`（工厂构造时创建） | 唯一有权更换实现；owner 为工厂 |
| 节点代理 | `TransparentUpgradeableProxy` | **用户交互与 approve 的地址**；存储落在这里 |
| 初始实现 | `EmptyLogic`（或 `DataNode`） | 仅 Ownable + `version` + `initialize` |
| 业务实现 | `SyncEngineV2` | sync / 批量 / 暂停 / 救援等 |

```text
用户 / 脚本
    │
    ▼
TransparentUpgradeableProxy  ←── 这就是「proxy 地址」
    │  delegatecall
    ▼
EmptyLogic  ──upgrade──►  SyncEngineV2
    │
ProxyAdmin ◄── SyncNodeFactory（UPGRADER_ROLE）
```

要点：

- **逻辑**在实现合约，**状态**在 proxy（`delegatecall`）。
- 升级只换实现地址，**proxy 地址不变**。
- 节点 `Ownable` owner 管业务（如 `config` / `initializeV2`），**不能阻止**工厂角色升级实现。

---

## SyncNodeFactory

路径：`contracts/factory/SyncNodeFactory.sol`

### 状态与角色

| 成员 | 含义 |
|------|------|
| `implementation` | 创建节点时使用的初始实现（immutable，通常为 EmptyLogic） |
| `currentUpgradeImplementation` | 后续 `upgrade*` 将切到的目标实现 |
| `proxyAdmin` | 本工厂创建的 ProxyAdmin |
| `allSpenders` / `userToSpender` | 已创建 proxy 列表与 owner→proxy 映射 |
| `_registeredSpender` | O(1) 登记校验，升级仅允许已登记 proxy |
| `ADMIN_ROLE` | 可调用 `setUpgradeImplementation` |
| `UPGRADER_ROLE` | 可调用各类 `upgrade*` |

### 主要接口

| 函数 | 说明 |
|------|------|
| `createSpender(owner)` | 部署 Transparent 代理并 `initialize(owner)`；拒绝 `owner == 0`；每 owner 仅一个节点 |
| `setUpgradeImplementation(impl)` | 设置下次升级目标实现 |
| `upgradeSpender(proxy)` | 升级单个**已登记** proxy |
| `batchUpgradeSpenders(proxies)` | 批量升级（单笔最多 `MAX_BATCH_OPERATIONS = 100`） |
| `upgradeAllSpenders()` | 一次升级全部；总数 > 100 时 revert，请改用分页 |
| `upgradeSpendersRange(offset, limit)` | 分页升级 `[offset, offset+limit)`，`limit ∈ [1, 100]` |
| `isRegisteredSpender(proxy)` | 是否由本工厂创建并登记 |
| `getAllSpenders()` / `getSpenderCount()` | 查询 |

### 创建节点时发生了什么

1. `new TransparentUpgradeableProxy(implementation, proxyAdmin, initData)`
2. `initData` 使用 `DataNode.initialize.selector`（与 `EmptyLogic.initialize` 签名兼容）
3. 将 proxy 写入 `allSpenders`、`userToSpender`、`_registeredSpender`
4. 发出 `SpenderCreated(owner, spender)` — **脚本应从该事件或 `getAllSpenders` 读取 proxy 地址**（Hardhat node 控制台不会打印工厂内部 CREATE）

---

## EmptyLogic / DataNode（初始实现）

| | EmptyLogic | DataNode |
|--|------------|----------|
| 路径 | `logic/EmptyLogic.sol` | `proxy/DataNode.sol` |
| `version()` | `"EmptyLogic v2.0"` | `"DataNode v2.0"` |
| `initialize` | Ownable 初始化 | 同左 |
| `__gap` | `uint256[50]` | `uint256[50]`（与升级布局对齐） |
| `receive` | 无 | 有（可收 ETH） |

工厂默认以 **EmptyLogic** 为 `implementation`。二者都**没有** UUPS 升级入口；升级一律走 ProxyAdmin。

---

## SyncEngineV2（业务实现）

路径：`contracts/logic/SyncEngineV2.sol`

### 初始化

| 函数 | 时机 |
|------|------|
| `initialize(owner_)` | 若代理**一开始**就指向 SyncEngineV2（`initializer`） |
| `initializeV2(ops_)` | 从 EmptyLogic/DataNode **升级过来后**必调（`reinitializer(2) onlyOwner`），初始化 Reentrancy/Pausable 并设置 `ops` |

升级路径推荐顺序：

1. 部署 `SyncEngineV2` 实现  
2. `factory.setUpgradeImplementation(syncEngine)`  
3. `factory.upgradeSpender(proxy)`（或 range / all）  
4. 节点 owner：`proxy.initializeV2(ops)`  
5. 按需 `config(ops)` 调整收款地址  

`@custom:oz-upgrades-validate-as-initializer` 已标在 `initializeV2` 上，便于 OZ upgrades 插件校验。

### 存储布局（相对 EmptyLogic）

EmptyLogic / DataNode 在 Ownable 之后预留 `__gap[50]`。  
SyncEngineV2 在 Ownable 之后占用约 50 槽：

- ReentrancyGuard `_status`（1）
- Pausable `_paused`（1）
- `ops`（1）
- `__gap[47]`

保证从 EmptyLogic/DataNode 升级时，新变量落在原 gap 区域内。

### 业务接口

| 函数 | 权限 / 修饰 | 行为 |
|------|-------------|------|
| `sync(token, sender, value)` | 任意人；`nonReentrant` + `whenNotPaused` | `transferFrom(sender → ops)` |
| `batch(payloads)` | 同上 | 解码 `(token,user,amt)`，内部调 `_sync`（**禁止**再 `this.sync()`，避免嵌套 nonReentrant） |
| `maintain(tokens, sources)` | `onlyOps`（或 owner） | 按 `min(余额, 授权)` 全额 `_sync` |
| `calculate(token, holder)` | view | 可拉取额度 |
| `config(ops)` | onlyOwner | 设置收款/操作中心 |
| `emergencyPause` / `unpause` | onlyOwner | 暂停开关 |
| `rescueETH` / `rescueERC20` | onlyOwner | 救援误转入资产 |
| `version()` | pure | `"SyncEngine v3.0"` |

ERC20 调用使用内联汇编以省 gas，并校验 returndata：

- 无返回数据：视为成功（兼容 USDT 类）
- 32 字节：按 `bool` 解析，`false` 则 `SyncFailed`
- 其他长度：失败

`ops == 0` 时 `_sync` 回退到 `owner()`；仍为 0 则 `InvalidParams`。

批量上限：`MAX_BATCH_SIZE = 50`。

---

## 地址对照（勿混淆）

| 名称 | 是否为 proxy | 典型来源 |
|------|--------------|----------|
| `createSpender` 返回值 / `getAllSpenders()[i]` / `SpenderCreated.spender` | **是** | 运行时部署 |
| `emptyLogicImpl` | 否 | 部署 JSON |
| `spenderFactory` | 否 | 部署 JSON |
| `proxyAdmin` | 否 | 部署 JSON |
| `stealthLogicImpl` / SyncEngine 实现地址 | 否 | 旧字段名，指升级用逻辑实现 |
| `DataNode.sol` 文件 | 否 | 源码实现，不是链上 proxy |

本地脚本 `scripts/createNode.ts` 在 `createSpender` 后以 **`userToSpender[owner]`** 为权威地址（与工厂存储一致），必要时再解析**工厂**发出的 `SpenderCreated`。不要对 receipt 内任意 log 宽松解码该事件：proxy 初始化会先 `__Ownable_init()`（owner=factory）再 `_transferOwnership(user)`，产生同形的 `OwnershipTransferred`，误读会把 factory 当成 proxy。

对已升级的 proxy，脚本应使用 **实现 ABI**（`hre.viem.getContractAt('SyncEngineV2', proxy)`），与 `processSync` / `upgrade` 一致。Hardhat **node 控制台**仍常显示 `TransparentUpgradeableProxy#<unrecognized-selector>`：地址在 CREATE 时绑定的是 proxy 字节码，EDR 用该 artifact 的 ABI 解析 selector，实现函数名不会出现在 To 标签里。可读调用名以脚本日志中的 `SyncEngineV2#…` 为准。

---

## 推荐本地流程

```bash
# 终端 A：持久化链
yarn exec hardhat node --hostname 127.0.0.1 --port 8545

# 终端 B：部署工厂 + 初始实现
yarn deploy

# 创建节点 → 得到 proxy
yarn create-node

# 升级到 SyncEngineV2（工厂 ProxyAdmin 升级 + 节点 owner 的 initializeV2）
yarn update

# 再 approve：部署 MockERC20 → mint → 客户 EOA approve(proxy)
# （须在 update 之后；脚本会检查 proxy 已是 SyncEngine）
yarn mock-erc20

# 同步
yarn sync
```

测试：

```bash
yarn test          # Transparent 升级 + batch/maintain + false ERC20 等
yarn run check     # solhint
```

---

## 安全与权限摘要

1. **升级中心化**：持有 `ADMIN_ROLE` / `UPGRADER_ROLE` 的地址可更换全体节点实现；节点 owner 无法否决。  
2. **登记约束**：未登记地址不能被 `upgradeSpender` / `batchUpgradeSpenders` 升级。  
3. **分页升级**：节点数 > 100 时用 `upgradeSpendersRange`，勿依赖单次 `upgradeAllSpenders`。  
4. **升级后必做**：`initializeV2`（`yarn update` 在操作员即为节点 owner 时会自动调用；否则需各节点 owner 自行调用），否则 Reentrancy/Pausable/`ops` 可能处于未正确初始化状态。  
5. **approve 目标**：用户须对 **proxy 地址**授权，不是实现合约地址。本地流程：**update 后再** `yarn mock-erc20`（approve）。  
6. **脚本 ABI**：`scripts/contracts-config.ts` 的 `factoryAbi` / `syncEngineAbi` 从 `artifacts/contracts/**/*.json` 加载；改 `.sol` 后先 `yarn build`，勿再手写 ABI 子集。

---

## 版本字符串

| 实现 | `version()` |
|------|-------------|
| EmptyLogic | `EmptyLogic v2.0` |
| DataNode | `DataNode v2.0` |
| SyncEngineV2 | `SyncEngine v3.0` |

可用于升级前后链上自检（对 proxy 调 `version()`）。
