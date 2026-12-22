# B06-R02 安全不变量 INV01–INV12 — 作者侧证据映射(REPORTED;独立核对见 IR06,尚未执行)

"证据"= 可重跑的测试/变异/源码守卫;"范围"说明它到底证明了什么,避免过度宣称。

| ID | 不变量 | 证据 | 范围/局限 |
| --- | --- | --- | --- |
| INV01 | p17 并发覆盖不被削弱 | `p21` AT12 守卫:`p17-…test.mjs` 仍含 `Promise.all([runOpenBaoNonDevLabCases(), runOpenBaoNonDevLabCases()])`;p17 本身 27/27 中通过 | 守卫是文本级;并发行为由 p21 集成测试(2 个并发真实 lab)与 ST01–ST05 实测 |
| INV02 | 不新增自动重试 | p21 AT14 守卫:`runCliAsync(` 调用点=1、`runCli(`=2、`fetch(`=3、无 `while (`/`attempt(s)`/`retries`;变异 M12(失败后重试 CLI)被杀 | 以源码结构为证,不证明"所有路径无重试" |
| INV03 | 不放宽 HTTP/请求超时 | helper 与 lab 无新增 `setTimeout(`;变异 M16(helper 加超时)被杀 | lab 原有无请求超时,保持 |
| INV04 | 不放宽就绪/整体超时 | 守卫:`readyTimeoutMs = 60_000`、`timeoutMs: readyTimeoutMs,` ×3;变异 M10/M11 被杀 | — |
| INV05 | 不跳过 OpenBao 就绪检查 | 守卫:`waitUntilReady({` ×3(监听、raft active、KV v2);`readiness-wait.mjs` 与 PRE 逐字节一致;p18 15/15、p19 7/7 通过 | — |
| INV06 | DeviceApproval 不被削弱 | 本批**未触碰** DeviceApproval 相关文件;`batch06/BATCH06-CHANGED-FILES-SHA256.txt` 列出全部改动文件,可核对 | 否定性证据(未改动),不是重新验收 DeviceApproval |
| INV07 | KeyVault 隔离不被削弱 | 同上:未改动 KeyVault/owner-vault 代码(仅在测试中增加观察调用) | 同上 |
| INV08 | fail-closed 例外保持 | p21 AT18 守卫(ND02 提前返回、ND03 判定、cleanup);变异 M08/M09 被杀;p19 持续异常 fail-closed 7/7 | — |
| INV09 | CLI 非零退出码正确传播 | p21 AT05/AT06(退出码 1/3/7/42 原样返回)、AT07/AT08(启动失败/异常终止≠0);变异 M03/M04/M05 被杀 | helper 层确定性测试;真实 bao 非零退出路径由 ND02/ND03 判定覆盖 |
| INV10 | ECONNRESET 仍作为失败暴露 | p21 AT13 守卫(`httpJson` 仅包 `JSON.parse`;`ND_EXCEPTION` 记录 cause/afterCase);变异 M13 被杀 | 不证明"不会再发生 ECONNRESET",只证明发生时不被吞 |
| INV11 | 诊断/审计日志无敏感信息 | p21 AT17(观察事件无 `hvs.`、`Unseal Key:`、`unseal_keys_*`/`root_token` 键名、长 base64 token;纯 hex 的 git sha 已排除);变异 M14(泄露参数)/M15(泄露 stdout)被杀 | 启发式扫描 |
| INV12 | 不改正式运行栈、不降低原安全断言 | 本批只改实验室 `src/p09` 与 `test/p21`、`tools/p5-b06-*`、`test-v25` 的**诊断接入**;`IR04` 的 server/web 哈希对比见 `BATCH06-CHANGED-FILES-SHA256.txt` / `IR04-server-web-unchanged-since-batch03.txt`;诊断接入不改断言/超时(受控失败检查 `10`/`09`) | 不触碰 K04、A/C 族要求 |

安全标志(每次实验室执行都断言):`productionAcceptance=false`、`formalPassAdded=false`、`DEVICE_TRUST_VERIFIED=false`、`UPSTREAM_VERIFIED=false`;变异 M17/M18/M21/M22(翻转任一标志)均被杀。
