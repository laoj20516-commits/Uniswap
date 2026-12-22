# 合约实现说明

> 基线日期：2026-09-12  
> 最后复核：2026-09-26（对照 `contracts/`、ERC-1967/UUPS 单测与 `yarn verify:impl-compat` / `yarn storage:check`）  
> 边界：描述仓库内合约行为与**脚本真实流程**；不表示 Mainnet/Sepolia 已部署  
> 总览见 [`Data Sync Utils 项目架构.md`](../Data%20Sync%20Utils%20项目架构.md)

## 1. 定位

EVM 可升级资产同步节点：`SyncNodeFactory` 为不同 owner 创建隔离的 **ERC-1967 代理**；业务逻辑在 **实现合约** 上，经 `delegatecall` 执行。节点经 ERC20 allowance 或 Permit2 将用户资产直接转到 `ops`。不是跨链桥，也不做长期托管。

```text
（治理目标态）
Safe → TimelockController → SyncNodeFactory → ERC1967Proxy（节点地址）
                                              └─ delegatecall → 当前唯一 Implementation
```

**一句话：** 工厂管创建/登记/升级；Proxy 是稳定身份与存储；Implementation 是可插拔模块。

### 1.1 模块化合约 · 代理合约 · 实现合约

本仓库把「智能合约」拆成三层，避免把业务逻辑焊死在对外地址上：

| 概念 | 本仓库落点 | 说明 |
| --- | --- | --- |
| **工厂（控制面）** | `SyncNodeFactory` | 创建节点、登记列表、Implementation Registry、按角色单个/批量/灰度升级、ops 映射同步 |
| **代理合约（稳定身份）** | OZ `ERC1967Proxy`（`createSpender` 部署） | 对外固定地址；持有状态存储与 **ERC-1967 implementation 槽**；用户/运维只碰这个地址 |
| **实现合约（可插拔模块）** | `EmptyLogic` / `DataNode` / `SyncEngineV2` | 经 `delegatecall` 提供当前能力；布局兼容时可由 Factory 更换，代理地址与存储保留 |

#### ERC-1967 / UUPS 约束

- **任意时刻 Proxy 槽位只指向一个 Implementation**（UUPS 升级写入同一 ERC-1967 槽；不是多实现并行挂载）。  
- 节点 `_authorizeUpgrade` **仅接受创建它的 Factory**；owner 即使持有节点侧 `UPGRADER_ROLE` 也不能直接 `upgradeToAndCall`。  
- 工厂侧升级还须：调用者有 **`UPGRADER_ROLE`**、目标已 **`approveImplementation`**（含 `proxiableUUID()` == ERC-1967 impl slot + 审批时 `codeHash` 仍匹配）、三实现 **布局兼容**（`ops` / `maxBatchSize` / `factory` + `__gap[46]`，见 §7）。  
- **不是任意换**：缺角色、未 approve、UUID/codeHash 失败或布局不兼容时升级会 revert；成功则**地址不变、存储保留**，业务能力随新实现切换。

#### 三套实现：可切换选项（能力不同）

| 实现 | 定位 | 有什么 | 没有什么 |
| --- | --- | --- | --- |
| `EmptyLogic` | 几乎是壳；Factory 构造种子 | UUPS 骨架、共享存储前缀、`version()` | 无 `sync` / Permit2 转账 / `setOps` / 暂停 API / `setMaxBatchSize` |
| `DataNode` | 默认 **create 模板**（轻量运营实现） | `setOps`、暂停/`unpause`、`setMaxBatchSize`、immutable `permit2` 槽位预留 | **无** `sync` / `syncWithPermit` / `batch` / `maintain` |
| `SyncEngineV2` | 业务引擎 | `sync` / `syncWithPermit`（Permit2）/ `batch` / `maintain`、救援、`config`/`transferOps` | —（升上来才有同步业务） |

因此：**`sync` / Permit2 同步只在 Proxy 挂上 `SyncEngineV2` 时才有**；停在 `EmptyLogic` 几乎只有壳；停在 `DataNode` 可运营配置但仍不能 sync。仅当 `PIN_SYNCENGINE_TEMPLATE=true` 时新建节点才直接钉 SyncEngine（逃生阀，非常态）。

