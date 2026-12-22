# P5-R09 独立复核指南(Batch06)

状态:**PENDING_INDEPENDENT_REVIEW**。本目录由作者准备,**作者未执行、也不能执行任何复核项**。`INDEPENDENT-REVIEW.json` 中全部为 `NOT_PERFORMED`,须由非作者的复核人亲自运行后填写。

## 原则

1. 作者工具(`p5-b0x-*.mjs`、作者生成的哈希表)只作为**输入**;统计与哈希须用复核人自有工具,或本目录两个最小脚本(只依赖 `node:crypto/fs`,不导入作者 harness)重算。
2. 只有复核人自己跑过的项才可记为 PASS/FAIL;否则保持 `NOT_PERFORMED`。
3. "复现了机制"≠"证明历史上每次 AT09 失败都由该机制引起"(`historicalRootCauseConfirmed=false`)。
4. 本阶段不修改 K04、正式运行栈、A/C 族安全要求;不得用重试/放宽超时掩盖失败。

## 任务(IR01–IR10)

见 `INDEPENDENT-REVIEW.json`。要点:

| 项 | 做什么 | 怎么做 |
| --- | --- | --- |
| IR01 | Batch03–06 证据完整性 | `node verify-sha256.mjs <SHA256SUMS*> <基目录>`;另核对"目录中存在但未列入"的文件 |
| IR02 | 重读原始数据 | 打开 `batch05/at09-causal/*.json`、`batch06/06-CONCURRENCY-STABILITY/ST*.json` 的逐轮记录,不要只看 summary |
| IR03 | 独立复现 AT09 机制 | 在 PRE-B06 实验室副本上用 ≥11 s 同步冻结 + 另一实验室已接受未写请求的连接,观察 ECONNRESET;对照 <10 s |
| IR04 | 重算统计 | `node recompute-stability.mjs ../06-CONCURRENCY-STABILITY/ST*.json`;任何与作者 summary 不一致都要记为发现 |
| IR05 | 代码评审 async 候选 | 对比 `PRE-B06-openbao-nondev-lab.mjs` 与现 `openbao-nondev-lab.mjs`;检查提前返回、异常传播、残留子进程、cleanup 竞态 |
| IR06 | 安全不变量 INV01–INV12 | 对照 `07-SECURITY-INVARIANTS/` 逐条核对源码与测试 |
| IR07 | 浏览器/HTTP 诊断 helper | 仅观察、通过时静默、无敏感信息;含 BF05-01/02 接入 |
| IR08 | 脱敏与变异复核 | 重跑 `tools/p5-b06-async-cli-mutation-check.mjs`(含无效变异检查);注意 v1 结果文件记录了作者工具缺陷(M17/M18 变异点错误) |
| IR09 | 全量回归失败集 | 与已知 A/C 族 5 个失败对比,是否有新增 |
| IR10 | 最终签收 | 逐条核对 B06-G01..G14 与报告每个结论 |

## 已知局限(复核时请重点怀疑)

- 压测在单台 Windows 主机(16 逻辑核、可用内存 1–2 GB)上由作者运行;CPU 燃烧进程只是受控负载,不代表生产。
- 同一轮内两个实验室共享事件循环,**不独立**;轮级上界更保守。
- 探针(liveness)本身会增加少量请求,属观察干扰。
- BF05-01/BF05-02 诊断已接入但**未复现原始瞬时失败**;受控失败 ≠ 复现。
- 全量回归稳定性、B05-12、最终发布仍 **BLOCKED**。
