# P5-REMEDIATION-BATCH02 报告（全部为 REPORTED，未经独立复核）

日期：2026-12-17　范围：仅实验包 + 一处测试 helper；未改生产授权流程、K04、运行栈。

## 1. ST01–ST08 稳定性验收（R5.35 helper，DEC01 `agent:false`）

| 项 | 结果 | 说明 |
| --- | --- | --- |
| ST01 范围 | REPORTED_MET | 修复前 257 个文件哈希 vs 运行后重算（排除 pwa-vite）：仅 `test-v25/password-unlock-http-r535.test.mjs` 不同（`ST01-scope-proof.txt`） |
| ST02 单文件 10 轮 | REPORTED_MET | 10/10 有效轮，每轮 2 测试 1 过 + 已知 R5.36 失败；ECONNRESET 0 |
| ST03 并发 20 轮 | REPORTED_MET | 20/20 有效轮，每轮 6 测试 5 过 + 已知 R5.36 失败；ECONNRESET 0（修复前 6/20） |
| ST04 全量 5 个有效轮 | **NOT_MET** | 5 轮均有效、ECONNRESET 0，但只有 2 轮为 264/269；3 轮为 263/269（见下） |
| ST05 无自动重试 | REPORTED_MET | 脚本不重试，失败原样记录 |
| ST06 ECONNRESET=0 | REPORTED_MET | 单/并发/全量合计 0 |
| ST07 安全测试 0 回归 | REPORTED_MET | 额外失败均为下述非安全断言缺陷，拒绝类测试未被放宽；已知 5 项失败（A×3、C×2）每轮都在 |
| ST08 原始日志 + SHA-256 | REPORTED_MET | `ST08-stability-02-SHA256.txt`（37 个文件） |

结论：**不登记 `REPORTED_STABILITY_PASS`**；`P5_STABILITY_01` 保持 OPEN（ECONNRESET 子问题 REPORTED 已解决，但全量套件仍有独立的偶发失败）。

### ST04 额外失败（与 ECONNRESET 无关，3 个独立的既有测试缺陷，未在本批修改）

1. `g5-security-acceptance.test.mjs:150`：`doesNotMatch(/41[0-9a-f]{40}/i)` 作用于含随机 64 位十六进制 deviceId 的 JSON；随机 id 含 `41` 且后接 ≥40 位十六进制时误报（约 24/256≈9% 概率）。第 1 轮出现。**测试设计缺陷**（正则应改为边界/地址格式锚定）。
2. `device-binding-http.test.mjs:359`：两次独立调用 `Date.now()-1`（plan 与签名 plan），跨毫秒时 planHash 不同 → 返回 `PLAN_HASH_MISMATCH` 而非期望的 `DEVICE_APPROVAL_REJECTED`。仍是拒绝，仅错误码不同。第 3 轮出现。**测试时间竞态**。
3. `explicit-migration-browser.test.mjs:64`：`page.goto … net::ERR_ABORTED`（浏览器导航被中止）。第 4 轮出现。**未确定根因**，疑似浏览器/负载相关，需另行调查。

DEC02 约束：未处理，待你决定是否另开修复批次（1、2 为纯测试修复；3 需先定位）。

## 2. AE01–AE12（实验评估器 `src/p14`）

- `test/p14-lab-approval-evidence.test.mjs` 全部通过；新增 1 个测试（锚点指向另一条同长度合法链）。
- 变异验证：AE-M1…M8 初次 M3（锚点 head 比对）存活 → 补测试后 8/8 被杀（`AEDC-mutation-result.json`）。
- AE12 仅 `LAB_EVIDENCE_VERIFIED`，`grantsTrust:false`，所有正式标志 false。遗留账本 DEFAULT_DENY，无自动迁移。

## 3. DC01–DC08（模拟中继时钟，`src/p15` + `web/fixtures/relay-clock-lab.*`）

- 含 Playwright 真实页面用例；通过。未改运行中的 V25 路由，无凭据输入。
- 变异验证：DC-M1…M4 初次 M3/M4 存活（冗余防线）→ 补 2 个测试（零 serverTime、绕过 fetch 提交越界 offset）后 4/4 被杀。
- 生产 `syncRelayClock` 缺超时/合理性校验、V25 无 `/device/time` 的结论不变（P5-D02，生产未改）。

## 4. AR01–AR04

- AR01：`AR01-before-copies-CURRENT-SHA256.txt` 为 `before/` 副本**当前**哈希，**不能证明 12-14 日时点完整性**（git 未跟踪、无历史）。
- AR02：D 类时间依赖已纳入 DC 模拟验收。
- AR03：隔离沙箱对 7 个拒绝测试变异 M1–M7，**7/7 被杀**（`AR03-mutation-result.json`）。注：首次运行 M4 显示"存活"是脚本解析测试名含括号所致（工具缺陷，已修复后重跑）。
- AR04：`tools/module-graph-ast.mjs`（acorn）对比正则：模板字符串动态 import 正则漏报；注释内 import 文本正则误报；`new URL(…, import.meta.url)` 资产与计算式 import 正则无法识别、AST 能标记为 unresolved。真实 `web/v25`+`web/pwa` 53 个文件两者结果一致（无差异、无 unresolved、可全部解析）。建议：将 acorn 声明为 devDependency 后再替换现有正则爬取（当前仅为根目录 hoist，未声明）；本批未改现有测试/依赖。

## 5. 实验包全量测试

- 默认并行：`npm test` 123/124，`AT09`（依赖 p09 KeyVault 用例）失败；**去掉本批新增测试后同样失败**（94 测试 93 过），单独运行 p09、AT 均通过，`--test-concurrency=1` 全量 **124/124**。判断为既有的并行用例互相干扰（根因未查，待跟踪）。
- 注意：本批新增测试均已加入 `package.json` 的 test 脚本；p15 依赖 playwright（根目录 hoist）。

## 6. 未做 / 保持

未改 K04/depositReady、运行栈、生产路由；其余 13 个同模式测试文件未改 `agent:false`；A 类生产改动未实施；P5-R09 第一阶段 = SELF_REVIEW_COMPLETE，独立复核待提交。
