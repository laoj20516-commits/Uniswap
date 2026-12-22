# S07 Session Security — 验收报告（2026-12-11）

范围：V2.5 Owner 钱包会话（Bearer）、R5.35 Timed Unlock Session（`unlockToken`）、账户保险库路由、V2.4 管理令牌、R5.46 Shortcuts 令牌。
全部使用临时目录、合成 Owner（测试私钥 `11…`/`33…`）和随机实验密码；未接触生产数据目录（守卫记录见回归一节）。
未部署；广播关闭；设备审批与账户隔离要求未改；密钥文件 ACL 保护代码未改（按决定纳入 S09）。本报告为开发自测，未经独立复验。

## 发现并修复的缺陷

| # | 缺陷 | 影响 | 修复 |
| --- | --- | --- | --- |
| D1 | `DELETE /api/session` 只锁全局（legacy）保险库的解锁会话 | 非 legacy 账户（如 B）注销后，其账户保险库 `unlockToken` 仍存活至 15 分钟 TTL；重新登录后可用旧 token 撤销保险库 | 统一 `lockOwnerUnlocks`：同时锁全局与账户保险库（`account-key-vaults.peek`，不为未服务过的 Owner 建目录） |
| D2 | Owner 链上权限变更导致会话吊销时，不锁任何解锁会话 | 权限已变更的 Owner 解锁会话继续存活 | `authority_changed` 时锁定该 Owner 全部解锁会话 |
| D3 | 会话过期不影响解锁会话 | 会话第 29 分钟解锁，解锁可在无会话情况下再存活 15 分钟 | 过期清扫时，若该 Owner 已无其他存活会话则锁定其解锁会话 |
| D4 | `auth` 在 `await ownerFingerprint` 之后不再复查会话 | 注销落在链上读取期间，该在途请求仍被放行 | 读取后复查会话仍在、未吊销、未过期 |
| D5 | 密码解锁无失败限流；未认证 `POST /api/owner-vault/password/unlock` 每 IP 每分钟 120 次，每次跑 KDF | 在线猜测 V3 Keystore 密码；KDF 资源消耗 | `owner-unlock-throttle.mjs`：每个保险库同时只允许一次尝试；连续 5 次错误后每次等待 30 s 起翻倍，封顶 15 min；正确密码清零；拒绝发生在 KDF 之前；HTTP 429 `UNLOCK_THROTTLED`/`UNLOCK_BUSY` |
| D6 | 密码解锁成功但登录签名校验失败时，解锁会话残留 | 无人持有 token 的解锁会话存活 15 分钟 | 拒绝登录时立即锁定该 token |
| D7 | 无会话安全审计 | 登录失败、注销原因、解锁失败/限流不可追溯 | `session-security.jsonl`（`v25-main` 写入 `dataDir`，0600）：`session_opened`/`session_login_rejected`/`session_closed`(logout/expired/authority_changed/rc2_pair_ended/unlock_locked)/`unlock_succeeded`/`unlock_rejected`/`unlock_locked`/`vault_revoked`/`vault_revoke_rejected`；只含 Owner、会话 ID、原因与错误码 |
| D8 | 三处只读 `resolveSession` 副本不看 `revokedAt` | 只读状态接口可能显示已吊销会话的 Owner（无写权限） | 合并为一个 `liveSession`，含 `revokedAt` |
| D9 | V2.4 管理令牌、Shortcuts 令牌用 `===` 比较 | 理论上的计时侧信道 | SHA-256 后 `timingSafeEqual` |

## 验收矩阵

| ID | 结论 | 证据（新测试 = `test-v25/session-security-s07.test.mjs`） |
| --- | --- | --- |
| S07-01 | 通过 | 新测试 S07-01 ×3：过期/注销后各路由 401、过期写审计；解锁不超出 Owner 最后一个会话；登录被拒不残留解锁 |
| S07-02 | 通过 | 新测试 S07-09/02：所有令牌、解锁令牌、密码、私钥均未出现在 console 输出、审计文件、非令牌响应体中（`console` 全程捕获）；静态检查 `v25-main` 唯一结果日志已剔除 `walletSession`/`migrationSession` |
| S07-03 | 通过 | 新测试 S07-03；既有 `multi-owner-isolation`（S04）、`account-key-vaults` |
| S07-04 | 通过 | 新测试 S07-04（撤销需会话 + 解锁 + 明确确认）；既有 `password-unlock-http-r535`、`unified-workflow-r52`（授权需 unlockToken + DeviceApproval） |
| S07-05 | 通过 | 新测试 S07-05（登录挑战单次、过期挑战、锁定后的 unlockToken、注销后的 Bearer）；既有 r52 nonce/token 重放、`owner-signing-gateway` 重放 |
| S07-06 | 通过 | 新测试 S07-06 ×2（注销、权限变更） |
| S07-07 | 通过 | 新测试 S07-07 ×2（注销与在途认证竞态、同 Owner 并发登录）+ S07-10/07 并发猜密码（10 并发 → 5×400 + 5×429） |
| S07-08 | 见回归一节 | 新测试 S07-08（进程内重启：会话与解锁均不恢复）；既有真实子进程硬杀测试 `device-binding-restart.integration` |
| S07-09 | 通过 | 新测试 S07-09/02：事件种类齐全、Owner 归属正确、会话 ID 唯一、字段名无凭证 |
| S07-10 | 通过 | 新测试 S07-10：14 个敏感路由 × 5 种凭证（无/畸形/伪造/已注销/已过期）全部 401；限流 |

