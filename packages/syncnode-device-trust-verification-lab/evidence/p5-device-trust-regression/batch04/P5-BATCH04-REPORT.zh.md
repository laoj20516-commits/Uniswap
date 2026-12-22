# P5 Batch04 —— Batch03 冻结收尾 + AT09 确定性测试 + 事件触发式诊断(REPORTED)

> 全部为 **REPORTED**:由同一代理编写并自行运行,**未经独立复核**。本文中任何“机械核对”都不等于 IR 独立复核。

## 1. 范围(只做用户 2026-12-17 决议中的三件事)

1. Batch03 冻结为 `COMPLETE_WITH_OPEN_ITEMS`;B03-03 采用事件触发式诊断,不做持续压测。
2. 补 AT09 确定性测试(工作目录隔离、启动超时、异步就绪、探测异常、多实例互不干扰)。
3. 进入 P5-R09;只做机械性自检,不冒充独立复核。

未改:`server/`、`web/`、K04/depositReady、运行栈、A/C 族业务失败、其余 13 个 keep-alive 测试文件。

## 2. 变更清单(哈希见 `BATCH04-CHANGED-FILES-SHA256.txt`)

| 文件 | 性质 |
| --- | --- |
| `lab/src/p09/readiness-wait.mjs` | 新增:`waitUntilReady`(可注入时钟/sleep)、`isKvV2UpgradeComplete`、`isRaftActiveHealthStatus`、`createRunWorkDir` |
| `lab/src/p09/openbao-nondev-lab.mjs` | 重构:三处手写 while 循环与目录创建改用上述 helper;**语义不变**(60 s 截止、200 ms 间隔) |
| `lab/test/p18-at09-readiness-deterministic.test.mjs` | 新增 15 个确定性测试(无 bao 进程、无真实时间、无网络) |
| `lab/tools/p5-at09-deterministic-mutation-check.mjs` | 新增:对临时副本做 9 个变异 |
| `lab/package.json` | `test` 脚本追加 p18(无 BOM) |
| `v2.4/test-v25/explicit-migration-browser.test.mjs` | 仅增加**失败时才输出**的观察诊断(见 §4);期望/重试/异常处理未变 |

细微行为差异(如实记录):重构前 KV 探测中 `fetch` 抛错会直接进入 `ND_EXCEPTION`;现在与另两处一致,视为“未就绪”并继续轮询直至 60 s 截止。

## 3. AT09 确定性测试结果

- p18 单独:15/15 通过。
- 变异:**9/9 被检出**,对照组(未变异副本)通过(`AT09-deterministic-mutation-result.json`)。
- **首次运行 M9 存活**(“lab 丢弃一个就绪等待,写成 `true || await waitUntilReady(...)`”):原守卫测试只数调用次数。已收紧为逐一断言 `const up|active|kvReady = await waitUntilReady({`,重跑 9/9。此首跑 JSON 已被覆盖,此处仅为文字记录,**不能替代原始证据**。
- M1(截止不生效)最初会让测试无限循环;已让假时钟 `sleep` 超过 1000 次即抛错,使其以测试失败被检出而非靠超时。
- lab 全量(默认并行)连跑 3 次:144/144 ×3(= Batch03 的 129 + 15)。
- **局限**:p18 验证的是等待/判定**逻辑**与目录隔离;不证明真实 OpenBao 在所有主机负载下都能在 60 s 内就绪。真实并发由 p17 AT09 并发用例(真实 bao)继续覆盖。

## 4. B03-03 事件触发式诊断(MON01–MON10 覆盖,诚实版)

诊断仅在首次 `page.goto` 失败时输出;已用强制失败副本(临时文件,已删除)验证输出格式(`MON-forced-failure-output.log`),正常运行通过且无额外输出。

