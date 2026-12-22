# P5 Batch06 报告 — Async CLI 正式修复与独立复核准备

**状态: REPORTED(作者侧完成)** · **独立复核: NOT_PERFORMED** · **B05-12 / 全量稳定性签收 / 最终发布: BLOCKED**

本报告是作者实施记录,不是独立验收。用户批准确认的实施决定来自 Batch05 技术审查;作者自审 ≠ P5-R09。

---

## 0. 一句话结论

OpenBao 实验室里并发执行的 `operator init/unseal` 已从 `spawnSync` 改为异步 CLI(`runCliAsync`);确定性回归、22 个变异体、5 档并发稳定性(共 320 次执行 0 失败)与 10 轮全量回归(失败集与 Batch05 稳定轮相同)均在作者侧通过。**历史 AT09 根因仍未独立确认**;浏览器共因仍 `INSUFFICIENT_DATA`;A/C 族 5 个失败仍在;最终发布 **BLOCKED**。

---

## 1. AT09 / H07 机制与修复

| 项 | 判定 |
| --- | --- |
| `mechanismStatus` | `REPORTED_REPRODUCIBLE`(Batch05) |
| `causalEvidence` | `STRONG_CANDIDATE` |
| `historicalRootCauseConfirmed` | **false** |
| `remediationImplemented` | **true**(本批) |
| `formalRemediationVerified` | **true**(作者侧:AT01–AT20 + ST01–ST05);**独立复核未做** |
| `finalAcceptance` | **BLOCKED** |

机制回顾(Batch05):同一 Node 事件循环上 `Promise.all([lab(),lab()])`;一方 `spawnSync` 冻结循环 → 另一方已接受未写请求的连接被 OpenBao ~10 s 关闭 → `ECONNRESET`。本批正式修复:独立模块 `src/p09/async-cli.mjs` + lab 中 `await runCli(...)`;cleanup 可杀仍在跑的 CLI;`cli-start/cli-end` 观察事件不含参数/输出。`readiness-wait.mjs` 与 PRE-B06 **逐字节一致**。

假设:H01 NOT_SOLE_CAUSE;H02/H03/H06 NOT_SUPPORTED_BY_CURRENT_DATA(**不得永久排除**);H04 SUPPORTED_CANDIDATE;H05 CONTRIBUTING_FACTOR_CANDIDATE;H07 SUPPORTED_CANDIDATE_REMEDIATED。复现机制 ≠ 证明历史上每次 AT09 都是它。

---

## 2. 验收 AT01–AT20 / ST01–ST06(摘要)

详见 `ACCEPTANCE.json`。

- **AT01** 源码评审:作者自审见 `01-SOURCE-REVIEW/`(**不是**独立评审)。
- **AT02–AT11、AT17** `p21` 15/15(含并发真实 bao、事件循环、残留、脱敏)。
- **AT12–AT16、AT18、AT20** 源码守卫 + p19 7/7。
- **AT19** 变异 v2:**22/22 KILLED**,其中 spawnSync 还原 M01/M02/M20 = 3/3(同时被守卫与行为测试杀死)。v1 结果保留(工具缺陷导致 4 个假 SURVIVED)。
- **ST01–ST05**(作者侧重算与 summary **零差异**):

| 档 | 轮×执行 | 失败 | maxGap | 95% 上界(执行/轮) |
| --- | --- | --- | --- | --- |
| ST01 无额外负载 | 30×2=60 | 0 | 440 ms | 4.87% / 9.50% |
| ST02 中载(8 burners) | 30×2=60 | 0 | 358 ms | 同上 |
| ST03 高载(14 burners) | 30×2=60 | 0 | 959 ms | 同上 |
| ST04 连续 | 50×2=100 | 0 | 376 ms | 2.95% / 5.82% |
| ST05 CLI+12 s 异步延迟 | 20×2=40 | 0 | 336 ms | 7.22% / 13.91% |

对比:修复前每轮事件循环停顿曾测得 **7–17 s**;修复后所有档 maxGap **< 1 s**。同一轮内两次执行共享事件循环,**不独立**;轮级上界更保守。ST05 v1 无效(延迟只打到第一个地址),已归档;v2 验证 `slowCliApplied 20/20`。

- **ST06** 全量 10/10 有效轮:**均为 264/269**,失败集 sha8=`cff713ac`(与 Batch05 稳定轮相同的 5 个 A/C 族失败),ECONNRESET=0,ERR_ABORTED=0,接入测试通过时 **0** 条 `FAILURE-DIAG`。  
  → `fullSuiteStabilityAccepted=false`(已知失败仍在);**B06-G11 / B05-12 / 最终发布 BLOCKED**。  
  第一次驱动因控制台代码页把 `ℹ` 解析坏了标为 INVALID,日志归档在 `11-FULL-REGRESSION/attempt-1-INVALID-console-codepage-GBK/`(该次无效轮中诊断曾捕获到真实浏览器失败样本,见下)。

