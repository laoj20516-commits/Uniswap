# MS01 完成基线 — v3.0-alpha.1 上游预审

**状态：** `COMPLETE`（2026-12-13）  
**下一里程碑：** MS02（独立运行环境）  
**PRODUCTION_E2E_SUCCESS：** `false`  
**G01—G24：** 仍全部未跑（发布门禁 ≠ MS01 门禁）

## 门禁结果

| 编号 | 结果 | 说明 |
| --- | --- | --- |
| MS01-G01 | PASS | U01—U12 官方来源可达 / 核验 |
| MS01-G02 | PASS | 可克隆组件 shallow 归档；U01/U02/U03 溯源固定、全树延期 |
| MS01-G03 | PASS | Commit / W3C snapshot 已固定 |
| MS01-G04 | PASS | 树摘要 / 快照 SHA-256 |
| MS01-G05 | PASS | LICENSE 或临时 SPDX 说明已记录 |
| MS01-G06 | PASS | `evidence/ms01/SUPPLY-CHAIN.json` |
| MS01-G07 | PASS | 平台矩阵（Windows/WSL/Docker/Android VM/Apple） |
| MS01-G08 | PASS | `BUILD-FEASIBILITY.json` |
| MS01-G09 | PASS | 上游原生测试计划（PLAN_ONLY） |
| MS01-G10 | PASS | 白队预审 `WHITE-TEAM-PREVIEW.json` → APPROVE_MS01_PREVIEW |

命令：`npm run smv:ms01:preflight`

## 源码归档策略（诚实边界）

| 组件 | MS01 |
| --- | --- |
| U04 XNU, U05 OpenSSL, U08–U12 | `upstream/trees/*` shallow clone（gitignored） |
| U06 / U07 W3C | HTML 快照 + SHA-256 |
| U01 WebKit / U02 JSC | Commit 固定；全树 MS02+ |
| U03 AOSP | manifest 远程固定；`repo sync` MS02+ |

## 证据路径

- `UPSTREAM-MANIFEST.json`
- `evidence/ms01/MS01-PREFLIGHT-REPORT.json`
- `evidence/ms01/SHA256SUMS.txt`
- `gates/MS01-GATES.json`

## 明确未宣称

- 六层运行时集成、V01—V18、INV 形式化、FINAL ZIP  
- iOS 内核已用 Docker/Linux 验证  
- 产品 Owner / DeviceApproval 已由本平台替代  
