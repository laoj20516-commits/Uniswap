# P5 Batch07 报告 — 残余缺陷与独立验收准备

**状态：`INDEPENDENT_SPEC_REVIEW — WAITING_FOR_REVIEWER`** · **Batch07：ANALYSIS_FROZEN** · **独立复核：NOT_PERFORMED** · **最终发布：BLOCKED**

**正式移交独立复核；作者侧停止新增方案/模块/测试矩阵及冻结材料修改。不启动 Batch08；不修改产品授权逻辑；不提前解除发布门禁。**  
264/269（98.14%）是**测试通过率**，不是系统安全评分，也不是最终验收通过率。  
29 项冻结哈希 + ERRATA-01 尚未独立核验 → 仍属作者 **REPORTED**。主要阻断已转为**独立复核与安全验收**。  
移交入口相对 STEP01 的哈希漂移已登记于 `06-EVIDENCE-ERRATA/POST-FREEZE-POINTER-DRIFT.json`（已知差异 ≠ 完整性通过）。

正式移交：`05-INDEPENDENT-REVIEW/HANDOFF-TO-INDEPENDENT-REVIEWER.zh.md`  
分析冻结：`00-ANALYSIS-FREEZE/B07-STEP01-ANALYSIS-FROZEN-SHA256.txt`（29 项；**未**因勘误回写）  
证据排版勘误：`06-EVIDENCE-ERRATA/B07-EVIDENCE-ERRATA-01.json` + `SHA256SUMS-ERRATA-01`（ER08=`PENDING`）  
补充复核矩阵：`05-INDEPENDENT-REVIEW/B07-IR01-IR12.json`（IR09/IR10/IR12=BLOCKED）  
复核指南：`05-INDEPENDENT-REVIEW/REVIEWER-GUIDE-SPEC-SW.zh.md`

## 已完成

### B07-01 Batch06 冻结

- `00-BASELINE/B07-01-BATCH06-FROZEN-SHA256.txt`（60 项）+ Batch06 STATUS/ACCEPTANCE/报告副本。

### B07-02 IR04 Service Worker 漂移

- **结论（作者侧）：预期构建产物漂移**，非 Batch06 源码回归。
- 触发：`npm run stack:restart:pwa` → `pwa:vite:build`（终端 13；`builtAt=2026-12-17T18:18:04Z`）。
- `web/pwa-dist/` **被 gitignore**；基线正文不可恢复；隔离重建因 `syncnode-pwa-vite.json` 的 `builtAt` 时间戳仍无法字节复现。
- **未**覆盖哈希、**未**删除差异、**未**恢复文件。
- 证据：`01-IR04-SERVICE-WORKER/`；SW10 独立复核未做。

### B07-03 / B07-04 A/C 五项（调查，未改门禁）

| 族 | 失败数 | 主因 | 规范冲突 |
| --- | ---: | --- | --- |
| A（设备绑定） | 3 | options/preflight 未传 `hasHolderApprovalEvidence` → **K03** `PUBKEY_WITHOUT_HOLDER_APPROVAL` → 在 `DEVICE_ALREADY_BOUND` 之前返回 `DEVICE_TRUST_INCONSISTENT` | `SPEC-B07-A-K03-VS-ALREADY-BOUND` |
| C（实验 KeyVault handoff） | 2 | handoff 在 Init 前设 `depositReadyClaim=true` 且 integrity=false → **K04** `DEPOSIT_READY_WITHOUT_INTEGRITY` → turn/`depositReady` 被挡 | `SPEC-B07-C-K04-VS-HANDOFF-INIT` |

**禁止的修复**：把绑定当持有人批准；删/弱化 K04；为 269/269 改断言；超时/重试掩盖。

### B07-05 浏览器

观察态；稳定性 **BLOCKED**；不扩压测。

### B07-06 P5-R09

模板扩展见 `05-INDEPENDENT-REVIEW/`；全部 **NOT_PERFORMED**。

## 未做 / 阻塞

- 产品代码修复（待独立审查批准规范冲突处理方案）
- 独立实验回归（修复后）
- 独立哈希核验与签核
- `FINAL_RELEASE` / `B05_12` / 浏览器稳定性签收

## 正式下一步（作者侧停止；仅独立复核人）

0. **ERRATA-01 / ER08** — 接受或拒绝三份 Markdown 排版勘误（不回写历史清单）  
1. **IR01/02** — 核验 29 项冻结哈希与分析差异  
2. **SW10**（IR03/04）→ **SPEC-A**（IR05/06）→ **SPEC-C**（IR07/08）— **分别签核**  
3. IR09/10 在获批方案前保持 **BLOCKED**；IR11 浏览器证据审查；IR12 签核 **BLOCKED**  
4. 判定仅用：`APPROVED` / `APPROVED_WITH_CONDITIONS` / `REJECTED` / `INSUFFICIENT_EVIDENCE`

作者侧不新增模块、测试脚本或实施批次；停止继续修改冻结材料。实验须与真实钱包/密钥/资产隔离。
