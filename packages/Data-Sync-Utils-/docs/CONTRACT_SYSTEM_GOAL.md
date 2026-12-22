# 合约系统最终实现目标（验收规格）

> 基线：Factory 生产规格收口（ops 语义、Implementation Registry、DataNode-first、`initializeV2`）。  
> **部署策略**：旧版 Factory ABI（`proxyToOwner` / `syncOwner`）与现 `proxyToOps` / `syncOps` **不兼容**；须全新部署，不能原地修补。  
> 不表示 Mainnet/Sepolia 已上线。

## 1. 目标架构

```text
Safe → TimelockController → SyncNodeFactory
                              │
                     createSpender / upgrade*
                              │
                    ┌─────────┼─────────┐
                    ▼         ▼         ▼
                 Proxy#1   Proxy#2   Proxy#N
                    │         │         │
                    ▼         ▼         ▼
                 DataNode  DataNode  DataNode
                    │         │         │
                    └──── upgradeToAndCall(initializeV2) ────┐
                                                              ▼
                                                       SyncEngineV2
                                                              │
                                                         Permit2 → ERC20 → ops
```

**模块化模型（已验收）：** 工厂管生命周期与升级；每个 Proxy 是稳定身份与存储；Implementation（`EmptyLogic` / `DataNode` / `SyncEngineV2`）是可插拔模块。任意时刻 ERC-1967 槽只挂一个实现；`sync`/Permit2 仅在挂上 `SyncEngineV2` 后可用。升级须 `UPGRADER_ROLE` + Registry（`proxiableUUID` + codeHash）+ 布局兼容。详见 [`contracts.md`](contracts.md) §1.1。

## 2. 验收清单

| 项 | 状态 |
| --- | --- |
| `SyncEngineV2.initializeV2()` + `reinitializer(2)` | 版本钩子（V1 已 init Pausable/Reentrancy），仅工厂可调（`msg.sender == factory`，否则 `Unauthorized`）；`SyncEngineV3.initializeV3()` 同 |
| DataNode → V2 原子升级（`upgradeSpenderWithData`） | 已实现 + `test/datanode-to-v2-upgrade.test.ts` |
| reinitializer 在生产升级路径强制执行 | `SyncEngineV2/V3.reinitializerVersion()`（与 `reinitializer(N)` 共用常量）标明目标代数，旧实现退回 `version()` 前缀且二者必须一致；`scripts/ops/node-initializer.ts`：`upgrade.ts` / `canary-upgrade.ts` 按节点 initialized version 携带 `initializeV2/V3` 并在升级后校验；治理 `canary-upgrade --initializer`、`upgrade-page`；`safe:prepare` / `governance:execute` 拒绝漏掉或重复 initializer 的 calldata（`test/node-initializer.test.ts`、`test/upgrade-script-recovery.test.ts`、`test/canary-upgrade.test.ts`） |
| `createNode.ts` 创建前打印 CREATE2 预测地址 | 创建后核对实际地址；旧 CREATE 工厂按字节码判定为不支持（`test/spender-address-prediction.test.ts`） |
| Storage Layout 自动校验 | `yarn storage:check`（含三实现前缀 diff + `__gap[46]`） |
| Permit2 地址一致性（deploy 断言 DataNode == SyncEngine） | 已实现 |
| Implementation Registry / Allowlist | `approveImplementation` / `revokeImplementation` |
| Owner / Ops 语义统一（Factory 索引 = ops） | `proxyToOps` / `syncOps` / `opsToSpenders` |
| Factory → Proxy → UUPS 双层升级权限 | 保留 |
| `upgradeSpendersPage()` 生产分页路径 | 保留（原子页） |
| `batchUpgradeAllSpenders` 标明单交易 best-effort | NatSpec 已改 |
| 升级事件含 old/new implementation | `SpenderUpgraded` / `UpgradeFailed(target,…)` |
| Safe → Timelock → Factory 治理闭环 | 既有 handoff / encode 脚本 |
| 部署者权限最终撤销 | `GOVERNANCE_ROLES_TIMELOCK_ONLY` + `HANDOFF_STAGE=renounce` |
| 新 Node 默认 DataNode | `deploy.ts` 默认保持 `PIN_SYNCENGINE_TEMPLATE` unset/`false`；设 `true` 仅为逃生阀 |
| EmptyLogic → Factory → DataNode → Proxy → SyncEngineV2 | Hardhat 主路径 |
| DataNode V1 钉 Reentrancy/Pausable；`__gap=46` 三实现对齐 | 已实现 |

## 3. Factory 索引语义

| 名称 | 含义 |
| --- | --- |
| `createSpender(owner)` | Ownable 初始 owner；初始 `ops = owner`；CREATE2 部署 |
| `predictSpenderAddress(owner)` / `spenderNonces` | 下一个节点地址（随该 owner 的创建数与当前模板变化） |
| `proxyToOps` / `opsToSpenders` / `syncOps` | 追踪节点 **ops** |
| `userToSpender` / `latestSpenderByOps` | 某 ops 最近关联的 spender（兼容名） |
| `Node.owner()` | Ownable 治理所有者（可与 ops 不同） |

## 4. 生产升级建议路径

1. `yarn storage:check`
2. 部署并 `approveImplementation(SyncEngineV2, 2)` / `approveImplementation(SyncEngineV3, 3)`
3. Canary：`setProxyUpgradeTarget` + `upgradeSpenderWithData(..., initializeV2 / initializeV3)`（治理 `canary-upgrade --initializer`）
4. Fleet：`upgradeSpendersPage(cursor, pageSize, initializeV2 / initializeV3 calldata)` 多笔交易（治理 `upgrade-page --initializer`；页内节点须需要同一 data）
5. 勿把 `batchUpgradeAllSpenders` 当作跨交易分页（单笔 best-effort；非「勿部署」）

## 5. 生产禁区（分类）

| 类别 | 内容 |
| --- | --- |
| **不要部署** | `DevPermit2*`、`mocks/*`、自建 Permit2（用 canonical `0x0000…78BA3`） |
| **不要这样用** | `batchUpgradeAllSpenders` 当跨交易分页；常态 `PIN_SYNCENGINE_TEMPLATE=true`（默认 unset/`false`） |
| **部署策略** | 旧 Factory ABI → 全新部署（见文首） |

运维清单：[`runbooks/sepolia-env-checklist.md` §F](runbooks/sepolia-env-checklist.md#f-production-exclusions-three-different-kinds)。

## 6. 相关文档

- [`contracts.md`](contracts.md) — 行为与脚本主路径（§3.1 禁区）  
- [`runbooks/sepolia-env-checklist.md`](runbooks/sepolia-env-checklist.md) — §F 三类禁区  
- [`runbooks/governance-bootstrap.md`](runbooks/governance-bootstrap.md) — 治理交接  
- [`runbooks/canary-upgrade.md`](runbooks/canary-upgrade.md) — 灰度  
