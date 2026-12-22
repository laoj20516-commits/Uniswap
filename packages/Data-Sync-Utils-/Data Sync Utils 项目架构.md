# Data Sync Utils 项目架构

> 基线日期：2026-09-12  
> 状态：生产发布候选基线；尚未发生任何链上部署  
> 边界：本文描述当前代码、治理目标、本地验证与远程 CI 配置，不代表 Mainnet/Sepolia/Safe 已部署  
> 文档导读：[`docs/README.md`](docs/README.md)  
> 合约明细：[`docs/contracts.md`](docs/contracts.md)（2026-09-26 对照源码、ERC-1967/UUPS 模块化说明与 storage baseline 复核）

## 1. 系统定位

Data Sync Utils 是 EVM 资产同步节点系统。`SyncNodeFactory` 为不同 owner 创建隔离的 ERC-1967/UUPS 代理节点，节点通过 ERC20 allowance 或 Permit2 授权将用户资产直接发送到 `ops`。节点不是跨链桥，也不设计为长期资产托管合约。

**模块化一句话：** 工厂管创建/登记/升级；Proxy 是稳定身份与存储；Implementation 是可插拔模块。任意时刻 Proxy 的 ERC-1967 槽只指向一个实现；`sync`/Permit2 仅在挂上 `SyncEngineV2` 后可用。详解见 [`docs/contracts.md`](docs/contracts.md) §1.1。

## 2. 生产拓扑

```text
Safe
  │ proposer / canceller
  ▼
TimelockController
  │ DEFAULT_ADMIN_ROLE / ADMIN_ROLE / UPGRADER_ROLE
  ▼
SyncNodeFactory
  │ create / register / upgrade
  ▼
ERC1967Proxy node          ← 固定地址与存储
  │ delegatecall（槽位仅一个 impl）
  ▼
EmptyLogic / DataNode / SyncEngineV2   ← 可切换实现模块
（Hardhat init 后默认 create 模板 = DataNode；EmptyLogic 仅 Factory 构造种子；
 SyncEngineV2 经 approve 后升级挂上才有 sync/Permit2）
```

治理控制面为 `Safe -> TimelockController -> SyncNodeFactory -> node proxy`：

1. Safe 准备、提议或取消治理操作。
2. TimelockController 强制执行延迟，并持有 Factory 管理和升级角色。
3. Factory 创建、注册和升级节点（须 `UPGRADER_ROLE` + Implementation Registry）。
4. 节点 `_authorizeUpgrade` 只接受 Factory 调用，因此节点不能由 owner 或外部账户直接升级。