| 编号 | 状态 | 说明 |
| --- | --- | --- |
| MON01 浏览器导航事件 | 已覆盖 | requestfailed / framenavigated / response 时间线 |
| MON02 HTTP 请求生命周期 | 已覆盖 | 服务端 secureConnection / tlsClientError / request / finish / close |
| MON03 服务进程状态 | **部分** | 服务器与测试同进程;无独立进程退出事件,只有 `processCounts`(node/chrome 进程数) |
| MON04 主机内存 | 已覆盖 | freeMB / totalMB |
| MON05 CPU 负载 | **部分/受限** | Windows 上 `os.loadavg()` 恒为 `[0,0,0]`,无意义;仅以事件循环延迟 `lagMaxMs` 近似 |
| MON06 系统时钟 | 已覆盖 | wall vs monotonic 漂移采样,>1 s 记录 `clock-jump`;另有 `hostUptimeS` |
| MON07 浏览器生命周期 | 已覆盖 | browser disconnected / context close / page close / page crash |
| MON08 测试并发状态 | **部分** | 仅 `processCounts` 近似,不是“同时运行的测试数量” |
| MON09 原始异常 | 已覆盖 | 输出完整 `stack`(截断 2000 字符) |
| MON10 证据完整性 | **未在测试内实现** | 时间戳 `at` 有;日志 SHA-256 由外层 `p5-b03-suite-rounds.ps1` 与复核包 `SHA256SUMS` 承担 |

脱敏:不输出密码、私钥、Token、请求体;仅输出 URL 路径、状态码、数值指标、错误文本。

**仅 `explicit-migration-browser` 有此诊断。** 其他浏览器测试没有(见 §5.2)。

## 5. 验证结果

### 5.1 全量套件(`full-suite/SUMMARY-B04-full.tsv`)

| 轮次 | 结果 | failset |
| --- | --- | --- |
| 1 | 264/269 | `cff713ac`(与 Batch03 相同的 5 个 A/C 族) |
| 2 | 264/269 | `cff713ac` |
| 3 | **263/269 + 1 cancelled** | `a3a90c9b`(多出 `desktop RC2 …`) |

ECONNRESET=0、ERR_ABORTED=0(3 轮)。**3 轮中 2 轮与 Batch03 的 264/269 一致,1 轮出现新的偶发失败。** 该轮保留为真实记录,未重跑覆盖、未标无效(wall 与 node 时长一致)。

### 5.2 新发现:`tron-wallet-rc2-browser.test.mjs` 偶发超时

- 用例:`desktop RC2 switches to the wallet and restores the approved connection after reload`;`test timed out after 30000ms`,实际 42.7 s,并被计为 cancelled。
- **不是本批改动的文件**;本批只改了 `explicit-migration-browser`(该轮通过)。
- Batch03 的 5 轮 + Batch04 的前 2 轮均未出现 → 此前 ≥7 个完整轮次内 0 次,本次 1/3。**频率与成因均未知,不能断定与 B03-03 同源,也不能断定无关。**
- 该测试**没有故障诊断**,无法判断是导航、事件循环饥饿还是别的。
- 处理:登记为 `P5-STABILITY-01-RC2-TIMEOUT`,状态 `OBSERVED_ONCE_ROOT_CAUSE_UNKNOWN`;**不加重试、不放宽超时、不跳过**。下一步(待决):给该文件加与 §4 同样的仅失败时输出的观察诊断。

### 5.3 机械性核对(同一代理执行,**不是独立复核**)

- IR01:`SHA256SUMS` 567/567 一致,无缺失;磁盘文件数 567(不含 `SHA256SUMS`、`STATUS.json`)。
- IR04:`server/`+`web/` 199 个文件的哈希与 Batch03 冻结值对比,变更 0、缺失 0(`IR04-server-web-unchanged-since-batch03.txt`)。注意:这证明 **Batch04 期间**未变,不证明 Batch01–03 的声明(需 IR04 独立核对)。

## 6. 必须保留的局限

1. 变异测试首跑原始 JSON(Batch02/03 与本批 M9)已被覆盖,仅有事后文字记录。
2. 12 月 14 日基线副本缺少当时的独立哈希。
3. B03-03 根因未知;本批又新增一个同类未知偶发(§5.2)。
4. p18 不证明真实 OpenBao 在任意负载下的就绪时间。
5. 稳定性结论仅适用于已测试主机(16 核 / 约 16 GB,可用内存仅 1–2 GB)。
6. A 族 3 项、C 族 2 项失败仍在。
7. 复核包 `STATUS.json` 是构建时快照,**未改**;Batch04 内容见同级 `13-BATCH04-ADDENDUM/`,其哈希在独立文件 `SHA256SUMS-ADDENDUM`,原 `SHA256SUMS`(567)保持不变。

## 7. 状态(均为 REPORTED)

