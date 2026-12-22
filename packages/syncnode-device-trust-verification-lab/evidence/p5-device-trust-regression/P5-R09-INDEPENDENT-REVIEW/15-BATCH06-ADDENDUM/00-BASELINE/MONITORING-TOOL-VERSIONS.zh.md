# 监控/探针工具源码版本与数据对应关系(Batch06 登记)

作者侧登记;**独立复核见 IR01/IR02**。目的:不让"工具后来改过"掩盖"哪份数据是哪一版工具产出"。

## `tools/p5-b05-unseal-window.mjs`

| 版本 | 特征 | 对应数据(均在 `batch05/at09-causal/`) |
| --- | --- | --- |
| **pre-100ms-guard** | 无"丢弃 lab 结束前 100 ms 内发出的探针"保护;无 per-run 字段 `runsWithStallAtLeast10sAndNoFailure` | `AT09-unseal-window-noload-15.json`、`AT09-unseal-window-load12-15.json`、`AT09-stall-vs-failure-25.json`、`AT09-candidate-async-noload-25.json`、`AT09-candidate-async-load12-15.json` |
| **post-100ms-guard**(当前仓库) | `cutoff = stopAt - tUnseal - 100`;汇总含 `runsWithStallAtLeast10sAndNoFailure` | 本批 Batch06 稳定性用的是**另一工具** `p5-b06-stability.mjs`,不走本探针路径 |

说明:

- 候选组 run-17 的一次探针 `ECONNRESET` 经核对是拆除竞态(探针在 lab 清理杀服务前约 1 ms 发出);加 100 ms 保护后未再用于新数据,原数据**未改写**。
- 当前仓库中的 `p5-b05-unseal-window.mjs` = post-100ms-guard。pre-100ms-guard 源码**未**在仓库中单独留文件(Batch05 未冻结工具源码副本);本批如实登记上述对应关系,不伪造旧源码。复核人若需差分,可用 git 历史或 Batch05 报告中的描述。
- Batch06 当前工具副本哈希见 `BATCH06-CHANGED-FILES-SHA256.txt`。

## `tools/p5-b05-at09-causal.mjs` / `p5-b05-readheader-timeout.mjs` / `p5-b05-make-async-cli-candidate.mjs`

Batch05 产出对应 JSON 后未再改逻辑(本批未触碰)。候选方案生成器产出的临时副本**未被合入**;正式修复是独立实现的 `async-cli.mjs` + lab 改动。

## Batch06 稳定性工具

`tools/p5-b06-stability.mjs` — 产出 `batch06/06-CONCURRENCY-STABILITY/ST*.json`。

- ST05 v1(`ST05-cli-latency-12s-20runs.v1-INVALID-delay-applied-to-first-lab-only.json`):延迟只应用到**第一个** BAO_ADDR,**无效**(延迟未覆盖每轮一个被测执行);保留作历史。
- ST05 v2(`ST05-cli-latency-12s-20runs.json` = `.v2.json` 内容):隔一个地址延迟 12 s,`slowCliApplied.executionsWithBothCliCallsSlow === 20/20`。

## 变异工具

- `p5-b06-async-cli-mutation-check.mjs` v1 结果:`B06-mutation-async-cli.v1-harness-defect-M17-M18-and-weak-guards.json`(M17/M18 变异点打错分支、M11 守卫过宽 → 4 个 SURVIVED 是**工具/守卫缺陷**,不是产品缺陷;已保留)。
- v2:`B06-mutation-async-cli.v2.json` — 22/22 KILLED(含 AT19 的 M01/M02/M20)。
