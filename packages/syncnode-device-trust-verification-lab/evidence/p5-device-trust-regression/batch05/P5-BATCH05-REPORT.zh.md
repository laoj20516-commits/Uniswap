# P5-REMEDIATION-BATCH05 报告 — Infrastructure Stability & Causal Verification

> 状态:**REPORTED(作者自述,未经独立复核)**。所有数字均来自本机一台 Windows 主机(16 逻辑核、16 GB 内存、实测空闲约 1–2 GB),单一二进制(OpenBao 2.7.x `bao.exe`)。
> 未修改:K04/depositReady、运行中的栈、`server/`、`web/`、A 族(3)与 C 族(2)业务失败、任何超时、任何测试预期;未加自动重试;未跳过测试。
> 受控失败不是对原始 RC2 / ERR_ABORTED 故障的复现。

## 0. 结论速览

| 线 | 结论 | 状态 |
| --- | --- | --- |
| A. AT09 `ECONNRESET`(unseal 后) | 找到并**确定性复现**了一条完整机制链(H07,见 §2);候选方案(临时副本)在 80 次 lab 执行中 0 失败、事件循环停滞 0 ms | **机制 REPORTED_VERIFIED_BY_AUTHOR;候选未采用;根因关闭待独立复核** |
| B. 四个浏览器测试统一失败诊断 | 4/4 已接入统一 helper;通过时静默;受控失败各输出 1 行并保留原始断言 | REPORTED_IMPLEMENTED |
| B. 浏览器共因 | 6 轮 × 4 个浏览器测试(24 次)**未出现一次首次导航失败**,没有真实故障可对比 | **INSUFFICIENT_DATA,共因假设仍未确认** |
| 全套件稳定性 | 6 轮中 5 轮 264/269(失败集合与已知 5 个相同),1 轮 262/269(多 2 个新失败,见 §4) | **仍未达到"稳定"结论** |
| P5-R09 独立复核 | 未执行 | NOT_PERFORMED |
| B05-12 最终稳定性签收 | | **BLOCKED** |

## 1. 验收指标(分开列,不合并)

| 指标 | 结果 |
| --- | --- |
| 基线 | 264/269 |
| Batch05 全套件 6 轮 | 5 轮在基线(失败集合 `cff713ac`),1 轮 262/269(集合 `43de22d6`);0 ECONNRESET、0 ERR_ABORTED、0 cancelled |
| AT09 当前版本(含 12 烧机进程) | 见 §2.3,多组数据,失败率 5%–10%(每次执行),随主机状态变化 |
| AT09 候选(临时副本) | 80 次执行 0 失败(无负载 50 + 12 烧机 30);事件循环停滞全程 0 ms |
| 诊断 helper 单测 | p20 9/9(+1 个 Batch05 新增) |
| 诊断 helper 变异 | **17/17**(原 10 + 新 7);对照 PASS |
| AT09 异常语义测试 | p19 7/7(未改动) |
| lab 全量 | 160/160(`npm test`) |
| 复核包自检 / Addendum 自检 | 原 567/567 未改;Batch04 Addendum 62/62 未改;Batch05 Addendum 见 §8 |
| 独立复核 | 未执行 |

## 2. A. AT09 ECONNRESET 因果验证

### 2.1 假设与判定(仅限本机观察)

| 假设 | 判定 | 依据 |
| --- | --- | --- |
| H01 连接复用(陈旧 keep-alive) | **不支持为唯一原因** | 处理组(`Connection: close`,复用请求 0)在 12 烧机下仍失败 1/10;失败请求均为新建连接 |
| H02 OpenBao 状态切换时关连接 | **不支持** | 候选组 80 次执行、unseal 后每 ~10 ms 一次的新连接探针(每次执行 5–125 个,中位数 19/38;lab 越快结束探针越少),事件循环不停滞时 unseal 窗口内**无一例**重置(唯一 1 个探针错误是拆除竞态,见 §2.2) |
| H03 服务短暂异常 | **不支持** | 所有失败时 `childAlive=true`,失败时的服务日志尾部为正常的 post-unseal 启动行,无崩溃迹象(未另做"失败后服务是否继续应答"的检验) |
| H04 客户端连接生命周期 | **部分成立**(见 H07) | 失败连接是"已建立、请求头未写出"超过 10 s |
| H05 主机资源争用 | **部分成立** | 争用拉长同步子进程阻塞(7–17 s);但内存空闲量不是区分变量(见 §5) |
| H06 就绪状态不一致 | **不支持** | 就绪等待已通过;失败发生在更早建立的连接上 |
| **H07(新)** | **本机机制已复现** | 见 §2.2 |

