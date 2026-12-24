# SyncNode R5.48 + V2.5 — P5 Batch05 技术审查与 Batch06 完整实施基线

**Full Implementation Baseline — Async CLI Remediation & Independent Verification**

| 文件属性 | 内容 |
| --- | --- |
| 项目 | SyncNode R5.48 + V2.5 |
| 专项 | P5 Device Trust Regression |
| 历史批次 | Batch03—Batch05 |
| 本阶段 | Batch06 |
| 文档版本 | v1.0 Full Baseline（整合文档） |
| 编制日期 | 2026-12-18 |
| 基线状态 | `DESIGN_BASELINE_FROZEN` |
| 实施授权状态 | `APPROVED_FOR_IMPLEMENTATION` |
| 实际源码实施状态 | `PENDING_IMPLEMENTATION` |
| P5-R09 | `PENDING_INDEPENDENT_REVIEW` |
| B05-12 / 全套件稳定性 / 正式发布 | `BLOCKED` |

> 本文件整合本次对话提供的第 1—12 部分与附件中的第 13—24 部分，并补齐执行责任、证据契约、验收判定、回滚、交付检查及独立签核规范。作者报告中的数字均为 REPORTED，未在本次文档编制中独立读取原始源码、实验数据、执行日志或校验表。不将计划、候选试验或文档视为正式实现、测试 PASS 或正式发布。

## 阅读说明

- 本文为实施与验收规范，不是已经完成的源码工程或运行产物。
- 本阶段仅处理自有独立实验环境中的运行时可靠性、安全约束回归及脱敏诊断；不接入真实钱包凭证、真实资产或生产账户，不绕过认证或授权，不启用交易广播。
- 保留既有 P5 及总体 U01—U40、R5.48 + V2.5 工程编号；专项新增编号使用 B06 前缀，避免与总体研发基线冲突。
- 第 1—12 部分为决策和既有验收要求；第 13—24 部分为资源、模块和实施补充；第 25—31 部分为本次补齐的可审核执行规范。

## Batch05 技术审查与下一阶段实施决定

根据 Batch05 作者侧报告，结束作者侧因果调查阶段并进入 **Batch06 — Async CLI Remediation & Independent Verification**。

| 决策事项 | 决定 |
| --- | --- |
| `operator init` / `unseal` 的同步调用改为非阻塞方式 | 批准在隔离 lab 中进入修复评估及验证阶段 |
| P5-R09 独立复核 | 立即安排启动；不表示已完成 |
| 两个新增瞬态失败 | 正式登记并纳入诊断范围 |
| B05-12 最终签收 | 继续 BLOCKED |
| 全套件稳定性签收 | 继续 BLOCKED |

以上基于作者报告。任何正式修复须先评审候选源码、冻结基线、验证独立实验边界与安全不变量；未核验不得合入正式运行栈。

---

# 一、AT09 ECONNRESET 因果机制判定

作者报告称，两个 lab 并发时，OpenBao 实验 CLI 的同步调用阻塞同一 Node.js 事件循环，影响另一 lab 的 HTTP 请求进度，最终在连接关闭后出现 ECONNRESET 和 ND_EXCEPTION。此结论作为待独立复核的可靠性假设，而非对历史每一例失败的证明。

```text
p17 并发实验
    ↓
同步 CLI 调用与事件循环停滞
    ↓
另一实验请求未能及时继续
    ↓
HTTP 连接生命周期异常
    ↓
ECONNRESET / ND_EXCEPTION
    ↓
AT09 失败
```

## 1.1 证据强度评估

| 证据 | 作者报告结果（未独立核验） | 技术判断 |
| --- | --- | --- |
| 空连接关闭观测 | 10003 ms | 支持约 10 秒服务端期限；仅限报告环境 |
| 不完整请求头关闭观测 | 10002 ms | 支持请求头等待期限假设 |
| 短、长停滞对照 | 5 秒正常；11 秒 ECONNRESET | 支持本机时序机制；非外部服务测试方案 |
| 自然失败：停滞低于 10 秒 | 0/16 轮失败 | 支持相关性 |
| 自然失败：停滞达到 10 秒 | 3/9 轮失败 | 支持相关性，但不是充分条件 |
| 自然失败轮的停滞值 | 10668 / 10440 / 10449 ms | 作者报告；需回读原始数据 |
| 25 轮停滞区间 | 7.3–17.6 秒 | 作者报告；样本有限 |
| Fisher 检验 | p≈0.037 | 初步统计支持；需复核单双侧定义及独立性假设 |
| 异步候选 | 0/80 次 lab 执行失败 | 支持修复评估方向，不证明零风险 |
| 异步候选事件循环停滞 | 报告为 0 ms | 需核验采样阈值和分辨率，不解释为绝对零延迟 |

```json
{
  "findingId": "AT09-ECONNRESET",
  "mechanismStatus": "REPORTED_REPRODUCIBLE",
  "causalEvidence": "STRONG_CANDIDATE",
  "historicalRootCauseConfirmed": false,
  "independentVerificationCompleted": false,
  "remediationApproved": true,
  "remediationImplemented": false,
  "finalAcceptance": "BLOCKED"
}
```

## 1.2 作者报告的限制与保留证据

- 探针可能扰动实验时序。
- 候选 0/80 不是不再失败的证明；测量分辨率决定“0 ms”的解释。
- 无额外负载 15 轮中，前几轮与其他单测重叠，数据有污染；保留且标注，不得悄悄删除。
- 候选组曾有一个探针 ECONNRESET；作者归因为清理期间的拆除竞态，原始数据保留，需独立核验。
- 第一版冻结实验设计存在连接时序缺陷，应作为历史材料保留，不作为有效对照。
- `p5-b05-unseal-window.mjs` 新增 100 ms 保护是在候选组完成后，工具版本与历史产出不同。旧汇总按执行级统计，0/16、3/9 为作者从原始 JSON 重算的轮级值。
- 不将该机制外推到所有历史 AT09 失败、浏览器故障或生产环境。

---

# 二、H01—H06 假设最终阶段性判定

| 编号 | 假设 | 阶段性判定（REPORTED） | 作者报告依据 |
| --- | --- | --- | --- |
| H01 | HTTP 连接复用 | NOT_SOLE_CAUSE | 不复用对照仍报告失败 |
| H02 | OpenBao 状态切换关闭连接 | NOT_SUPPORTED_BY_CURRENT_DATA | 无停滞候选未报告状态切换窗口内重置 |
| H03 | OpenBao 服务异常退出 | NOT_SUPPORTED_BY_CURRENT_DATA | 失败时报告 childAlive=true，无崩溃迹象 |
| H04 | 客户端连接生命周期 | SUPPORTED_CANDIDATE | 停滞与连接异常机制吻合 |
| H05 | 主机资源争用 | CONTRIBUTING_FACTOR_CANDIDATE | 争用可能拉长阻塞；空闲内存不是区分变量 |
| H06 | 服务就绪状态不一致 | NOT_SUPPORTED_BY_CURRENT_DATA | 当前报告未支持该假设 |

H02、H03、H06 不代表永久排除。每项结论必须关联原始样本标识、适用环境、观察局限及独立复核结果。

---

# 三、正式批准异步 CLI 修复

## B06-R01 — 修复范围

允许评估的修改范围：

- `openbao-nondev-lab.mjs` 中相关实验 CLI 调用的非阻塞运行与进程生命周期管理。
- 独立实验测试夹具、确定性回归、变异测试、源码守卫。
- 脱敏诊断及原始证据归档。
- 既有测试仅允许增加可靠性观测和断言覆盖，不改变安全断言、超时或测试期望。

候选定义来源：`tools/p5-b05-make-async-cli-candidate.mjs`。本次未读取其源码；不凭 80 次候选执行记录直接合入。

修复限定在隔离开发副本，先验证进程管理的通用正确性及安全边界。禁止利用真实钱包、真实密钥或生产服务验证本机制；不修改 K04、正式运行栈、A/C 族安全预期。

## B06-R02 — 必须保持的安全不变量

| 编号 | 安全约束 | 强制要求 |
| --- | --- | --- |
| INV01 | p17 并发覆盖 | 不得削弱或改成串行 |
| INV02 | 自动重试 | 禁止新增 |
| INV03 | HTTP 超时 | 不得放宽 |
| INV04 | OpenBao 就绪检查 | 不得跳过 |
| INV05 | DeviceApproval | 不得弱化、替代或绕过 |
| INV06 | KeyVault 隔离 | 不得弱化或扩大访问权限 |
| INV07 | 异常处理 | 保持 fail-closed |
| INV08 | CLI 非零退出码 | 必须正确传播 |
| INV09 | ECONNRESET | 必须继续暴露失败 |
| INV10 | 敏感信息 | 不得进入诊断及审计日志 |
| INV11 | 原有安全断言 | 不得降低 |
| INV12 | 正式运行栈 | 不得进行无关修改 |