变异检查 15/15 被抓到（`mutation-s07.log`）：撤掉 D1–D7 任一修复、审计写入 token、不审计登录失败、限流的四个分支，均有测试失败。限流单元测试：`sync-node-tron/test-node/owner-unlock-throttle.test.mjs`（4 项）。

## 回归与 S07-08 启动超时

（10 轮结果见下方，由 `work/s06/run-rounds.ps1 -OutDir work/s07/rounds` 产生；CPU 采样 `rounds-cpu.csv`。）

**第一次 10 轮（19:36–20:17）：未通过。** 7/10 轮有失败，共 12 项；生产目录守卫记录 0。每轮 319 + 1081 项，耗时 205–262 s（S06 同脚本 205–218 s）。整机 CPU（10 s 采样 212 个）：中位 43%，p90 100%，23% 样本 ≥95%。

| 轮 | 失败 | 类别 |
| --- | --- | --- |
| 1, 3 | `local-wallet-tronlink-runtime`：TTL=40 ms 的签名器在 `unlock` 返回前已过期（`getSigner()` 为 null） | 墙钟时限测试，负载相关；代码未被 S07 改动 |
| 2 | `device-binding-restart.integration`：`v25-main` 90 s 未就绪 | 已知 ACL 启动开销（S09-11…15）；S07-08 因此不能标记全部通过 |
| 4, 5, 6 | `explicit-migration-browser`：`page.goto` ERR_ABORTED / 30 s 超时 | 浏览器首次导航，负载相关（S06 中 20 次出现 1 次） |
| 5, 10 | `key-import-http` 浏览器 `page.goto` 30 s 超时 | 同上 |
| 5 | `unified-authentication` `page.goto` ERR_ABORTED；`password-unlock-http-r535` `read ECONNRESET` | 同上 |
| 8 | `passkey-probe` `page.goto` 30 s 超时 | 同上 |

S07 新测试与变异涉及的 15 项在 10 轮中均未失败。失败均出现在浏览器导航、墙钟时限与子进程启动上，与本次负载上升一致；但负载比 S06 高的原因尚未证明，因此不把它们算作通过，复跑结果见下。

**第二次 10 轮（20:21:30–20:58:46，`work/s07/rounds2`，无 CPU 采样）：未通过。** 5/10 轮有失败（1–4、9 轮全绿），共 9 项 + 1 项 cancelled；生产目录守卫记录 0。每轮耗时 206–249 s。20:23 用户执行了 `npm run stack:restart`（重启本机中继与 V2.5，并停掉一个并行运行的旧 `v25-main`，node v22），与第 1 轮重叠；第 1 轮全绿，不影响结论。

| 轮 | 失败 | 类别 |
| --- | --- | --- |
| 5 | `explicit-migration-browser` `page.goto` ERR_ABORTED；`password-unlock-http-r535` `read ECONNRESET` | 浏览器导航；见下方 ECONNRESET 说明 |
| 6 | `key-import-http` `page.goto` 30 s 超时；`password-unlock-http-r535` `read ECONNRESET`；`tron-wallet-rc2-browser` 30 s 测试超时（cancelled） | 同上 |
| 7 | `key-import-http` `page.goto` 30 s 超时 | 浏览器导航 |
| 8 | `password-unlock-http-r535` `read ECONNRESET` | 见下方 |
| 10 | `key-import-http` `page.goto` 30 s 超时；`unified-authentication` `page.goto` ERR_ABORTED | 浏览器导航 |

- `device-binding-restart.integration`（真实子进程硬杀重启）与新测试 S07-08 在第二次 10 轮中**全部通过**，未出现 90 s 启动超时。
- `password-unlock-http-r535` 的 `read ECONNRESET`（两次合计 20 轮中 4 次）**早于 S07**：S06 的 `work/s06/guard-fixed.tap`（06:18，S07 改动之前）已在同一测试出现。未定位到具体请求；未证实的假设：Node 22 全局 Agent 默认 keep-alive，服务端 `keepAliveTimeout` 5 s，测试客户端与服务端同进程，同步 scrypt/KDF 阻塞事件循环后，客户端复用的空闲连接与服务端关闭计时器在同一轮触发。未修改该测试（不以重试或放宽掩盖）。
- S07 新测试与变异涉及的 15 项在第二次 10 轮中同样均未失败。