浏览器上若只验证了 Proxy 壳，会看到 `ERC1967Proxy#<unrecognized-selector>`。公共链用 `yarn audit:sepolia`（实现源码 + 自动 Proxy↔Implementation；见 [`runbooks/etherscan-proxy-abi.md`](runbooks/etherscan-proxy-abi.md)）。本地验证：`yarn verify:impl-compat`、`yarn storage:check`、相关 Hardhat/Foundry 升级单测。

最终规格与验收清单见 [`CONTRACT_SYSTEM_GOAL.md`](CONTRACT_SYSTEM_GOAL.md)。

---

## 2. 正确生命周期流程（Hardhat 主路径）

以 `package.json` 脚本为准；合约层所有「建节点 / 升级」只经由 Factory。

### 2.1 基础设施部署 — `yarn init` / `yarn deploy:*` → `scripts/deploy.ts`

| 序 | 动作 | 结果 |
| --- | --- | --- |
| 1 | 部署 `EmptyLogic` | 仅实现合约；initializer 已禁用 |
| 2 | 部署 `SyncNodeFactory(EmptyLogic, admin, upgrader)` | 初始 template = EmptyLogic（已 approve v1） |
| 3 | （按需）`grantRole` 补齐列表中**其余 EOA** admin/upgrader | 与 `manifest.roles` 一致；**不含**公共链 Timelock（Timelock 在 handoff 授角） |
| 4 | 部署 `DataNode` → `approveImplementation` → `setImplementationTemplate(DataNode)` | **新建节点默认 DataNode** |
| 5 | 部署 `SyncEngineV2` → `approveImplementation(v2)`；校验 `permit2` 一致 | 升级目标就绪；默认**不**钉模板 |
| 5b | 可选 `PIN_SYNCENGINE_TEMPLATE=true` | 逃生阀：钉 SyncEngine 使新建即可 sync |
| 6 | 本地链（31337）默认再部署 Timelock，并给 Timelock 授 Factory 角色；部署者 EOA **仍保留** Factory 角色便于本地运维。可用 `LOCAL_BOOTSTRAP_GOVERNANCE=false` 关闭 | 见 `deploy.ts` |
| 7 | 写 `deployments/*` 与 v3 manifest | **`nodes: []`——本脚本不创建任何节点** |

公共链（Sepolia/Mainnet）同脚本部署合约。角色收尾分两档：

- **默认 bootstrap**：本步**不**把 Timelock 写入 Factory ADMIN/UPGRADER，也**不**做 handoff renounce；Safe/Timelock 交接走 §2.4。
- **`GOVERNANCE_ROLES_TIMELOCK_ONLY=true`**：钉模板后 **deploy 内**即 grant Timelock + renounce 部署者 ADMIN/UPGRADER；`DEFAULT_ADMIN_ROLE` 仍在部署者，留给 `HANDOFF_STAGE=renounce`。此后 **禁止** EOA `node:create` / `update` / `canary`。

### 2.2 创建节点 — `yarn node:create:*` → `scripts/createNode.ts`

1. 脚本先调 `factory.predictSpenderAddress(owner)` 打印新节点预测地址（`DRY_RUN=true` 时也打印并写入结果的 `predictedNode`，可先登记到 manifest / 让用户预先授权）；工厂字节码里没有该函数（Sepolia 上的旧 CREATE 工厂）时只告警“不支持预测”，不会把 RPC 错误误判为不支持  
2. 持 `ADMIN_ROLE` 调用 `factory.createSpender(owner)`；交易确认后核对 `SpenderCreated` 中的节点地址与预测一致，不一致即报错  
3. Factory：先登记索引并发 `SpenderCreated`，再以 CREATE2 部署 `ERC1967Proxy(implementationTemplate, initialize(owner, factory))`；salt = `keccak256(abi.encode(owner, spenderNonces[owner]))`。初始化失败则整笔回滚，nonce 与索引都不变  
4. 默认模板为 **DataNode**（`PIN_SYNCENGINE_TEMPLATE` 保持 unset/`false`；仅逃生阀设 `true` 才钉 SyncEngine）；初始 `ops = owner`，Factory 用 `opsToSpenders` / `proxyToOps` 索引  
5. 可选：owner 调 `setMaxBatchSize`；脚本更新 spenders / manifest `nodes[]`

