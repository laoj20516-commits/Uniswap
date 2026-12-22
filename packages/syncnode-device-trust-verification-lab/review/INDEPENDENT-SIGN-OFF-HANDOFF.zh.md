# Independent Sign-Off 交接包 — Device Trust Verification Lab v1.0

**阶段：** `NEXT_PHASE=INDEPENDENT_SIGN_OFF`  
**Lab 实施：** 14/14 组件阶段性完成 · IR01—IR16 Lab 侧记录已形成  
**正式门禁：** `UPSTREAM_VERIFIED=0/14` · `IR_INDEPENDENT_VERIFIED=0/16` · `FINAL_RELEASE=BLOCKED`

本文件供**独立复核方**使用。Lab 侧 `LAB_*` / `REPORTED_*` **不等于**独立签核 PASS。

## 1. 候选包（当前基线）

| 项 | 值 |
| --- | --- |
| 文件 | `dist/SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate.zip` |
| SHA-256 | `c465e8aef0fe726696e1a933b28f2cd1942169a0966a6ad0b910045af5ab8b3a` |
| Sidecar | `dist/SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate.sha256` |
| 作废 | `dfc36b…` 及更早 SHA |

核验示例（PowerShell）：

```powershell
Get-FileHash -Algorithm SHA256 .\SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate.zip
# 与 sidecar 首字段比对
```

或在 Lab 目录：`npm run review:ir`（仅刷新 Lab 侧 IR01 矩阵，**不**写独立签核）。

## 2. 独立签核必须亲自完成的动作

| 编号 | 动作 | 通过条件（摘要） |
| --- | --- | --- |
| IR01 | 复算 ZIP SHA / 抽查条目 | 与 sidecar 一致；无意外 `.tmp` |
| IR02 | 对照官方源核对 14 项 commit/tag/tarball | 远程真实性确认后才可写 `UPSTREAM_VERIFIED` |
| IR03 | 脱离 monorepo junction，按 `IR03-REACQUIRE-MAP` 复取 | 离机可复现；或改为便携归档 |
| IR04 | SQLite / OpenSSL 分版本验收 | 不得混称为同一构建 PASS |
| IR05 | 审阅 `IR05-VULN-TRIAGE.json` 六条漏洞 | 整改或签核剩余风险；`SUPPLY_CHAIN_VERIFIED` |
| IR06 | 独立目录复现沙箱构建 | 复核方主机日志 |
| IR07 | 独立复跑 Node / Vitest | 分列记录，不累加总数 |
| IR08—IR12 | 审 TLC / OPA / DT / INV / 四队证据 | 签字，非 Lab 自报 |
| IR13 | WSL + Docker 实跑 | 现状 `NOT_RUN` |
| IR14 | Vue3 正式集成 + PWA + WebKit | 现状部分控制台 only |
| IR15 | D01—D20 | 交付物齐全并签字 |
| IR16 | 发布门禁 | 全部强制条件满足后才允许 `FINAL.zip` |

## 3. 关键阻断项（签核前）

**P0：** 上游独立核验 · 6 漏洞签核/修复 · Junction 便携化 · SQLite/OpenSSL 分记验收  
**P1：** OpenBao 非 `-dev` · Vue3/PWA/WebKit · WSL · Docker  
**P2：** DT / INV / D 正式签字  

## 4. 禁止事项

- 不得因 Lab `REPORTED_PASS` 自动写 `UPSTREAM_VERIFIED` 或 `DEVICE_TRUST_VERIFIED=true`
- 不得在门禁未过时命名 / 发布 `*-FINAL.zip`
- 不得扩大 14 项核心组件集合或改写冻结编号
- 实验仅限独立账户 / 模拟钱包 / 实验密钥 / 合成凭证

## 5. 建议签核产出文件名（由独立方填写）

```text
review/INDEPENDENT/IR01-VERIFY.json
review/INDEPENDENT/IR02-UPSTREAM-VERIFY.json
…
review/INDEPENDENT/IR16-RELEASE-DECISION.json
review/INDEPENDENT/SIGN-OFF.json   # 含复核人、日期、结论
```

Lab 可用：`npm run review:signoff-stub` 生成空模板（全部 `PENDING`，不自动通过）。