```json
{
  "P5_BATCH03": "COMPLETE_WITH_OPEN_ITEMS",
  "P5_BATCH04": "COMPLETE_WITH_OPEN_ITEMS",
  "P5_CURRENT_PHASE": "INDEPENDENT_REVIEW",
  "P5_STABILITY_01": "OPEN_MONITORING",
  "P5_STABILITY_02": "OPEN_PENDING_REVIEW",
  "P5_STABILITY_01_RC2_TIMEOUT": "OBSERVED_ONCE_ROOT_CAUSE_UNKNOWN",
  "B03_03_STATUS": "NOT_REPRODUCED_ROOT_CAUSE_UNKNOWN",
  "B03_03_MONITORING": "EVENT_TRIGGERED",
  "B03_03_CONTINUOUS_STRESS_TEST": false,
  "B03_03_ROOT_CAUSE_CONFIRMED": false,
  "B03_03_FIX_VERIFIED": false,
  "B03_03_TEST_EXPECTATION_CHANGED": false,
  "B03_03_AUTO_RETRY_ENABLED": false,
  "P5_AT09_DETERMINISTIC_TESTS": "REPORTED_PASS_15_OF_15 (mutation 9/9)",
  "P5_R09_INDEPENDENT_REVIEW": "NOT_PERFORMED",
  "K04_ENFORCEMENT": "UNCHANGED",
  "RUNNING_STACK_MODIFIED": false
}
```

---

## 增量 2(2026-12-17 傍晚):RC2 诊断、AT09 异常语义、新发现(REPORTED)

> 同样全部为 REPORTED,未经独立复核。本增量**修正**上文以下表述:§3 的 lab 数量(现为 159),§5.1 的全量套件(现有 a/b 两组),以及“AT09 已修复”的强度(见 §D)。

## A. 本增量改动(哈希见 `BATCH04-CHANGED-FILES-SHA256.txt`)

| 文件 | 性质 |
| --- | --- |
| `v2.4/test-v25/helpers/failure-diagnostics.mjs` | 新增:仅失败/超时时输出一行 `FAILURE-DIAG {...}` 的观察 helper |
| `v2.4/test-v25/tron-wallet-rc2-browser.test.mjs` | 仅挂接:`withFailureDiagnostics` 包装、`diag.phase(...)`、`watchPage/watchBrowser`、`httpMiddleware`;**断言、`timeout: 30_000`、无重试均未变** |
| `lab/src/p09/openbao-nondev-lab.mjs` | 新增可选参数 `readyTimeoutMs`(默认 60 000)、`workRoot`(默认原值);`ND_EXCEPTION` 细节增加 `cause`、`afterCase` |
| `lab/test/p19-at09-readiness-exception-semantics.test.mjs` | 新增 7 个 |
| `lab/test/p20-failure-diagnostics-simulated.test.mjs` + `fixtures/` | 新增 8 个(受控/模拟失败) |
| `lab/test/p17-...` | 仅失败消息附带失败用例细节,期望未变 |
| `lab/test/p18-...`、`tools/p5-at09-deterministic-mutation-check.mjs` | 适配新参数;变异增至 10 个 |
| `lab/tools/p5-rc2-diag-mutation-check.mjs`、`p5-at09-ab-prerefactor.mjs` | 新增工具 |

## B. P5-STABILITY-01-RC2-DIAGNOSTICS(RC01–RC12)

| 编号 | 结果 |
| --- | --- |
| RC01 范围 | 目标测试 + 一个 helper;其他测试文件未动 |
| RC02 阶段时间线 | 9 个阶段,记录起止、耗时、是否完成,以及失败时正在运行的阶段 |
| RC03 浏览器生命周期 | page/browser 的 close、crash、navigated、request-failed、pageerror(文本脱敏) |
| RC04 HTTP 生命周期 | 方法、路径、状态码、耗时、中止;另列失败时仍在途的页面请求 |
| RC05 主机资源 | 空闲/总内存、事件循环延迟、时钟漂移、进程数(node/chrome) |
| RC06 超时证据 | 通过 `t.signal` 中止监听捕获 node:test 超时;抛错路径保留原异常堆栈(脱敏) |
| RC07 / RC08 / RC09 | 断言不变 / 30 秒不变 / 无重试;p20 用同一个错误对象重抛来验证 |
| RC10 敏感数据 | 仅路径(无查询串);≥24 位含数字的路径段、≥32 位类 token 文本被替换;不抓 body/header/cookie/console。用金丝雀 token/地址/cookie 验证,输出中 0 命中 |
| RC11 正常输出 | 真实 RC2 测试正常运行 3/3 通过,无任何诊断输出 |
| RC12 归档 | `rc2-diagnostics/` 日志 + 复核包 Addendum 的 `SHA256SUMS-ADDENDUM` |