`node:create` 要求部署者 EOA 持 `ADMIN_ROLE`，只适用于 bootstrap。治理移交后 `ADMIN_ROLE` 只在 Timelock 上，改走治理操作 `safe:prepare --kind create-spender --owner 0x…`：排期前读取同一区块的预测地址、owner 序号和模板，打印出来并写入操作文件 `expectedSpender`，Timelock 等待期间即可把地址交给客户；`governance:execute` 发送前重新预测，若期间换了模板或该 owner 先建了别的节点（地址已变）就拒绝执行，执行后核对 `SpenderCreated` 与记录一致。详见 `docs/runbooks/governance-bootstrap.md`「Creating nodes after handoff」。

### 2.3 升级

| 方式 | 命令 / 脚本 | 合约行为 |
| --- | --- | --- |
| DataNode→V2 / →V3 | `upgradeSpenderWithData` / `upgradeSpendersPage` + `initializeV2()` / `initializeV3()` | 须先 `approveImplementation`；生产用**分页原子**路径（治理 `upgrade-page --initializer`） |
| 舰队升级 | `yarn update` → `scripts/upgrade.ts`（`MULTI=true DEPLOY=true`，`UPGRADE_IMPLEMENTATION` 默认 `SyncEngineV3`） | 部署新实现 → `approveImplementation`（版本按实现推导：V2=2、V3=3）→ `setImplementationTemplate` → Upgrader 按节点所需 initializer 分批 `batchUpgradeSpenders`，升级后校验实现与 initialized version |
| 灰度 | `yarn canary:*` | Admin `setProxyUpgradeTarget`（目标须已 approve）→ Upgrader `upgradeSpender`，或 initializer 未执行时 `upgradeSpenderWithData(node, initializeV2/V3)` → `clear` |
| 单交易 best-effort | `batchUpgradeAllSpenders` | **仍在一笔交易内**分片；大规模勿依赖此函数 |

升级授权：节点 `_authorizeUpgrade` **只接受 Factory**；owner/EOA 不能直接 `upgradeToAndCall`。工厂调用者还须持有 **`UPGRADER_ROLE`**。

目标实现必须在 Factory **Implementation Registry**（`approved`，含 `proxiableUUID` + codeHash）中，且与现实现 **布局兼容**（§7）。成功升级后 Proxy **地址与存储保留**，能力随新 Implementation 切换（§1.1）。
- **软失败**：`batchUpgradeSpenders` / `batchUpgradeAllSpenders` → `_upgradeProxyWithErrorHandling`（`Panic` + `bytes`/`Error(string)` 经 `_extractErrorReason`）

### 2.4 治理交接（公共链目标态，脚本已实现）

与合约部署分离。**先选角色模式，再选命令序列**（勿混用）。

#### 分支 A — 默认 bootstrap（`GOVERNANCE_ROLES_TIMELOCK_ONLY` unset/`false`）

1. 外部 Safe + 环境配置（`SAFE_ADDRESS` 等）  
2. `yarn governance:deploy-timelock:sepolia`  
3. `yarn init:sepolia`（§2.1；部署者仍持 ADMIN/UPGRADER）  
4. **可用**部署者 EOA：`yarn node:create:sepolia` / `update:sepolia` / canary  
5. `HANDOFF_STAGE=grant` → `yarn governance:handoff:sepolia`（授 Timelock）  
6. 验收后 `ALLOW_DEPLOYER_RENOUNCE=true` + `HANDOFF_STAGE=renounce` → 部署者离开 Factory  
7. 之后变更：encode → Safe schedule → Timelock execute（勿再用 EOA 写路径）

#### 分支 B — Timelock-only（`GOVERNANCE_ROLES_TIMELOCK_ONLY=true`）

1–3 同分支 A（init 末尾已把 ADMIN/UPGRADER 交给 Timelock）。  
4. **禁止** EOA `yarn node:create:*` / `update:*` / `canary:*` — 必失败或违宪。  
5. 建节点 / 升级：`yarn governance:encode-operation` → payload / safe-builder → Safe schedule → Timelock execute。  
6. `HANDOFF_STAGE=renounce` 仍用于放弃部署者 `DEFAULT_ADMIN_ROLE`（及任何残留角色）。