完整有序流程（deploy → createNode → upgrade/canary → 治理交接 → 资金路径）见 [`docs/contracts.md`](docs/contracts.md#2-正确生命周期流程hardhat-主路径)。

本地 `GovernanceTimelock` 测试已通过，证明测试环境中的角色、延迟、排队和执行路径。仓库没有实际 Safe 部署，也没有链上治理交接记录。

## 3. 合约职责（摘要）

详细源码地图、API 与权限边界见 [`docs/contracts.md`](docs/contracts.md)。

- **SyncNodeFactory**：创建/注册节点、模板与灰度、单节点与批量/分页升级；升级唯一入口。
- **EmptyLogic**：几乎是壳；兼容布局占位；`deploy.ts` 以之为 Factory **构造种子**。
- **DataNode**：现行 **默认 create 模板**（挂在 ERC1967Proxy 后；有 `setOps`/暂停/`maxBatchSize`，**无** sync）；不是代理本身。
- **SyncEngineV2**：业务引擎；升到该实现后才有 `sync` / Permit2 / `batch` / `maintain`、暂停与救援。
- **权限分离**：升级仅 Factory；owner/`ops` 管日常运营；资金路径 `user -> ops`。
- **切换条件**：`UPGRADER_ROLE` + `approveImplementation`（`proxiableUUID` + codeHash）+ 布局兼容（`ops`/`maxBatchSize`/`factory`/`__gap[46]`）。
## 4. 存储布局

三个可升级实现共享生产存储前缀（完整说明见 [`docs/contracts.md`](docs/contracts.md#7-存储布局)）：

| slot | 字段 | 类型 |
| --- | --- | --- |
| `0` | `ops` | `address` |
| `1` | `maxBatchSize` | `uint256` |
| `2` | `factory` | `address` |
| `3` | `__gap` | `uint256[48]` |

基线文件为 `security/storage-layout-baseline.json`。`yarn storage:check` 强制编译后比较布局，阻止不兼容漂移。

## 5. 网络与 Permit2

### 5.1 支持范围

生产配置明确支持两个公共网络：

- Ethereum Mainnet：chain ID `1`
- Sepolia：chain ID `11155111`

chain ID `31337` 仅用于本地开发。旧文档中出现的 Goerli、Arbitrum、Optimism、Polygon、Base、BSC、Avalanche、Celo 等不属于当前生产支持基线。

### 5.2 fail-closed 行为

选择 Mainnet 或 Sepolia 时：

- 对应 RPC URL 必须存在；
- `DEPLOYER_PRIVATE_KEY` 必须存在；
- provider chain ID 必须与选择网络一致；
- Permit2 override 不得偏离 canonical 地址；
- canonical Permit2 地址必须存在合约代码。

任一条件不成立即中止，不回退到 localhost、Mock 或自定义 Permit2。

### 5.3 canonical Permit2

公共链只允许：

`0x000000000022D473030F116dDEE9F6B43aC78BA3`

部署和生产安全检查都会读取该地址 bytecode。Mock、简化 Permit2 和开发 forwarder 只允许用于本地测试，不属于公共链生产路径。

## 6. DeploymentManifestV2/V3

部署记录按 chain ID 隔离，并同时支持：

- schema v2：兼容读取的基础部署记录；
- schema v3：在 v2 字段上追加部署回执、区块哈希、构造参数、runtime code hash 与实际角色观察。

其他约束：

- 支持 chain ID `1`、`11155111`、`31337`。
- 加载时必须匹配期望 chain ID。
- runtime parser 校验网络、环境、地址、治理字段、部署时间、确认数、交易 hash/block、角色和节点数组。
- Mainnet/Sepolia manifest 必须使用 canonical Permit2。
- Mainnet/Sepolia manifest 必须记录非零 Safe、Timelock 和最短延迟。
- 保存前再次解析校验。
- 保存采用同目录唯一临时文件、独占创建和原子 rename，失败时清理临时文件。
- legacy migration 默认 `dryRun: true`；只有调用者显式设置 `dryRun: false` 才写入。

以上机制防止跨链 manifest 混用、部分写入和未经验证的数据进入部署状态。

## 7. 运维脚本与本地操作面

### 7.1 写安全

规范运维脚本通过共享安全模块执行：

- `scripts/safety/write-policy.ts`：限制可写网络，Sepolia 需 `PUBLIC_NETWORK_CONFIRM=sepolia`。
- `scripts/safety/hardhat-write-policy.ts`：将门禁绑定到实际 ethers/Viem 提交账户。
- `scripts/safety/transaction-executor.ts`：单次提交、收据观察重试，避免未知收据后盲目重发。
- `scripts/safety/transaction-journal.ts`：持久化未确认交易，启动时先协调再继续。
- `scripts/legacy/`：重复或原始密钥路径脚本已隔离，需显式本地 opt-in。

脚本层不再解析命令行原始私钥；公共网络签名者仍由 Hardhat 配置从受控环境注入。

### 7.2 localhost 命令

`init` / `update` / `sync` 默认代理到 localhost：

| 命令 | 作用 |
| --- | --- |
| `yarn run node` | 启动本地 Hardhat 节点（单项命令前置） |
| `yarn init` | `deploy.ts`：EmptyLogic → Factory → SyncEngineV2 并切模板；（31337）可选本地 Timelock；**不建节点** |
| `yarn node:create:localhost` | 创建同步节点 |
| `yarn update` | 部署新实现并批量升级 |
| `yarn canary:status/set/upgrade/clear:localhost` | 单节点灰度覆盖（`proxyUpgradeTarget`） |
| `yarn node:verify:localhost` | 校验节点实现与状态 |
| `yarn mock-token:localhost` | 部署本地 MockToken |
| `yarn transfer:setup:localhost` | 分发测试代币并授权节点 |
| `yarn sync` | 执行 `processSync` |
| `yarn sessions:list` / `yarn sessions:clean` | 列出或清理 `createNode` 会话检查点 |
| `yarn logs:list` / `yarn logs:clean` | 列出或清理 `logs/` 运行痕迹 |
| `yarn local:drill` | 自动启动全新节点并跑完整演练（含 session 校验） |
| `yarn verify:lifecycle` | 内存链：DataNode 升级兼容 + smoke + 治理 drill |
| `yarn dist:validate` | 构建并独立校验 standalone dist |

### 7.3 Sepolia / 治理 / 运维

| 命令 | 作用 |
| --- | --- |
| `yarn init:sepolia` / `node:create:sepolia` / `update:sepolia` | 公共链写路径（需 `PUBLIC_NETWORK_CONFIRM=sepolia`；Timelock-only 后勿用 EOA create/update） |
| `yarn canary:*:sepolia` | 默认 bootstrap 期单节点灰度；handoff / Timelock-only 后改用 `governance:encode-operation` |
| `yarn governance:sync-sepolia-config` | 从链上 Safe 同步 owners/threshold 到配置 |
| `yarn governance:deploy-timelock:sepolia` | 部署 Timelock |
| `yarn governance:handoff:sepolia` | grant / renounce Factory 角色 |
| `yarn governance:encode-operation` / `payload` / `safe-builder` | Timelock 操作与 Safe Builder JSON |
| `yarn governance:validate` / `simulate` / `handoff-plan` | 只读校验与计划 |
| `yarn governance:local-drill` | Hardhat 治理演练 |
| `yarn ops:readiness` / `events` / `health` / `status` | 只读监控 |
| `yarn ops:emergency-plan` / `ops:local-tabletop` | 应急 unsigned plan / 本地桌面演练 |
| `yarn evidence:validate` / `audit:package` | manifest 证据校验 / 审计包 |
| `yarn audit:prod` | 生产依赖 advisory（**不是** Yarn 原生 `yarn audit`） |
| `yarn audit:all` | 生产 + dev 依赖全量审计：moderate 及以上失败，low 只放行白名单 GHSA |
| `yarn audit` / `audit:sepolia` | 链上节点校验脚本 `scripts/verify.ts` |

勿用 `scripts/legacy/*`；勿用 Foundry `script/Deploy.s.sol` 作为生产部署路径（本地 `31337` DataNode-first 镜像；公共链用 Hardhat `deploy.ts`）。

`yarn local:drill` 在 8545 空闲时启动全新节点，顺序执行部署、单节点创建、session 校验、升级、MockToken、授权、同步和验证，结束后关闭进程树；若端口已被占用则明确失败，不复用未知节点。

会话文件仅对**当前仍存活**的链有效；Hardhat 重启后应使用 `yarn sessions:clean` 清理 localhost 残留。详见 `docs/runbooks/local-node-sessions.md`。

## 8. 工具链基线

| 工具 | 版本/配置 |
| --- | --- |
| Node.js | `22.13.1` |
| Yarn | `1.22.19` |
| TypeScript | `5.0.4` |
| TypeScript 类型策略 | `strict: true`、`noImplicitAny: true` |
| OpenZeppelin | Contracts 与 Contracts Upgradeable `5.6.1` |
| Solidity / solc | `0.8.26`，EVM `cancun`（Hardhat 与 Foundry 同钉） |
| Hardhat | `2.29.1` |
| ethers / solhint | `6.17.0` / `6.2.4`（`--max-warnings 0`） |
| viem | `2.55.8`（钉扎：`2.55.10` 起 `_types/package.json` 为 `"type":"module"`，TS 5.0 在 `module: Node16` 下报 TS1479） |
| @nomicfoundation/hardhat-viem | `2.1.4`（钉扎：`2.1.5` 起 `.d.ts` 使用 import attributes，需 TS ≥ 5.3） |
| Foundry Forge | `1.3.6` |
| optimizer | enabled, 200 runs |

viem 与 hardhat-viem 两项钉扎都是为了兼容 TypeScript `5.0.4`，升级 TypeScript 后可以放开。

lint 覆盖 `scripts/`、`src/`、`utils/`、`types/` 和 TypeScript 测试。生成目录不作为手工维护源码。

## 9. 测试与覆盖率

### Hardhat

当前完整本地套件 `350 passing`、`34 pending`（2026-10 实测，Node 22.13.1）。pending 的是 fork / 公链相关用例：在没有 `MAINNET_FORK=1` / `SEPOLIA_FORK=1` 的常规 `yarn test` 中不执行，由 `yarn test:all` / `yarn test:mainnet-fork` / `yarn test:sepolia-fork` 单独覆盖。

`test/upgrade-authorization.test.ts` 对 EmptyLogic / DataNode / SyncEngineV2 / SyncEngineV3 逐一确认：Factory 三个角色、节点 owner（同时持有节点 DEFAULT_ADMIN / UPGRADER_ROLE）、ops、外部地址直接 `upgradeToAndCall` 均被拒绝，直接调用实现合约报 `UUPSUnauthorizedCallContext`，同一升级经 Factory 成功。`factory` 只在 `initialize` 中写入一次。

`test/sepolia-fork/cross-version-upgrade.test.ts`（`yarn test:sepolia-fork`）在固定区块分叉上，用线上节点 `0x695f…52C4` 的真实旧字节码（codeHash 与部署证据一致）和真实存储，经 Safe 提案 → Timelock 延迟 → 配置的 executor 执行 → 原 Factory `upgradeSpenderWithData`，升级到 0.8.26 / OZ 5.6.1 构建的 SyncEngineV2（`initializeV2`）再到 V3（`initializeV3`），以及直接到 V3。逐槽比对普通槽 0–63、Initializable / Ownable / Pausable / ReentrancyGuard / ERC1967 槽和 AccessControl 角色槽：只有实现槽与 Initializable 版本变化。重入保护通过改写槽值验证新旧两版读写同一 ERC-7201 槽、`ENTERED=2` 拒绝、`0` 视同未进入并写回 `1`。

覆盖 Factory、SyncEngineV2、DataNode/EmptyLogic 兼容路径、ERC20 helper、P1 回归、coverage gaps、DeploymentManifest、治理 Timelock、脚本写安全与本地演练编排。

脚本验证：`yarn verify:lifecycle`（impl-compat + smoke + governance drill）；端到端：`yarn local:drill`。

### Foundry

当前完整套件：`118 passing`（2026-10 实测；常规运行另有 `1 skipped` MainnetFork，由 `yarn forge:test:mainnet-fork` / `test:all` 覆盖）。

覆盖 fuzz、stateful invariant、UUPS/存储升级和攻击场景。`foundry.toml` 默认 invariant 配置为 runs `64`、depth `32`、`fail_on_revert = true`；nightly workflow 提升 fuzz/invariant 强度。

### Hardhat coverage

`yarn coverage` / `coverage:check`（生产合约）：

- statements / lines / functions / branches：**100%**

门禁见 `scripts/check-coverage.ts`：四项均 `>= 100%`。

已实现固定区块 `22000000` 的 canonical Permit2 Mainnet fork 套件。

- `yarn test`：本地套件；fork 用例 pending，不要求 archive RPC。
- `yarn test:all` / `yarn test:mainnet-fork` / `yarn forge:test:mainnet-fork`：无 archive `MAINNET_RPC_URL` 则 **FAIL**；就绪时跑完 fork。

## 10. 依赖与密钥检查

- 生产依赖审计：`0 advisories`。
- 已移除未使用的 `permit2-sdk`。
- OpenZeppelin 已更新并固定到 `5.6.1`。5.5 起移除了 `ReentrancyGuardUpgradeable`，`UUPSUpgradeable` 也变为无状态：节点逻辑合约改继承 `ReentrancyGuard`，重入标志仍在同一 ERC-7201 槽，已部署节点的存储不受影响；不可升级的 `SyncNodeFactory` 因此少了槽 1 的 `_status`，其后状态变量整体前移一格（仅影响新部署的工厂）。
- `forge lint`：0 findings。
- secret scanner 扫描 `692 text files`，结果 clean。

上述结果只描述相应命令的本地运行。它们不能替代静态分析、链上验证或独立审计。

## 11. CI 与发布边界

仓库已连接 GitHub remote，并配置三个 workflow：

1. PR/push `quality.yml`：**子集**门禁（依赖、secrets、lint、类型、Solhint、编译、`dist:validate`、Hardhat `yarn test`、coverage、存储、Foundry、Slither/Semgrep/Gitleaks）。**不含** `yarn test:all`、`verify:lifecycle`、`local:drill`。
2. `nightly-security.yml`：高强度 Foundry fuzz/invariant、配置了 `MAINNET_RPC_URL` 时的 Mainnet fork、生产依赖审计。
3. `governance-plan.yml`：验证治理拓扑并生成 Timelock payload 与 Safe Transaction Builder JSON（无链上写）。

本地全量合约验证：`yarn test:all` + `yarn verify:lifecycle`。说明见 `.github/workflows/README.md`。

CI 中没有部署交易。治理 workflow 明确没有私钥、RPC 写入、deploy、schedule、execute 或 verify transaction 步骤。

Slither、Semgrep、Gitleaks 已固定版本并配置 JSON/SARIF 留存，在 Linux Actions runner 上执行。静态安全结论以最新 Actions 结果为准；本机 Windows 环境不能替代该门禁。

## 12. 已修复的生产阻断项

当前基线已收敛的重点包括：

- ERC20 helper ABI selector/返回值处理及回归测试。
- 代理 `maxBatchSize` 显式初始化。
- 公共链 Permit2 canonical-only 与 bytecode 检查。
- 节点升级限制为 Factory-only。
- Factory owner 索引和兼容映射一致性。
- DeploymentManifestV3 evidence、V2 兼容读取、chain isolation、runtime code hash、回执/区块证据和原子保存。
- 固定 TypeScript/OpenZeppelin/solc/Node 版本与 strict `noImplicitAny`。
- 存储布局基线和覆盖率阈值。
- 移除未使用的 `permit2-sdk` 并清零生产依赖 advisory。
- CI 分离 PR quality、nightly security 与只生成计划的 governance workflow。
- 运维脚本写门禁、交易 journal 恢复、legacy 隔离、standalone dist 校验与本地一键演练。
- Foundry 部署脚本移除 `tx.origin`，改为显式 `DEPLOYER_ADDRESS`。

## 13. 当前发布结论

当前代码具有完整本地行为测试、Foundry 安全测试、覆盖率与配置门禁，并已接入远程 CI，但没有任何链部署事实。尤其：

- Mainnet 和 Sepolia 均未部署；
- Mainnet fork：`yarn test` 中 pending；`yarn test:all` 无 archive RPC 则 FAIL，有 RPC 则执行；
- 没有实际 Safe/Timelock 部署或角色交接；
- **Sepolia 实操前本地未完成项**（真实 Safe 字节码、专用 `DEPLOYER_PRIVATE_KEY`、覆盖示例 `governance/sepolia.json`）见 [`docs/runbooks/sepolia-env-checklist.md` §0](docs/runbooks/sepolia-env-checklist.md)；
- 静态安全扫描结果以最新 GitHub Actions 为准；
- Security Review 没有可审查 diff。

因此当前状态应称为“经本地验证并接入远程 CI 的生产发布候选基线”，不能称为已上线生产系统、独立审计通过、形式化验证通过或安全认证。

详细安全范围、证据和 release checklist 见 `security/internal-security-assessment.md`。
