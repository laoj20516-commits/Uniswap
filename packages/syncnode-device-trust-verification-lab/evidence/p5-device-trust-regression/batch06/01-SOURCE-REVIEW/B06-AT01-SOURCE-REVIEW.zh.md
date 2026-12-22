# B06-AT01 源码评审(作者自审;**不是**独立评审,独立评审见 P5-R09 / IR05)

范围:`src/p09/async-cli.mjs`(新增)、`src/p09/openbao-nondev-lab.mjs`(修改)。`readiness-wait.mjs` 与 PRE-B06 副本逐字节一致(`fc /b` 无差异)。
差异文件:`B06-AT01-lab-diff-PRE-vs-CURRENT.diff`(现版 vs `00-BASELINE/PRE-B06-openbao-nondev-lab.mjs`)。

## 1. 改动内容(只有这些)

| 位置 | 改动 |
| --- | --- |
| lab 顶部 | `import {runCliAsync} from './async-cli.mjs'` |
| lab(cleanup 之前) | `activeCli` 集合 + `runCli(name,args)` 包装:发出观察事件 `cli-start/cli-end`(仅名称、耗时、退出码、信号、启动错误码;**不含参数/stdout/stderr**) |
| `cleanup` | 先 `killBaoTree` 仍在运行的 CLI 子进程,再按原样处理 server |
| ND02 之前 | `init = await runCli('operator-init', 同样参数)` 取代 `spawnSync` |
| ND03 之前 | `unseal = await runCli('operator-unseal', ['operator','unseal',unsealKey])` 取代 `spawnSync` |

未改动:三处 `waitUntilReady({timeoutMs: readyTimeoutMs…})`、`readyTimeoutMs = 60_000`、三处 `fetch(`、`httpJson`、`ND02` fail-closed 分支、`ND03` 判定(`unseal.status === 0`)、`ND_EXCEPTION` catch、`summarize`、安全标志。`killBaoTree` 中的 `taskkill` 仍是 `spawnSync`(清理,非 CLI 路径)。

## 2. 与原 `spawnSync` 调用的语义差异(逐项)

| 项 | 原 `spawnSync` | `runCliAsync` | 评估 |
| --- | --- | --- | --- |
| 事件循环 | 阻塞整个进程 | 不阻塞 | **这就是修复点** |
| 返回形状 | `{status,stdout,stderr,error?}` | 同(另含 `signal`) | lab 只读 `status/stdout/stderr` |
| 启动失败 | `status:null`,`error` | `status:null`,`error`,**永不 reject、永不挂起** | 行为一致;由 ND02 fail-closed 接住 |
| 被信号杀死 | `status:null` | `status:null`,`signal` | 一致,不会被当作 0 |
| stdin | 默认 pipe(空) | `ignore` | `operator init/unseal -format=json`/带参数不读 stdin;p21 真实 bao 集成测试通过 |
| `windowsHide` | 未设置 | `true` | 仅避免控制台窗口 |
| `maxBuffer` | 默认 1 MiB(超出会杀子进程) | 无上限 | bao 输出很小;未放宽任何安全/超时断言 |
| 超时 | 无 | 无 | **不新增、不放宽**(INV03/INV04) |
| 重试 | 无 | 无 | 不新增(源码守卫:`runCliAsync(` 调用点唯一) |

## 3. 生命周期关注点(用户要求核对)

- **提前返回**:ND02 fail-closed 分支仍 `await cleanup()` 后返回,结构未变(守卫 + 变异 M09)。
- **异常传播**:helper 永不 reject;CLI 失败以 `status≠0/null` 体现,ND02/ND03 判失败;`httpJson` 不吞 `fetch` 异常,ECONNRESET 仍经 `ND_EXCEPTION` 暴露(守卫 AT13、变异 M13)。
- **残留子进程**:`runCli` 在 CLI 结束后才返回,cleanup 与 CLI 不会并行于同一次执行,`activeCli` 的 kill 属**防御性**(对未来取消/中断路径);该行的存在由源码守卫锁定(M07 仅被守卫而非行为测试杀死,**如实记录**)。helper 层的"杀掉挂起 CLI 后集合清空、pid 不残留"由单测覆盖(AT09/AT10)。
- **清理竞态**:CLI 的 `error` 与 `close` 事件都可能触发;`settled` 守卫保证只 resolve 一次。`error` 先于 `close` 到达(如 kill 失败)时会先返回 `status:null`,此时子进程可能仍存活——**已知边缘情况**,本实验未观察到;留给 IR05。
- **敏感信息**:unseal key 仅作为子进程参数存在于内存;观察事件不含参数/输出(守卫 + 变异 M14/M15)。

## 4. 与 Batch05 候选方案(`tools/p5-b05-make-async-cli-candidate.mjs`)的差异

候选在**临时副本**内用 `spawnAsyncCli`(无追踪、无观察事件、无 `signal`)替换两处调用。正式实现 = 同一思路 + ① 独立模块便于单测与变异 ② `activeCli` 追踪与 cleanup 杀子进程 ③ 脱敏观察事件 ④ `windowsHide`。**不是仅凭候选 80 次执行的结果合入**:本批另有 p21 单测/集成/源码守卫、22 个变异体、分档压测。

## 5. 结论(作者自审)

未发现行为性问题;未发现新增重试、超时变化、跳过就绪检查或断言降低。以上为自审,**独立评审 IR05 仍为 NOT_PERFORMED**。
