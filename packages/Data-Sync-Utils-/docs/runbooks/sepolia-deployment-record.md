# Sepolia 部署与治理移交记录

本文件记录 2026-10-02 ~ 2026-10-03 在 Sepolia（chainId `11155111`）按
[`sepolia-env-checklist.md` §H1](sepolia-env-checklist.md#h1-default-bootstrap-governance_roles_timelock_only-unsetfalse)
完成的一次真实部署：从创建 Safe 到部署账户放弃全部权限。操作步骤本身见各 runbook；
本文件只记录**实际发生了什么**、**链上结果**、**遇到的问题及根因修复**，以及**移交后的标准操作流程**。

> 仅限 Sepolia 测试网。文中所有地址与交易哈希均为公开链上数据；不含任何私钥或 RPC 密钥。

## 1. 最终状态

| 检查 | 结果 |
| --- | --- |
| `yarn governance:validate` | 28 / 28 通过；`topologyReady = true`，`renunciationComplete = true` |
| `yarn node:verify:sepolia` | 1 / 1 通过（节点为 canary 状态，见 §5.4） |
| `yarn evidence:validate --chainId 11155111` | `valid: true`（emptyLogic / factory / dataNode / syncEngine 回执与 code hash 一致） |
| `yarn ops:readiness`（`RPC_URL` = Sepolia） | 18 / 18 通过，0 警告（见 §6.9） |
| `yarn audit:sepolia` | Factory / EmptyLogic / SyncEngineV2 / DataNode 源码已验证；节点 Proxy 已验证并关联到 SyncEngineV2（见 §6.8） |
| Safe 交易队列 | 已清空；Safe 链上 nonce = 7（第 29 步后）；Safe 余额 0.04 ETH |

Factory 的 `DEFAULT_ADMIN` / `ADMIN` / `UPGRADER` 只在 Timelock 上；部署账户已放弃全部 Factory 角色和
临时 Timelock 管理员角色。此后任何 Factory 写操作只能走 **Safe 2/3 提议 → Timelock 600 秒 → 执行者执行**（§7）。

## 2. 账户与角色

| 标签 | 地址 | 职责 | 最终权限 |
| --- | --- | --- | --- |
| Account 1 | `0xcFAb08489279A044819d8b83CAD1325114723c59` | Safe 签名人；支付 Safe 创建与执行 gas | Safe owner |
| Account 2 | `0x0d53b92d4d67ecF27c1D8bEB2c677048044953F9` | Safe 签名人（部署期 0 ETH 只签名；2026-10-05 起有 0.05 ETH） | Safe owner |
| Account 3 | `0x265d5A564d5F69C61ceAB46a9573B744B2B49efB` | Safe 签名人（部署期 0 ETH 只签名；2026-10-05 起有 ETH，执行了第 28 步） | Safe owner |
| Account 4 | `0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7` | 部署账户（`DEPLOYER_PRIVATE_KEY`），**不在 Safe 中** | 仅 Timelock `EXECUTOR_ROLE` |
| Account 5 | `0xEadac9747f55E73D195dAa2B76204b2967E7fe34` | 授权客户（approve 节点后被同步的持币人，`TARGET_ENTITIES`）；第 6 ~ 27 步期间误作节点 ops，第 28 步纠正 | 无 |
| Account 6 / 运营地址 | `0x428Fe41249298851dA9af51F9A54DD863Fd4731b` | `TREASURY_ADDRESS`，节点 ops（收款） | 节点 ops |

Safe：v1.5.0 SafeL2（canonical singleton `0xEdd160fEBBD92E350D4D398fb636302fccd67C7e`），阈值 **2 / 3**，
proxy code hash `0x4e381985ca68b3e5d27b4425fa581c19cf33146d3f887a3cfca96f55528ea46f`。

## 3. 合约地址

Etherscan 链接指向 `#code`。Factory / EmptyLogic / DataNode / SyncEngineV2 已验证源码；节点 Proxy 已验证并关联到 SyncEngineV2（`Read/Write as Proxy` 可见 `sync`、`setOps`）。步骤见 [`etherscan-proxy-abi.md`](etherscan-proxy-abi.md)。

| 合约 | 地址 | Etherscan | 部署交易 | 区块 |
| --- | --- | --- | --- | --- |
| Safe（2/3） | `0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064` | [code](https://sepolia.etherscan.io/address/0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064#code) | `0x9eb1fa6f2246b817d4c2f5a76919deab5b7bc668739692078a4b248d6b76d88d` | — |
| TimelockController | `0xEF50189401069F3CD79cf68BE7E9378D20a19492` | [code](https://sepolia.etherscan.io/address/0xEF50189401069F3CD79cf68BE7E9378D20a19492#code) | `0xda80fccc19b38aadc8d8737578d8cf39391a9ee741aa093ee798fbd0fab73b62` | 11828611 |
| EmptyLogic | `0x02BCeC55881Fc3e749c32B18f2B9C4F410Fe0F49` | [code](https://sepolia.etherscan.io/address/0x02BCeC55881Fc3e749c32B18f2B9C4F410Fe0F49#code) | `0xffe7c4fc423227c9d04d7e683baff805d0d25dadb934d0cbeba9547af9846a64` | 11828658 |
| SyncNodeFactory | `0x1447978Ea4352B07dfeA295AF874442bb4c20469` | [code](https://sepolia.etherscan.io/address/0x1447978Ea4352B07dfeA295AF874442bb4c20469#code) | `0x4e6c327da2a20544df5db18b53607f2c6829687a54915c295696066abbac594e` | 11828664 |
| DataNode（v1，全局模板，见时间线第 24 ~ 27 步） | `0xadf7376D72010B8d70d4E1Cd45830c381B312F8C` | [code](https://sepolia.etherscan.io/address/0xadf7376D72010B8d70d4E1Cd45830c381B312F8C#code) | `0x92925b49b9d8a7cba1796be8286f691653884e49a735c3e5e67b27d37e44cc77` | 11828670 |
| SyncEngineV2（v2，已批准；节点经 canary 覆盖钉在此实现） | `0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B` | [code](https://sepolia.etherscan.io/address/0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B#code) | `0x6fc59d3ceaf130ad451d5809dd33fd00dd511933b507530023ef859a560b77f5` | 11828686 |
| 节点 Proxy（已关联 SyncEngineV2） | `0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4` | [code](https://sepolia.etherscan.io/address/0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4#code) | `0x8cfc0f0db052978bd19a8bcbc7b043c00528ec77a9772d605b330daf824ff98d` | — |

Timelock 参数：`minDelay = 600`（测试用 10 分钟；`.env` 默认建议 172800），执行者白名单 = [Account 4]，
`allowOpenExecutor = false`。Timelock 自己管理自己（`DEFAULT_ADMIN_ROLE` 在 Timelock 自身）。

节点最终状态：owner = Safe，ops = 运营地址，实现 = SyncEngineV2（`version()` =
`SyncEngine v2.3 with Permit2`），`maxBatchSize = 50`。

孤儿合约：第一次 `init:sepolia` 因 gas 估算失败中断（§6.4），留下一个未被引用的 EmptyLogic
`0x8e426bf48fe019375cd8e65dc0f8af1f22ace670`（约 0.006 ETH），无任何角色，可忽略。

`governance/sepolia.json`（受 git 跟踪）已由示例占位改为上述真实地址（`factory`、`treasury` 为手工补入）。

## 4. 时间线

| # | 阶段 | 操作 | 发起 | 交易 |
| --- | --- | --- | --- | --- |
| 1 | 准备 | Safe UI 创建 2/3 Safe | Account 1 | `0x9eb1fa6f…d88d` |
| 2 | 准备 | `governance:sync-sepolia-config -- --write-env`，预测 Timelock 地址 | 本地 | — |
| 3 | H1.2 | `governance:deploy-timelock:sepolia` | Account 4 | `0xda80fccc…3b62` |
| 4 | H1.2 | `init:sepolia`：EmptyLogic + Factory + DataNode + SyncEngineV2 | Account 4 | 见 §3 |
| 5 | H1.3 | `node:create:sepolia`（`NODE_OWNER = Safe`） | Account 4 | `0x8cfc0f0d…f98d` |
| 6 | H1.3 | Safe 调用节点 `setOps(运营地址)`（Account 1 + 2 签名，Account 1 执行） | Safe | `0xe045fcfc52b5a7bdd932c7cc9a1682b7772553fe5ee765650b688b9872815276` |
| 7 | H1.3 | `canary:set:sepolia`（目标 SyncEngineV2） | Account 4 | `0xdd86a7aa914576e80c4a022907e03acc8d5ef0b20dc435c9378ee1b52bde71c5` |
| 8 | H1.3 | `canary:upgrade:sepolia` | Account 4 | `0xcff6845674110ce0221f6ae1a850833ae47ae3a762497faa80365c34fd4ea4c9` |
| 9 | H1.3 | `canary:clear:sepolia` | Account 4 | `0x5ba6dcc8a3cc352cab752a90e8b8707df52b640ea7ced564d3889ea9ab4b47a2` |
| 10 | H1.3 | `node:verify:sepolia` + `evidence:validate` | 本地 | — |
| 11 | H1.4 | `HANDOFF_STAGE=grant`：Safe 提议者 / 取消者 | Account 4 | `0x97f4d94c4c36dc208a3b57eb7f5d5758e306c67d99ff76c8250a9d16e07413de`、`0x2b41d141d362d3826810327272f9f8f14fc44c7d6941a1b77ccda78521d6b692` |
| 12 | H1.4 | grant：执行者白名单 Account 4 | Account 4 | `0x7a0b050c50fe267e983795b553d41a04f753e8f26b5bbb99ff56458282677668` |
| 13 | H1.4 | grant：Timelock 获得 Factory `DEFAULT_ADMIN` / `ADMIN` / `UPGRADER` | Account 4 | `0x7fce68d4d83dec8cd18b35a38e092eba183ce8ef4dcb50e5b625a8c7a7873c7c`、`0x0334dc0a24c30888ba174df9d98edc6574dbc44affd5c3f698b5a7c3198ca0ff`、`0x321621f4496db07574205859c5d8a162400aa041f6c8158a568dfb5201a2bbe1` |
| 14 | 验收 | Timelock 实测：Safe schedule `updateBatchLimit(20)`（Account 1 + 3 签名，Account 1 执行） | Safe | `0x52f4570b4c12c289ec7f331b458713f8dd1a146216e84a3c6f6cb5d1fbbed8b2` |
| 15 | 验收 | 等满 600 秒后 `governance:execute:sepolia` | Account 4 | `0x2963c9c37717440c966a953bba0549d5b1d5a7b326832165d5a74284c10ac0b7`（区块 11834910） |
| 16 | H1.4 | `HANDOFF_STAGE=renounce`：放弃 Factory `ADMIN` | Account 4 | `0x106906e4499b190bff8e244f84fcc8048dcb2673103487b4ebcae2db1384f0f0` |
| 17 | H1.4 | renounce：放弃 Factory `UPGRADER` | Account 4 | `0x540653915ac712cef78101256b49bf575d22dd3cb4d607ce1e8c87bbecfcde0b` |
| 18 | H1.4 | renounce：放弃 Factory `DEFAULT_ADMIN` | Account 4 | `0x97832dcc33718740e8e693f2951b8f531bee08793a37db693839f6b3c55f35bf` |
| 19 | H1.4 | renounce：放弃临时 Timelock 管理员 | Account 4 | `0xd9ecfc372e1ecbce90eab03364db8d8c41031631e988396413c32267dc4b3a3d` |
| 20 | 清理 | 删除 Safe 队列中重复的序号 2（链下 `DeleteRequest`，不花 gas） | Account 3 | — |
| 21 | 验证 | `audit:sepolia`：4 个实现 / Factory 源码 + 节点 Proxy 源码与 ABI 关联（Etherscan API，不上链） | 本地 | — |
| 22 | 治理 | Safe schedule `setImplementationTemplate(SyncEngineV2)`（nonce 2，Account 1 + 2 签名，Account 1 执行；operationId `0x339cbda4…696e`） | Safe | `0x795c38a0efd85c953124f19252dbcfd828cf64e3072e0e3e31b5989ffdd8f56d` |
| 23 | 治理 | 等满 600 秒后 `governance:execute:sepolia` | Account 4 | `0xb83d2eedd01f63689762cfc301da36960abdfaa9cfce4444e47fa76de759e611`（区块 11835685） |
| 24 | 治理 | Safe schedule `setProxyUpgradeTarget(节点, SyncEngineV2)`（nonce 3；operationId `0x706f584a…838a`） | Safe | `0x131526fe007ee487a5511d599c3366852a69ebbe741735c95461674d65eb3c70` |
| 25 | 治理 | Safe schedule `setImplementationTemplate(DataNode)`（nonce 4；`predecessor` = 第 24 步 operationId；operationId `0x4d866207…4d59`） | Safe | `0x5b4def3cda54f636261f774abf2a842f242be8633a31747e07ef77b556504fcf` |
| 26 | 治理 | 执行第 24 步（钉住节点） | Account 4 | `0x9a0b14e62ce2f7388f967f86da917fbe29076c8d56e858544d61fb9f9f50f1cd`（区块 11835863） |
| 27 | 治理 | 探针确认 `nextUpgradeDirection` 无降级后执行第 25 步 | Account 4 | `0xfceb78020689008de3dc3e54efaa08c461b1d8365a5d6185c7b5f1a806465929`（区块 11835865） |
| 28 | 纠正 | Safe 直接调用节点 `config(Account 6)`，ops 从 Account 5 改为 Account 6（nonce 5，Account 1 + 3 签名，Account 3 执行；`governance:safe-builder --kind node-set-ops` 生成） | Safe | `0x8b327cef65463be71d4e548b90e833bc5ac97bb4dad694d7ea796f0a2e9221bc`（区块 11849318） |
| 29 | 测试 | Safe 转出 0.01 ETH 给 Account 6（水龙头先向 Safe 充值 0.05 ETH；nonce 6，Account 1 + 3 签名，Account 3 执行；`safe:prepare --kind transfer-eth` 生成；Safe 余额 0.05 → 0.04） | Safe | `0x3b9597a0e0fdc7e5f82c72520e74903fd1c0184afc499e6fef5a4a6d87f8bca3`（区块 11849459） |

第 11、12 步的三项 Timelock 授权在 Timelock 部署时已存在，grant 只是幂等确认，链上状态不变。

第 6 步把节点 ops 设成了 Account 5，而 Account 5 是授权客户：对它做同步，资金会从客户转回客户自己，运营地址收不到。
第 28 步由 Safe 调用 SyncEngineV2 的 `config(Account 6)` 纠正（SyncEngineV2 没有 `setOps`），节点发出 `ConfigUpdate`、
Factory 发出 `OpsSynced`，`proxyToOps` 同步为 Account 6。随后 `governance/sepolia.json` 的 `treasury` 改为 Account 6，
`governance:validate` 的 `topologyReady = true`，`ops:readiness` 仍为 19 项通过、1 项预期警告（`node_upgrade_override`）。

第 14 ~ 15 步的 Timelock 实测在 renounce **之前**完成：`updateBatchLimit(20)` 把批量升级上限设为当前值 20，
不改变状态，但需要 Factory `ADMIN_ROLE`，能证明 Timelock 确实拿到了权限。Timelock 发出
`CallExecuted(id = 0xa83953c801d339a310cf3fa9bdb9fb59f7c058dd5b750dbe67a05b90b3461f89)`。
这样即使 Safe / Timelock 某个环节有问题，部署账户仍有权限兜底。

第 22 ~ 23 步把模板从 DataNode（v1）换成 SyncEngineV2（v2）。Factory 升级不比较版本，原先节点已在
SyncEngineV2、模板仍是 DataNode，任何全量升级都会把节点降回 DataNode（见 §5 降级拦截）。没有用 canary
覆盖，是因为模板换掉后覆盖就多余了，还会让该节点在以后换 V3 模板时被全量升级跳过。执行后 `ops:readiness`
19 项全部通过，`implementation_template` 判为清单中的 SyncEngine，`node_upgrade_direction` 通过。

第 24 ~ 27 步恢复 DataNode-first：新节点重新建在 DataNode 上。模板同时是默认升级目标，所以先用 canary 覆盖把
现有节点钉在 SyncEngineV2，再换模板；第 25 步以第 24 步为 `predecessor`，由 Timelock 保证顺序。执行后
`ops:readiness` 19 项全部通过，`implementation_template` 判为清单中的 DataNode。当前约束：

- 新节点升到 SyncEngineV2 需逐个 `canary-set` + `canary-upgrade`；`batch-upgrade-all` 对 DataNode 节点不起作用。
- 已钉住的节点不跟随模板。以后发布 v3 时要逐个改覆盖，否则全量升级会跳过它们。
  `node_implementation_code` 对它显示 `fleet`（实现等于有效目标），所以另加 `node_upgrade_override`：
  有覆盖的节点一律为警告。Sepolia 目前因此是 19 项通过、1 项警告（节点 `0x695f…52C4` 钉在 SyncEngineV2），属预期。

## 5. 本次代码改动

| 文件 | 改动 | 原因 |
| --- | --- | --- |
| `scripts/governance/common.ts` | 加载 `.env`；`--config` 缺省时读取 `GOVERNANCE_CONFIG` | `governance:validate` 等脚本原先不读 `.env`，需要手动 `-r dotenv/config` |
| `utils/governance-validation.ts` | Factory 地址无代码时给出明确错误 | 原先在 `hasRole` 上报难以理解的 `BAD_DATA` |
| `scripts/production-security-check.ts`、`scripts/deploy.ts` | 部署账户最低余额统一由 `minimumDeployerBalance()` 提供（Sepolia 0.05 ETH） | 安全检查要求 0.05，`deploy.ts` 却另写死 0.15，两处矛盾 |
| `scripts/ops/canary-target.ts`、`scripts/verify-nodes.ts` | 新增 `classifyNodeImplementation`；节点校验改为看 Factory 记录、是否批准、code hash | 见 §5.4 |
| `utils/governance-operations.ts` | 新增 `timelockOperationState` | 解释 `TimelockController.getTimestamp(id)`：未 schedule / 等待中 / 可执行 / 已执行 |
| `scripts/governance/execute-operation.ts`、`package.json` | 新增脚本与命令 `governance:execute:sepolia` | 原先没有让执行者 EOA 在 Sepolia 执行 Timelock 操作的脚本 |
| `scripts/governance/execute-handoff.ts` | renounce 阶段强制要求 `ALLOW_DEPLOYER_RENOUNCE=true` | runbook 声称有此开关，但代码从未检查 |
| `test/governance-safe.test.ts` | Factory 无代码的报错用例 | — |
| `test/canary-target.test.ts` | `classifyNodeImplementation` 5 个用例 | — |
| `test/governance-operations.test.ts` | `timelockOperationState` 4 个用例 | — |
| `scripts/operations/readiness-rules.ts`、`scripts/operations/common.ts` | `ops:readiness` 角色 / 模板 / 节点实现判定改为纯函数；新增 `sync_engine_approved` | 见 §6.9 |
| `test/readiness-rules.test.ts` | 判定规则 14 个用例 | — |
| `scripts/contracts-config.ts`、`test/contracts-config.test.ts` | `hasUpgradePermission()` 改为链上 `hasRole(UPGRADER_ROLE)`；Factory 地址只取部署文件，缺失返回 `false` | 原先信任 `{network}-deployment.json` 的 `deployer` / `upgraders` 快照，renounce 后仍判有权限 |
| `scripts/upgrade.ts`、`scripts/utils/logger.ts`、`test/upgrade-script-recovery.test.ts` | 交易恢复日志与 `Logger` 目录可注入（默认不变）；测试改用临时目录，并断言不改动 `results/transaction-journal.json` 与 `logs/` | 原测试每跑一次就向运维恢复日志写 31337 记录、向 `logs/` 新增一个日志文件 |
| `scripts/legacy/upgrade-specific-node.ts`、`scripts/legacy/upgrade-all-nodes.ts`、`.gitignore` | 日志目录由 `scripts/logs/` 改为根目录 `logs/`；删除 `.gitignore` 的 `scripts/logs/*.log`；已有 22 个日志移入 `logs/` | `scripts/logs/` 是日志管理源码目录，`logs:list` / `logs:clean` 只管理根目录 `logs/`，旧日志此前不可见 |
| `scripts/deploy.ts`、`test/deploy-logging.test.ts` | `DeploymentLoggerImpl` 每条只写一次结构化日志；错误统一在 `main()` 记录一次 `部署失败: <原因>`（不再吞成"部署环境准备失败"）；网络诊断失败带上原因；viem 错误只记 `shortMessage (details)`，不再整段写入请求参数/字节码；可选变量提示只在公网提示 `ETHERSCAN_API_KEY`，去掉未使用的 `ALCHEMY_API_KEY` | `logs/app.log` 中 info/success/error 行重复、同一错误连记 3–4 行且丢失原因、out-of-gas 错误每次写入两段约 10 KB 的请求参数 |
| `scripts/safety/redeploy-guard.ts`、`scripts/deploy.ts`、`test/redeploy-guard.test.ts` | 公网（sepolia/mainnet）在安全检查和任何交易之前检查已有部署记录（`{network}-deployment.json`、`v3/{chainId}.json`）并用 `getCode` 报告 Factory 状态，存在即中止；仅 `ALLOW_REDEPLOY=<network>` 放行，放行前把旧记录复制到 `deployments/archive/`；本地网络不受影响 | `deploy.ts` 无"已部署"判断，误跑会部署一套无治理的新合约并覆盖已交接给 Timelock 的部署记录（记录被 gitignore，本地是唯一副本） |
| `scripts/deploy.ts`、`scripts/monitor-events.ts`、`test/monitor-events-start.test.ts` | 新部署在 v3 manifest 写入 `deployment.blockNumber`（Factory 部署区块）；`ops:events` 无检查点时依次取 `deployment.blockNumber`、`evidence.contracts.factory.blockNumber` 作为起点 | 现有 Sepolia manifest 没有 `deployment.blockNumber`，`ops:events` 首次运行必须手动 `--from-block`；现在自动从 Factory 区块 11828664 开始 |
| `scripts/operations/readiness-rules.ts`、`scripts/operations/common.ts`、`test/readiness-rules.test.ts` | `node_owner_emergency_surface` 按实现阶段判定：SyncEngineV2 四个选择器齐全为通过；DataNode（`pause()`/`unpause()`，无 `emergencyPause`/`rescue*`）为警告；两者都不符为失败 | 原规则只在四个选择器全部缺失时判 DataNode 阶段，而 DataNode 自带 `unpause()`，DataNode 节点一律失败：本地 `ops:readiness`/`ops:status` 每个节点多 1 项失败（20 节点共 41 项含模板旧规则），`ops:health` 为 critical，`script-full-verification` 的 localhost-ops 被标为 soft fail |
| `scripts/production-security-check.ts`、`scripts/deploy.ts`、`test/deploy-logging.test.ts` | `runSecurityCheck()` 返回 `{ passed, failures }`；`deploy.ts` 安全检查未通过时抛出 `安全检查未通过: <各项原因>`，由 `main()` 统一记为 `部署失败: …`，不再 `process.exit(1)` 绕过 | `logs/ops.log` 只记"安全检查未通过，公开网络部署中止"，具体原因（如未设置 `PUBLIC_NETWORK_CONFIRM`）只在 `app.log` |
| `scripts/ops/upgrade-direction.ts`、`scripts/governance/execute-operation.ts`、`scripts/upgrade.ts`、`scripts/canary-upgrade.ts`、`scripts/operations/*`、`test/upgrade-direction.test.ts`、`test/canary-upgrade.test.ts`、`test/upgrade-script-recovery.test.ts` | 链下降级拦截（合约不变）：Factory 升级调用（`upgradeSpender`、`upgradeSpenderWithData`、`batchUpgradeSpenders`、`batchUpgradeAllSpenders`、`upgradeSpendersPage`）发送前，按 Factory 登记版本比对每个节点的当前实现与有效目标，目标版本更低即拒绝，仅 `ALLOW_DOWNGRADE=<network>` 放行；`governance:execute` 在未 schedule 的探针模式也会报出；`setImplementationTemplate` / `setProxyUpgradeTarget` 本身不升级，探针按执行后的模板和覆盖打印 `nextUpgradeDirection`，会导致降级时只警告不拒绝；readiness 新增 `node_upgrade_direction` 警告 | Factory 升级只校验批准状态和 code hash，不比较版本；`"Version must increase"` 只约束同一地址重复登记。当时 Sepolia 模板为 DataNode v1、节点已在 SyncEngineV2 v2，一次 `batch-upgrade-all` 就会把节点降回 DataNode（已由时间线第 22 ~ 23 步换模板解决） |
| `scripts/operations/readiness-rules.ts`、`scripts/operations/common.ts`、`test/readiness-rules.test.ts` | readiness 新增 `node_upgrade_override`：节点有 `proxyUpgradeTarget` 覆盖即警告，并区分钉住当前实现 / canary 待升级 / 与模板相同 | 覆盖优先于模板，钉住的节点不再跟随换模板；`node_implementation_code` 只看实现是否等于有效目标，对钉住的节点显示 `fleet`，覆盖完全不可见 |
| `.eslintrc.cjs`、`package.json`、`scripts/**/*.cjs` | `lint` 覆盖 `scripts/**/*.cjs`（忽略 `scripts/dev/vendor/**`）；`.cjs` 不走类型感知解析，脚本目录的 `no-console` 豁免包含 `.cjs`；修掉缩进、超长行、未使用变量 | `lint` 只扫 `.ts`，`.cjs` 累积 111 个警告和 1 个解析错误无人发现 |
| `scripts/verify-permissions.ts`、`scripts/verify-mapping-consistency.ts` | 连接 Factory 前检查地址有代码（与 `checkOwner.ts` 一致） | 本地节点重启后旧 `localhost-deployment.json` 导致 `could not decode result data (value="0x")`，看不出原因 |
| `package.json`、`yarn.lock` | `hardhat` 2.23.0 → 2.24.3，`@nomicfoundation/hardhat-verify` 2.0.13 → 2.0.14，`@openzeppelin/hardhat-upgrades` 3.9.0 → 3.9.1，`@nomicfoundation/hardhat-ethers` 3.0.5 → 3.0.6 | Etherscan 已停用 V1 API，见 §6.8 |

### 5.4 `node:verify` 与 canary 节点

原逻辑只把节点实现和 Factory 全局模板比对。canary 节点按设计领先于模板（本次：节点为 SyncEngineV2，
模板为 DataNode），所以 runbook 要求的“canary 后运行 `node:verify`”必然失败。

现在每个节点检查三件事，全部满足才算通过：

1. ERC1967 实现槽 = Factory `getProxyImplementation(node)`（否则说明绕过 Factory 升级，判 `untracked`）；
2. 该实现在 Factory 中 `approved`（否则 `unapproved`）；
3. 链上 `extcodehash` = 批准时记录的 `codeHash`（否则 `codehash-mismatch`）。

通过后再区分 `fleet`（与 `proxyUpgradeTarget` / 模板一致）和 `canary`（已批准但领先于升级目标）。
脚本同时改用 Hardhat 自带 provider，不再自建 `BrowserProvider`（曾因经代理的 `eth_chainId` 超时导致实现显示“未知”）。

## 6. 遇到的问题与根因

### 6.1 私钥配置错误

先后填入了长度不对的字符串和另一个账户的私钥。写入前用脚本校验“私钥推导出的地址 = Account 4”再写入 `.env`，
避免用错账户部署。

### 6.2 `governance:validate` 不读 `.env`

见 §5 `common.ts`。现在直接 `yarn governance:validate` 即可。

### 6.3 部署余额门槛矛盾

安全检查通过（≥ 0.05 ETH）后，`deploy.ts` 又以 0.15 ETH 拒绝。统一到 `minimumDeployerBalance()`。

### 6.4 `contract creation code storage out of gas`

Geth 估算 gas 时把上限设为 `余额 / maxFeePerGas`。`MAX_FEE_PER_GAS_GWEI=50` 时可估算的 gas 约 137 万，
不足以部署 Factory。Sepolia base fee 约 1 gwei，改为 `MAX_FEE_PER_GAS_GWEI=10`、
`MAX_PRIORITY_FEE_PER_GAS_GWEI=1` 后部署成功（`deploy.ts` 按 priority 上限实际支付小费）。
余额不多的部署账户不要把 maxFee 设得过高。

### 6.5 `node:verify` 在 canary 后必然失败

见 §5.4。

### 6.6 Safe 队列出现重复交易

第二个签名人在 Transaction Builder 里又点了一次 “Send Batch”，于是用相同内容在序号 2 上新建了一笔，
而不是给序号 1 签名。序号 1 执行后，序号 2 会因 Timelock 拒绝重复 schedule 而必然回滚。

Safe{Wallet} 界面没有删除入口，最终调用 Safe Transaction Service
`DELETE /api/v2/multisig-transactions/{safeTxHash}/` 删除：发起人对 EIP-712 消息签名，域为
`{name: "Safe Transaction Service", version: "1.0", chainId, verifyingContract: Safe}`，类型为
`DeleteRequest {bytes32 safeTxHash, uint256 totp}`，其中 `totp = floor(unix 秒 / 3600)`（服务端也接受上一小时）。
只有发起人（或其 delegate）能删除；不花 gas，不消耗 nonce。

### 6.7 `ALLOW_DEPLOYER_RENOUNCE` 未生效

见 §5 `execute-handoff.ts`。原先 grant 验收通过后，只要 `HANDOFF_STAGE=renounce` 就会直接放弃权限。

### 6.8 Etherscan 源码验证：V1 API 已停用

Etherscan 只接受 V2 接口（`https://api.etherscan.io/v2/api?chainid=…`，一个 key 通用所有链），
V1 地址返回 “deprecated V1 endpoint”。

- `hardhat-verify` 2.0.13 用 V1 地址；而且 GET 请求会整体覆盖查询串，在 `customChains` 里把 apiURL
  改成带 `chainid` 的 V2 地址也会被丢掉，所以只能升级。2.0.14 起支持 V2，要求 `hardhat` ≥ 2.24.1。
- 升级后实现合约验证通过，但节点 Proxy 报 `Missing chainid parameter`：`@openzeppelin/hardhat-upgrades`
  3.9.0 验证代理时自己调用 `getLogs`，没带 `chainid`。3.9.1 修复（其依赖要求 `hardhat-ethers` ≥ 3.0.6）。
- 升级前后编译产物不变（`Nothing to compile`），`test:contracts` 10 / 10、`typecheck` 通过。

### 6.9 `ops:readiness` 在移交后必然失败

renounce 之后只读检查报 3 项失败，均为检查逻辑与设计不符，链上无问题：

- `factory_admin_role` / `factory_upgrader_role`：要求 `manifest.roles` 中的部署账户仍持有角色，
  而 handoff 的目的正是让它放弃。现在清单有 Timelock 时，部署账户已放弃才算通过；仍持有在测试网为警告、主网为失败。
- `implementation_template`：要求模板等于 `syncEngineImplementation`，与 DataNode-first 矛盾。
  现在要求模板已批准、code hash 一致，并等于清单中的 DataNode（或 `PIN_SYNCENGINE_TEMPLATE` 时的 SyncEngine）；
  另加 `sync_engine_approved` 检查 SyncEngineV2 已批准。
- `node_implementation_code` 原先也与同一个“期望模板”比较，只是碰巧通过；改为与 `node:verify` 相同的判定（§5.4）。

清单里的 `roles` 和 `evidence` 是部署时快照，不手工修改。判定规则说明见 [`monitoring.md`](monitoring.md#readiness-check-semantics)。

## 7. 移交后的标准操作流程

部署账户已无 Factory 角色，以下命令**不能再用**：`canary:*`、`node:create`、`update`。

### 7.1 一键生成 Safe 文件（推荐）

`safe:prepare` 从 `.env` 读取 `GOVERNANCE_CONFIG` 和 `GOVERNANCE_RPC_URL`，只读链上状态，不签名、不发送：

```powershell
yarn safe:prepare -- --help                                                   # 列出所有类型和参数
yarn safe:prepare -- --kind canary-set --node 0x... --implementation 0x...
yarn safe:prepare -- --kind set-template --implementation 0x... --predecessor results/governance/<前一笔>.operation.json
yarn safe:prepare -- --kind node-set-ops --node 0x... --ops 0x...
yarn safe:prepare -- --kind transfer-eth --to 0x... --amount 0.01             # Safe 转出 ETH
```

- Factory 类型（经 Timelock）写出 `results/governance/<kind>-<时间戳>.operation.json` 和 `.schedule.safe.json`；
  `--name` 可指定文件名，已存在的文件不覆盖。
- 写文件前检查：
  - Timelock 上该操作尚未 schedule；
  - `--predecessor`（operationId 或前一笔的 operation.json）已 schedule；
  - 升级方向：升级类操作遇到降级直接拒绝，除非 `ALLOW_DOWNGRADE=sepolia`；
    `set-template` / `canary-*` 打印执行后下一次升级的走向，降级只警告。
- `node-set-ops` 的检查同下文，只写 `<name>.safe.json`。
- `transfer-eth` 检查 Safe 余额够付；收款方是合约时以 Safe 身份模拟转账，拒收则不写文件，接受则提醒确认能取出。
  只写 `<name>.safe.json`（`value` 为 wei，`data` 为 `0x`）；gas 由执行人付，金额从 Safe 余额扣。
- 最后打印 Safe nonce、Factory 调用、operationId，以及导入、签名、等待、执行的具体命令。

### 7.2 等价的手动步骤

所有 Factory 操作按四步走（以 canary-set 为例）：

```powershell
# 1) 编码操作（离线；encode-operation 不读 .env，需显式 --config）
yarn governance:encode-operation -- --config governance/sepolia.json --kind canary-set --node 0x... --implementation 0x... --out results/governance/canary-set.operation.json

# 2) 生成 Safe 批量交易文件（离线）
yarn governance:safe-builder -- --kind schedule --operation results/governance/canary-set.operation.json --out results/governance/canary-set.schedule.safe.json

# 3) Safe UI：一个签名人在 Transaction Builder 导入 JSON 并创建；其余签名人从 交易 → 队列 点开同一笔签名；有 ETH 的账户执行

# 4) 等满 minDelay（600 秒）后，由执行者 Account 4 执行
$env:GOVERNANCE_OPERATION = "results/governance/canary-set.operation.json"
yarn governance:execute:sepolia                     # 不设 PUBLIC_NETWORK_CONFIRM 时只查询状态
$env:PUBLIC_NETWORK_CONFIRM = "sepolia"
yarn governance:execute:sepolia                     # 可执行时发送 execute，并确认操作已标记完成
Remove-Item Env:PUBLIC_NETWORK_CONFIRM
```

`governance:execute:sepolia` 会检查链 ID 与治理配置一致、签名账户持有 `EXECUTOR_ROLE`、操作状态；
未 schedule 或仍在等待时不发交易，并打印剩余秒数。`GOVERNANCE_CONFIG` 从 `.env` 读取。
对 Factory 升级操作（`canary-upgrade`、`batch-upgrade-all`）还会打印 `upgradeDirection`，任一节点会被降级即拒绝；
因此升级类操作在第 2 步之前先跑一次第 4 步的查询，确认没有降级再提交 Safe。
`set-template` / `canary-set` / `canary-clear` 会打印 `nextUpgradeDirection`（执行后下一次升级每个节点的走向），
出现降级时给出警告：这类操作本身不改实现，所以不拒绝，但应先用 `canary-set` 钉住受影响的节点。
带 `--predecessor` 的操作会打印前置操作状态；前置未执行时，方向分析按当前链上状态计算（降级只警告并注明），
且脚本在发送前拒绝执行（Timelock 会 revert）。例如 `set-template DataNode` 在其前置 `canary-set` 执行前探测，会出现预期内的降级警告。

节点级操作（`setOps` / `config` 等 `onlyOwner` 调用）由 Safe 直接执行，不经过 Timelock。改节点 ops 用 7.1 的 `node-set-ops`，或：

```powershell
yarn governance:safe-builder -- --config governance/sepolia.json --kind node-set-ops --node 0x... --ops 0x... --out results/governance/node-set-ops.safe.json
```

它读取 `GOVERNANCE_RPC_URL`，确认节点已在 Factory 注册、owner 是 Safe、新 ops 不等于 Safe 也不等于当前 ops；按节点当前实现选择
`config`（SyncEngineV2）或 `setOps`（DataNode），并以 Safe 身份 `eth_call` 模拟后才写文件。合约会同步更新 Factory 的 `proxyToOps`。

### 7.3 EIP-7702 委托客户的 Permit2 拉币验证

客户钱包被 MetaMask 等升级为 EIP-7702 智能账户后，地址上有委托代码，Permit2 不再用 `ecrecover` 验签，而是调用客户地址的
`isValidSignature`（EIP-1271），由委托合约决定签名是否有效。`yarn test:sepolia-fork` 在固定区块 11849500 的 Sepolia 分叉里验证：

| 客户类型 | 正确签名 | 他人签名 |
| --- | --- | --- |
| 普通 EOA | 线上节点 `syncWithPermit` 拉币到 ops 成功 | `InvalidSigner`（ecrecover 路径） |
| 委托到 MetaMask `EIP7702StatelessDeleGator`（Account 1、3 的现状） | 成功 | `InvalidContractSignature`（EIP-1271 路径） |
| 委托到 Uniswap Calibur | 成功 | `InvalidContractSignature` |

测试用一次性私钥发真实的 type-4 交易完成委托，调用的是分叉里的线上节点、官方 Permit2 和真实委托合约字节码；
不上链、不需要任何真实账户私钥。RPC 需支持历史区块（archive）。`.env` 的 `HTTPS_PROXY` 未运行时，
在当前终端临时设 `$env:NO_PROXY = "127.0.0.1,localhost,sepolia.infura.io"` 让 Hardhat 直连。

### 7.4 旧工具链节点升级到 solc 0.8.26 / OZ 5.6.1 构建

线上实现（`0x02D1…727B`，codeHash `0x8e36…0fca`）与工厂由 solc 0.8.22 + OZ 5.4.0（paris）编译。`yarn test:sepolia-fork`
同时运行 `cross-version-upgrade.test.ts`，在同一分叉里按真实权限走完升级：Safe `schedule` → 等待 `minDelay` →
`governance/sepolia.json` 中的 executor `execute` → 原 Factory `approveImplementation` / `setProxyUpgradeTarget` /
`upgradeSpenderWithData`。前后逐槽比对（普通槽 0–63 与各 ERC-7201 / ERC1967 槽、AccessControl 角色槽）只有实现槽和
Initializable 版本变化；owner（Safe）、ops、factory、`maxBatchSize`、暂停状态、Factory 的 `proxyToOps` 索引都保持。

ReentrancyGuard：OZ 5.4.0 `ReentrancyGuardUpgradeable` 与 5.6.1 `ReentrancyGuard` 的槽常量同为
`0x9b779b17…c55f00`，`NOT_ENTERED=1`、`ENTERED=2`；线上节点该槽为 `1`（旧 `__ReentrancyGuard_init` 写入）。测试把槽改成 `2`
时新旧实现都以 `ReentrancyGuardReentrantCall` 拒绝，改成 `0` 时都视同未进入并写回 `1`，升级后真实重入回调仍被拦截。

链上执行顺序与测试一致；`execute` 只能由 executor（部署账户）发出，Safe 只有提案/取消权。

## 8. Safe UI 多签注意事项

- 只让**一个**签名人在 Transaction Builder 里创建交易；其他签名人从 **交易 → 队列** 点开同一笔再签名。
- 签名前核对 MetaMask 中 SafeTx 的 **Nonce**，必须是队列里标为 NEXT 的那一笔。
- 0 ETH 的账户提供最后一个签名时，下拉菜单选 **Sign**，不要选 Execute。
- 导入 JSON 时 “checksum / changed properties” 提示是因为 `meta.checksum` 为空，可忽略。
- Transaction Builder 页面里弹出的队列面板只有 Confirm / Reject；主界面详情页同样没有删除入口，删除见 §6.6。

## 9. 安全事项

- Account 4 的私钥在部署过程中曾以明文出现在聊天记录中，**只能用于 Sepolia 测试**，绝不能转入主网资产；
  主网部署必须使用全新生成、从未外泄的部署账户。
- `.env` 不得提交；Safe owner 私钥不得出现在 `.env` 或仓库中。
- `PUBLIC_NETWORK_CONFIRM`、`HANDOFF_STAGE`、`ALLOW_DEPLOYER_RENOUNCE`、`ALLOW_REDEPLOY`、`ALLOW_DOWNGRADE` 只在单次写操作的终端会话中临时设置，用完立即 `Remove-Item`；
  `.env` 中保持空或 `"false"`。
- 部署完成后**不要**再运行 `governance:sync-sepolia-config -- --write-env`：它会按部署账户当前 nonce 重新预测 Timelock 地址并覆盖 `TIMELOCK_ADDRESS`。

## 10. 本地产物（均在 gitignore 目录中）

| 路径 | 内容 |
| --- | --- |
| `deployments/sepolia-deployment.json` | 部署地址汇总 |
| `deployments/v3/11155111.json` | v3 证据清单（`evidence:validate` 使用） |
| `results/governance/sepolia-timelock.json` | Timelock 部署证据 |
| `results/governance/sepolia-validate.json` | 最新 `governance:validate` 报告 |
| `results/governance/node-set-ops.safe.json` | `setOps` 的 Safe 批量交易文件 |
| `results/governance/timelock-test.operation.json`、`timelock-test.schedule.safe.json` | Timelock 实测操作与 Safe 文件 |
| `results/node-verification-*.json` | `node:verify` 报告 |
| `results/init-sepolia-run.log`、`results/node-create-sepolia.log` | 部署与建节点日志 |