---

## 3. BF05-01 / BF05-02

正式登记为 `DIAGNOSTICS_IMPLEMENTED_NOT_REPRODUCED`;根因 **UNKNOWN**;**未**用超时放宽/重试/改断言。

- BF05-01(`Migration import timed out`):阶段耗时 + HTTPS 服务器事件 + **worker 子进程生命周期**(`watchChildProcesses`) + 事件循环滞后。候选解释(未证实):主进程事件循环阻塞导致 15 s worker 计时器误触发——需下一次真实失败样本用 `children[].runMs` / `childrenStillRunning` / `lagEvents` 区分。
- BF05-02(passkey `#status` 5 s):统一 helper 的导航/页面/服务器观察;断言与超时未改。

受控失败检查:两者通过时静默、受控失败恰 1 行、无敏感串。p20 现 **12/12**(含 BF05-01 子进程 3 条单测)。受控失败 ≠ 复现。

---

## 4. 浏览器诊断

沿用 Batch05:`REPORTED_4_OF_4` / silent / controlled / mutation 17/17;原故障 `NOT_REPRODUCED`;BC01–BC12 `INSUFFICIENT_DATA`;稳定性 **BLOCKED**。本批额外接入 BF05-01/02。

无效全量第 1 轮(归档)中出现的真实失败诊断样本(观察,非正式 ST06 结果):explicit-migration / key-import / passkey-probe / unified-auth 等在 `initial-goto`/`first-navigation` 阶段超时或 `ERR_ABORTED`;`processCounts: unavailable`(tasklist 采样未完成);**不**据此宣称首次导航共因已证实。

---

## 5. 安全不变量 INV01–INV12

见 `07-SECURITY-INVARIANTS/B06-R02-INVARIANTS-EVIDENCE.zh.md`。未改 DeviceApproval/KeyVault/正式运行栈/K04;无新重试;超时与就绪检查未放宽;ECONNRESET 仍经 `ND_EXCEPTION` 暴露;观察事件脱敏。独立核对 = IR06,**未执行**。

---

## 6. P5-R09

`12-INDEPENDENT-REVIEW/` 含复核指南、IR01–IR10 模板(全部 `NOT_PERFORMED`)、`verify-sha256.mjs`、`recompute-stability.mjs`。作者 IR01/IR04 机械检查仅作输入。

---

## 7. 发布门禁 B06-G01..G14

见 `13-RELEASE-GATES/B06-G01-G14.json` 与 `STATUS.json`。  
**G11/G14 BLOCKED**;**G01/G09/G12/G13 PENDING_INDEPENDENT**;G02–G08/G10 作者侧 REPORTED。

---

## 8. 局限(必读)

1. 全部结果为作者侧 REPORTED;独立复核未做。  
2. 历史 AT09 根因未证实;H02/H03/H06 未永久排除。  
3. 稳定性在单台 Windows(16 逻辑核、可用内存常 <2 GB)上跑;CPU burners ≠ 生产负载。  
4. 同一轮两次 lab 共享事件循环;探针本身有观察干扰。  
5. ST05 v1 / 变异 v1 / 全量 attempt-1 均为工具或驱动缺陷,已归档不删除。  
6. 全量仍有 5 个 A/C 族失败;不得因"失败集稳定"宣称稳定性已签收。  
7. 本阶段未修改 K04、正式运行栈、A/C 族安全要求;未用重试或超时放宽掩盖故障。

---

## 9. 产物索引

| 路径 | 内容 |
| --- | --- |
| `00-BASELINE/` | Batch05 冻结哈希、PRE-B06 源码、工具版本登记 |
| `01-SOURCE-REVIEW/` | AT01 自审 + PRE↔CURRENT diff |
| `02-ASYNC-CLI-REMEDIATION/` | 实现副本 |
| `03-DETERMINISTIC-REGRESSION/` | p21 / p19 / lab 全量日志 |
| `04-MUTATION-TESTS/` | v1(缺陷归档)+ v2 22/22 |
| `05-SOURCE-GUARDS/` | 守卫清单 |
| `06-CONCURRENCY-STABILITY/` | ST01–ST05 原始 JSON + 工具 |
| `07-SECURITY-INVARIANTS/` | INV 映射 |
| `08-BROWSER-DIAGNOSTICS/` | 状态 |
| `09/10-BF05-*` | 登记 + 受控失败结果 |
| `11-FULL-REGRESSION/` | ST06 10 轮 + 资源监控;attempt-1 归档 |
| `12-INDEPENDENT-REVIEW/` | 复核包模板 |
| `13-RELEASE-GATES/` | G01–G14 |
| `ACCEPTANCE.json` / `STATUS.json` | 机器可读状态 |
