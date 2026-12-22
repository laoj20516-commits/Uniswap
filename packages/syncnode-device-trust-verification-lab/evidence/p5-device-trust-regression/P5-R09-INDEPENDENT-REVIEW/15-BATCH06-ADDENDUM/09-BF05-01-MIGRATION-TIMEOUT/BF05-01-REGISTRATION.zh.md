# BF05-01 — `Migration import timed out`(正式登记;REPORTED)

| 字段 | 值 |
| --- | --- |
| 测试 | `R5.35 HTTP: password unlock → DeviceApproval → authorize; reject missing unlock / DeviceApproval / Passkey-only`(`packages/syncnode-v2.4/test-v25/password-unlock-http-r535.test.mjs`) |
| 现象 | 失败点在 `migration.commit(...)`(`owner-migration.mjs` 的 `runWorker` 抛 `Migration import timed out`,由 `workerTimeoutMs=15000` 的 `setTimeout` 触发) |
| 出现次数 | 1(Batch05 全量回归期间) |
| 根因 | **UNKNOWN** |
| 与 AT09 是否同因 | **未确认**(不假设;ECONNRESET 机制 H07 与此无直接证据关联) |
| 状态 | `DIAGNOSTICS_IMPLEMENTED_NOT_REPRODUCED`(原为 `DIAGNOSTICS_PENDING`) |
| 约束 | **不得**通过延长超时、重试、改断言"修复";产品代码 `owner-migration.mjs`、`workerTimeoutMs` **未改动** |

## 已接入的失败时诊断(仅在失败/超时时输出 1 行 `FAILURE-DIAG`;通过时静默)

- 阶段耗时:`setup / status / prepare-activation / migration-issue / migration-commit-import-worker / post-commit-checks / password-unlock / unified-options-and-authorize / broadcast-and-lock`;失败时给出未结束的当前阶段及已运行时长。
- 请求状态:`watchServer(server,'owner-https')`(请求方法+路径[脱敏]、TLS/客户端错误、连接计数)。
- **worker 子进程生命周期**(新增 `watchChildProcesses()`):`owner-migration-worker.mjs` 的 spawn / exit(code、signal、runMs)/ error;失败时仍在运行的子进程及其 `runningMs`。只记录可执行文件与脚本**基名**,不记录参数、环境、stdin/stdout。
- 事件循环滞后:50 ms 采样的 `lagMaxMs` 与 >200 ms 事件(带时间戳)、墙钟-单调钟漂移。
- 主机:空闲/总内存、CPU 数、node/chrome 进程数、node 版本。
- 脱敏:长 token 样串 `[REDACTED]`,路径 id 段脱敏;不含密码、钱包凭证、请求/响应体。

## 待检验的候选解释(**仅为诊断目标,不是结论**)

`runWorker` 的 15 s 计时器与 worker 读取都在主进程事件循环上。若主进程事件循环被阻塞(同步 scrypt/密钥操作、同批并发测试),则"worker 已完成但计时器先触发"与"worker 真的挂住/过慢"在现有日志中无法区分。新增的 `children[].runMs`、`childrenStillRunning`、`lagEvents` 正是为区分这两类而设;**需要下一次真实失败样本才能判断**。

## 验证(受控,非复现)

`B06-bf05-01-02-controlled-failure-check.json`:通过运行 0 条诊断行(静默);受控失败恰 1 条、保留原断言文本、末阶段/服务器事件/worker spawn+exit 均可见、无 token 样串。受控失败≠原故障复现。
另:`p20` 中 3 条确定性单测锁定 `watchChildProcesses`(仅基名、无参数/路径泄漏、仍在运行的子进程可见、`child_process.spawn` 在 `t.after` 恢复、通过时静默)。