异步化必须同时审查提前返回、异常传播丢失、输出处理、子进程残留及清理竞态。不得将运行失败默认为成功。

---

# 四、B06-AT01—AT20 确定性修复验收

| 编号 | 验收内容 | 预期结果 | 当前状态 |
| --- | --- | --- | --- |
| B06-AT01 | 原始候选源码审查 | PASS | PENDING |
| B06-AT02 | 独立实验 init 正常完成 | PASS | PENDING |
| B06-AT03 | 独立实验 unseal 正常完成 | PASS | PENDING |
| B06-AT04 | 本地慢速无敏感操作的 CLI 夹具运行时事件循环仍响应 | PASS | PENDING |
| B06-AT05 | init 非零退出码传播 | PASS | PENDING |
| B06-AT06 | unseal 非零退出码传播 | PASS | PENDING |
| B06-AT07 | CLI 启动失败 | FAIL_CLOSED | PENDING |
| B06-AT08 | CLI 异常退出 | FAIL_CLOSED | PENDING |
| B06-AT09 | CLI 清理及资源释放 | PASS | PENDING |
| B06-AT10 | 子进程残留检查 | PASS | PENDING |
| B06-AT11 | 并发 lab 隔离 | PASS | PENDING |
| B06-AT12 | p17 并发覆盖保持 | PASS | PENDING |
| B06-AT13 | ECONNRESET 不被吞掉 | PASS | PENDING |
| B06-AT14 | 不新增自动重试 | PASS | PENDING |
| B06-AT15 | 原有超时保持 | PASS | PENDING |
| B06-AT16 | 原有就绪检查保持 | PASS | PENDING |
| B06-AT17 | 敏感日志脱敏 | PASS | PENDING |
| B06-AT18 | p19 持续异常 fail-closed | 7/7 PASS | PENDING |
| B06-AT19 | 恢复同步阻塞的变异测试 | MUTANT_KILLED | PENDING |
| B06-AT20 | 同步阻塞源码守卫 | PASS | PENDING |

以上均为计划验收。负向测试的预期拒绝与测试断言成功是两个不同字段。不得把作者侧历史 p19 结果直接记为本阶段 PASS。

---

# 五、B06-ST01—ST06 稳定性专项验证

| 编号 | 实验方向 | 建议规模 | 样本单位 |
| --- | --- | ---: | --- |
| ST01 | 无额外负载的隔离并发实验 | 30 | 轮 |
| ST02 | 中等受控负载 | 30 | 轮 |
| ST03 | 较高受控负载（须在安全资源预算内） | 30 | 轮 |
| ST04 | 连续并发实验执行 | 100 | 次 lab 执行 |
| ST05 | 本地不涉及凭证的 CLI 延迟夹具测试 | 20 | 次 |
| ST06 | 全套件统一回归 | 10 | 轮 |

每轮保存事件循环延迟、测量分辨率、CLI 耗时、HTTP 生命周期摘要、实验服务存活、原始异常分类与退出码、安全不变量、子进程清理及主机负载/内存数据。实验负载限于授权本地隔离环境，不对外部服务或其他用户施加压力。

## 5.1 关于 0/80 的统计意义

零失败独立同分布伯努利试验的单侧 95% 失败率上界为 1 − 0.05^(1/n)。

| 零失败执行次数 | 单侧 95% 失败率上界（近似值） |
| ---: | ---: |
| 80 | 3.68% |
| 100 | 2.95% |
| 200 | 1.49% |
| 300 | 0.99% |
| 500 | 0.60% |
| 1000 | 0.30% |

并发 lab 可能共享进程、主机和负载条件，不能直接假定样本独立。报告轮级与执行级结果、样本重叠、排除规则、污染标记及置信区间前提。不得以增加试验次数代替安全验收。

---

# 六、浏览器诊断专项处理

| 项目 | 作者报告状态 |
| --- | --- |
| 浏览器诊断接入 | REPORTED_4_OF_4 |
| 通过时静默 | REPORTED_PASS |
| 受控失败诊断 | REPORTED_PASS |
| 脱敏变异测试 | REPORTED_17_OF_17 |
| 原始浏览器故障复现 | NOT_REPRODUCED |
| BC01—BC12 共因分析 | INSUFFICIENT_DATA |
| 浏览器稳定性 | BLOCKED |

作者报告：新接入 WebAuthn 网关及 Owner KeyVault 测试；RC2 补充服务端与首次导航采样；`explicit-migration-browser` 迁入统一 helper，保留原内联诊断。4 个通过运行无诊断输出；受控失败各有 1 行诊断且保留原断言，不能视为历史自然故障复现。6 轮共 24 次浏览器测试执行无首次导航失败。空闲内存最低 111 MB 出现在第 1 轮，而第 2 轮最低为 305 MB；Chrome 峰值 8–25，报告无残留，最大时钟漂移 9 ms。n=6，不外推共因。

---

# 七、新增两个瞬态故障正式登记

## BF05-01 — Migration Import Timeout

| 字段 | 内容 |
| --- | --- |
| 测试 | R5.35 HTTP: password unlock… |
| 异常摘要 | Migration import timed out |
| 已报告发生次数 | 1 |
| 根因 | UNKNOWN |
| 是否属于 AT09 共因 | 未确认 |
| 处理状态 | DIAGNOSTICS_PENDING |

仅增加本地实验阶段耗时、请求状态摘要、事件循环延迟及服务存活观测，不记录密码、钱包凭证或敏感请求正文。原始安全行为不变。

## BF05-02 — Passkey Probe Status Timeout

| 字段 | 内容 |
| --- | --- |
| 测试 | passkey-probe |
| 异常摘要 | #status 的 5 秒断言超时 |
| 已报告发生次数 | 1 |
| 根因 | UNKNOWN |
| 是否属于首次导航共因 | 未确认 |
| 处理状态 | DIAGNOSTICS_PENDING |

拟纳入统一 helper，记录页面生命周期、资源加载异常及脱敏断言信息。两个故障都不得通过放宽超时、增加重试、跳过测试或修改原始断言来掩盖。

---

# 八、P5-R09 独立复核正式安排

| 编号 | 独立复核任务 | 强制产出 |
| --- | --- | --- |
| IR01 | Batch03—Batch05 完整性核验 | 独立哈希报告 |
| IR02 | 原始实验数据重新读取 | 数据审查报告 |
| IR03 | AT09 机制链独立审查和本地无害夹具验证 | 独立验证报告 |
| IR04 | 统计数据重新计算 | 独立统计报告 |
| IR05 | 异步候选源码审查 | 代码审查报告 |
| IR06 | 安全不变量复核 | 安全验证报告 |
| IR07 | 浏览器 helper 审查 | 诊断验证报告 |
| IR08 | 脱敏及变异测试复核 | 独立测试报告 |
| IR09 | 全套件失败集合复核 | 稳定性报告 |
| IR10 | 最终签收审查 | INDEPENDENT-REVIEW.json |

作者执行的 IR01、IR04 机械检查只是输入证据，不能代替独立复核。复核人员应与作者分离，按只读冻结版本工作。本文件编制不计作 IR01—IR10 已实施事项。

---

# 九、Batch06 初始实施目录

```text
evidence/
└── p5-device-trust-regression/
    ├── batch03/
    ├── batch04/
    ├── batch05/
    │   └── P5-BATCH05-REPORT.zh.md
    └── batch06/
        ├── 00-BASELINE/
        ├── 01-SOURCE-REVIEW/
        ├── 02-ASYNC-CLI-REMEDIATION/
        ├── 03-DETERMINISTIC-REGRESSION/
        ├── 04-MUTATION-TESTS/
        ├── 05-SOURCE-GUARDS/
        ├── 06-CONCURRENCY-STABILITY/
        ├── 07-SECURITY-INVARIANTS/
        ├── 08-BROWSER-DIAGNOSTICS/
        ├── 09-BF05-01-MIGRATION-TIMEOUT/
        ├── 10-BF05-02-PASSKEY-TIMEOUT/
        ├── 11-FULL-REGRESSION/
        ├── 12-INDEPENDENT-REVIEW/
        ├── 13-RELEASE-GATES/
        ├── P5-BATCH06-REPORT.zh.md
        ├── BATCH06-CHANGED-FILES-SHA256.txt
        ├── SHA256SUMS-ADDENDUM-BATCH06
        ├── ACCEPTANCE.json
        └── STATUS.json
```

保留 Batch05 原始实验数据、历史工具版本以及有缺陷的早期设计和探针记录。第 21 部分列出本目录的补齐交付结构；归档路径须与实际仓库规范对齐。

---

# 十、Batch06 发布门禁

