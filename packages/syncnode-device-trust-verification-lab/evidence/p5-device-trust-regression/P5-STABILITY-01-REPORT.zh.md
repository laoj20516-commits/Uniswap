# P5-STABILITY-01 — ECONNRESET 偶发故障专项

状态：**OPEN**（已定位根因；修复仅在沙箱验证，未应用到仓库；验收标准未达成）。
原始数据：`stability-01/SUMMARY.tsv` 与每轮完整日志（无自动重试，失败原样保留）。

## 验收执行结果（按建议标准）

| 项目 | 要求 | 实际 | 结果 |
| --- | --- | --- | --- |
| 单独运行（password-unlock 文件） | 10 轮 | 10 轮，ECONNRESET 0；每轮仅已知的 R5.36（族 C）失败 | 满足 |
| 并发运行（4 个族 B 文件同时） | 20 轮 | 20 轮，**6 轮出现 ECONNRESET（30%）**：第 4/5/8/9/18/19 轮，6/6 都在 `R5.35 HTTP` | **不满足** |
| 全量套件 | 5 轮 | 6 次执行：4 轮 264/269、0 ECONNRESET；**第 3 轮无效**（见下）；补跑 1 轮 264/269、0 ECONNRESET → 5 个有效轮 | 满足 |
| HTTP 生命周期 / 连接隔离 | 检查 | 见根因 | 已检查 |
| 异常证据 | 完整堆栈 | 日志原样保存；堆栈只有 `TLSWrap.onStreamRead`，测试自身无栈帧，因此另做插桩（沙箱） | 已保留 |
| 自动重试 | 不得掩盖失败 | 未使用重试 | 满足 |

**第 3 轮（全量）无效**：耗时 23,671,464 ms（约 6.6 小时），6 个用例 `cancelled`，多项 "test timed out"。系统时钟跳变，判定为主机休眠/挂起导致的环境事件，不计入结果；日志保留，另补跑 `full-03-rerun`。

## 根因（有证据）

沙箱插桩（只在沙箱测试副本的 `req.on('error')` 打点，不改仓库）复现 2/2，输出：

``
P5ERR POST /api/owner-vault/session/options reusedSocket=true msSinceLastResponseEnd=6169 ECONNRESET
P5ERR POST /api/owner-vault/session/options reusedSocket=true msSinceLastResponseEnd=6547 ECONNRESET
``

- 测试客户端 `https.request(...)` 未指定 agent → 使用全局 agent，Node 22.13.1 默认 `keepAlive: true`；
- Node HTTP(S) 服务器默认 `keepAliveTimeout = 5s`；
- `R5.35` 在两次请求之间有 >5s 空闲（V3 解锁 scrypt 在并发负载下变慢，实测 6.2–6.5s）→ 服务器已关闭空闲连接，客户端复用该 socket → `ECONNRESET`。
- 这是**测试客户端的 keep-alive 复用竞态**，不是产品 HTTP 服务缺陷，也不是门禁行为。
- 只在并发负载下出现的原因：单独运行时解锁足够快，空闲 <5s。

## 修复候选（沙箱已验证，**未应用到仓库**）

测试 helper 增加 `agent:false`（每请求独立连接）。这是根因修复，不是重试。
沙箱验证：同样 4 文件并发 **14 轮，ECONNRESET 0 次，R5.35 14/14 通过**（未修复前 6/20 轮失败）。
范围提示：`test-v25` 下共 14 个文件有相同的 `https.request(` 无 agent 写法；只有 R5.35 有 >5s 空闲窗口，其他文件目前未观察到该问题。是否统一处理需另行授权。

## 结论

`P5-STABILITY-01` 保持 OPEN：并发 20 轮标准未达成。待授权后：把 `agent:false` 应用到 `password-unlock-http-r535.test.mjs`，然后重新执行 10 / 20 / 5 轮验收。