本地一键演练：`yarn local:drill`（deploy → createNode → upgrade → MockToken → 授权 → sync → verify）。

### 2.5 运行时资金流（节点已是 SyncEngineV2）

```text
用户授权节点（allowance 或 Permit2）
        │
        ▼
sync / syncWithPermit / batch / maintain
        │  transferFrom → ops
        ▼
      ops 地址（非节点长期托管）
```

- `sync` / Permit2 / `batch`：**无 onlyOps**，但 `nonReentrant` + `whenNotPaused`  
- `maintain`：**onlyOps**（ops 或 owner）+ 同上  
- 暂停 / 救援：仅 owner  

---

## 3. 源码地图

| 路径 | 在流程中的位置 |
| --- | --- |
| `contracts/factory/SyncNodeFactory.sol` | 创建/注册/模板/灰度/升级唯一控制面 |
| `contracts/logic/EmptyLogic.sol` | deploy 步骤 1–2 的种子模板；`version()` = `EmptyLogic v1.3-RG-Layout` |
| `contracts/logic/SyncEngineV2.sol` | 业务实现 + `initializeV2()` 版本钩子（DataNode→V2，仅工厂可调）；deploy 审批为升级目标 |
| `contracts/proxy/DataNode.sol` | **deploy 默认 create 模板**（V1 含 Pausable/Reentrancy；见 §5.1） |
| `contracts/utils/ERC20Helper.sol` | 引擎 ERC20 汇编 helper（唯一生产 helper） |
| `contracts/utils/Permit2Deployer.sol` / `Permit2Forwarder.sol` | `DevPermit2*`；仅 `chainid == 31337` |
| `contracts/mocks/*` | 测试夹具（含 `ReentrancyMocks`、`UpgradeBehaviorMock` 等） |

### 3.1 生产禁区（三类，勿混为一谈）

| 类别 | 内容 | 说明 |
| --- | --- | --- |
| **不要部署** | `DevPermit2*`、`mocks/*`、自建 Permit2 | 本地/测试专用；公共链用 canonical Permit2 |
| **不要这样用** | `batchUpgradeAllSpenders` 当跨交易分页；常态设 `PIN_SYNCENGINE_TEMPLATE=true` | 合约/开关仍存在：前者单笔 best-effort，生产舰队用 `upgradeSpendersPage`；后者默认 **unset/`false`**（DataNode-first），`true` 仅逃生阀 |
| **部署策略** | 旧 Factory（`proxyToOwner` / `syncOwner`） | ABI 不兼容现 `proxyToOps` / `syncOps`；须**全新部署**，不能原地修补 |

另：`script/Deploy.s.sol` 已对齐 Hardhat **DataNode-first**（EmptyLogic → Factory → DataNode 钉模板 → SyncEngineV2 approve），但 **仅 `chainId == 31337`**（NON-PRODUCTION）。Sepolia/Mainnet 仍以 Hardhat `scripts/deploy.ts`（`yarn init:sepolia`）为准。

---

## 4. SyncNodeFactory（合约能力摘要）

- 角色：`ADMIN_ROLE`（创建、模板、灰度、批上限）、`UPGRADER_ROLE`（升级）、`DEFAULT_ADMIN_ROLE`（授角）。  
- `createSpender`：注册 `spenders` / `opsToSpenders` / `proxyToOps` / `isRegistered` / `userToSpender`，登记先于 CREATE2 部署（初始化函数执行时节点已在登记表中）。  
- `predictSpenderAddress(owner)` / `spenderNonces(owner)`：下一个节点地址由 owner、该 owner 已创建数与**当前** `implementationTemplate` 决定；同一 owner 再创建或管理员 `setImplementationTemplate` 后预测值会变，其他 owner 创建节点不影响。链下可用 `getCreate2Address(factory, salt, keccak256(ERC1967Proxy.bytecode ++ abi.encode(template, initData)))` 复算。已部署在 Sepolia 的旧工厂仍是 CREATE，不提供该函数。  
- `setImplementationTemplate` / `setProxyUpgradeTarget`：全局 vs 单节点升级目标；目标须已 `approveImplementation`。  
- `approveImplementation` / `revokeImplementation`：Implementation Registry（version + codeHash）。  
- `syncOps`：仅已注册 proxy；与节点 `ops`/`config`/`transferOps`/`setOps` 联动。  
- `ABSOLUTE_MAX_BATCH_SIZE = 100`；默认 `batchUpgradeLimit = 20`。  
- 写入口（除 `syncOps`）带 `nonReentrant`。  
- 实现校验：`code.length > 0` 且 `proxiableUUID()` == ERC-1967 implementation slot。  
- 升级事件：`SpenderUpgraded(proxy, oldImpl, newImpl, data)`；`UpgradeFailed(proxy, targetImpl, reason)`。