### 2.2 H07 机制链(每一环的证据)

> 真实 AT09 形态(`p17`)是同进程 `Promise.all([lab(), lab()])`;lab 用 `spawnSync` 同步调用 `bao operator init/unseal`。

1. 一个 lab 的 `spawnSync` 冻结**整个进程的事件循环**(含另一个 lab 的 fetch)。
   — 直接测量:25 轮中,**每一轮**的最长事件循环停滞都在 7.3–17.6 s(`AT09-stall-vs-failure-25.json`)。
2. OpenBao(Go `net/http`)对**已建立但没发请求头**的连接约 10 s 后主动关闭。
   — 确定性实验 E1/E2:连接后不发字节 / 只发半个头,服务端 `FIN` 于 **10003 / 10002 ms**(`AT09-readheader-timeout-mechanism.json`)。
3. 客户端若在连接建立后、请求写出前被冻结 ≥10 s,随后写请求得到 `ECONNRESET`,且无任何响应。
   — E4:冻结 5 s → 正常响应(501);E5:冻结 11 s → `ECONNRESET`(与 AT09 症状 `fetch failed / ECONNRESET` 一致)。
4. 自然发生的失败与此吻合:
   — 25 轮中,最长停滞 <10 s 的 16 轮 **0 失败**;≥10 s 的 9 轮中 3 轮失败(失败轮停滞 10668 / 10440 / 10449 ms);Fisher 双侧 p≈0.037(小样本,仅作辅助)。
   — 60 次(无负载 + 12 烧机)执行中,日志到达延迟(停滞代理)通过 5.6–9.8 s 的 21 次全部通过,失败 5 次全部 ≥10.06 s(10064–10609)。
   — 这也解释了为什么"停滞 ≥10 s 但未失败"的 6 轮存在:只有停滞期间**恰好有一个已建立未写出的连接**才会失败。
5. 候选方案去掉第 1 环:`init`/`unseal` 改为异步子进程 → 事件循环停滞 0 ms,80 次执行 0 失败。

**这仍然是"本机机制 + 相关性 + 候选对照",不是对历史每一次 AT09 失败的追溯证明。** 方法上的限制:

- 探针是额外客户端,可能扰动时序;停滞代理(日志到达延迟)是间接量,25 轮那组才有直接停滞测量。
- 候选 0/80 不能证明"不会再失败"(95% 上界约 3.7%/次执行);更强的是"停滞 0 ms"这一机制层观测。
- 无负载 15 轮那组的前几轮与我并行跑单测的 26 s 重叠,有污染,数据保留并如实标注。
- 一次候选组探针 `ECONNRESET`(run 17)经核对是**拆除竞态**(探针在 lab 自身清理杀服务前约 1 ms 发出),已在工具中加 100 ms 保护;该条原始数据保留,未改写。
- `AT09-readheader-timeout-mechanism.v1-flawed-freeze-design.json` 是第一版实验设计缺陷(`net.connect` 对 IP 地址延迟到 nextTick,冻结发生在连接建立之前,E5 误得 501)。**保留作为历史,不覆盖**;采用修正版。

### 2.3 数据索引(`at09-causal/`)

| 文件 | 内容 |
| --- | --- |
| `AT09-causal-15x15.json` | 复用 vs `Connection: close`,无负载,15 轮/组:均 15/15 通过(复用请求 279 vs 0) |
| `AT09-causal-10x10-load12.json` | 同上,12 烧机,10 轮/组:各失败 1/10(`ND_EXCEPTION / fetch failed / ECONNRESET / ND03_Unseal`),**两个失败均是新建连接**,处理组复用 0 |
| `AB-new-uninstrumented-rerun.json` | 无观测代码、无负载 15/15 通过(说明失败率随主机状态变化,15/15 不能证明稳定) |
| `AT09-unseal-window-noload-15.json` / `-load12-15.json` | unseal 窗口探针:15 轮(30 次执行)无负载失败 3、12 烧机失败 2 |
| `AT09-stall-vs-failure-25.json` | 事件循环停滞直接测量 vs 结果(25 轮) |
| `AT09-readheader-timeout-mechanism.json` | E1–E5 确定性实验 |
| `candidate-async-cli/` + `AT09-candidate-async-*.json` | 候选临时副本(由生成器生成,**不在仓库源码树内**)及 80 次执行结果 |