**S07-08 结论：不标记全部通过。** 进程内重启测试 20/20 通过；真实子进程重启测试在 21 次运行中（首轮检查 1 + 两次 10 轮）因 90 s 启动超时失败 2 次（首轮检查 1 次、第一次 10 轮第 2 轮 1 次），原因为 ACL 启动开销，按决定纳入 S09-11…15。

**回归总体结论：两次 10 轮均未达到连续 10 轮全绿，不作为通过。** 失败集中在浏览器首次导航（`page.goto`）、墙钟时限测试、子进程启动与上述 ECONNRESET；均不在 S07 改动的代码路径上，但未证明与负载无关，保留为待处理项。

### v25-main 启动耗时（S09-11 输入）

`device-binding-restart.integration` 以 90 s 等待 `v25-main` 打印就绪。实测（`spawn-idle.jsonl`、`spawn-load.jsonl`，计时钩子 `spawn-timer.mjs`）：

- 空闲：一次成功启动串行 14 次 `powershell.exe` ACL 调用（inspect/restrict），每次 0.4–0.7 s，合计约 7 s；就绪约 13–17 s。签名密钥目录与文件各被检查两次，`server.key` 三次。
- CPU 满载：同一调用中位 0.54 s、p90 4.9 s、最大 6.0 s；单个进程 8 次调用合计 27 s。按此推算 14 次约 80 s，加模块加载可超过 90 s。
- 首轮检查（`round-check/`）中该测试即因此失败一次（输出只有 SQLite 警告，进程仍在 ACL 阶段）。

结论：这是启动性能与测试时限问题，不是 ACL 规则缺陷；按决定不在 S07 修改，纳入 S09-11…15。

## 测试侧修改

- `multi-owner-isolation.test.mjs`：客户端直连 `127.0.0.1`（服务只监听 IPv4；按名称连接先试 `::1`，负载下错过 250 ms 回退窗口导致 `ETIMEDOUT`，首轮检查出现一次）。未改超时与断言。
- `work/s06/run-rounds.ps1`：新增 `-OutDir`，默认值不变（避免覆盖 S06 证据）。

## 未修改、需决策的发现

1. **Shortcuts 开放模式**：`SYNCNODE_SHORTCUTS_TOKEN` 为空时 `/api/shortcuts/*` 无认证，可无限写入任务存储（无密钥/签名能力）。属 R5.46/R5.47 冻结设计，未改；建议生产必须设置令牌或加任务上限。
2. **V2.4 WebAuthn 设备会话不过期**、`noExpiry` 配对码：设计为设备凭证直至解绑；建议 S09/独立审查确认。
3. **Bearer 存于 `sessionStorage`**：页面脚本可读；CSP 已限制脚本来源。
4. **`unlockToken` 未绑定具体会话 ID**（绑定 Owner + vault）：同 Owner 的另一会话可用；注销按 Owner 全部锁定。
5. **`/api/status` 未认证暴露全局保险库 `ownerUnlock.unlocked`/`expiresAt`**：信息泄露级别低。
6. **限流参数**（5 次 / 30 s 翻倍 / 15 min 封顶 / 进程内）为本次选定，可调整；攻击者可借此让 Owner 暂时无法解锁（最长 15 min）。
7. 生产 `session-security.jsonl` 无轮转。
8. 存入后自动发起（post-deposit bootstrap）在进程内合成 `walletSession` 调用迁移签发；提交仍需 DeviceApproval，未改。
9. 20:23 的 `stack:restart` 之后，本机运行中的 V2.5 已是 S07 代码（写 `%LOCALAPPDATA%\SyncNode\v25\session-security.jsonl`、启用解锁限流）；此为本机服务，非生产部署。重启前存在两个并行 `v25-main`，此前各轮回归期间是否一直并行无法追溯。

## 改动文件

- 新增：`sync-node-tron/scripts/unified-workflow/owner-unlock-throttle.mjs`、`sync-node-tron/test-node/owner-unlock-throttle.test.mjs`、`syncnode-v2.4/test-v25/session-security-s07.test.mjs`
- 修改：`syncnode-v2.4/server/v25-workflow.mjs`、`account-key-vault-routes.mjs`、`account-key-vaults.mjs`、`v25-main.mjs`（审计路径）、`app.mjs`（管理令牌）、`automation/r546/shortcuts-http.mjs`；`sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs`（接入限流）
- 工具：`work/s07/mutate-s07.mjs`、`spawn-timer.mjs`、`prof-summary.mjs`
- 未改：`local-wallet-keyfile.mjs` ACL 代码、设备审批、链上广播。