---

## 5. 节点实现对比

### 5.1 DataNode：本地轻量「代理实现合约」

本地语境下，节点对外永远是 **ERC1967Proxy**；`DataNode` 的定位是挂在该代理后面的 **实现合约**（implementation），不是代理本身。

它与 `SyncEngineV2` / `EmptyLogic` **同一继承树与存储前缀**（含 ReentrancyGuard + Pausable），`__gap = 46`。V1 即钉住暂停/重入布局，避免升 V2 时突然增加父合约。功能上介于 EmptyLogic 与 SyncEngine 之间：

| 能力 | 说明 |
| --- | --- |
| 作为实现被代理 delegatecall | Factory 以之为 `implementationTemplate` 时，`createSpender` 产出的代理即执行 DataNode 逻辑 |
| 共享布局 | `ops` / `maxBatchSize` / `factory` + `__gap[46]`，进 storage baseline；可与 EmptyLogic / SyncEngine **互换升级** |
| 运营配置 | `setOps`（onlyOwner → `factory.syncOps`，同 ops 短路）、`setMaxBatchSize`、`pause`/`unpause` |
| Permit2 槽位 | immutable `permit2`（默认 canonical）；为升到引擎预留，本身不做转账 |
| 升级门禁 | `_authorizeUpgrade` 仅 Factory；`canUpgrade(account)` 供运维检查 |
| 不做的事 | 无 `sync` / Permit2 / `batch` / `maintain` / 救援 |

仓库中的实际用法：

1. **代理实现兼容桥**：`verify-implementation-compatibility.ts` 在同一代理上跑 `EmptyLogic ↔ DataNode ↔ SyncEngineV2`。  
2. **Factory / 权限测试**：用 DataNode 作实现，验证 `createSpender` + `setOps` → `syncOps`。  
3. **恶意实现基类**：`MaliciousSpender` 继承 DataNode。  
4. **运维探测 / 前端 ABI / legacy 模板**：见既有脚本与 `frontend-abi.ts`。

现行 `deploy.ts` **默认 create 模板是 DataNode**；SyncEngineV2 / V3 部署后进入 registry，经 `upgradeToAndCall(initializeV2 / initializeV3)` 升级。reinitializer 只推进 Initializable 版本号且仅工厂可调；全部生产升级入口（`upgrade.ts`、`canary-upgrade.ts`、治理 `safe:prepare` / `governance:execute` 探测）都由 `scripts/ops/node-initializer.ts` 按目标实现的 `reinitializerVersion()`（旧实现退回 `version()` 前缀）和节点 initialized version 规划并在升级后校验，详见 [PERMIT2_MODES_AND_V3.md](PERMIT2_MODES_AND_V3.md) §5。
### 5.2 三实现对照

| | EmptyLogic | DataNode | SyncEngineV2 |
| --- | --- | --- | --- |
| 现行 `deploy.ts` 角色 | Factory 构造种子 | **默认 create 模板** | 审批后升级目标 |
| 同步/Permit2 业务 | 无 | 无 | 有 |
| `setOps` / 批大小写入 | 无 | 有 | 经 `config`/`transferOps`/`setMaxBatchSize` |
| Pausable / ReentrancyGuard | 有 | 有（V1 基线） | 有 |
| `permit2` | `address(0)` | canonical/可 override | canonical/可 override |
| 升级 | 仅 Factory | 仅 Factory | 仅 Factory |

三份实现共享存储前缀（见 §7）。

---

## 6. owner 与 ops

