# Batch07 → 独立复核人正式移交包

**作者声明：** 本包为分析冻结产物移交清单。作者未独立核验冻结哈希清单（当前 **29** 项，含本移交文件）；全部内容属 **REPORTED**，不得记为独立 PASS。  
**范围冻结：** 不启动 Batch08；不修改产品授权逻辑；不提前解除发布门禁。  
**隔离要求：** 后续任何实验必须与真实钱包、真实密钥、真实资产隔离。

## 正式阶段

`CURRENT_PHASE = INDEPENDENT_SPEC_REVIEW`  
`DEVELOPMENT_SCOPE = FROZEN`  
`STEP01 = REPORTED_COMPLETE` · `STEP02/03 = PENDING` · `STEP04–07 = BLOCKED`

## 证据排版勘误（先于 IR01/02 知悉）

**B07-EVIDENCE-ERRATA-01** — 作者侧 **REPORTED_COMPLETE**；非研发批次；不回写历史 `SHA256SUMS*`；不重写 STEP01 的 29 项冻结清单。

| 文件 | 路径 |
| --- | --- |
| 勘误登记 | `../06-EVIDENCE-ERRATA/B07-EVIDENCE-ERRATA-01.json` |
| 勘误哈希清单 | `../06-EVIDENCE-ERRATA/SHA256SUMS-ERRATA-01` |
| 差异 | `../06-EVIDENCE-ERRATA/diffs/` |
| 冻结后指针漂移 | `../06-EVIDENCE-ERRATA/POST-FREEZE-POINTER-DRIFT.json` |

三份工作副本相对历史 addendum 原件的排版修订（Batch05 报告 + Batch06 两份）。原件可自 `P5-R09-INDEPENDENT-REVIEW/14-…` / `15-…` 取得且与历史清单哈希一致。语义未变属 **AUTHOR_REPORTED**；是否接受勘误由独立复核人 **ER08** 判定（`PENDING`）。

### 证据完整性注意（移交入口 vs STEP01）

本移交入口（及 `STATUS.json` / `B07-GATES.json` / `P5-BATCH07-REPORT.zh.md`）在 **29 项冻结清单生成之后**增加了勘误说明，**相对 STEP01 冻结哈希可能已变化**。独立复核人须用：

1. STEP01 原始冻结副本（`B07-STEP01-ANALYSIS-FROZEN-SHA256.txt`）  
2. `POST-FREEZE-POINTER-DRIFT.json`  
3. ERRATA-01 原件/差异/新旧哈希  

核验该变化。**不得**回写历史哈希；**不得**将已知差异直接视为完整性通过。

正式顺序：**ER08 → IR01/02 → SW10 → SPEC-A → SPEC-C → …**

## 移交入口（按阅读顺序）

| 顺序 | 文件 | 用途 |
| --- | --- | --- |
| 0 | `../STATUS.json` | 正式冻结状态 |
| 0b | `../06-EVIDENCE-ERRATA/` | **ERRATA-01**（排版勘误；待 ER08） |
| 1 | `../00-ANALYSIS-FREEZE/B07-STEP01-ANALYSIS-FROZEN-SHA256.txt` | **29 项**作者侧冻结哈希（待独立核验；**未**因勘误回写） |
| 2 | `../P5-BATCH07-REPORT.zh.md` | 作者分析报告（REPORTED） |
| 3 | `B07-IR01-IR12.json` | 补充复核矩阵（不替换原 P5-R09 编号） |
| 4 | `REVIEWER-GUIDE-SPEC-SW.zh.md` | SW10 / SPEC-A / SPEC-C 审查原则 |
| 5 | `../07-RELEASE-GATES/B07-GATES.json` | STEP 门禁 |
| 6 | `INDEPENDENT-REVIEW-BATCH07.json` | 原 P5-R09 扩展模板（仍 NOT_PERFORMED） |

## 复核执行顺序与证据

| 顺序 | 任务 | 必须证据 | 状态 |
| --- | --- | --- | --- |
| 00 | ERRATA-01 / ER08 | 三文件历史哈希、修订哈希、diffs；语义未变核验 | PENDING |
| 01 | B07-IR01/02 | 29 项冻结哈希核验；Batch07 分析/源码差异对照报告 | PENDING |
| 02 | SW10（IR03/04） | 构建输入、工具版本、产物差异、可重复构建记录 | PENDING |
| 03 | SPEC-A（IR05/06） | K03 根因核验；设备授权边界审查 | PENDING |
| 04 | SPEC-C（IR07/08） | K04 根因核验；实验状态语义审查 | PENDING |
| 05 | IR09/10 | 独立模拟负向回归；安全约束未削弱核验 | **BLOCKED**（须先有获批方案） |
| 06 | IR11 | 浏览器稳定性证据审查 | PENDING |
| 07 | IR12 | 独立复核结论及签核 | **BLOCKED** |

## 判定标准（每项单独签核）

| 结论 | 后续处理 |
| --- | --- |
| `APPROVED` | 允许进入对应独立实验验证 |
| `APPROVED_WITH_CONDITIONS` | 完成指定条件后重新审查 |
| `REJECTED` | 退回对应 SPEC；**不**修改产品授权逻辑 |
| `INSUFFICIENT_EVIDENCE` | 补充原始证据；**不**标记 PASS |

**SW10、SPEC-A、SPEC-C 必须分别签核**——任一项通过不得代替其他项。  
两项 SPEC 审查通过 ≠ 生产授权流程自动获批。

## 关键证据目录速查

- Baseline：`../00-BASELINE/`
- SW：`../01-IR04-SERVICE-WORKER/`（含 SW03–SW09；SW10 待独立）
- SPEC-A：`../02-A-FAMILY-FAILURES/`（含 `SPEC-B07-A-*`、`K03-REPRO.json`）
- SPEC-C：`../03-C-FAMILY-FAILURES/`（含 `SPEC-B07-C-*`、`K04-REPRO.json`）
- Browser：`../04-BROWSER-OBSERVATION/` + `batch06/08-BROWSER-DIAGNOSTICS/`

## 禁止事项（复核与后续实验）

- 补设 `hasHolderApprovalEvidence` / 复用他设备批准 / 调序放行未授权请求  
- 削弱生产 K04 / 为绿测翻转就绪标志  
- 恢复 `service-worker.js` 或改写历史基线哈希以制造一致  
- 超时/重试掩盖失败；追求 269/269 削弱安全机制  
