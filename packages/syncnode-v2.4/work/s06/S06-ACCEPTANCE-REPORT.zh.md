# S06 历史测试修复 — 验收报告（2026-12-11）

范围：`packages/syncnode-v2.4`（test-v25、test、tests、mdm/tests、automation/r548/tests）与 `packages/sync-node-tron/test-node`。
未进入生产部署；设备审批与账户隔离要求未改；广播保持关闭；未宣称 `PRODUCTION_E2E_SUCCESS`。本报告为开发自测，未经独立复验。

## 结果总览

| ID | 结论 | 证据 |
| --- | --- | --- |
| S06-01 | 53 项失败全部归类：47 叶子 + 6 父级，全部位于 `unified-workflow-r52` / `unified-workflow-key-import`，原因是测试仍调用 R5.35 已移除的 Passkey/PRF 接口，非产品回归 | `baseline-test-node.tap`、`key-import-mapping.md` |
| S06-02 | 两文件迁移到真实 PASSWORD_V1 路径（新夹具 `test-node/helpers/password-vault-lab.mjs`，无产品替身）；逐条映射见 mapping | `key-import-rewritten.tap`、`key-import-mapping.md` |
| S06-03 | `explicit-migration-browser` 根因已定位（见下）；未延长断言超时、未删断言、未加重试 | `flake-v25-run{1,2,3}.tap`、`flake-single-load6.tap`、`fix1-v25-run{1,2,3}.tap` |
| S06-04 | 负载下实测：commit 主线程事件循环最大停顿 65 ms（无阻塞），耗时集中在单次 worker 子进程冷启动（空闲 1.1–3.3 s，满载首个 7.2 s，全量回归中约 12 s）；r52 并发授权/unlock-token 重放仅一次成功 | 本报告「S06-03」节、r52 `concurrent` 测试 |
| S06-05 | 发现并修复：11 个 test-v25 文件构造 `createV25App` 时读取生产 `%LOCALAPPDATA%\SyncNode\v25\r546-shortcuts-tasks.json`；`device-binding-restart` 子进程读取生产 `%USERPROFILE%\SyncNodeEvidence\R536\PRODUCTION_E2E_SUCCESS.json`。修复后守卫记录 0 | `guard-full.jsonl`（修复前 56 条）、`rounds/round*-guard.jsonl` |
| S06-06 | 连续 10 轮全量：每轮 304 + 1077，全部通过 | `rounds/summary.txt`、`rounds/round*.tap` |
| S06-07 | 变异 12/12 被抓到（首轮 11/12，UA-2 存活后补断言） | `mutation-s06.log`、`mutation-s06-UA-2-rerun.log`、`mutation-browser-no-autocontinue.tap` |
| S06-08 | 0 失败、0 跳过（唯一跳过项已消除，见下） | `rounds/summary.txt` |
| S06-09 | 未删除/放宽安全断言；替换的 Passkey 断言均改为对 R5.35 路径的等价或更严格断言（精确错误码、`sent=0`、`unlocks=0`、未读备份即被设备门拦截） | `key-import-mapping.md` |
| S06-10 | 日志与改动记录均在 `work/s06/`；CHANGELOG 已更新 | 本目录 |

## S06-03 根因

失败点并非 Owner 登录（`Owner session timing` 显示登录约 1 s 完成），而是第 67 行等待「KeyVault 初始化完成」的 15 s 墙钟预算。失败轮的服务端证据：迁移最终 `COMPLETE`、页面已执行 `endKeyImport`，只是晚于 15 s。

- 自动提交要等手机审批轮询（2.5 s 间隔）发现批准；
- commit 每次冷启动一个单次使用的 `owner-migration-worker.mjs` 子进程（源码注释：每个短生命周期进程只做一次导入，属密钥隔离设计，不应为测试改动），加载 ethers 并执行 V3 scrypt，再由父进程做 PASSWORD_V1 scrypt 封装；
- 全量回归时多进程（含多个 Chrome）抢占 CPU，子进程启动随负载线性变慢。

测试的 15 s 预算低于产品自身允许的 worker 上限（`workerTimeoutMs=15000` + 轮询 + 封装），断言的是产品并不承诺的性能。修改：改为等待页面自动发出的 commit POST 响应（完成事件，上限为测试整体 90 s），断言状态 200 后再断言「KeyVault 初始化完成」；其余断言不变。验证：关闭页面两条自动续接路径后测试失败（`mutation-browser-no-autocontinue.tap`）。

另见一次 `page.goto … net::ERR_ABORTED`（约 20 次全量中 1 次，10 轮未复现），根因未确认；已加仅失败时输出的导航记录，待再次出现时取证。

## 另行发现（未修改产品，需决策）

1. **生产 worker 超时风险**：同一冷启动成本在生产主机高负载时可能逼近 `workerTimeoutMs=15000`，而迁移是一次性的（失败即 `FAILED`，需重新发起）。建议在 S09 KeyVault 审查中评估。
2. **UI 文案误导**：commit 进行中，handoff 轮询仍把 `#dual-status` 写成「手机已批准。现在轮到 Windows：勾选托管同意并提交迁移。」，此时同意已勾选且提交已在进行。建议 Block 3 处理。
3. **R5.46 存储在构造时读取**：`createV25App` 未设置 `R546_SHORTCUTS_STORE` 时读取用户目录生产文件；测试已隔离，产品默认行为未改。

## S06-08 跳过项

`test/android-approval-review.test.mjs` 因 PATH 无 `javac` 一直跳过；用仓库自带 JDK 17 运行即失败（中文文案乱码），用 JDK 22 通过。原因：`-Dstdout.encoding` 自 JDK 18 起才生效，JDK 17 按 `file.encoding`（GBK）输出。补 `-Dfile.encoding=UTF-8`，并在 PATH 无 javac 时回退到 `.toolchain/jdk`。JDK 11/17/22 均通过；Android 审批逻辑本身无问题。

## 允许的只读访问

`sync-node-tron/test-node/tron-address.test.mjs` 读取 `packages/tron-policy/nile-dsim-config.local.verified.json`：仅含 Nile 公开地址与哈希，无密钥，非运行服务配置；文件未纳入 git，缺失时该测试以明确原因跳过。

## 改动文件

- 新增：`sync-node-tron/test-node/helpers/password-vault-lab.mjs`
- 重写：`sync-node-tron/test-node/unified-workflow-r52.test.mjs`、`unified-workflow-key-import.test.mjs`
- 修改：`syncnode-v2.4/test-v25/explicit-migration-browser.test.mjs`（等待 commit 完成事件；导航失败诊断）
- 修改：11 个 test-v25 文件增加 `isolateWorkflowArtifacts()`；`device-binding-restart.integration.test.mjs` 另设 R536 证据路径
- 修改：`syncnode-v2.4/test/android-approval-review.test.mjs`
- 工具（仅 `work/s06/`）：`mutate-s06.mjs`、`prod-access-guard.mjs`、`run-rounds.ps1`、`cpu-load.mjs`、`tap-failures.mjs`、`add-artifact-isolation.mjs`
- 产品代码：未改。

## 仍为门禁（未完成）

Docker 验收、真实进程重启下的 KeyVault 隔离、独立安全审查、S07、S09、真机验收。正式生产验收：BLOCKED。