| 编号 | 发布条件 | 当前状态 |
| --- | --- | --- |
| B06-G01 | 原始冻结文件完整性 | PENDING_INDEPENDENT |
| B06-G02 | 异步 CLI 正式修复 | PENDING |
| B06-G03 | 确定性回归 | PENDING |
| B06-G04 | spawnSync 变异击杀 | PENDING |
| B06-G05 | 源码守卫 | PENDING |
| B06-G06 | 并发覆盖保持 | PENDING |
| B06-G07 | 安全不变量保持 | PENDING |
| B06-G08 | p19 fail-closed 保持 | PENDING |
| B06-G09 | 浏览器诊断独立复核 | PENDING |
| B06-G10 | 两个新增瞬态故障登记及诊断验证 | PENDING |
| B06-G11 | 全套件稳定性验证 | BLOCKED |
| B06-G12 | P5-R09 独立复核 | PENDING |
| B06-G13 | 证据版本一致性 | PENDING |
| B06-G14 | 最终签收 | BLOCKED |

---

# 十一、当前正式研发状态

```json
{
  "batch05": {
    "authorWorkStatus": "REPORTED_COMPLETE",
    "independentVerification": false,
    "finalAcceptance": "BLOCKED"
  },
  "batch06": {
    "status": "APPROVED_FOR_IMPLEMENTATION",
    "asyncCliRemediationApproved": true,
    "asyncCliRemediationImplemented": false,
    "deterministicRegressionRequired": true,
    "mutationTestingRequired": true,
    "sourceGuardRequired": true,
    "independentReviewRequired": true
  },
  "at09": {
    "mechanismStatus": "REPORTED_REPRODUCIBLE",
    "historicalRootCauseConfirmed": false,
    "candidateReportedExecutions": 80,
    "candidateReportedFailures": 0,
    "formalRemediationVerified": false
  },
  "browserDiagnostics": {
    "reportedCoverage": "4/4",
    "reportedMutationKills": "17/17",
    "realFailureCaptured": false,
    "commonCauseStatus": "INSUFFICIENT_DATA"
  },
  "newTransientFailures": {
    "BF05-01": "MIGRATION_IMPORT_TIMEOUT",
    "BF05-02": "PASSKEY_PROBE_STATUS_TIMEOUT",
    "rootCauseConfirmed": false
  },
  "constraints": {
    "preserveConcurrency": true,
    "automaticRetryAllowed": false,
    "timeoutRelaxationAllowed": false,
    "readinessCheckBypassAllowed": false,
    "securityExpectationChangesAllowed": false,
    "failClosedRequired": true
  },
  "fullSuiteStabilityAccepted": false,
  "P5_R09": "PENDING_INDEPENDENT_REVIEW",
  "B05_12": "BLOCKED",
  "releaseStatus": "BLOCKED"
}
```

第 23 部分扩展此状态结构，为交付清单与证据登记使用；两者语义保持一致。

---

# 十二、最终执行决定

进入 Batch06，按以下依赖顺序工作：

```text
冻结 Batch05 原始证据
        ↓
P5-R09 独立复核安排
        ↓
候选源码审查与实验边界确认
        ↓
独立本地测试夹具和判定标准
        ↓
隔离 lab 通用进程可靠性修复评估
        ↓
确定性回归 / 变异测试 / 源码守卫
        ↓
并发稳定性与安全不变量验证
        ↓
两个新增瞬态故障诊断
        ↓
全套件回归 / 独立签收 / 门禁
```

不修改 K04、正式运行栈及 A/C 族安全要求，不通过重试或放宽超时掩盖故障。

**当前审查限制：**未读取 `P5-BATCH05-REPORT.zh.md`、候选源码、71 项新增校验记录或原始实验数据；本文件不构成独立验收。Batch06 实施获准；P5-R09 待独立复核；最终发布 BLOCKED。

---

# 十三、Batch06 官方上游技术组件及对应实现用途

以下 B06-U01—U24 为本阶段专项资源编号，与总体工程 U01—U40 并行登记，不替换原有资源编号。表内为前文和附件提供的候选官方链接，未在本轮进行逐项实时核验。

## L01 — Node.js 异步运行与进程生命周期

