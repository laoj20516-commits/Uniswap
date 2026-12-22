# 14-BATCH05-ADDENDUM

本目录是复核包冻结(567 文件、`SHA256SUMS`)与 Batch04 Addendum(`SHA256SUMS-ADDENDUM`,62 项)**之后**追加的 Batch05 材料。
- 原 `SHA256SUMS`、原 567 个文件、`SHA256SUMS-ADDENDUM`、`13-BATCH04-ADDENDUM` 均**未改动**。
- 本目录哈希见 `../SHA256SUMS-ADDENDUM-BATCH05`(独立文件)。
- 入口:`P5-BATCH05-REPORT.zh.md`。
- `at09-causal/` 为 AT09 因果验证原始数据;`AT09-readheader-timeout-mechanism.v1-flawed-freeze-design.json` 是**设计有缺陷的第一版**,保留作历史,采用同名不带 v1 的修正版。
- `at09-causal/candidate-async-cli/` 是**实验候选**(由生成器在临时位置生成,不在仓库源码树内),**未被采用**。
- `frozen-at09-source/` 是 observer 改动**之前**的 AT09 源码冻结;`sources-current/` 为 Batch05 结束时被改动文件的当前副本;`BATCH05-CHANGED-FILES-SHA256.txt` 为这些文件的哈希。
- `full-suite-b05/` 为 6 轮全套件日志、汇总与外部资源监控 CSV。
- 受控失败(`B05-04-05-controlled-failure-check.json`)是**人为注入的失败**,不是原始 WebAuthn / KeyVault / RC2 首次导航故障的复现。
- 全部为 REPORTED;INDEPENDENT_REVIEW = NOT_PERFORMED;B05-12 = BLOCKED。
