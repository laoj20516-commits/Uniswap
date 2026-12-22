# SyncNode Unified Automation & Wallet Security Simulation Integrated Edition v1.0

**状态：** `designBaseline=FROZEN` · `implementationStatus=PENDING_VALIDATION`  
**性质：** 冻结研发基线（设计整合完成），**不是**源码集成成果、正式验收或 ZIP 交付。

## 范围冻结

- 统一 PWA 入口：保留现有 `https://syncnode.tail99c1b6.ts.net:8443/pwa/`（`packages/syncnode-v2.4/web/pwa`）
- 14 核心组件 · 34 重点上游 · 53 登记资源 · T01–T04 · M01–M12 · A01–A30 · UI01–UI15 · E01–E22 · P01–P24（实施批次 Phase 01–14）
- IPNI 候选命令 **27**（含补齐 `test upstream` / `test docker-security` / `test recovery` + `automation run`）
- 正式验收 AT01–AT20 · 门禁 G01–G17 · 正式 ZIP 3（G16/G17 **仅在** ZIP 生成后）
- 实验与 R5.48 + V2.5 生产授权路径隔离；`SIMULATION_ONLY=true`；禁止真实密钥提取/导入、DeviceApproval/Owner 绕过、广播

## 共存关系

| 工程 | 关系 |
| --- | --- |
| Device Trust Lab Field Candidate | 并行；F05–F10 现场门禁不由本包替代 |
| R5.48 + V2.5 | 统一入口宿主；实验仅只读诊断已授权状态 |
| SMV Lab v3 | 姊妹平台；**U 编号不同**，禁止按 U-id 混并 pin |
| Bypass Lab v1.0 | 上游树复用候选 |
| Defensive Lab iOS-Sandbox-Lab | T01 / U29–U30 候选；G13/G14 需 macOS/真机 |

## Phase 01 交付

- 工作区：`packages/syncnode-unified-automation-v1.0/`
- 继承清单与源码哈希：`evidence/phase01/PHASE01-INHERITANCE-INVENTORY.json`
- IPNI 命令契约：`automation/contracts/IPNI-COMMANDS.json`（`implemented=0`）
- K01–K12：`docs/K01-K12-TECHNICAL-ISSUES.json`

## Phase 02 交付

- 官方来源核验：**34/34 `SOURCE_VERIFIED`**
- 证据：`evidence/phase02/*` · 结构测试 **PASS 12/12**

## Phase 03 交付

- 状态：**`COMPLETED_WITH_BLOCKER`**（不是全部通过）
- 实际获取：**33/34 ACQUIRED**；**U29** → `SDK_REQUIRES_MACOS_XCODE`
- 版本锁定：**33/34** · 完成时完整性 **PASS 14/14**
- 文件：`VERSION-LOCK.json` · `evidence/phase03/*` · `reports/PHASE03-REPORT.md`

## Phase 04 交付（有阻断）

- 状态：**`COMPLETE_WITH_BLOCKERS`** · verify suite **FAIL（诚实）**
- 命令：`npm run phase04:preflight|integrity|dependencies|sbom|scan|build|test|verify|report|all`
- 已完成：WSL 启动 + Linux Node；环境预检 `PASS_WITH_ENV_GAPS`；初始归档校验 PASS；WSL 依赖安装 **7/8**（Zod/JOSE/MSW/SimpleWebAuthn/pytest/Hypothesis/FastAPI）
- 未完成：`phase04:build` / `phase04:test` / SBOM·OSV·Scorecard·Sigstore（主机 **ENOSPC** 后 Shell 不可用）
- U32 fast-check：**FAIL**（需 pnpm workspace）
- 核心就绪：**0/14** · `upstreamVerified=false` · AT/G/ZIP 未宣称
- **磁盘紧急清理**：为恢复主机空间删除了部分大型归档（见 `evidence/phase04/BLOCKERS.json`）——必须重新 `phase03:acquire`，不得把清理当成验收通过

## 明确未完成 / 恢复顺序

1. 释放 Windows 磁盘或把归档放到 WSL ext4  
2. 重新获取被 purge 的归档并跑 `phase04:integrity`  
3. 补跑 `phase04:sbom|build|test|verify`  
4. 再进入 Phase 05  

生产授权路径未改。WSL ≠ macOS；不得用 Windows/WSL 结果替代 G13、G14。

## 下一阶段

**先完成 Phase 04 恢复**，再进入 **Phase 05 — 14 个核心组件实验集成**。  
不再扩核心模块、不再重写总体架构。