### 2.4 B05-03:失败状态与安全约束(AT09-R07)

- 失败的执行**仍以 `ND_EXCEPTION` 明确暴露**(未吞、未重试);3 个因果文件中 `securityInvariantsHold=false` 为 0(含失败执行:`productionAcceptance=false`、`DEVICE_TRUST_VERIFIED=false`、`formalPassAdded=false`、ND09 通过)。
- 持续异常仍不被视为就绪:`p19` 7/7(含 ≥300 次轮询、lab 级 fake-exe、清理工作目录)。
- 候选副本满足所有禁止项:**无自动重试、`ECONNRESET` 仍使 lab 失败、就绪检查未跳过、安全预期未改**(只替换 `operator init`/`unseal` 的调用方式,参数/环境/退出码处理/断言不变;清理里的 `taskkill` 保持同步)。

### 2.5 待用户决定:是否正式修复(**我没有采用**)

候选 1(推荐评估):把 lab 里 `operator init` / `operator unseal` 的 `spawnSync` 改为非阻塞异步调用(生成器 `tools/p5-b05-make-async-cli-candidate.mjs` 即为该改动的精确定义)。
配套(正式采用时才做):确定性回归测试(伪造 `bao`,`operator init` 睡 >1.5 s,断言 lab 运行期间同进程计时器不被冻结)+ 变异检查(还原为 `spawnSync` 必须被杀死)+ 源码守卫。
不推荐:把 `p17` 并发改串行(削弱"并发碰撞"覆盖);加重试/放宽(违反约束)。

## 3. B. 四个浏览器测试统一诊断(B05-04/05/07/08)

| 测试 | 接入 | 受控失败验证 |
| --- | --- | --- |
| `tron-wallet-rc2-browser` | 已有;新增 `watchServer` + `navStart` | 1 行诊断,保留断言 |
| `unified-authentication`(WebAuthn 网关) | **新增**(两个 HTTPS 服务 + 浏览器 + 页面) | 1 行,服务端事件 200(触顶,`serverEventsCapped=true`)、两服务连接/TLS 计数、首次导航起点与进程数 |
| `key-import-http`(Owner KeyVault) | **新增** | 1 行,服务端事件 83 |
| `explicit-migration-browser` | 迁入统一 helper;**保留**旧内联诊断(可比性;注释标注后续移除) | 1 行统一诊断 + 旧内联块 |

- helper 新增:`watchServer`(请求路径/方法、`tlsClientError`/`clientError`、连接计数、`server-closed`)、`navStart`(首次导航起点 BC01、此刻空闲内存 BC05、异步 `tasklist` 进程数 BC03/BC04)、`serverEventsCapped`。
- 脱敏(BC12/B05-08):仅路径,无查询串/头/体/Cookie/控制台;`clientError` 文本走 `redact`;受控失败诊断行中 ≥40 字符的 token 样串 **0 个**;变异 D11–D17 覆盖新增功能,**17/17 被杀**。
- 通过时静默:4 个测试一次通过运行,无 `FAILURE-DIAG`。
- 副作用:每个测试多一次异步 `tasklist`(通过路径也会执行),会带来很小的额外开销。
- 已知限制:服务端事件只保留**最早** 200 条(WebAuthn 的大量压测请求会触顶),`serverEventsCapped` 会提示。

## 4. 全套件 6 轮(B05-06/07/09)

| 轮 | 通过/总数 | 失败集合 | 说明 |
| --- | --- | --- | --- |
| 1,3,4,5,6 | 264/269 | `cff713ac`(已知 5 个) | |
| 2 | 262/269 | `43de22d6` | 多 2 个:`R5.35 HTTP: password unlock → DeviceApproval → authorize…`(`Migration import timed out`,产品代码 `owner-migration.mjs` 内超时)与 `passkey-probe`("should only serve the public host and origin…",页面 `#status` 5 s `expect` 超时) |