| 编号 | 官方技术组件 | 官方源码及技术文档 | 对应实现用途 |
| --- | --- | --- | --- |
| B06-U01 | Node.js | [源码](https://github.com/nodejs/node) · [发行版本](https://nodejs.org/en/download) | 统一实验运行时 |
| B06-U02 | Child Process | [官方 API](https://nodejs.org/api/child_process.html) | 异步子进程及退出状态管理 |
| B06-U03 | libuv | [源码](https://github.com/libuv/libuv) · [文档](https://docs.libuv.org/) | 事件循环及异步 I/O 机制研究 |
| B06-U04 | Performance Hooks | [官方 API](https://nodejs.org/api/perf_hooks.html) | 事件循环延迟及运行耗时监测 |
| B06-U05 | Node.js Diagnostics Channel | [官方 API](https://nodejs.org/api/diagnostics_channel.html) | 运行时诊断事件归档 |
| B06-U06 | Node.js Test Runner | [官方测试文档](https://nodejs.org/api/test.html) | 确定性测试及自动化回归 |

该层主要解决 AT09 实验运行时阻塞、异步任务生命周期、异常传播及资源清理问题。

## L02 — HTTP 连接与网络稳定性

| 编号 | 官方技术组件 | 官方源码及技术文档 | 对应实现用途 |
| --- | --- | --- | --- |
| B06-U07 | Node.js HTTP | [官方 API](https://nodejs.org/api/http.html) | HTTP 请求生命周期观测 |
| B06-U08 | Node.js Net | [官方 API](https://nodejs.org/api/net.html) | TCP 连接状态及关闭事件诊断 |
| B06-U09 | Undici | [源码](https://github.com/nodejs/undici) · [发行版本](https://github.com/nodejs/undici/releases) | HTTP 客户端行为研究 |
| B06-U10 | RFC 9110 | [HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110) | HTTP 协议语义核验 |
| B06-U11 | RFC 9112 | [HTTP/1.1 标准](https://www.rfc-editor.org/rfc/rfc9112) | 请求头及连接生命周期研究 |

Undici 仅作为候选研究资源登记，不要求替换现有 HTTP 客户端。

## L03 — 独立实验 KeyVault 与安全策略

| 编号 | 官方技术组件 | 官方源码及技术文档 | 对应实现用途 |
| --- | --- | --- | --- |
| B06-U12 | OpenBao | [源码](https://github.com/openbao/openbao) · [发行版本](https://github.com/openbao/openbao/releases) · [文档](https://openbao.org/docs/) | 独立实验金库及服务生命周期验证 |
| B06-U13 | Go | [源码](https://github.com/golang/go) · [net/http 文档](https://pkg.go.dev/net/http) | OpenBao 底层 HTTP 行为研究 |
| B06-U14 | Open Policy Agent | [源码](https://github.com/open-policy-agent/opa) · [文档](https://www.openpolicyagent.org/docs/) | 独立实验安全不变量验证 |
| B06-U15 | JOSE | [源码](https://github.com/panva/jose) · [发行版本](https://github.com/panva/jose/releases) | 实验会话完整性验证 |

OpenBao 相关实验必须限定于独立生成的实验凭证，不接入真实钱包密钥、真实资产或生产账户授权。

## L04 — 浏览器及设备认证诊断

| 编号 | 官方技术组件 | 官方源码及技术文档 | 对应实现用途 |
| --- | --- | --- | --- |
| B06-U16 | Playwright | [源码](https://github.com/microsoft/playwright) · [测试文档](https://playwright.dev/docs/intro) | 浏览器回归测试 |
| B06-U17 | Playwright Trace Viewer | [官方文档](https://playwright.dev/docs/trace-viewer) | 脱敏浏览器失败证据分析 |
| B06-U18 | WebAuthn | [W3C 标准](https://www.w3.org/TR/webauthn-3/) | 设备认证标准符合性研究 |
| B06-U19 | SimpleWebAuthn | [源码](https://github.com/MasterKale/SimpleWebAuthn) · [文档](https://simplewebauthn.dev/) | 独立实验认证验证 |

## L05 — 测试、审计及供应链安全

| 编号 | 官方技术组件 | 官方源码及技术文档 | 对应实现用途 |
| --- | --- | --- | --- |
| B06-U20 | StrykerJS | [源码](https://github.com/stryker-mutator/stryker-js) · [文档](https://stryker-mutator.io/) | 变异测试及断言有效性验证 |
| B06-U21 | fast-check | [源码](https://github.com/dubzzz/fast-check) · [文档](https://fast-check.dev/) | 属性测试及异常输入验证 |
| B06-U22 | OWASP Logging Cheat Sheet | [官方安全规范](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) | 日志脱敏及审计规范 |
| B06-U23 | Syft | [源码](https://github.com/anchore/syft) | 软件物料清单 |
| B06-U24 | OSV-Scanner | [源码](https://github.com/google/osv-scanner) · [文档](https://google.github.io/osv-scanner/) | 依赖漏洞检查 |

以上24项为专项候选资源，其中部分属于运行时内置 API、技术标准或研究资料，不需要作为新的第三方依赖安装。

---

# 十四、B06-M01—M18 核心实现模块及用途

| 编号 | 核心实现模块 | 对应实现用途 | 对应上游 |
| --- | --- | --- | --- |
| B06-M01 | 异步运行管理 | 避免实验 CLI 阻塞整个事件循环 | U01—U03 |
| B06-M02 | 子进程生命周期 | 验证启动、完成、异常退出及清理 | U02 |
| B06-M03 | 事件循环监测 | 记录延迟及运行时响应能力 | U04 |
| B06-M04 | HTTP 生命周期诊断 | 记录请求阶段及连接状态 | U07—U11 |
| B06-M05 | OpenBao 实验服务管理 | 验证独立实验服务运行状态 | U12—U13 |
| B06-M06 | 实验安全策略 | 验证原有安全约束保持不变 | U14 |
| B06-M07 | 会话完整性 | 验证实验会话状态及隔离 | U15 |
| B06-M08 | 并发实验管理 | 保留原有并发测试覆盖 | U01、U06 |
| B06-M09 | 确定性回归 | 验证异步运行及异常传播 | U06 |
| B06-M10 | 变异测试 | 验证测试能够识别错误实现 | U20 |
| B06-M11 | 源码守卫 | 防止同步阻塞及无关修改重新引入 | U06 |
| B06-M12 | 浏览器统一诊断 | 统一浏览器失败证据格式 | U16—U17 |
| B06-M13 | 设备认证诊断 | 独立实验认证状态观测 | U18—U19 |
| B06-M14 | 瞬态故障登记 | BF05-01、BF05-02 分类及追踪 | U05、U16 |
| B06-M15 | 日志脱敏 | 防止敏感信息进入诊断材料 | U22 |
| B06-M16 | 证据完整性 | 文件哈希、版本及来源追溯 | U01 |
| B06-M17 | 供应链检查 | SBOM、依赖及安全公告 | U23—U24 |
| B06-M18 | 独立验收管理 | 测试复核、门禁及最终签收 | U06、U16 |

表内 U 编号均指本阶段 B06-U01—U24。

---

# 十五、现有源码与新增模块映射

不重新建设 R5.48 + V2.5，不替换原有正式运行栈。

| 现有文件或模块 | 对应新增功能 | 修改原则 |
| --- | --- | --- |
| `openbao-nondev-lab.mjs` | B06-M01—M05 | 仅限独立实验运行时可靠性修复 |
| `failure-diagnostics.mjs` | B06-M12、M15 | 保留原始断言及脱敏要求 |
| `p17` | B06-M08、M09 | 保持并发覆盖 |
| `p18` | B06-M09 | 保留原有测试语义 |
| `p19` | B06-M06、M09 | 保留持续异常 fail-closed |
| `p20` | B06-M10、M15 | 诊断及变异回归 |
| 原4个浏览器测试 | B06-M12 | 保留现有统一 helper |
| BF05-01 对应测试 | B06-M14 | 增加脱敏阶段诊断 |
| BF05-02 对应测试 | B06-M14 | 增加页面状态诊断 |
| `STATUS.json` | B06-M18 | 根据实际证据更新 |
| `SHA256SUMS-ADDENDUM-BATCH05` | B06-M16 | 只读保留 |
| `server/` | 原有正式运行栈 | 冻结 |
| `web/` | 原有正式运行栈 | 冻结 |
| K04 | 原有专项模块 | 冻结 |
| A/C 族 | 原有安全测试 | 冻结测试预期 |

上述为拟定映射，实际文件路径及依赖关系需要读取原始工程后核验。

---

# 十六、B06-E01—E16 完整实施执行阶段

| 编号 | 实施阶段 | 实际执行用途 | 强制产出 |
| --- | --- | --- | --- |
| E01 | 原始证据冻结 | 防止历史数据被覆盖 | 冻结清单 |
| E02 | 哈希独立核验 | 验证历史材料完整性 | 哈希核验报告 |
| E03 | 上游版本登记 | 确认实际运行组件 | VERSION-LOCK |
| E04 | 候选源码审查 | 确认修改范围及风险 | SOURCE-REVIEW |
| E05 | 原始故障复核 | 核查作者报告机制链 | CAUSAL-REVIEW |
| E06 | 确定性测试准备 | 建立可重复验收条件 | 测试夹具 |
| E07 | 实验运行时修复 | 验证并修复作者报告的同步阻塞问题 | 源码差异 |
| E08 | 异常生命周期测试 | 验证失败传播及资源清理 | 测试报告 |
| E09 | 变异及源码守卫 | 防止错误实现回归 | 变异报告 |
| E10 | 安全不变量验证 | 确认认证、隔离及拒绝策略未弱化 | 安全报告 |
| E11 | 并发稳定性验证 | 评估实验运行可靠性 | 稳定性报告 |
| E12 | 浏览器诊断复核 | 验证诊断能力及脱敏 | 浏览器报告 |
| E13 | 新增故障诊断 | 追踪 BF05-01、BF05-02 | 故障登记报告 |
| E14 | 全套件回归 | 识别新增及历史失败 | 全量测试报告 |
| E15 | 独立安全复核 | 复核 IR01—IR10 | INDEPENDENT-REVIEW |
| E16 | 最终门禁审查 | 确认是否允许签收 | ACCEPTANCE |

所有阶段必须保留真实执行证据，不能通过修改状态文件代替实际实施。

---

# 十七、BC01—BC12 浏览器共因分析矩阵

以下为建议采用的观测维度。如果原工程已有 BC01—BC12 定义，应保留原定义，并建立对应关系，不直接覆盖。

| 编号 | 观测方向 | 实现用途 |
| --- | --- | --- |
| BC01 | 浏览器启动状态 | 区分启动失败与页面失败 |
| BC02 | 首次导航状态 | 识别导航阶段异常 |
| BC03 | 页面生命周期 | 区分加载与运行阶段 |
| BC04 | 本地实验服务状态 | 确认服务是否正常运行 |
| BC05 | 请求失败分类 | 区分连接及响应异常 |
| BC06 | JavaScript 异常 | 识别页面运行错误 |
| BC07 | 静态资源加载 | 识别资源缺失 |
| BC08 | 事件循环延迟 | 评估运行时阻塞影响 |
| BC09 | 主机内存 | 评估资源争用相关性 |
| BC10 | 浏览器进程数量 | 识别进程残留 |
| BC11 | 时钟及阶段耗时 | 核查时序测量一致性 |
| BC12 | 原始断言失败 | 保留真实失败语义 |

当前24次浏览器执行没有捕获真实首次导航失败，因此：

```json
{
  "browserExecutionsReported": 24,
  "firstNavigationFailuresReported": 0,
  "controlledFailureDiagnosticsAvailable": true,
  "naturalFailureEvidenceAvailable": false,
  "commonCauseConfirmed": false,
  "status": "INSUFFICIENT_DATA"
}
```

---

# 十八、B06-D01—D12 统一诊断证据规范

| 编号 | 诊断字段 | 对应实现用途 |
| --- | --- | --- |
| D01 | `runId` | 区分每次测试执行 |
| D02 | `testId` | 定位对应测试 |
| D03 | `sourceHash` | 关联实际运行源码 |
| D04 | `runtimeVersion` | 记录实际运行环境 |
| D05 | `phase` | 定位失败阶段 |
| D06 | `durationMs` | 记录阶段耗时 |
| D07 | `eventLoopDelayMs` | 记录运行时响应情况 |
| D08 | `serviceAlive` | 记录实验服务存活状态 |
| D09 | `errorCategory` | 统一异常分类 |
| D10 | `exitCode` | 记录实际退出状态 |
| D11 | `redactionStatus` | 记录脱敏检查结果 |
| D12 | `evidenceHash` | 验证诊断材料完整性 |

诊断材料不得包含真实钱包私钥、助记词、密码、完整会话 Token、金库解封密钥、真实认证凭证或未经脱敏的请求正文。

浏览器 Trace、截图、HTTP 日志等材料同样适用该限制。

---

# 十九、B06-Q01—Q12 原始证据质量门禁

Batch05 已发现监控工具版本与产出数据不完全一致，因此 Batch06 必须增加证据质量专项管理。

| 编号 | 质量检查 | 强制要求 |
| --- | --- | --- |
| Q01 | 源码版本一致性 | 实际运行源码具有哈希 |
| Q02 | 工具版本一致性 | 工具与产出数据能够对应 |
| Q03 | 原始数据保留 | 不覆盖历史实验记录 |
| Q04 | 执行命令记录 | 保存真实执行命令 |
| Q05 | 退出码记录 | 保存真实退出码 |
| Q06 | 环境记录 | OS、Node.js、OpenBao、浏览器版本 |
| Q07 | 样本单位一致性 | 区分轮级与执行级 |
| Q08 | 污染样本标记 | 保留数据并说明污染原因 |
| Q09 | 测量精度 | 记录计时器及采样分辨率 |
| Q10 | 统计可重复性 | 原始数据能够重新计算 |
| Q11 | 敏感信息隔离 | 脱敏检查通过 |
| Q12 | 独立复核 | 作者记录不能替代独立签核 |

对于事件循环停滞报告为 `0 ms` 的情况，应记录测量方法和分辨率，避免将低于测量阈值误写为绝对不存在延迟。

---

# 二十、全套件稳定性验收标准

## 20.1 当前历史基线

| 项目 | 作者报告结果 |
| --- | ---: |
| 全套件测试数量 | 269 |
| 264/269 的运行轮次 | 5 |
| 262/269 的运行轮次 | 1 |
| 已知历史失败 | 5 |
| 新出现瞬态失败 | 2 |
| Lab 全量测试 | 160/160 |
| p20 | 9/9 |
| p17—p19 | 27/27 |
| p19 持续异常 fail-closed | 7/7 |
| 浏览器诊断变异击杀 | 17/17 |
| 正式稳定性签收 | BLOCKED |

不同测试集合可能存在包含关系，不能直接相加形成新的累计通过数量。

## 20.2 最终验收要求

| 验收方向 | 强制要求 |
| --- | --- |
| AT09 修复 | 独立实验环境中完成确定性验证 |
| 并发覆盖 | 不低于原有覆盖 |
| 新增回归失败 | 不允许存在未解释的新增失败 |
| 历史5项失败 | 必须逐项保留；专项结论可列限制，但全套件签收须解决强制失败 |
| BF05-01 | 完成登记及诊断验证 |
| BF05-02 | 完成登记及诊断验证 |
| 浏览器共因 | 有真实证据才允许确认 |
| 安全不变量 | 全部适用项目通过 |
| 正式运行栈 | 无未授权修改 |
| 独立复核 | IR01—IR10 完成 |

即使 AT09 修复通过，也只能先签收对应的专项修复，不能自动将整个269项测试套件标记为稳定。

---

# 二十一、Batch06 最终完整交付结构

建议在原有 Batch06 目录基础上补齐资源登记、证据质量和历史工具版本管理。

```text
14-BATCH05-ADDENDUM/
└── 原始材料保持不变

15-BATCH06-ADDENDUM/
│
├── upstream/
│   ├── RESOURCE-LINKS.zh-CN.md
│   ├── SOURCE-MANIFEST.json
│   ├── VERSION-LOCK.json
│   ├── RESOURCE-MATRIX.json
│   ├── LICENSE-MANIFEST.json
│   ├── INTEGRATION-MAPPING.json
│   ├── SECURITY-ADVISORIES.json
│   └── SBOM.json
│
├── 00-BASELINE/
├── 01-SOURCE-REVIEW/
├── 02-ASYNC-CLI-REMEDIATION/
├── 03-DETERMINISTIC-REGRESSION/
├── 04-MUTATION-TESTS/
├── 05-SOURCE-GUARDS/
├── 06-CONCURRENCY-STABILITY/
├── 07-SECURITY-INVARIANTS/
├── 08-BROWSER-DIAGNOSTICS/
├── 09-BF05-01-MIGRATION-TIMEOUT/
├── 10-BF05-02-PASSKEY-TIMEOUT/
├── 11-FULL-REGRESSION/
├── 12-INDEPENDENT-REVIEW/
├── 13-RELEASE-GATES/
│
├── 14-EVIDENCE-QUALITY/
│   ├── TOOL-VERSION-MAPPING.json
│   ├── DATA-PROVENANCE.json
│   ├── SAMPLE-CLASSIFICATION.json
│   └── EVIDENCE-QUALITY-REPORT.json
│
├── historical-tools/
├── P5-BATCH06-REPORT.zh.md
├── BATCH06-CHANGED-FILES-SHA256.txt
├── SHA256SUMS-ADDENDUM-BATCH06
├── BUILD-REPORT.json
├── TEST-REPORT.json
├── SECURITY-REPORT.json
├── STABILITY-REPORT.json
├── INDEPENDENT-REVIEW.json
├── RELEASE-GATES.json
├── ACCEPTANCE.json
└── STATUS.json
```

`15-BATCH06-ADDENDUM` 为建议新增的归档目录名称，实际应以原工程归档规范为准。

---

# 二十二、最终完整研发范围统计

| 研发项目 | 数量 | 对应编号 |
| --- | ---: | --- |
| 原有因果假设 | 6 | H01—H06 |
| 原有修复要求 | 2 | B06-R01—R02 |
| 安全不变量 | 12 | INV01—INV12 |
| 确定性验收 | 20 | B06-AT01—AT20 |
| 稳定性专项 | 6 | ST01—ST06 |
| 浏览器共因分析 | 12 | BC01—BC12 |
| 新增瞬态故障 | 2 | BF05-01—02 |
| 独立复核 | 10 | IR01—IR10 |
| 正式发布门禁 | 14 | B06-G01—G14 |
| 专项官方上游资源 | 24 | B06-U01—U24 |
| 核心实现模块 | 18 | B06-M01—M18 |
| 实施执行阶段 | 16 | B06-E01—E16 |
| 诊断证据规范 | 12 | B06-D01—D12 |
| 证据质量检查 | 12 | B06-Q01—Q12 |

新增管理编号不代表已经新增对应数量的源码模块或通过对应数量的测试。

---

# 二十三、最终统一状态定义

```json
{
  "project": "SyncNode R5.48 + V2.5",
  "phase": "P5-DEVICE-TRUST-REGRESSION",
  "batch": "Batch06",
  "edition": "Async CLI Remediation & Independent Verification",

  "baselineStatus": "DESIGN_BASELINE_FROZEN",
  "implementationStatus": "PENDING_IMPLEMENTATION",

  "scope": {
    "upstreamResourcesPlanned": 24,
    "resourceRegistrationSlotsPlanned": 480,
    "implementationModulesPlanned": 18,
    "implementationStagesPlanned": 16,
    "deterministicAcceptancePlanned": 20,
    "stabilityScenariosPlanned": 6,
    "securityInvariantsRequired": 12,
    "browserCommonCauseChecks": 12,
    "diagnosticStandards": 12,
    "evidenceQualityChecks": 12,
    "independentReviewsRequired": 10,
    "releaseGatesRequired": 14
  },

  "batch05": {
    "authorStatus": "REPORTED_COMPLETE",
    "independentVerificationCompleted": false,
    "historicalEvidencePreservedReported": true,
    "finalAcceptance": "BLOCKED"
  },

  "at09": {
    "mechanismStatus": "REPORTED_REPRODUCIBLE",
    "historicalRootCauseConfirmed": false,
    "candidateReportedExecutions": 80,
    "candidateReportedFailures": 0,
    "formalRemediationApproved": true,
    "formalRemediationImplemented": false,
    "formalRemediationVerified": false
  },

  "browser": {
    "diagnosticsCoverageReported": "4/4",
    "mutationKillsReported": "17/17",
    "naturalFailureCaptured": false,
    "commonCauseStatus": "INSUFFICIENT_DATA"
  },

  "transientFailures": {
    "BF05-01": "DIAGNOSTICS_PENDING",
    "BF05-02": "DIAGNOSTICS_PENDING"
  },

  "security": {
    "isolatedLabOnly": true,
    "preserveConcurrency": true,
    "preserveFailClosed": true,
    "automaticRetryAllowed": false,
    "timeoutRelaxationAllowed": false,
    "readinessBypassAllowed": false,
    "authorizationBypassAllowed": false,
    "securityExpectationChangesAllowed": false,
    "realWalletCredentialAccess": false,
    "broadcastEnabled": false
  },

  "verification": {
    "upstreamLiveVerificationCompleted": false,
    "sourceReviewCompleted": false,
    "deterministicTestsExecuted": 0,
    "mutationTestsVerified": false,
    "sourceGuardsVerified": false,
    "securityInvariantsVerified": false,
    "fullRegressionVerified": false,
    "evidenceQualityVerified": false,
    "independentReviewCompleted": false
  },

  "productionChangesAuthorized": {
    "K04": false,
    "server": false,
    "web": false,
    "securityExpectations": false
  },

  "P5_R09": "PENDING_INDEPENDENT_REVIEW",
  "B05_12": "BLOCKED",
  "B06_G14": "BLOCKED",
  "fullSuiteStabilityAccepted": false,
  "finalRelease": "BLOCKED"
}
```

---

# 二十四、最终实现用途与交付目标

## 1. 本阶段最终实现用途

| 核心目标 | 完成后应具备的能力 |
| --- | --- |
| AT09 专项修复 | 验证独立实验 CLI 同步阻塞问题并评估可靠性修复 |
| 实验运行时可靠性 | 保持并发运行及异常正确传播 |
| 进程生命周期 | 验证子进程启动、退出及清理 |
| 网络稳定性 | 识别 HTTP 连接异常及阶段性失败 |
| 浏览器诊断 | 统一、脱敏、可复核的失败证据 |
| 瞬态故障研究 | 对新增两个故障进行独立追踪 |
| 安全机制保持 | 不弱化 DeviceApproval、KeyVault 隔离及 fail-closed |
| 自动化测试 | 确定性回归、变异检查及源码守卫 |
| 证据管理 | 原始数据、工具版本、源码及哈希对应 |
| 独立验收 | 作者实施与独立复核分离 |
| 正式发布管理 | 根据实际门禁决定是否允许签收 |

## 2. 建议最终交付文件

**专项实施候选包：**

`SyncNode-R5.48-V2.5-P5-Batch06-Async-CLI-Remediation-Candidate.zip`

**独立验收证据包：**

`SyncNode-R5.48-V2.5-P5-Batch06-Independent-Verification-Evidence.zip`

**通过全部适用专项门禁后的交付包：**

`SyncNode-R5.48-V2.5-P5-Batch06-Verified.zip`

## 3. 最终执行路线

```text
Batch03—Batch05 历史证据冻结
                ↓
24项专项上游资源登记及核验
                ↓
P5-R09 独立复核
                ↓
候选源码审查
                ↓
独立实验运行时可靠性修复
                ↓
20项确定性验收
                ↓
变异测试及源码守卫
                ↓
12项安全不变量验证
                ↓
6项稳定性专项验证
                ↓
浏览器及瞬态故障诊断
                ↓
12项证据质量检查
                ↓
269项全套件回归
                ↓
IR01—IR10 独立复核
                ↓
B06-G01—G14 发布门禁
                ↓
专项签收及完整性归档
```

---

**阶段冻结名称：**

**SyncNode R5.48 + V2.5 — P5 Batch06 Async CLI Remediation & Independent Verification — Full Implementation Baseline**

本节保留附件中的专项用途、资源与交付设计。新增编号和 ZIP 命名属于实施规范，未实际读取原工程、实时核验链接、执行源码修复或生成源码 ZIP。后续补齐的第 25—31 部分明确其判定与验收规则。

- 研发基线：`DESIGN_BASELINE_FROZEN`
- 实施状态：`APPROVED_FOR_IMPLEMENTATION`
- 独立复核：`PENDING_INDEPENDENT_REVIEW`
- 浏览器共因：`INSUFFICIENT_DATA`
- 全套件稳定性：`BLOCKED`
- 最终正式发布：`BLOCKED`

---

# 二十五、历史输入、冻结完整性与实施前置条件（补齐）

## 25.1 Batch05 作者报告的历史材料清单

| 材料或指标 | 作者报告 | 本阶段处理要求 |
| --- | --- | --- |
| `evidence/p5-device-trust-regression/batch05/P5-BATCH05-REPORT.zh.md` | 已生成 | 获取原件，记录实际相对路径、大小、摘要、归属批次 |
| Batch03 冻结的 server/web | 199 项，0 变化 | 与冻结清单独立比对；不以作者比较结果签收 |
| 原始 `SHA256SUMS` | 567 项，报告核对通过 | 独立核对实际文件与清单，同时核对缺失、多余及重复路径 |
| Batch04 `SHA256SUMS-ADDENDUM` | 62 项，报告核对通过 | 保留既有清单并独立核验 |
| `14-BATCH05-ADDENDUM` | 新材料目录 | 保留原目录、原始数据及历史版本 |
| `SHA256SUMS-ADDENDUM-BATCH05` | 71 项，报告核对通过 | 独立核对；不存在真实文件时记 BLOCKED |
| `BATCH05-CHANGED-FILES-SHA256.txt` | 已报告生成 | 核查 observer、helper、浏览器测试、p20 和夹具的实际修改范围 |
| `STATUS.json` | 已报告更新并先备份 | 保存备份、当前版及变更原因，不覆盖证据 |
| `openbao-nondev-lab.mjs` 的 observer | 报告为只读、默认关闭 | 核查默认行为、安全边界、变更范围及脱敏情况 |
| `tools/p5-b05-make-async-cli-candidate.mjs` | 候选定义 | 只读审阅；不直接执行未审查的候选生成程序 |
| `p5-b05-unseal-window.mjs` | 历史版与现版保护存在差异 | 建立分别对应的数据来源和摘要 |
| 已知历史 5 项失败 | 名单未在本对话逐一提供 | 从原始失败清单导入；不猜测测试名称或根因 |
| BF05-01、BF05-02 | 各报告一次 | 登记原始失败记录、环境与证据状态 |

567、62、71 与 199 可能属于不同或重叠的清单范围，不得相加为唯一文件数量，也不得把报告中的哈希核对结论直接改为独立 PASS。

## 25.2 启动前必备输入

| 输入 | 责任方 | 缺失处理 |
| --- | --- | --- |
| R5.48 + V2.5 原工程及版本识别信息 | 工程维护者 | 阻断源码审查和正式修复 |
| Batch03—Batch05 冻结原件、历史摘要清单 | 证据保管者 | 阻断 IR01 与 G01 |
| Batch05 候选定义、运行工具与原始数据 | 作者 | 阻断 IR02—IR05 |
| 现有测试入口、锁定依赖与实际环境版本 | 测试维护者 | 阻断相关测试及版本核验 |
| 既有安全不变量与冻结范围的基线 | 安全维护者 | 阻断修复合入 |
| 独立实验环境及资源隔离证明 | 环境维护者 | 阻断所有运行验证 |
| 独立复核人员与证据读取权限 | 验收负责人 | 阻断 P5-R09 和最终签收 |

进入执行阶段之前，记录代码版本、当前工作树状态、预存在修改、临时实验目录、运行时版本、测试清单及实际锁文件。不得把未提交或未知来源改动混入修复。

## 25.3 工作目录与归档关系

- `evidence/p5-device-trust-regression/batch06/` 是建议的实际工作证据位置。
- `15-BATCH06-ADDENDUM/` 是建议的最终归档目录名称；其中材料应与工作证据通过清单及哈希对应。
- 原有批次目录和哈希表保持只读；新结果写入 Batch06 追加目录。
- 若原仓库另有约定，应先记录真实路径映射。不得为满足本文件展示结构随意移动原有证据。
- 任何证据缺失、重复或版本不一致，必须记录原因与受影响门禁，不得填充虚构数据。

---

# 二十六、上游资源独立追溯与版本登记（补齐）

## 26.1 资源适用性分类

| 类别 | 对应专项资源 | 强制记录 |
| --- | --- | --- |
| 现有运行时和内置 API | B06-U01、U02、U04—U08 | 现有运行时确切版本、对应官方文档及测试证据；不重复安装内置 API |
| 底层研究资源 | B06-U03、U13 | 对应实际运行环境的版本关联；不因登记而更换 libuv、Go |
| 候选网络组件 | B06-U09 | 若当前工程未使用，标记 REFERENCE_ONLY；不替换 HTTP 栈 |
| 技术标准与安全规范 | B06-U10、U11、U18、U22 | 标准标识、发布状态、文档版本及引用位置 |
| 独立实验组件 | B06-U12、U14、U15、U19 | 仅登记现有组件或经批准的隔离实验用途；不扩展真实钱包授权能力 |
| 浏览器与测试工具 | B06-U16、U17、U20、U21 | 锁定实际测试版本、测试规范及执行证明；既有测试优先 |
| 供应链工具 | B06-U23、U24 | 记录实际工具版本、扫描范围、输出与局限 |

B06-U01—U24 是资源登记单位，不是 24 个必须安装的第三方依赖。与总体 U01—U40 重叠的资源通过交叉引用管理，不重复计数。所有新增依赖必须通过变更审批，不因本文件登记而自动安装。

## 26.2 S01—S20 资源登记规范的专项继承

沿用总体工程既有 S01—S20 规范；本阶段 24×20=480 项专项登记位（计划值，包含不适用项），不取代总体 800 项矩阵。

| 编号 | 登记内容 | 实施要求 |
| --- | --- | --- |
| S01 | 官方项目名称 | 对应实际资源与维护者 |
| S02 | 官方网站 | 记录候选入口和核验状态 |
| S03 | 官方源码仓库 | 记录真实仓库归属；标准和内置 API 说明适用性 |
| S04 | 官方开发文档 | 与实际版本关联 |
| S05 | 官方发行版本地址 | 记录已核验地址；不编造版本 |
| S06 | 固定版本号 | 对照现有环境及锁文件 |
| S07 | Git Tag | 适用时核验 |
| S08 | Git Commit | 对应实际源码 |
| S09 | 源码归档文件 | 适用且允许再分发时保存 |
| S10 | SHA-256 | 对实际文件计算 |
| S11 | LICENSE | 保存许可证及再分发要求 |
| S12 | 依赖锁定文件 | 继承既有项目锁文件 |
| S13 | 官方构建说明 | 保存适用官方说明与版本 |
| S14 | 官方测试说明 | 保存适用测试资源链接与版本 |
| S15 | 实际构建日志 | 保留真实执行状态及输出 |
| S16 | 实际测试报告 | 保留断言结果及实际退出码 |
| S17 | SBOM | 以实际扫描范围为准 |
| S18 | 安全公告与供应链检查 | 记录官方公告入口、检查时间、数据源和结果 |
| S19 | SyncNode 集成位置 | 区分实际路径、建议路径和仅参考 |
| S20 | 独立验收状态 | 由独立复核者依据原件判定 |

每项必须具有状态、证据路径或不适用理由。未确认数据为 null；PENDING 不可替换为 NOT_APPLICABLE 以规避验收。对于官方仓库资源，以项目官方发行、许可证、构建/测试说明和安全政策为核验入口；本文件不虚构逐版本链接、Commit、许可证内容或扫描结果。

## 26.3 资源登记模板（不是实际生成的版本锁）

```json
{
  "resourceId": "B06-U01",
  "name": "Node.js",
  "officialRepositoryCandidate": "https://github.com/nodejs/node",
  "officialDocumentationCandidate": "https://nodejs.org/api/",
  "releaseUrlCandidate": "https://nodejs.org/en/download",
  "licenseUrlVerified": null,
  "securityAdvisoryUrlVerified": null,
  "officialTestUrlVerified": null,
  "selectedVersion": null,
  "gitTag": null,
  "gitCommit": null,
  "sourceArchive": null,
  "sha256": null,
  "dependencyLock": null,
  "actualIntegrationPath": null,
  "applicability": "PENDING",
  "liveVerificationCompleted": false,
  "buildStatus": "PENDING",
  "testStatus": "PENDING",
  "independentAcceptance": "PENDING"
}
```

---

# 二十七、可审核验收判定与执行责任（补齐）

## 27.1 责任角色

| 角色 | 职责 | 分离要求 |
| --- | --- | --- |
| 作者／实施人员 | 维护实验可靠性候选、回归测试和变更记录 | 不独立签收自身工作 |
| 证据保管人员 | 只读保存冻结版、追加材料、版本与摘要映射 | 不覆盖历史原件 |
| 实验环境维护者 | 确认隔离、版本、资源预算和进程清理 | 不连接真实资产或生产账户 |
| 安全验证人员 | 检查原有安全不变量、敏感信息保护与拒绝语义 | 不批准弱化安全控制 |
| 独立复核人员 | 复核 IR01—IR10、样本与证据、代码差异 | 与作者职责分离 |
| 最终验收负责人 | 根据门禁、限制和签核记录决定是否接受 | 未满足强制门禁不得发布 |

所有责任指派均待真实项目负责人确定；不得在文档中虚构签收人或签字时间。

## 27.2 验收分组与最小证据

| 验收分组 | 对应编号 | 最小证据与判定 |
| --- | --- | --- |
| 源码审查 | B06-AT01、20 | 冻结版本、实际差异、审查记录；任何未批准改动不通过 |
| 正常生命周期 | B06-AT02、03、04、09、10 | 独立实验输出、完成状态、进程清理、已登记采样精度；不得以预设结果替代 |
| 错误传播及拒绝 | B06-AT05—08、13、18 | 预期异常与实际异常分类对照、退出状态、原有拒绝断言；错误不可静默转为成功 |
| 并发隔离 | B06-AT11、12 | 原有并发测试语义和隔离断言、实际运行记录 |
| 变更约束 | B06-AT14—16 | 与冻结配置和原有断言比较；超时、重试、就绪策略保持不变 |
| 脱敏 | B06-AT17 | 合成敏感标记测试、脱敏结果、人工复核记录 |
| 测试有效性 | B06-AT19 | 隔离的无害变异版本、失败断言及恢复后结果；编译失败等无关错误不能充当有效击杀 |

每个测试先记录预期合约及判定规则，再执行；禁止根据既有结果反向修改标准。涉及认证、金库或会话的测试使用实验专用的虚构身份和合成数据，不导入真实密钥。

## 27.3 B06-G01—G14 门禁与证据映射

| 门禁 | 主要依据 | 签收标准 |
| --- | --- | --- |
| B06-G01 | IR01、Q01—Q03 | 冻结材料实际完整且无未经批准变化 |
| B06-G02 | R01、AT01—03、IR05 | 候选变更已审查，仅合入授权的隔离 lab 范围 |
| B06-G03 | AT01—AT20 | 适用确定性验收均有真实证据，负向断言正确 |
| B06-G04 | AT19、IR08 | 变异被有效断言识别，并留存无害夹具证据 |
| B06-G05 | AT20、Q01 | 守卫已验证，批准范围以外无修改 |
| B06-G06 | INV01、AT11—12、ST01—ST04 | 原并发及隔离覆盖不降低 |
| B06-G07 | INV01—INV12、IR06 | 所有强制安全不变量经独立核验 |
| B06-G08 | AT18、IR06 | p19 原安全断言保留且新运行通过 |
| B06-G09 | BC01—BC12、IR07—08 | helper 行为、原始断言、脱敏独立验证；未知共因保持未知 |
| B06-G10 | BF05-01、BF05-02 | 完成缺陷登记、诊断安全验证；未解根因明确记录 |
| B06-G11 | ST06、IR09、第20节 | 强制全套件失败逐项解决、无未解释新失败、完整回归满足已批准稳定性判定 |
| B06-G12 | IR01—IR10 | 独立复核完成，不以作者声明替代 |
| B06-G13 | D01—D12、Q01—Q12 | 版本、样本、范围和原始证据可追溯 |
| B06-G14 | G01—G13、发布检查 | 所有强制门禁 PASS、审批和归档完整，无未处置安全阻断 |

专项修复可以形成独立的有限范围技术结论，但只要 G11、G12 或其他强制门禁未满足，整批最终签收与正式发布仍然 BLOCKED。

---

# 二十八、证据数据契约、状态更新及脱敏规范（补齐）

## 28.1 状态字典

| 状态 | 含义 |
| --- | --- |
| REPORTED | 来自作者资料，尚未独立核验 |
| PENDING | 尚未实施或尚未取得所需证据 |
| PENDING_INDEPENDENT | 作者侧资料存在，独立核验未完成 |
| NOT_APPLICABLE | 具有明确、可审核的适用性说明 |
| NOT_REPRODUCED | 指定实验未复现自然故障，非根因排除 |
| INSUFFICIENT_DATA | 数据不足以作出因果或稳定性结论 |
| PASS | 实际断言符合预先批准的判定规则且证据齐备 |
| FAIL | 实际断言不满足 |
| BLOCKED | 存在必需输入、证据、验收或安全控制缺口 |
| VERIFIED | 指定范围、版本与证据已独立核验；不等于全项目发布 |

`APPROVED_FOR_IMPLEMENTATION` 是实施授权，与实际完成状态 `PENDING_IMPLEMENTATION` 可以同时存在。审查材料不得将计划、作者报告、现场观察、独立测试与发布签收混合为同一层结论。

## 28.2 单项验收记录模板

```json
{
  "checkId": "B06-AT04",
  "status": "PENDING",
  "expectedOutcome": "PASS",
  "actualOutcome": null,
  "runId": null,
  "sourceHash": null,
  "toolHash": null,
  "environmentRef": null,
  "commandRef": null,
  "exitCode": null,
  "evidenceRefs": [],
  "independentReviewStatus": "PENDING",
  "blocker": "ACTUAL_SOURCE_AND_TEST_EVIDENCE_NOT_PROVIDED"
}
```

报告必须将实际拒绝行为（如 FAIL_CLOSED）与其验收结论（PASS 或 FAIL）分别保存；空值和空列表不代表成功。

## 28.3 样本与工具版本关联模板

```json
{
  "runId": null,
  "batch": "Batch06",
  "sampleUnit": null,
  "groupId": null,
  "sourceHash": null,
  "toolVersion": null,
  "toolHash": null,
  "environmentRef": null,
  "measurementResolutionMs": null,
  "contaminationStatus": "PENDING",
  "inclusionDecision": "PENDING",
  "inclusionReason": null,
  "rawEvidenceRef": null,
  "derivationRef": null
}
```

样本原始记录与派生统计分层；派生结果可再计算，历史污染样本只标注不删除。不同版本工具的产出必须分别归属。不能找到原版工具时，记录缺失及其对结论的影响，不重建伪造历史文件。

## 28.4 脱敏与证据保管

- 日志采用允许字段清单；只保留必要的状态、时间、错误分类及非敏感标识。
- 对认证标记、密码、钱包凭证、金库敏感输出、完整请求体、会话 Token 和浏览器跟踪内容实施隔离与脱敏，不收集真实钱包密钥。
- 受控脱敏测试使用虚构标记；原始断言文本如含敏感内容也必须安全处理。
- 仅授权人员能访问受限证据；公开或交付报告不得包含秘密。
- 摘要用于完整性，不作为内容真实性、来源真实性或签署身份的唯一证明。
- 哈希清单明确覆盖范围；清单自身采用独立外部校验文件或受控签收记录，不出现自引用摘要。

---

# 二十九、异常停止、回滚与变更控制（补齐）

| 触发条件 | 必须采取的处置 | 门禁影响 |
| --- | --- | --- |
| 冻结文件摘要不一致或来源不明 | 停止合入，保留原件和差异，通知证据保管及独立复核人员 | G01、G13 BLOCKED |
| 任何安全不变量不成立或断言被弱化 | 停止该候选，隔离实验，使用已批准基线恢复并重新审查 | G07、G14 BLOCKED |
| 出现真实钱包、生产凭证或未授权外部连接 | 立即停止实验，隔离并按组织安全流程处置，不将敏感内容写入报告 | 全部相关门禁 BLOCKED |
| 非预期进程残留或资源异常 | 停止本轮，安全清理并记录失败及环境状态 | G03、G06 BLOCKED |
| 新增测试失败或旧失败集合发生变化 | 保留所有原始结果，登记缺陷，不改期望掩盖问题 | G11 BLOCKED |
| 工具版本与产出无法关联 | 标记不可复核证据，重新安排合规独立验证，保留历史材料 | G13 BLOCKED |
| 脱敏不合格 | 限制材料访问、停止分发并修订采集范围 | G09、G13 BLOCKED |
| 环境或依赖被意外改变 | 冻结本轮并重新预检，不混入其他样本组 | 相应门禁 BLOCKED |

回滚仅作用于独立实验工作副本；历史归档、其他用户修改和冻结原件不覆盖。回滚后重新确认范围、版本、摘要和安全断言，保留回滚原因、责任人、时间及影响的验收编号。

不得将自动重试、放宽超时、关闭就绪检查、跳过认证或降低安全断言作为回滚或应急方案。

---

# 三十、最终交付清单与归档验证（补齐）

## 30.1 必须出现的交付记录

| 文件或目录 | 用途 | 当前生成状态 |
| --- | --- | --- |
| P5-BATCH06-REPORT.zh.md | 实际实施、阶段差异、限制及结果 | PENDING |
| SOURCE-MANIFEST.json / RESOURCE-LINKS.zh-CN.md | 24 项专项来源及用途 | PENDING（本文件仅有候选资源表） |
| VERSION-LOCK.json / LICENSE-MANIFEST.json | 实际版本、许可证及适用性 | PENDING |
| RESOURCE-MATRIX.json | 480 项专项登记矩阵及 S01—S20 | PENDING |
| INTEGRATION-MAPPING.json | 真实源码映射、冻结范围及参考资源 | PENDING |
| SECURITY-ADVISORIES.json / SBOM.json | 实际安全公告检查、供应链清单 | PENDING |
| SOURCE-REVIEW.json / CAUSAL-REVIEW.json | 实际代码与因果证据审查 | PENDING |
| BATCH06-CHANGED-FILES-SHA256.txt | 实际改动文件验证 | PENDING |
| TEST-REPORT.json / BUILD-REPORT.json | 实际执行证据及适用构建说明 | PENDING |
| MUTATION-REPORT.json / SOURCE-GUARD-REPORT.json | 测试有效性与变更范围 | PENDING |
| SECURITY-REPORT.json / SECURITY-INVARIANTS.json | 原有安全不变量及隔离证明 | PENDING |
| STABILITY-REPORT.json / KNOWN-FAILURES.json | 完整运行、失败集合和限制 | PENDING |
| BF05-01 / BF05-02 原始登记 | 瞬态故障追溯 | PENDING |
| TOOL-VERSION-MAPPING.json / DATA-PROVENANCE.json | 历史工具版本与数据来源 | PENDING |
| SAMPLE-CLASSIFICATION.json / EVIDENCE-QUALITY-REPORT.json | 样本污染、分组、测量与证据质量 | PENDING |
| INDEPENDENT-REVIEW.json | IR01—IR10 的独立意见 | PENDING |
| RELEASE-GATES.json / ACCEPTANCE.json / STATUS.json | 真实门禁、验收和最终状态 | PENDING |
| SHA256SUMS-ADDENDUM-BATCH06 | 实际新增归档内容摘要 | PENDING |
| 候选 ZIP、证据 ZIP、正式验证 ZIP 与单独 SHA-256 | 按第24节逐级交付 | PENDING / 未生成 |

这些是实际工程后续必须生成或说明适用性的交付物，并非本次文档附件中已经存在的文件。允许根据实际仓库规范建立等效文件映射，但不得省略证据。

## 30.2 打包和验收原则

- 归档仅收录经授权、允许再分发且属于独立实验范围的材料，排除秘密、真实钱包凭证和无关运行缓存。
- 记录源码版本、归档命令、时间、实际文件清单、校验范围及校验结果。
- 候选包和证据包不得使用 Verified 或 Final Release 标签；专项通过也不自动意味着 R5.48 全工程正式发布。
- 正式交付前真实执行归档完整性检查，并独立核验 ZIP 摘要、解压文件清单与冻结范围。无实际 ZIP 时不填写摘要、文件数量或 CRC PASS。
- 本文件可以作为实施基线存放于 docs/；只有实际工程取得并通过相应门禁后，才允许对最终包签收。

---

# 三十一、执行入口、最终签收与本文件说明

## 31.1 立即执行的下一阶段入口

1. 获取实际工程、Batch03—Batch05 原始报告及校验表。
2. 先完成证据冻结和独立完整性复核安排（B06-E01—E04、IR01—IR02 前置）。
3. 在实际工程确认后，核查候选范围、既有测试和安全不变量；批准后才能开始隔离 lab 的可靠性修复验证。
4. 依照 B06-AT、ST、BC、D、Q、IR 及 G 编号逐项产生真实证据。
5. 分开记录专项修复结论、未复现自然故障、历史失败处置和全套件签收。
6. 任何强制门禁尚未 PASS 时，保持 BLOCKED，不跳级打包为正式版。

## 31.2 最终签收记录（待填）

| 签收内容 | 当前状态 | 签收依据 |
| --- | --- | --- |
| Batch05 作者侧调查 | REPORTED_COMPLETE | 用户提供的报告摘要 |
| AT09 专项可靠性修复 | PENDING_IMPLEMENTATION | 待实际源码与证据 |
| 浏览器共因 | INSUFFICIENT_DATA | 作者报告无自然输入 |
| 两个瞬态故障诊断 | DIAGNOSTICS_PENDING | 待真实故障登记与受控诊断验证 |
| P5-R09 | PENDING_INDEPENDENT_REVIEW | 待 IR01—IR10 |
| B05-12 | BLOCKED | 独立签收未完成 |
| B06-G14 | BLOCKED | 强制门禁尚未核验 |
| 全套件稳定性 | BLOCKED | 已报告历史失败及新增瞬态失败 |
| 正式发布 | BLOCKED | 不具备正式发布证据 |

## 31.3 文档来源、增补和实际限制

整合依据：

- 本次对话中的 Batch05 作者侧报告、第一至第十二部分技术决策及用户粘贴的完整文本。
- 当前附件《粘贴的文本 (1)(2).txt》包含第十三至第二十四部分的专项资源、模块、实施、诊断和交付内容。
- 新增第 25—31 部分为本次文档编制所作的实施与管理补充：冻结清单、资源追溯、责任分离、验收映射、状态契约、回滚和打包签收。480 项专项登记位来自 24×20 的计算，不代表已创建实际矩阵或通过检查。
- 统一了 B06 专项编号、作者报告标签、术语及工作目录/归档目录关系；将可能被误读为已确认根因或实际签收的表述明确为待验证状态。
- 官方资源链接来自此前提供的候选链接，本次未实时逐项核验，没有声明最新版本、Commit、动态安全公告、许可证或构建结果。
- 本次实际完成的是完整基线文档的整合与补齐。未独立读取原工程、原始 Batch05 报告、历史哈希清单或测试证据；未修改源码、运行实验、获取上游源码、生成工程 ZIP 或完成任何独立验收。

---

**最终冻结名称：SyncNode R5.48 + V2.5 — P5 Batch06 Async CLI Remediation & Independent Verification — Full Implementation Baseline**

**文档状态：DESIGN_BASELINE_FROZEN**

**实施授权：APPROVED_FOR_IMPLEMENTATION**

**实际实施：PENDING_IMPLEMENTATION**

**P5-R09：PENDING_INDEPENDENT_REVIEW**

**全套件稳定性与最终发布：BLOCKED**
