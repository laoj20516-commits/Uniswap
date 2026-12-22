# Data Sync Utils

面向 EVM 的可升级资产同步节点系统。当前生产基线由 `SyncNodeFactory` 创建并注册 ERC-1967/UUPS 节点代理；节点从用户授权中把 ERC20 直接同步到 `ops` 地址。

> **Mainnet 未部署。** Sepolia（chainId `11155111`）已完成一次真实部署与治理移交：Safe 2/3 → Timelock → Factory；部署账户已放弃 Factory 角色。完整记录见 [`docs/runbooks/sepolia-deployment-record.md`](docs/runbooks/sepolia-deployment-record.md)。文档中的“生产基线”仍指发布候选代码与质量门禁，不表示 Mainnet 已上线。

文档导读：[docs/README.md](docs/README.md)。合约流程：[docs/contracts.md](docs/contracts.md)。

## Sepolia 合约（源码已验证）

Etherscan `#code`。节点 Proxy 已关联 SyncEngineV2，用 **Read/Write as Proxy** 可见 `sync`、`setOps`。验证步骤见 [`docs/runbooks/etherscan-proxy-abi.md`](docs/runbooks/etherscan-proxy-abi.md)。

| 合约 | 地址 | Etherscan |
| --- | --- | --- |
| Safe（2/3） | `0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064` | [code](https://sepolia.etherscan.io/address/0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064#code) |
| TimelockController | `0xEF50189401069F3CD79cf68BE7E9378D20a19492` | [code](https://sepolia.etherscan.io/address/0xEF50189401069F3CD79cf68BE7E9378D20a19492#code) |
| EmptyLogic | `0x02BCeC55881Fc3e749c32B18f2B9C4F410Fe0F49` | [code](https://sepolia.etherscan.io/address/0x02BCeC55881Fc3e749c32B18f2B9C4F410Fe0F49#code) |
| SyncNodeFactory | `0x1447978Ea4352B07dfeA295AF874442bb4c20469` | [code](https://sepolia.etherscan.io/address/0x1447978Ea4352B07dfeA295AF874442bb4c20469#code) |
| DataNode（当前全局模板） | `0xadf7376D72010B8d70d4E1Cd45830c381B312F8C` | [code](https://sepolia.etherscan.io/address/0xadf7376D72010B8d70d4E1Cd45830c381B312F8C#code) |
| SyncEngineV2 | `0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B` | [code](https://sepolia.etherscan.io/address/0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B#code) |
| 节点 Proxy（已关联 SyncEngineV2） | `0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4` | [code](https://sepolia.etherscan.io/address/0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4#code) |

## 生产架构

```text
（目标态 / handoff 后）
Safe
  -> TimelockController
    -> SyncNodeFactory
      -> ERC1967Proxy node
        -> EmptyLogic / DataNode / SyncEngineV2 implementation
```

**模块化一句话：** 工厂管创建/登记/升级；Proxy 是稳定身份与存储；Implementation 是可插拔模块。

- **ERC-1967/UUPS**：任意时刻 Proxy 槽位只指向 **一个** Implementation；`sync` / Permit2 只在挂上 `SyncEngineV2` 时才有。`EmptyLogic` 基本是壳；`DataNode` 有 `setOps` / 暂停 / `maxBatchSize`，但仍无 sync。
- **切换条件**：须工厂 `UPGRADER_ROLE`、实现已 `approve`（含 `proxiableUUID` + codeHash）、布局兼容（`ops` / `maxBatchSize` / `factory` + `__gap[46]`）。地址与存储保留；业务能力随实现切换。详解见 [`docs/contracts.md`](docs/contracts.md) §1.1。
- **目标态**：Safe 提议或取消 Timelock 操作；Timelock 持有 Factory 管理与升级角色。
- **Sepolia 默认 bootstrap**：部署者 EOA 临时持有 Factory ADMIN/UPGRADER 以便建节点/升级，再 `grant`→`renounce` 交给 Timelock（见 `docs/runbooks/governance-bootstrap.md`）。上图是 handoff **之后**的拓扑。
- 本地治理演练：`yarn governance:local-drill`（官方 Safe v1.5.0：经 Safe singleton factory 部署到与 Sepolia 相同的 canonical 地址与字节码，3 owner / 阈值 2，所有 Timelock schedule/cancel 均由 2 个 owner EIP-712 签名经 `execTransaction` 执行）。
- Factory 是节点唯一升级入口。节点实现的 `_authorizeUpgrade` 仅接受 Factory。
- 节点 owner 仍保留日常运营权限：配置/转移 `ops`、暂停/恢复、资产救援和批量参数配置；这些权限不等同于升级权限。
- 节点正常资金流为 `user -> ops`，不设计为长期托管合约。
- **勿用** `scripts/legacy/*`（需显式 opt-in）；**勿用** Foundry `script/Deploy.s.sol` 当生产部署路径（已对齐 DataNode-first，但硬限制仅 `31337`；公共链用 Hardhat `deploy.ts`，见 `docs/contracts.md`）。

本地治理测试仍用 `yarn governance:local-drill` 验证同一拓扑。Sepolia 上已有真实 Safe（见上表），不是仅本地演练。

## 网络与 Permit2

支持的公共网络仅为：

- Ethereum Mainnet：chain ID `1`
- Sepolia：chain ID `11155111`

公共网络配置会 fail closed：缺少对应 RPC、缺少部署私钥、chain ID 不匹配、使用非 canonical Permit2 地址，或 canonical Permit2 地址无合约代码时均中止。公共链只能使用 canonical Permit2：

`0x000000000022D473030F116dDEE9F6B43aC78BA3`

本地 chain ID `31337` 仅用于开发和测试。固定区块 `22000000` 的 Mainnet fork 套件已实现：

- `yarn test`：普通本地套件；fork / 公链相关用例为 **pending**（当前 26 项），不要求 archive RPC。
- `yarn test:all` / `yarn test:mainnet-fork`：预检 `MAINNET_RPC_URL`；无 archive RPC 则 **FAIL**（不是 skip）。RPC 就绪时跑完全部 fork。

## DeploymentManifestV2/V3

部署记录按 chain ID 隔离，schema v3 在兼容读取 v2 的基础上记录部署回执、区块哈希、构造参数、runtime code hash 和实际角色观察。公共链必须记录 Safe、Timelock 和最短延迟；写入使用同目录临时文件后原子重命名。

## 固定工具链

- Node.js `22.13.1`
- **跑脚本（IDE Run / `npm run`）**：`packageManager` = npm（避开父仓 Yarn 4）
- **装依赖**：Yarn classic `1.22.19`（`.\yarn.cmd` / `node scripts/dev/run-yarn.cjs`，vendored CLI）
- TypeScript `5.0.4`
- TypeScript `strict: true`、`noImplicitAny: true`
- OpenZeppelin Contracts / Contracts Upgradeable `5.6.1`
- Solidity / solc `0.8.26`，EVM `cancun`（Hardhat 与 Foundry 同钉）
- Hardhat `2.29.1`（2.x 最新）、ethers `6.17.0`、solhint `6.2.4`、ESLint `8.57.1` + @typescript-eslint `8.71.1`
- Foundry Forge `1.3.6`

### 开发依赖与审计策略

- 传递依赖修复集中在 `package.json` 的 `resolutions`（Yarn classic，支持 `**/a/b` 路径与 `file:`）。改了 resolutions 后要删掉旧的 `yarn.lock` 条目再装，否则 Yarn 会沿用锁里的旧版本。
- `solidity-coverage/globby` 指向本地 shim `tools/shims/globby-tinyglobby`：braces（GHSA-vfj7-8cjw-p6xm）没有修复版本，且只经 `globby → fast-glob → micromatch` 引入。shim 只实现 solidity-coverage 实际用到的 `globby.sync`（`--testfiles`），底层是 tinyglobby（选它而不用 `fs.globSync`，是因为后者在 Node 22 上会打 ExperimentalWarning）；回归测试见 `test/coverage-globby-shim.test.ts`。`yarn.lock` 按路径锁定了这个本地包，所以 `obfuscate.cjs` 会把 `package.json` 里所有 `file:` 引用的目录一并复制进 `dist/`，`dist:validate` 在安装前会检查这些目录是否存在（`scripts/dev/local-file-specs.cjs`）。
- 已移除未被 `hardhat.config.ts` 引用的 `hardhat-gas-reporter`。
- `viem` 钉在 `2.55.8`、`@nomicfoundation/hardhat-viem` 钉在 `2.1.4`，原因是要兼容 TypeScript `5.0.4`：
  - viem 从 `2.55.10` 起带了 `_types/package.json`（`"type":"module"`），在 `module: Node16` 下 TS 5.0 会把它当 ESM，所有 CJS 脚本都会报 TS1479；
  - hardhat-viem 从 `2.1.5` 起的 `.d.ts` 用了 import attributes（`with { "resolution-mode": ... }`），TS 5.3 以下解析不了。
  - 升级 TypeScript 之后，这两个钉扎都可以放开。
- 改完 resolutions 或做大版本升级后，建议删掉 `node_modules` 再执行 `yarn install --frozen-lockfile`。Yarn classic 在旧目录上增量安装时可能留下过期的嵌套包，曾出现过 `@scure/bip32/node_modules/@noble/hashes@1.4.0` 导致 `hardhat test` 起不来。
- `yarn audit:prod`：只审计生产依赖，high 及以上失败（行为不变）。
- `yarn audit:all`：生产 + dev 全量审计，**moderate 及以上一律失败**（白名单不能豁免）；low 只有 GHSA 在 `security/dependency-audit-allowlist.json` 里才放行。目前唯一的白名单条目是 elliptic GHSA-848j-6mx2-7j84：elliptic 所有已发布版本都受影响、没有补丁，只经 Hardhat 2 工具链引入，要彻底去掉只能迁移到 Hardhat 3。
- solhint 6.2.4 以 `--max-warnings 0` 运行。6.x 新增的 `use-natspec`、`immutable-vars-naming`、`gas-*` 在 `.solhint.json` 中关闭：修复它们都要改合约源码（连补 NatSpec 注释也会改变字节码末尾的 metadata hash），而已部署的 UUPS 节点要求字节码保持不变。

## 已验证质量基线

以 `scripts/check-coverage.ts` 与近期本地跑分为准（2026-09）：

- Hardhat：`350 passing`、`34 pending`（fork / 公链相关用例在常规 `yarn test` 中 pending）（2026-10，Node 22.13.1）
- 编译设置：`yarn compiler:check` 校验 build-info 与 `foundry.toml` 为 solc 0.8.26 / cancun / optimizer 200，OZ 声明与安装均为 5.6.1（pragma 保持 `^0.8.20`，CI 靠这一步锁死实际版本）
- 跨版本升级：`yarn test:sepolia-fork` 在 Sepolia 分叉上把旧工具链（0.8.22 / OZ 5.4）的线上节点经 Safe → Timelock → 原 Factory 升级到新构建，逐槽比对存储
- Foundry：`118 passing`，`1 skipped`（MainnetFork，由 `forge:test:mainnet-fork` / `test:all` 覆盖）
- 覆盖率门禁：statements / lines / functions / branches **`>= 100%`**（`scripts/check-coverage.ts`）
- 存储布局：`ops` slot 0、`maxBatchSize` slot 1、`factory` slot 2、`__gap` slot 3
- 生产依赖审计：`yarn audit:prod` → `0 advisories`（**不是** Yarn 原生 `yarn audit`；链上节点校验脚本是 `yarn audit` / `audit:sepolia` → `scripts/verify.ts`）
- Forge lint：`0 findings`
- secrets scanner：文本扫描 clean（以最新本地/`quality.yml` 为准）
- 运维脚本已硬化：写门禁、交易 journal、legacy 隔离、standalone `dist` 校验
- 本地一键演练：`yarn local:drill`；脚本生命周期：`yarn verify:lifecycle`

仓库已连接 GitHub remote，并由 `quality.yml` / `nightly-security.yml` / `governance-plan.yml` 执行远程 CI。静态安全扫描在 Linux CI 中运行；以最新 Actions 结果为准。

## CI

- `quality.yml`：PR/push **子集**门禁（依赖、密钥、lint、类型、Solhint、编译、`dist:validate`、Hardhat `yarn test`、coverage、存储、Foundry、Slither、Semgrep、Aderyn、Halmos、Gitleaks）。**不含** `yarn test:all`、`verify:lifecycle`、`local:drill`。
- `nightly-security.yml`：高强度 Foundry fuzz/invariant、配置了 `MAINNET_RPC_URL` 时的 Mainnet fork、生产依赖审计（`audit:prod`）与全量依赖审计（`audit:all`）。
- `governance-plan.yml`：只验证治理拓扑并生成 Timelock/Safe payload；无私钥、无链上写。

本地全量合约验证用 `yarn test:all` + `yarn verify:lifecycle`。详见 [`.github/workflows/README.md`](.github/workflows/README.md)。

## 本地验证

```powershell
yarn test:all
# 等价：yarn test:contracts / yarn test:contracts:full
```

```powershell
yarn verify:lifecycle
yarn local:drill             # 完整主路径；8545 须空闲
```

静态分析与符号证明（报告写入 `security-reports/`，与 CI `static-security` 同一套）：

```powershell
yarn security:tools          # 首次：安装锁定版本的 Aderyn / Halmos 到 tools/bin（Windows 从校验过的源码编译 Aderyn）
yarn security:static         # Slither + Semgrep + Aderyn + Halmos + Gitleaks
yarn security:halmos         # 只跑 Halmos 证明
```

- 版本与发布包 sha256 锁定在 `scripts/security/audit-tool-versions.cjs`；Aderyn 范围见 `aderyn.toml`（`exclude` 用无斜杠 path fragment，Windows/Linux 同一配置），任何 high/low 发现都会失败，审阅过的误报用 `// aderyn-ignore-next-line(<detector>)` 标在源码行上。
- Slither 以 `slither.config.json` 的 `fail_on: medium` 为门禁，目前 0 条结果。设计如此的结果用 `// slither-disable-next-line <detector>` 标在具体语句上并写明理由（`SyncNodeFactory` 批量升级的 `calls-loop`）；`createSpender` 改为 CREATE2 后先登记再部署，原来的 `reentrancy-benign` 已从代码上消除；`slither . --config-file slither.config.json --show-ignored-findings` 可列出全部被忽略项。
- 换行符：本包是独立 git 仓库，用自己的 `.gitattributes` 统一为 LF（`.bat`/`.cmd` 为 CRLF），并在仓库本地设 `core.autocrlf=false`。合约源码的换行符会进入 solc metadata hash：CRLF 检出编译出的字节码只有末尾 metadata 不同、执行代码相同，但会与 CI / git 不一致，Slither 的行号和忽略注释也会错位。`.gitattributes` 提交后，新克隆无论全局 `core.autocrlf` 怎么设都会检出 LF。
- Windows 无官方 Aderyn 二进制：安装器从同版本源码包在 `D:\.audit-tools`（`AUDIT_TOOLS_SHORT_DIR`）用锁定 nightly 编译，并打上 `mcp.rs`（SIGTERM）与 ignore-stats 路径键两处补丁；补丁指纹变了会强制重编。
- Halmos 证明（`test/halmos/`）：① 任意调用者、任意函数和参数下，用户被划走的代币只进入 `ops`（第三方只能经 owner 的 `rescueERC20` 拿到节点自身余额）；② 节点实现槽只有工厂能改，工厂只为 `UPGRADER_ROLE`（或能授予该角色的管理员）执行升级。
- Halmos 是**有界**符号执行：循环展开 2 次、动态数组长度 0–2（见 `halmos.toml`），不是无界的完整形式化验证；求解超时或所有路径都 revert 会判为失败，不会算通过。

完整质量清单：

```powershell
yarn install --frozen-lockfile
yarn audit:prod
yarn audit:all
yarn security:secrets
yarn security:static
yarn lint --max-warnings=0
yarn typecheck
yarn solhint
yarn build
yarn dist:validate
yarn test:all
yarn verify:lifecycle
yarn test:mainnet-fork       # 也可单独跑；test:all 在 RPC 就绪时已包含
yarn local:drill
yarn verify:full
```

## 本地操作命令

单项命令需要先在独立终端保持本地节点运行：

```powershell
yarn run node
```

然后按需执行：

```powershell
yarn init                    # EmptyLogic → Factory → SyncEngineV2 模板；（31337）可选本地 Timelock；不建节点
yarn node:create:localhost  # 创建前打印 CREATE2 预测地址，创建后核对
yarn update                  # 默认部署 SyncEngineV3（UPGRADE_IMPLEMENTATION=SyncEngineV2 可切换），按节点自动执行 initializeV2/V3 并校验
yarn node:verify:localhost
yarn mock-token:localhost
yarn transfer:setup:localhost
yarn sync
yarn sessions:list
yarn sessions:clean -- --force --legacy --completed
yarn logs:list
yarn logs:clean -- --force --empty --broken --obfuscation
```

会话 / 日志：[docs/runbooks/local-node-sessions.md](docs/runbooks/local-node-sessions.md)、[docs/runbooks/local-ops-logs.md](docs/runbooks/local-ops-logs.md)。

```powershell
yarn local:drill
```

## Sepolia 与治理

写操作必须 `PUBLIC_NETWORK_CONFIRM=sepolia`；环境清单见 [docs/runbooks/sepolia-env-checklist.md](docs/runbooks/sepolia-env-checklist.md)。`governance/sepolia.json` 仓库内为**示例占位**，须先 `yarn governance:sync-sepolia-config`。

**本地门禁绿 ≠ Sepolia 可写。** 操作员仍须完成：真实 Safe（链上有代码）、专用 `DEPLOYER_PRIVATE_KEY`、用 sync 覆盖示例 JSON。缺口表见 checklist [§0](docs/runbooks/sepolia-env-checklist.md#0-local-readiness-vs-operator-unfinished-before-first-sepolia-write) 与 [sepolia-safe-and-timelock.md](docs/runbooks/sepolia-safe-and-timelock.md)。在此之前 `yarn verify:full` 会 **skip** Sepolia 写步骤，`governance:validate` 对示例 Safe 会非零退出（accepted）。

默认 bootstrap（EOA 可 create/update）与 Timelock-only 分支见 checklist §H / [governance-bootstrap.md](docs/runbooks/governance-bootstrap.md)。

```powershell
yarn governance:sync-sepolia-config -- --write-env
yarn governance:deploy-timelock:sepolia
yarn init:sepolia
# 仅默认 bootstrap：
yarn node:create:sepolia
yarn update:sepolia
yarn node:verify:sepolia
# 浏览器显示 sync 等函数名（audit 已含实现验证 + Proxy↔Impl）:
yarn audit:sepolia
# handoff:
yarn governance:handoff:sepolia
yarn governance:encode-operation
yarn governance:payload
yarn governance:safe-builder
yarn governance:validate
yarn governance:simulate
yarn governance:handoff-plan
yarn evidence:validate -- --chainId 11155111 --rpc $env:SEPOLIA_RPC_URL
```

## 运维只读 / 应急 / 发布

```powershell
yarn ops:readiness
yarn ops:events
yarn ops:health
yarn ops:status
yarn ops:emergency-plan
yarn ops:local-tabletop
yarn audit:package
```

详见 [monitoring.md](docs/runbooks/monitoring.md)、[emergency-response.md](docs/runbooks/emergency-response.md)、[release-and-audit.md](docs/runbooks/release-and-audit.md)。

灰度（localhost / Sepolia bootstrap；handoff 后改 Timelock encode）见 [`docs/runbooks/canary-upgrade.md`](docs/runbooks/canary-upgrade.md)：

```powershell
yarn canary:status:localhost
yarn canary:set:localhost      # 需 NODE_ADDRESS + CANARY_IMPLEMENTATION
yarn canary:upgrade:localhost
yarn canary:clear:localhost
# Sepolia bootstrap only:
# $env:PUBLIC_NETWORK_CONFIRM="sepolia"
# yarn canary:status:sepolia / set / upgrade / clear
```

## 安全状态

完整范围见 [security/internal-security-assessment.md](security/internal-security-assessment.md)。架构：[Data Sync Utils 项目架构.md](Data%20Sync%20Utils%20项目架构.md)。

该报告是内部安全评估，不是独立审计或认证。Halmos 只在 `halmos.toml` 的边界内证明上面两条性质，不能替代独立审计。

## License

MIT