- 这两个新增失败**不在**已接入诊断的测试内,无 `FAILURE-DIAG`;根因**未知**,建议登记为新的瞬态失败(见 §7)。
- 本批 6 轮内 4 个已接入诊断的浏览器测试 **0 次失败**;与 Batch04 的多次首次导航失败相比,本批未再现,**不能据此说已修复**。

## 5. 资源监控(外部 CSV,3 s 间隔,302 个样本)

| 观测 | 结果 |
| --- | --- |
| 空闲内存最低 | 111 MB(出现在**第 1 轮**,该轮在基线);第 2 轮最低 305 MB |
| <300 MB 的样本 | 5/302 |
| Chrome 峰值 | 8–25(各轮);全部跑完后 Chrome 进程 0(无残留) |
| 时钟漂移最大 | 9 ms(无睡眠/时钟跳变) |
| 采样耗时 | `tasklist` 在高负载下最长 8 s(监控自身也受争用) |

- 结论(仅观察):**"34 个 Chrome 进程"或"内存不足"在本批数据里都不是区分失败轮的变量**;n=6,不能外推。
- 轮间残留检测较弱(采样与轮界对齐窗口小);另以结束后 `Get-Process chrome`=0 补充。

## 6. B05-06 浏览器共因分析(BC01–BC12)

工具 `tools/p5-b05-merge-diag.mjs` 可把多个日志中的 `FAILURE-DIAG` 与监控 CSV 合并(BC01–BC12 + BC09 同时性)。
**本批无真实失败输入,故 BC01–BC12 无法给出共因结论**;`B05-06-merged-diag-timeline.json` 记录了空输入的合并结果。

## 7. 待登记 / 状态建议

- `P5_AT09_ECONNRESET`:`MECHANISM_IDENTIFIED_REPORTED`(H07),关闭须独立复核;**正式修复待用户决定**。
- `P5_STABILITY_01_BROWSER_COMMON_CAUSE`:`INSUFFICIENT_DATA`(无真实失败)。
- 新增瞬态失败待登记:`Migration import timed out`、`passkey-probe` 页面 5 s 超时(各 1 次,根因未知)。
- `P5_RC2_TIMEOUT`、`P5_ERR_ABORTED_ROOT_CAUSE`:不变(UNKNOWN)。

## 8. 证据完整性与限制(必须保留)

- 冻结:Batch04 增量 2 证据(113 项)与 AT09 源码冻结(`frozen-at09-source/`)在改动**之前**生成;冻结副本**早于** lab 的 observer 改动。
- **自冻结后修改过的源码**:`src/p09/openbao-nondev-lab.mjs`(只读 observer 钩子,默认关闭,不影响行为)、`failure-diagnostics.mjs`、4 个浏览器测试文件、`p20` 测试与夹具;清单见 `BATCH05-CHANGED-FILES-SHA256.txt`。
- IR04 刷新:199 项 `server/web` 对 Batch03 冻结 0 变化、0 缺失(`IR04-server-web-unchanged-since-batch03.txt`)。
- 原 567 文件复核包与其 `SHA256SUMS` **未改**;Batch04 Addendum 未改;Batch05 材料仅进 `14-BATCH05-ADDENDUM/`(独立哈希表)。
- `p5-b05-unseal-window.mjs` 在产出候选组两份数据**之后**才加入"丢弃 lab 结束前 100 ms 内发出的探针"的保护;当前工具哈希因此与产出这些数据的版本不同(此前的版本只缺该保护,其余逻辑相同)。该工具也在 `AT09-stall-vs-failure-25` 之后增加了 per-run 汇总字段 `runsWithStallAtLeast10sAndNoFailure`;该组汇总里旧字段 `passingRunsWithStallAtLeast10s` 是按"执行"而非按"轮"统计的,**本报告中的轮级数字(3/9、0/16)由原始 JSON 重新按轮计算**,而非取自该旧字段。
- 继承的限制:早期变异首轮原始 JSON 已被覆盖;Dec-14 基线副本无同期哈希;"pre-refactor" 逻辑为重构;MON 覆盖部分;仅单机。
- 以上均未经独立阅读、哈希核对或测试。