- **升级**：仅 Factory（最终应由 Timelock 持有 Factory 角色）。  
- **owner**：暂停/救援、`config`/`setMaxBatchSize`；满足 `onlyOps` 时也可 `maintain`/`transferOps`。  
- **ops**：日常 `maintain`、`transferOps`。  
- **资金**：`user → ops`；节点是 spender，不是托管金库。

### 职责分离（生产策略）

- 生产拓扑：节点 **owner = 治理 Safe 多签**，**ops = 金库 / 运营热钱包**，且 owner ≠ ops。
- **链上不强制**：合约只要求 `ops` 非零，`config` / `setOps` / `transferOps` 可自由改（与 OpenZeppelin / Safe 生产惯例一致，便于轮换与应急）。`createSpender(owner)` 引导时 `ops = owner`，因此新建节点天然“未分离”。
- **强制点在配置 + 校验层，本地与线上同一套代码**：
  - `utils/node-ops-policy.ts`：`assertNodeOwnershipPolicy` / `readNodeOwnership` / `verifyNodeOwnership`（唯一策略源）。
  - `governance/*.json` 的 `treasury` 字段（`parseGovernanceConfig` 拒绝零地址与 `treasury == safe`）。
  - `validateGovernanceTopology`：配置了 `treasury` 时，遍历 `factory.getAllSpenders()`，每个节点必须 owner == Safe、ops == treasury、owner ≠ ops，任一失败即 `topologyReady = false`。本地演练与 `governance:validate`（Sepolia 写入前）调用的是同一个函数。
- 操作顺序：`createSpender(SAFE)` → Safe 以 2-of-3 `execTransaction` 调用节点 `config(treasury)`（DataNode 为 `setOps`）→ `governance:validate` 通过。

---

## 7. 存储布局

| slot | 字段 | 类型 |
| --- | --- | --- |
| `0` | `ops` | `address` |
| `1` | `maxBatchSize` | `uint256` |
| `2` | `factory` | `address` |
| `3` | `__gap` | `uint256[46]` |

`permit2` 为 immutable，不占槽。基线：`security/storage-layout-baseline.json`；`yarn storage:check` 强制校验。

---

## 8. Permit2（合约侧）

- Canonical：`0x000000000022D473030F116dDEE9F6B43aC78BA3`。  
- `SyncEngineV2` / `DataNode`：immutable；公共部署禁止偏离 canonical。  
- `EmptyLogic`：`permit2 == 0`。  
- Mock / DevPermit2*：**不要部署**到生产（仅本地 `31337`）。

网络 fail-closed 与 manifest 见架构文档第 5–6 节。禁区分类见 §3.1。

---

## 9. 脚本验证入口

对照本节流程的本地脚本验证（内存链，无需 `yarn run node`）：

```powershell
yarn verify:lifecycle
# 等价依次：
# yarn verify:impl-compat   # EmptyLogic ↔ DataNode ↔ SyncEngine 互换升级 + ops 同步
# yarn verify:smoke         # 创建节点 → 升 DataNode → setOps → 升 SyncEngine → 新模板建节点
# yarn governance:local-drill
```

完整合约单测/覆盖率：`yarn test:all`。  
带独立 Hardhat 进程的端到端（需 **8545 空闲**）：`yarn local:drill`（deploy → createNode → upgrade → sync）。

### 9.1 公共链角色与 manifest（deploy 要点）

| 模式 | `manifest.roles` | Timelock Factory ADMIN/UPGRADER |
| --- | --- | --- |
| 默认 bootstrap | 仅部署者（及本地额外 EOA） | **不在** deploy 时授角；`governance.timelock` 记录地址，handoff `grant` 再授 |
| `GOVERNANCE_ROLES_TIMELOCK_ONLY=true` | 钉模板后为 Timelock | deploy 末尾授 Timelock 并 renounce 部署者 ADMIN/UPGRADER |
| 本地 `LOCAL_BOOTSTRAP_GOVERNANCE` | EOA 列表 | 本地单独授 Timelock；部署者仍保留 EOA 角色 |

详见 [`governance-bootstrap.md`](runbooks/governance-bootstrap.md) 与 [`sepolia-env-checklist.md`](runbooks/sepolia-env-checklist.md)。
