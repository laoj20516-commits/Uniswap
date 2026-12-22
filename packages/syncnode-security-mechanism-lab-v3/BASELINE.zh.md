# SyncNode 多层安全机制验证平台（SMV Lab）v3.0 — 完整研发与发布验收基线

**中文定位：** 多层安全机制验证平台  
**英文：** SyncNode Security Mechanism Verification Lab  
**设计基线：** `FROZEN`（第十二–第二十部分纳入；2026-12-13 对账）  
**状态：** `DESIGN_BASELINE_FROZEN` + **MS01 COMPLETE** → 下一里程碑 **MS02**  
**PRODUCTION_E2E_SUCCESS / finalReleaseReady：** `false`  
**最终 ZIP（仅 MS08）：** `SyncNode-Security-Mechanism-Verification-Lab-v3.0-FINAL.zip`

保留 L01—L06、M01—M12、V01—V18、INV01—INV10 原有编号及定义，**不重新设计**已有模块。上游计 **12** 项（U01—U12）。

## 0. 与现有工程的关系

| 工程 | 关系 |
| --- | --- |
| SyncNode R5.48 + V2.5 | **独立** — 不重复 Owner / DeviceApproval / 账户授权产品路径 |
| SyncNode 档位 A · FIELD Acceptance Candidate | **隔离强制** — 产品侧真机验收候选（`FEATURE_FREEZE`）；生产 `/pwa/` ≠ Lab `:5179`；PWA-V 全过 **≠** Lab 通过，亦 **≠** DeviceApproval/Active#3/Signer S；见 [CANDIDATE](../syncnode-v2.4/automation/r535/docs/R5.47-FIELD-ACCEPTANCE-CANDIDATE.zh.md) · [MODE-A-FREEZE](../syncnode-v2.4/automation/r535/docs/R5.47-ARCHITECTURE-MODE-A-FREEZE.zh.md)（`SMV_LAB_ISOLATED=REQUIRED`） |
| Bypass Security Lab v1.0 | **姊妹** — 可参考上游归档；v1 F 门禁 ≠ v3.0 G 门禁 |
| R548 Web Crypto | **L03 输入** — 非本平台本体 |

可研究绕过风险与防御失效；**禁止**真钱包绕过 / 密钥提取 / 未授权控制链路。  
Lab 模拟攻击 **不得** 认定为真实突破（`SECURITY_BOUNDARY_BYPASSED=NOT_VERIFIED` 于产品侧保持）。

## 1. 完整基线汇总

| 分类 | 编号 | 数量 |
| --- | --- | ---: |
| 核心技术层 | L01—L06 | 6 |
| 上游组件及标准 | U01—U12 | **12** |
| 公共基础设施 | M01—M12 | 12 |
| 安全验证场景 | V01—V18 | 18 |
| 形式化安全不变量 | INV01—INV10 | 10 |
| 上游集成阶段 | P01—P16 | 16 |
| 运行环境安全 | S01—S14 | 14 |
| 最终发布门禁 | G01—G24 | 24 |
| 研发里程碑 | MS01—MS08 | 8 |
| Android 研究子模块 | A01—A16 | 16 |
| 协作队伍 | Red / Blue / Purple / White | 4 |

## 2. 六层 + 上游（摘要）

| 层 | 组件 | 目标 |
| --- | --- | --- |
| L01 | WebKit、JSC | 执行边界 / 同源 / 隔离 |
| L02 | AOSP、XNU（+ A01—A16） | 进程 / 内存 / 系统边界 |
| L03 | OpenSSL、Web Crypto | 加密签名密钥保护 |
| L04 | WebAuthn、SimpleWebAuthn | 身份 / 设备绑定 / 挑战 |
| L05 | OPA | 策略 / 越权 / 默认拒绝 |
| L06 | TLA+、Playwright | 状态机 / 异常 / 回归 |

U01—U12 官方来源与集成方式见 [upstream/UPSTREAM-CANDIDATES.json](./upstream/UPSTREAM-CANDIDATES.json) 与 [UPSTREAM-MANIFEST.json](./UPSTREAM-MANIFEST.json)。

## 3. 目录 / 权限 / Android / 验收

- 目录：[docs/DIRECTORY-BASELINE.zh.md](./docs/DIRECTORY-BASELINE.zh.md)  
- 权限隔离：[docs/RUNTIME-PRIVILEGE-ISOLATION.zh.md](./docs/RUNTIME-PRIVILEGE-ISOLATION.zh.md)  
- Android A01—A16：[docs/ANDROID-A01-A16.zh.md](./docs/ANDROID-A01-A16.zh.md)  
- G01—G24：[acceptance/G01-G24/G01-G24-ACCEPTANCE.json](./acceptance/G01-G24/G01-G24-ACCEPTANCE.json)（全 NOT_RUN）  
- M / V / INV：[docs/ARCHITECTURE.zh.md](./docs/ARCHITECTURE.zh.md) · [docs/VERIFICATION-MATRIX.zh.md](./docs/VERIFICATION-MATRIX.zh.md) · [docs/INVARIANTS.zh.md](./docs/INVARIANTS.zh.md)

**Apple：** macOS 适用环境不够；部分 iOS 机制需真实硬件；XNU / Docker / Simulator 不能单独替代。

## 4. 里程碑状态（对账）

| 里程碑 | 状态 |
| --- | --- |
| MS01 上游组件及技术预审 | **COMPLETE**（仓库已执行；非设计稿中的「待执行」） |
| MS02 独立运行环境 | NOT_RUN |
| MS03 六层组件适配 | NOT_RUN |
| MS04 公共基础设施集成 | NOT_RUN |
| MS05 四队协作及安全验证 | NOT_RUN |
| MS06 形式化验证及故障恢复 | NOT_RUN |
| MS07 多平台验收及独立复核 | NOT_RUN |
| MS08 FINAL 发布 | BLOCKED |

MS01 证据：`gates/MS01-GATES.json`（10/10）、`docs/MS01-STATUS-BASELINE.zh.md`、`evidence/ms01/`。

## 5. Vue PWA 控制台（只读壳）

独立应用：[dashboard/](./dashboard/)（`npm run smv:dashboard:dev`）。  
只读展示 STATUS / MS 门禁 / 证据快照；**不**改 R5.46–R5.48 生产 PWA。

## 6. 机器可读状态

[STATUS.json](./STATUS.json)