验证:p20 共 8 个通过;helper 变异 **10/10 被检出**(`RC2-DIAG-mutation-first-run.json`,首跑即全部检出,无存活)。受控失败日志(`rc2-diagnostics/RC2-CONTROLLED-*.log`)**是人为制造的,不是原始 RC2 故障的复现**。

验证中发现并修复的 helper 缺陷(如实记录):

1. 测试**通过后** `t.signal` 也会被中止,最初的实现会在通过的测试上打印诊断(违反 RC11)。已加 `bodyDone` 守卫,有进程内回归测试,去掉守卫即 2 个用例失败。
2. p20 的子进程用例最初会“假通过”:父运行器的 `NODE_TEST_CONTEXT` 被继承,子 `node --test` 退出码恒为 0 且无输出。已清除该环境变量。
3. 路径脱敏是后补的(最初只脱敏自由文本)。

## C. 诊断在真实回归中捕获了一次 RC2 故障(重要)

全量套件 b 组第 3 轮(`full-suite-b/B04b-full-03.log`,`FAILURE-DIAG` at 2026-12-17T09:11:09Z):

- `currentPhase = initial-goto`,运行 26 991 ms,最终 `net::ERR_ABORTED`(`nav: true`)。
- 服务端 `http: []`:**这次导航的请求从未到达服务器**。
- `inflightRequests: []`;事件循环 `lagMax = 42 ms`(测试进程本身没被饿死);空闲内存 1197 MB / 16078 MB;进程数 node 20 / chrome 34;时钟漂移 3 ms;无 browser-disconnected、无 page crash。
- 同一轮另有两个浏览器测试同样死在**首次** `page.goto`:`WebAuthn through the HTTPS gateway…`(`ERR_ABORTED`)、`Owner KeyVault: HTTPS browser…`(`Timeout 30000ms exceeded`)。这两个测试没有诊断。

观察到的事实:3 个互不相关的浏览器测试在同一轮、同一时间窗口内,首次导航均未完成。这与 B03-03(首次导航无响应后 ERR_ABORTED)**表现签名相同**。

**不能下的结论**:不能断言与 B03-03 同根因,不能断言根因是 Chrome 并发过多/内存/网络服务,也不能断言排除了测试自身问题。证据只支持“更像共因(浏览器侧或主机侧的瞬时停滞),而非单个测试的逻辑缺陷”这一**假设**。按用户决议,RC2 与 B03-03 仍**分别登记**,并在此注明“表现签名一致”。

规律性观察(不是结论):a、b 两组各 3 轮,**异常都出现在第 3 轮**(a 组 RC2 超时;b 组 3 个浏览器首导航失败 + 其他)。样本只有 2 组,可能是巧合,也可能与同一主机上连续运行的累积状态有关。结束后主机上遗留 chrome 进程为 0,所以不是进程泄漏。

## D. AT09 复查:发现并定位了 ECONNRESET,且 Batch03 的“AT09 已修复”需降级

- lab 全量 b 组第 3 次(159 个中)出现 1 个失败:`AT09 ... concurrent`,断言显示 `ND_EXCEPTION`。
- 单跑 AT09 并发用例 20 次:`PASS×17,FAIL×3`(`at09-recheck/`)。补上细节后,失败**全部相同**:`error: "fetch failed"`,`cause: "ECONNRESET"`,`afterCase: "ND03_Unseal"` —— 即 `unseal` 之后紧接着的 `GET /v1/sys/seal-status` 被对端重置。
- 机理假设(**未证实**):`operator init/unseal` 两个 CLI 调用期间,前面就绪等待阶段留在 undici 连接池里的 keep-alive 连接空闲数秒后被对端关闭,下一次请求复用了这条已失效的连接(与 R5.35 同一类问题)。
- **A/B**(同一脚本 `p5-at09-ab-prerefactor.mjs`,两个并发 lab 为一次,共 15 次):
  - 还原的重构前逻辑:**1/15 失败**,同样的 `ECONNRESET / afterCase=ND03_Unseal`。
  - 当前逻辑:**4/15 失败**,全部同样的签名。
  - 差异在这个样本量下**统计上不显著**(Fisher 精确检验 p≈0.3)。所以:这个缺陷**早于**重构(重构前也复现);重构是否使其更频繁,**无法判断**。从代码看重构并未触及这条请求路径。
- Batch03 的“BS06 10/10、AT09 修复后 12/12”与现在的 ~15–20% 失败率不一致,可能原因包括本机当前负载更高(此刻内存空闲 1–2 GB)或样本波动,**未确定**。
- 结论:`P5_AT09_FIX` 由 `REPORTED_FIXED` 降级为 `PARTIALLY_FIXED`(共享目录、就绪等待两个原因确已修复;**新增残留** `P5-STABILITY-02-AT09-ECONNRESET-AFTER-UNSEAL` 未修复)。**本批没有修复它**(用户未授权扩大范围)。

## E. P5-AT09-READINESS-EXCEPTION-SEMANTICS 验收

p19 共 7 个通过:瞬时异常后就绪、持续异常直到截止仍为未就绪(≥300 次轮询、不早退、不超时)、非 Error 抛出物按未就绪处理、就绪后不再探测、KV 探测抛错不算升级完成、使用假可执行文件时 `ND01` 失败被保留(`ok:false`、不进入 `ND_EXCEPTION`、不执行 `ND02`、运行目录被清理、耗时受截止约束)、默认预算保持 60 s。

语义差异结论:**持续异常仍然 fail-closed**(最终 `ND05` 为失败),变化仅是**瞬时异常不再立刻中止整个运行**。变异 10/10(含“默认预算被改成 12 s”)被检出。
局限:p19 的 lab 级用例只覆盖“监听从未就绪”这一条失败路径;其他步骤(init、unseal 之后)的异常处理仍需要真实 bao 才能验证。

## F. 回归结果(最终代码)

| 项目 | 结果 |
| --- | --- |
| lab 全量 | a 组 144 ×3 全过;b 组 159:2 次全过、1 次 1 失败(AT09 ECONNRESET,§D);最终代码再跑 1 次 159/159 |
| 全量套件 a 组 | 264 / 264 / 263+1 cancelled(RC2 超时) |
| 全量套件 b 组 | 264 / 264 / **261(8 失败)**,failset `b2aa77eb`;汇总脚本的 ERR_ABORTED 计数为 6(含诊断行本身),日志中 `page.goto: net::ERR_ABORTED` 报错行为 5 |
| ECONNRESET(R5.35 系) | 0(b 组 3 轮) |
| IR01 | 567/567 一致 |
| IR04 | 199 个 server/web 文件相对 Batch03 无变化(增量后重跑) |

b 组第 3 轮 8 个失败 = A/C 族 5 个 + RC2 + WebAuthn 网关 + Owner KeyVault HTTPS。**全量稳定性仍未达标。**

## G. 新增/更新的登记项

| 编号 | 状态 |
| --- | --- |
| P5-STABILITY-01-RC2-DIAGNOSTICS | REPORTED_IMPLEMENTED(helper 变异 10/10,p20 8/8) |
| P5-STABILITY-01-RC2-TIMEOUT | OBSERVED_TWICE_ROOT_CAUSE_UNKNOWN;第二次已由诊断捕获:首次导航请求未到达服务器 |
| P5-STABILITY-01-FIRST-NAVIGATION-STALL | **新登记(观察性)**:3 个浏览器测试同轮首次导航失败;与 B03-03 表现签名一致;根因未确认 |
| P5-AT09-READINESS-EXCEPTION-SEMANTICS | REPORTED_PASS(p19 7/7;局限见 §E) |
| P5-STABILITY-02-AT09-ECONNRESET-AFTER-UNSEAL | **新登记,OPEN**:A/B 旧 1/15、新 4/15,不显著;机理假设未证实;未修复 |
| P5_AT09_FIX | REPORTED_FIXED → PARTIALLY_FIXED |

## H. 仍需保留的证据局限(新增)

- 受控失败日志是人为制造的,不能当作 RC2 原始故障的复现。
- 还原的“重构前逻辑”是我依据 Batch03 源码**重建**的,不是历史文件副本;其保真度需独立复核(重建脚本在 `tools/p5-at09-ab-prerefactor.mjs`,其中有断言保证锚点存在)。
- 首个 RC2 b 组之前的 `full-suite-driver.log` 被第二组覆盖,第一组的副本在复核包 Addendum 的旧目录中。
- 后两个浏览器测试(WebAuthn 网关、Owner KeyVault)没有诊断,其首导航失败原因只能从 Playwright 报错文本推断。
