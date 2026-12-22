# 本地改动记录

2026-12-13：R5.46 **AUTO 导航**：`SYNCNODE_R546_AUTO_R545_NAV=1` 单独启用交接轨；authorize 后 `scheduleAutoNav`（防重复）；默认接 live iCTRL deps；claims 仍 false。`npm run r546:test`。

2026-12-13：R5.46→R5.45 **解耦导航交接**（选项 1）：`r545-nav-handoff.mjs` + `POST …/r545-nav`；Shortcuts 核心仍 `uiAutomation/ictrlNav=false`；默认 fail-closed，不宣称 V3/PRODUCTION。启用：`SYNCNODE_R546_R545_HANDOFF=1`。`npm run r546:test`。

2026-12-13：R5.48+V2.5 **Web Crypto Integration v1.0** 增量基线：`web/pwa/web-crypto/*`（W01–W08/W09 probe）+ `server/web-crypto/*`（验签/隔离/审计/GWC11 拒私钥）；GWC01–GWC12 真实算法回归 `npm run webcrypto:gwc`；文档 `R548-WEBCRYPTO-*.zh.md`。不替代 Owner、不收钱包私钥、不自动解除 DeviceApproval；`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 诊断文案：区分「P02 设备就绪」≠ `depositReady`；G5 KeyVault「未配置」≠「错户已配/归属不匹配」。`rev=r558-p02-copy`。不改绑定逻辑。

2026-12-13：R5.58 现场冻结 P01/handoff/Deposit 设备就绪（bound=2）；研发转向 P02 KeyVault lab 验收：`test-v25/r558-p02-account-deposit-acceptance.test.mjs`（`npm run r558:p02-lab`）覆盖实验 V3 ECDH 存入、错户拒绝、InitializeOnly、integrity、隔离；`PRODUCTION_E2E_SUCCESS` 仍 false。真机仍须 G3 选本账户实验 V3。

2026-12-13：R5.58 现场确认 clock-sync 后浏览器 Deposit 设备 `388429ae` 已绑定 TZGYY（服务端 bound=2）。主流程在 deposit-device-bind 成功后刷新 handoff，避免 `boundDeviceCount=1` 陈旧快照。下一步仅剩本账户 V3 Deposit。`rev=r558-deposit-ready`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 修复 Deposit 浏览器设备绑定 `invalid signed envelope`：根因是手机与 Windows relay **时钟偏差 >60s**（enroll 不校验 timestamp，`/device/approval/poll` 校验）。新增 `GET /device/time` + PWA `relay-clock.js`；poll/approve/deposit 信封改用 `relayNow()`；验签错误区分 clock skew。`rev=r558-clock-sync`。须 `stack:restart`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 浏览器 Deposit 设备自动配对：`autoEnrollBrowserDeviceFromPairingImage`（拉 Windows pairing-image → jsQR → enroll，无需手扫）；`ACCOUNT_V3_DEPOSIT_REQUIRED` 时先自动 enroll+绑定本浏览器，再等 V3 存入。`rev=r558-auto-enroll`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 P02 Deposit 接入主按钮：`ACCOUNT_V3_DEPOSIT_REQUIRED` 时展开 G3「本账户 V3 Deposit」；`ensureBrowserDeviceBoundForDeposit`（本机设备自签绑定）→ ECDH `depositKeystore`（accountToken）→ 自动 InitializeOnly。拒绝错户 V3 / 全局 DROP。`rev=r558-auto-deposit`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 主按钮自动 P02：绑定成功后刷新 G4/G5；`runAutoAccountVaultInitFlow`（账户 `/api/account-vault` InitializeOnly → lab host DeviceApproval → commit）；无本账户 V3 存入时明确 `ACCOUNT_V3_DEPOSIT_REQUIRED`（不冒用全局 DROP）。`probeDeviceApprovalHandoff` 改走账户 migration。`rev=r558-auto-vault`。须 `stack:restart`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 主按钮自动 P01：`runAutoDeviceBindFlow`（发起→等批准→提交）接入「连接并授权」/「打开 TronLink 并继续」；`options` 后若 deviceId=lab host 则服务端用本机密钥明确签 DeviceApproval（非跳过、非其他手机）。`rev=r558-auto-bind`。须 `stack:restart`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-13：R5.58 G3「本机未记录 deviceId」与 G4-01 有 id 不同步：autofill/`rememberCandidate` 后刷新 `g3-pair-status`。目标 Owner 仍须显式指定；不跳过 DeviceApproval。

2026-12-13：R5.58 **纠正错误 Owner 绕过**：目标 Owner 须显式指定（`R558_TARGET_OWNER` / 已校验 session）；WC 仅登录验签，不从已连接地址反推要绑谁；拒绝无关金库解锁冒充。`r558:run`。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-12：R5.58 **直接解 P01**：`scripts/r558-lab-host-device.mjs`（`npm run r558:lab-host:enroll|watch`）在 Windows 登记本机持有私钥的 P-256 实验室设备并对挂起的 DeviceApproval / `DEVICE_OWNER_BINDING` 明确签名批准；不自动授权既有 12 台手机；`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-12：R5.58 冻结 **Account Trust & Authorization E2E**（`R558-STATUS-BASELINE.zh.md`）。不新开 G6/G7 UI。Device Session：`rememberCandidateDeviceId`（清单选择/发起绑定写入 sessionStorage，标识≠批准）；实验室闭环单测 `r558-lab-trust-e2e.test.mjs`（绑定持久化→账户金库→crypto→DeviceApproval authorize，广播关，`LAB_E2E_SUCCESS` 证据且 `PRODUCTION_E2E_SUCCESS:false`）。PWA `rev=r558-device-session`。

2026-12-12：R557-05b 密码学完整性探针（实验）。`verifyOwnerKeyVaultCryptographic`：unlockToken + wallet-session 验签；错误凭证/vaultId 篡改拒绝；`POST /api/account-vault/integrity/verify`；响应恒带 `keyvaultCryptographicVerified:false`。生产门禁仍 BLOCKED。

2026-12-12：R557-08 Permission Engine 账户隔离（实验接线，门禁仍 BLOCKED）。`createUnifiedAuthorization({resolveVault})` + `resolve-account-vault.mjs`；`v25-main` 在 `accountVaults` 之后按 `plan.walletAddress` 选金库；handoff `unifiedUsesAccountVault` 反映 resolver；单测覆盖跨账户拒绝、B 账户解锁+DeviceApproval 签名、A 凭证不能授权 B。密码学完整性 / 真机 DeviceApproval / E2E 仍未宣称。

2026-12-12：R557 Device Trust & Account Isolation（停 G3–G5 UI 迭代）。对 TZGYY：P01 仍须设备持有人批准（G1 已有）；P02 handoff 改为按会话账户优先读独立 KeyVault（`vaultScope` / `ACCOUNT_KEYVAULT_REQUIRED`）；P03 结构完整性探针 `vault-integrity.mjs`（`vaultCryptographicIntegrityVerified` 仍 false）。文档 `R557-DEVICE-TRUST-ACCOUNT-ISOLATION.zh.md`；更新 multi-owner / handoff 单测。

2026-12-12：R556 冻结 + 清单披露审查（15:51：`inventory=12`，「未绑本账户·已有归属」）。确认 `hasAnyOwnerBinding` 仅为布尔、不返回其他 Owner 地址；UI 改为「有归属(身份不公开)」；diagnostics 增 `disclosure` 字段；验收文档与单测锁定披露范围。不启 G6/G7；`G5_SECURITY_VERIFIED` 仍 false。

2026-12-12：G5 安全验收切片（对照 15:39：UI 已出但清单仍占位）。停 G6/G7；`DEVICE_BINDING_REQUIRED` 后自动跑 inventory+伪造 id 预检（仍不自动绑定）；验收测试 `test-v25/g5-security-acceptance.test.mjs` + 文档 `G5-SECURITY-ACCEPTANCE.zh.md`；门禁保持 `G5_SECURITY_VERIFIED=false`。`rev=r556-g5-security-acceptance`。

2026-12-12：G5 设备信任核验（对照 15:28–15:29：`paired=12` / `bound=0`）。诊断响应增 `inventory`（无其他 Owner 地址）与 KeyVault 归属/结构探针（`vaultIntegrityVerified` 仍 false）；新增 `POST /api/device-binding/preflight` dry-run 拒绝证据（不创建绑定）；PWA 设备清单选择 + G5-01…10；不自动授权、不跳过 DeviceApproval。`rev=r555-g5-device-trust`。`DEVICE_BINDING_VERIFIED` / `PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-12：G4 设备状态诊断（对照 15:17–15:18 真机：`sessionStorage` 无 `syncnode-device-id` ≠ 服务端无配对设备）。新增只读 `GET /api/device-binding/diagnostics`（可选 `deviceId` 候选；不列出其他 Owner；审计 `device_status_diagnostics`）；`handoff-status` 增 `pairedDeviceCount` / `serverPairedButNotBoundToSession`；PWA `buildDeviceStatusDiagnosis` G4-01…08 + 执行页按钮；`deviceId` 明示非批准权。`rev=r554-g4-diagnostics`。不关闭 DeviceApproval；P01–P03 仍 false。

2026-12-12：G3 真机界面验收后 UI 打磨（15:09 iPhone：`G3_IPHONE_RENDER_PASS=true`，`G3_BINDING_E2E_PASS=false`）。UI01 探测步改为 ⚠ blocked（完成 ≠ 批准成功）；UI02 本机配对状态明示（空 deviceId 时说明需粘贴）；UI03 KeyVault/deposit 中文说明；UI04 诊断区默认脱敏 `token`；UI05 未绑定时禁用解绑。`rev=r553-g3-ui-polish`；单测增配对/中文/脱敏。P01–P03 业务门禁仍 false；不关闭 DeviceApproval。

2026-12-12：G3 设备绑定管理 UI（P01）。对照真机两次运行（`boundDeviceCount:0` / `DEVICE_BINDING_REQUIRED` 不变）补齐执行页独立面板：区分钱包连接、设备绑定、交易授权；展示 handoff 绑定状态与 KeyVault 字段（`vaultOwnerMatchesSession` / `vaultIntegrityVerified`，P02/P03 仍未宣称通过）；手动「发起绑定 → 配对设备批准 → 提交绑定」与确认解绑；不关闭 DeviceApproval、不用自动化跳过批准。新增 `web/pwa/device-binding-ui.js`，更新 `tronlink-migration-ready.html` / `r548-executor-page.js` / boot `rev=r552-g3-device-binding`；单测 `automation/r548/tests/device-binding-ui.test.mjs` 6 项 + owner-session 回归通过。提案文档 G3 状态更新。未真机验收；`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-12-11：S07 会话安全（报告 `work/s07/S07-ACCEPTANCE-REPORT.zh.md`）。修复：注销只锁全局保险库的解锁会话（账户保险库 `unlockToken` 残留，重新登录后可用旧 token 撤销）；链上权限变更与会话过期不锁解锁会话；`auth` 在 `await ownerFingerprint` 后不复查会话（注销落在链上读取期间仍放行）；密码解锁无失败限流（新增 `sync-node-tron/.../owner-unlock-throttle.mjs`：单并发、5 次错误后 30 s 起翻倍、封顶 15 min、在 KDF 之前拒绝，HTTP 429 `UNLOCK_THROTTLED`/`UNLOCK_BUSY`）；登录被拒时残留解锁会话；只读 `resolveSession` 不看 `revokedAt`；V2.4 管理令牌与 Shortcuts 令牌改为常量时间比较。新增会话安全审计 `session-security.jsonl`（`v25-main` 写入 `dataDir`，只含 Owner、会话 ID、原因与错误码）。`account-key-vaults` 新增 `peek()`（不建目录）。新测试 `test-v25/session-security-s07.test.mjs` 14 项 + 限流单元测试 4 项；变异 15/15。`multi-owner-isolation` 客户端改为直连 `127.0.0.1`（负载下 `::1` 回退超时）。两次连续 10 轮回归均未全绿（7/10、5/10 轮有失败：浏览器 `page.goto`、墙钟时限、`password-unlock-http-r535` ECONNRESET（S06 已出现）、真实子进程重启 90 s 启动超时 1 次）；S07-08 不标记全部通过，ACL 启动开销纳入 S09-11…15。ACL 代码、设备审批、广播均未改；未部署；未经独立复验。

2026-12-11：S06 历史测试修复（报告 `work/s06/S06-ACCEPTANCE-REPORT.zh.md`）。53 项 test-node 失败全为 R5.35 移除 Passkey 后 `unified-workflow-r52` / `key-import` 未更新，已迁到真实 PASSWORD_V1 路径（新夹具 `sync-node-tron/test-node/helpers/password-vault-lab.mjs`，映射见 `work/s06/key-import-mapping.md`）；变异 12/12。`explicit-migration-browser` 根因：15 s 墙钟预算低于单次 worker 子进程冷启动在负载下的耗时（事件循环未阻塞），改为等待自动 commit 的完成响应，断言不变，关闭自动续接时测试失败。测试隔离：11 个 test-v25 文件读取生产 `%LOCALAPPDATA%\SyncNode\v25\r546-shortcuts-tasks.json`、`device-binding-restart` 子进程读取生产 R536 证据文件，均已改到临时目录（fs/net 守卫复测 0 条）。`android-approval-review` 一直因无 javac 跳过，实跑在 JDK 17 下乱码失败，补 `-Dfile.encoding=UTF-8` 并回退到 `.toolchain/jdk`。连续 10 轮全量 304 + 1077 全部通过、0 跳过。产品代码未改；未部署。

2026-12-11：S04 多 Owner 隔离。新增 `test-v25/multi-owner-isolation.test.mjs`：同一 V2.5 实例上 A/B/C 三个虚拟账户（真实 V2.4 relay + HTTPS + 两台 P-256 设备 X→A、Y→B，C 无设备；全局 PASSWORD_V1 KeyVault 属 A，B 有独立账户 KeyVault；夹具链按地址返回账户；R5.46/R5.48/iCTRL 存储改到临时目录）。覆盖 S04-01 并发登录各自独立；S04-02 KeyVault 只按会话选择，A 的密码对 B/C 无效，响应与文件不含私钥；S04-03/05 设备只为其 Owner 批准，A 的批准用于 B 的计划被拒（`PLAN_HASH_MISMATCH` / `DEVICE_APPROVAL_REJECTED` / `DEVICE_OWNER_NOT_BOUND`），绑定请求只送达所指设备，B 不能提交 C 的绑定；S04-06 handoff/readiness 按会话账户判断，B 不能撤销全局 KeyVault；S04-07 A 退出登录、A 解绑设备、跨账户 unlockToken 撤销均不影响 B；S04-08/10 三账户并发被拒操作审计各归其会话；S04-09 进程内重启（从磁盘重建）后边界不变、旧会话失效。发现并修复：`server/account-key-vaults.mjs` 的 `get()` 先查缓存——账户在全局 KeyVault 初始化前访问过 `/api/account-vault/*` 时，之后仍指向空的独立实例，直到重启才改指全局实例（重启前后不一致）；现每次先判断全局 KeyVault 归属，新增单元测试（旧逻辑下失败）。`KEYVAULT_OTHER_OWNER` 文案不再声称"此账户 KeyVault 尚未建立"。变异验证 6 项（按 query 选账户、网关不查绑定、全局 KeyVault 视为本账户、退出清空全部会话、全局 KeyVault 交给任意账户、审计记设备 Owner 而非调用者）全部被测试抓到。回归 test-v25 + test + r548 291/292，唯一失败仍为负载下的 `explicit-migration-browser`（单独 2/2 通过）。未覆盖：Docker 环境（本机 Docker 未运行）、真实进程重启下的 KeyVault（S05 只覆盖绑定）、R5.2 unified 授权全流程下的跨账户（该路径只用全局 KeyVault，见 Block 2 / G2）。

2026-12-10：DeviceApproval 状态机诊断（真机输出 `next:DONE` + `boundDeviceCount:0`）。原因：`handoff-status` 只看全局 Owner KeyVault（钱包 A 的）是否 `configured`，与当前会话账户、是否绑定设备无关，任何账户登录都显示 `DONE`。修改：`server/v25-workflow.mjs` 中会话账户无绑定设备时 `turn='DEVICE_BINDING_REQUIRED'`（优先于 KeyVault 进度），`suggestedDeviceId` 为 null；`DONE` 更名 `KEYVAULT_READY`，仅在 KeyVault 属于本账户时给出，否则 `KEYVAULT_OTHER_OWNER`；响应新增 `deviceBindingStatus`、`vaultOwnerMatchesSession`、`vaultIntegrityVerified:false`（只检查存在，未核验完整性）。PWA `probeDeviceApprovalHandoff` 在 `DEVICE_BINDING_REQUIRED` 或 `boundDeviceCount===0` 时返回 `DEVICE_APPROVAL_BLOCKED`/`next:'DEVICE_BINDING_REQUIRED'`（对旧服务端也生效），不发起 DeviceApproval 请求；`r548-task-runner` 新路径 `OWNER_SESSION_VERIFIED_DEVICE_BINDING_REQUIRED`，步骤事件带 `state`（start/ok/pending/blocked），Nile 核验完成时补一条 `network ok`（含来源），自动绑定模式下不再称「已验证钱包 A」，「已记录本次手机账户」注明不是设备绑定；执行页按 `ev.state` 记录，自动绑定模式下链上预查标为 skipped；V2.5 控制台显示受阻原因。设备批准要求与广播关闭均未改。测试：`device-binding-http` 增 1 项（三种 turn），`owner-session` / `task-runner` 各增 1 项（以真机旧响应复现），`password-unlock-http-r535` 改断言为 `KEYVAULT_READY`；去掉绑定优先、忽略 KeyVault 所属、去掉 PWA 阻断、去掉 network ok 事件、去掉新路径各自使测试失败。回归 test-v25 + test + r548 282/283，唯一失败为已知负载偶发的 `explicit-migration-browser`（单独 3/3 通过）。运行中的服务需 `stack:restart`；P01/P02 需真实设备绑定（G1 接口已有，手机端尚无绑定界面）。

2026-12-10：S05 重启一致性。新增 `test-v25/device-binding-restart.integration.test.mjs`：真实 `node server/v25-main.mjs` 子进程（r52 + ownerKeyVault + autobind），隔离临时目录/配置/端口/TLS、本地假 Nile（创世块 + getaccount）、进程内 V2.4 relay；阶段之间 `SIGKILL` 强杀（Windows 即 TerminateProcess）。覆盖：已提交绑定保留；解绑与 `v24DeviceUnbound` 保留；autobind 在真实进程中运行但不绑回已撤销设备；崩溃残留的越权 `.tmp` 不被加载；重启前会话 401、未提交的绑定/解绑请求 404；旧设备批准不能用于新绑定（`DEVICE_REQUEST_MISMATCH`）；按落盘配置构建的网关对 X 拒绝所有人、Y 只认 A；审计跨三个进程完整且不含凭证；6 种异常配置拒绝启动（另有正常配置对照）。去掉 `v25-main` 把 tombstone 传给 autobind、去掉 `v24DeviceUnbound` 校验各自使测试失败。未覆盖：V2.4 relay 进程重启、写入瞬间被杀（以残留 `.tmp` 模拟）、优雅退出路径。

2026-12-10：S03 设备解绑。`server/device-binding-routes.mjs` 新增 `POST /api/device-binding/unbind/options` → `/unbind/:id/commit`：只凭该 Owner 会话（`authenticatedAt` 5 分钟内，否则 401 `REAUTH_REQUIRED`），不需要设备；commit 须回传 `deviceId`+`ownerAddress`+`confirm:true`；单次使用、绑定会话；只移除本 Owner，最后一个移除时删除该键；设备只绑别人时返回与未知设备相同的 404。新配置字段 `v24DeviceUnbound`（`persistDeviceOwners` 第三参数写入，`v25-main` 校验 64-hex），autobind 跳过其中设备。持久化失败时 `deviceOwners` 与 `v24DeviceUnbound` 一起回滚，返回 500 `DEVICE_BINDING_PERSIST_FAILED`。审计新增 `device_owner_unbound`、`device_owner_unbind_failed`、`device_binding_rejected`（绑定流程的拒绝也记录）。两种登录路径的会话新增 `authenticatedAt`。测试 `test-v25/device-binding-http.test.mjs` 增 5 项；去掉 tombstone 跳过、去掉回滚、解绑全部 Owner、去掉新鲜度检查各自会使测试失败。未部署，运行中的服务需 `stack:restart`。

2026-12-10：S02 Android 批准弹窗按用途区分。新增 `mobile/.../ApprovalReview.java`（无 Android/JSON 依赖）：`DEVICE_OWNER_BINDING` 显示「设备绑定批准（不是交易）」、完整 Base58 + 十六进制账户、用途/范围/不会做的事/风险、有效期，按钮「批准绑定 / 拒绝」；Base58 由本机从 `walletAddress` 计算，与服务端 `ownerBase58` 不一致、绑定计划非本设备、未知或非字符串用途、过期、设备/账户/计划编号不符一律拒绝且只给「关闭」。已知用途白名单：无 purpose 工作流、InitializeOnly、备份存入、持续托管、TronLink 扩展转账、通道验收。`DeviceApproval.approve()` 签名前复用同一判断（绕过界面也不签）。测试 `test/android-approval-review.test.mjs` 用 JDK 编译运行（`SYNCNODE_JAVAC` 或 PATH 上的 javac，缺失则 skip），Base58 与服务端 `base58FromHex41` 对照；去掉地址交叉校验或放行未知用途时失败。`DeviceApproval.java` 以替身类编译通过；`MainActivity.java` 未编译（本机无 Android SDK platforms），需 Gradle 构建 + 真机复验。「拒绝」仅关闭弹窗，relay 请求到期自动失效（≤5 分钟），无服务端拒绝回执。

2026-12-10：新账户设备绑定批准（方案 `automation/r535/docs/ACCOUNT-DEVICE-ONBOARDING-PROPOSAL.zh.md` 缺口 G1）。`sync-node-tron/.../device-approval.mjs` 新增 `DEVICE_OWNER_BINDING_PURPOSE` 与 `verifyBinding()`（仅跳过设备→Owner 查找，签名/planHash/有效期/配对照旧，且批准须来自被绑定的设备）；配置了 deviceOwners 的网关在 `verify()` 两条路径拒绝绑定用途（relay 未配 deviceOwners，不受影响）。新增 `server/device-binding-routes.mjs`：Owner 只取自已验证会话；commit 追加不覆盖、一次性消费、持久化失败回滚、写 `device-owner-binding.jsonl`；未设 `V25_CONFIG` 时拒绝而非只存内存。`persistDeviceOwners` 自 autobind 模块导出复用。测试 `test-v25/device-binding-http.test.mjs`（真实 relay + V2.5 HTTPS + P-256 签名）3 项，去掉用途拒绝或改回覆盖时均失败。回归：test-v25 147/147，V2.4 test 52/52；sync-node-tron test-node 1029/1083，53 项失败在 `unified-workflow-r52` / `key-import` / `vault-credential-export`，换回原网关逻辑后同样 53 项失败（R5.35 取消 Passkey 后旧测试未更新），另 1 项负载下偶发。注意：设备一旦有两个 Owner，autobind 的"唯一 Owner"推断失效，新配对设备不再自动绑定（须配 `autoBindOwner` 或走绑定批准）。需 `stack:restart` 生效。

2026-12-10：`server/v24-device-owner-autobind.mjs` 不再覆盖已有绑定 — 原逻辑对"未绑定到目标 Owner"的设备直接 `deviceOwners[id]=[newOwner]`，一旦配置 `autoBindOwner` 为其他地址，会把钱包 A 的全部 12 台设备改绑过去（钱包 A 失去 DeviceApproval）。现仅绑定无任何 Owner 的设备；已绑其他 Owner 的设备跳过并记日志，跨 Owner 绑定须人工决定。新增回归测试（旧逻辑下失败）；test-v25 143/144，唯一失败为 `explicit-migration-browser` 并发负载下超时，单独复跑通过。背景：手机真机流程停在 `OWNER_SESSION_VERIFIED_AWAIT_DEVICE_APPROVAL`，因连接账户为 `TURkt…` 而非钱包 A，`boundDeviceCount=0`，属正确的失败关闭。运行中的 V2.5 需 `stack:restart` 后才加载此修复（当前未配置 `autoBindOwner`，旧行为未被触发）。

2026-12-10：r537 测试对齐 R5.38 计划锁 — `create()` 自 R5.38 起经 `lockMigrationPlan` 要求合法 TRON 形 Owner、未传 `importMode` 默认 `PRIVATE_KEY`，当时未重跑 `appium-nav-line` / `clipboard-once-reader`，6 项一直失败。`appium-nav-line.test.mjs` 占位 Owner 改为 `fixtureOwner()`（T+33 Base58）；`clipboard-once-reader` 的 V3 交接用例显式传 `importMode:'V3_KEYSTORE'`。产品代码未改；r537 64/64。automation 全部子目录复跑 476/476。另记：2026-12-10 14:50:27 有外部进程原地重写 364 个文件（本包 200、`sync-node-tron` 133、`sync-node-nile-orchestrator` 20、`.cursor/rules` 2、`SyncNodeEvidence` 9），来源未查明；唯一有独立快照的 `server/main.mjs` 字节一致。r537 测试/mock 中 5 处钱包 A 地址写作 `…istBw…`（真实为 `…isTbw…`），未改。

2026-12-10：修复 `wallet-cli-adapter.mjs` `probe()` 引用未定义的 `resolvedBin`（改为 `entry`），此前 `/api/r536/status` 报 `walletCliProbe.error` 且 `step3WalletCli=PENDING`；新增 probe 回归测试。`certs/cert.pem`（30 天，2026-12-06 过期）导致 `automation:r536:e2e-check` 报 `CERT_HAS_EXPIRED`；旧证书移至 `certs/expired-2026-12-06/`，`npm run cert` 重新生成（至 2027-01-09），`stack:restart` 后复核 `valid:true`、`PRODUCTION_E2E_SUCCESS=true`。`pwa-safari-onboarding` 测试的 SW 缓存名 / `phone-launch` rev 断言对齐当前 `v57-wc-nile-v13` / `r550-phone-oneclick-v6`。广播仍关闭；KeyVault 重启后锁定，需重新 password/unlock。

2026-11-16：**R5.37 证据 selectors + Mac 宿主注入** — `SyncNodeEvidence/R537/tronlink-export-selectors.json`（`com.tronlink.hdwallet` + 标签候选）；`appium-w3c-driver.mjs`；`r537-appium-dump-and-fill.mjs` / `r537-appium-host-run.mjs`（注入 driver 后跑 NAV_ONLY）。

2026-11-16：**R5.37 Appium 导航线独立** — `appium-nav-line.mjs`（`activateApp`+Selector，禁止 DeepLink）；`attachAppium` / `POST .../appium-nav`；宿主脚本同步 `export-page-ready`；PWA 轮询线 A，DeepLink 仅可选非导航。与旧 `tronlinkoutside` 路径脱钩。

2026-11-16：**R5.37 完整闭环接入 R5.36 生产** — 全状态机 `MIGRATION_CREATED`→`OWNER_KEYVAULT_READY`；`migration-orchestrator` + `r537-migration-service`；`r536-live-deps.attachR537` + `v25-main`；`/api/r537/*`；Deposit `r537TaskId`；PWA「授权迁移钱包」创建任务/确认导出/ingest/sync-vault。单测 22 通过。不改 PASSWORD_V1；不推进 Nile；READY 仍待真机证据。

2026-11-16：R5.37 纳入 **RemoteXPC XPC Clipboard** 独立适配器（`remotexpc-clipboard.mjs`，`mode:"xpc"`，iOS 18+ Tunnel）；与 WDA 前台 / PWA 剪贴板并行。明文在 Appium 宿主；ECDH Deposit 仍为 Windows 传输。文档区分「交接」与「安全传输」。

2026-11-16：**R5.37 方案 A** — `automation/r537/`：NAV_ONLY（UI-01…05）、handoff 状态机、authorized clipboard gate、`getClipboard` 桥接、生产 ECDH Deposit 客户端；Selector TEMPLATE；单测 13 项。不新建 XCUITest 工程；不改写 R5.36 出证。真机仍需 Mac/WDA + 填实 selector。

2026-11-16：开 **R5.37 · TronLink 官方导出 / V3 获取通道** — 保留 R5.36 Nile 出证；排除 Share Extension；文档 `R5.37-V3-ACQUISITION.zh.md`；`WINDOWS_PATH_REUSABLE=true`；Appium 导航 runbook + `r537-appium-export-nav.mjs`（真机 selector 待跑）。`V3_ACQUISITION_CHANNEL_READY` 仍 false。

2026-11-16：R5.36 #6 **完整 Nile E2E 证据 / `PRODUCTION_E2E_SUCCESS=true`** — `scripts/r536-e2e-evidence.mjs` 汇总 #2–#5 脱敏标记；写出 `SyncNodeEvidence\R536\PRODUCTION_E2E_SUCCESS.json`；`r536-live-deps` `/api/r536/status` 仅在校验通过后报告 true（现网已确认）。

2026-11-16：R5.36 #5 **策略内 Nile USDT COMPLETED** — proof `0dcc75f5…` + standing transfer `fc1bc8f2d4c5459e16381f67b7d1b7581543cf25380ccd8020002a771b2998ad`；证据 `R536_STEP5_USDT.json`。顺带修复 permission 已确认后 continue/proof 被 5m 激活窗误杀。`PRODUCTION_E2E_SUCCESS` 仍 false；#6 仍冻结。

2026-11-16：R5.36 #4 **Nile Active #3 已上链** — 手机 DeviceApproval → authorize → broadcast；permission tx `ad794978776407abcb48a6aa9392990572e8457ba4b525a90c3c0f0ba8ee658e` COMPLETED；wallet-cli 回读 Active #3 含 Signer `TR1Avm…`。证据 `R536_STEP4_ACTIVE3_VERIFIED.json`。`PRODUCTION_E2E_SUCCESS` 仍 false；#5 USDT 仍冻结。

2026-11-16：R5.36 #3 **显式放行 Wallet CLI** — 安装 `@tron-walletcli/wallet-cli@4.16.0` 至 `%LOCALAPPDATA%\SyncNodeV25\tools`；`V25_WALLET_CLI=true` 现网 probe 成功；修复 Windows `.cmd` spawn 与 `--account`/`--file` dry-run。证据 `R536_STEP3_WALLET_CLI.json`（permission show + identity dry-run）。广播仍关；Active #3 尚未含 S；`PRODUCTION_E2E_SUCCESS` 仍 false；#4+ 仍冻结。

2026-11-16：R5.36 #2 **OWNER_KEYVAULT_READY=true** 真实验据包已写入 `SyncNodeEvidence\R536`（live PASSWORD_V1 unlock/readback + `r536-v3-handoff` 快照）。`PRODUCTION_E2E_SUCCESS` 仍 false。

2026-11-15：原生对照 IPA 重建。`syncnode-ios-build` run `43680364659`（commit `e001f75`）含动态 Owner：`/api/owner-backup/target`、无硬编码钱包 A。SHA-256 `8bd19031d6e21d01364e1de19252d183cd5bdfe5c9039f6819d811d51e974416`；证据 `SyncNodeEvidence\ios-build\run-43680364659\`，桌面已放副本。首次迁移主路径仍为 Safari Zero IPA。

2026-11-16：正式采用 **R5.36 #2 真机验收执行基线**（`R5.36-2-V3-HANDOFF.zh.md`）：不整套重启、不新建工程；V2.4/V2.5 保持运行；只强刷 `/workflow/`+`/pwa/`、确认 Funnel、真实 V3→InitializeOnly；证据目录 `SyncNodeEvidence\R536`。READY 前不放行 #3；不宣称 KeyVault 成功。

2026-11-16：继续**严格执行** R5.36 真实设备验收冻结基线。唯一任务 #2；目标证据 `{OWNER_KEYVAULT_READY:true,PRODUCTION_E2E_SUCCESS:false}`（真实运行、可复核）。状态表依据代理现网报告，不代替独立核验。Wallet CLI/#3–#6、广播、PASSWORD_V1、演示工程一律暂停。

2026-11-16：正式纳入 **R5.36 生产集成进度** — #1 Live Dependencies **完成**；推进 #2 真机 V3 交接。新增 `v3-handoff-evidence.mjs`、`GET /api/r536/v3-handoff`、`scripts/r536-v3-handoff-evidence.mjs`、文档 `R5.36-PROGRESS.zh.md` / `R5.36-2-V3-HANDOFF.zh.md`。不改 R5.35 授权；`PRODUCTION_E2E_SUCCESS` 保持 false；默认广播关闭。

2026-11-16：R5.36 #1 **Live Dependencies 注入现网** — `server/r536-live-deps.mjs` 由 `v25-main` 接入；`/api/r536/status` 报告 `productionReady`（deps 齐备时）但 **`PRODUCTION_E2E_SUCCESS` 恒 false**。可选 `V25_WALLET_CLI=true`。无新演示工程。

2026-11-16：确认并冻结 **R5.35 实施状态基线**（生产接口集成阶段；Nile E2E 未完成）。文档：`automation/r535/docs/R5.35-STATUS-BASELINE.zh.md`；同步写入 `syncnode-v25-integration-baseline.mdc`。本地 12/12 不得代替 `PRODUCTION_E2E_SUCCESS`。R5.36 按该文档第四节顺序推进 Live deps / 真机 V3 / KeyVault / Wallet CLI / Nile。

2026-11-16：R5.36 方向落地 — `@tron-walletcli/wallet-cli` 适配器（查询/dry-run、密码仅 stdin）；PWA 回前台自动尝试剪贴板 V3；明确拒绝伪造授权/无条件导钥/绕过 Signer 校验。文档：`automation/r535/docs/R5.36-WALLET-CLI-INTEGRATION.zh.md`。

2026-11-16：合并 **automation/r535** 编排层到现网：生产 Deposit ECDH、`migration-v3`、PASSWORD_V1 KeyVault、DeviceApproval、`engine.execute` 适配器；starter demo-compat 加密仅用于单测；文档对齐 Safari PWA + R5.35 口令解锁（非 Passkey）。

2026-11-15：冻结 **R5.35 · Password Unlock + DeviceApproval + Timed Unlock Session**（1B+2B）。取消 Passkey/PRF 作为 KeyVault 解锁与 InitializeOnly 强制条件；`PASSWORD_V1`（scrypt + serverKey 双因子）；`POST/DELETE /api/owner-vault/password/unlock` 返回 15m `unlockToken`；统一 authorize / InitializeOnly 改为 `unlockToken` + DeviceApproval；旧 PRF Vault 报告 `REWRAP_REQUIRED`。产品文案为「V3 Keystore 密码」。文档与基线已同步。

2026-11-15：冻结 **完全动态 Owner**。删除 R5.33-A 固定钱包 A 作为产品默认/回退；V2.5 可选 `migrationOwner` 钉扎，否则 Owner 仅来自 `v24DeviceOwners` + 持有人会话/计划；新增设备签名 `POST /api/owner-backup/target`；Safari PWA / iOS 不再内置任何生产地址；V2.4 取消 `DEVICE_APPROVAL_OWNER` 默认 A。Worker/KeyVault 以本次计划 Owner 为准。缺少绑定拒绝 Deposit/初始化。文档与基线已同步。

2026-11-15：正式冻结方案 C — **纯 Safari / Zero IPA**。新用户唯一手机入口为 Funnel `/pwa/`：欢迎 → 扫码 → WebCrypto P-256 enroll → 确认钱包 A → 粘贴 V3 → ECDH Deposit → Windows InitializeOnly → Vault READY。不另建通信系统；Sideloadly/TestFlight/原生不再是门禁。PWA 模块 `onboarding-app.js` / `deposit-client.js` / `device-p256.js` / `keystore-v3.js` / `canonical.js`；SW v10；基线与 OWNER-MIGRATION-EXPLICIT / NEW-USER-FIRST-RUN / `relay-pairing.mjs` 提示已对齐。`test/pwa-safari-onboarding.test.mjs` + 连通性门禁更新。广播保持关闭。

2026-11-15：新用户首次使用连续引导。SyncNodeDevice 由单页技术 Form 改为欢迎 → 权限 → 扫码注册 → 绑定钱包 A / 导入 V3 → ECDH Deposit → InitializeOnly / READY。安装门禁明确：TestFlight 未就绪前仅 Sideloadly + unsigned IPA（USB 只安装）。文档 `docs/NEW-USER-FIRST-RUN.zh-CN.md`；基线与 OWNER-MIGRATION-EXPLICIT 入口 B 已更新；`relay-pairing.mjs qr` 增加新用户扫码前提提示。配对连通性测试 6 项通过。广播保持关闭。

2026-11-15：`syncnode-ios-build` 工作流 run `43677670350` 成功产出新 unsigned IPA（修复 Xcode 16.4 下 `Group`→`TableRowBuilder` 推断失败）。SHA-256 `12574f115f8eb5d758569d36c20a5f9d7f3902b1267b9ad40e2e12d157182c88`，证据目录 `SyncNodeEvidence\ios-build\run-43677670350\`，桌面已放副本。Sideloadly 已唤起；真机安装 / 欢迎引导 / Deposit / Vault READY 仍待人工 Face ID 与 TronLink 步骤。广播保持关闭。

2026-11-09：V3 Keystore 接入落到现有授权入口。声明地址不是钱包 A 时，计划不会生成，也不会解密。页面在加载时显示密钥来源或暂停原因；未绑定官方 V3 Keystore 时不能把计划发给配对手机；确认前核对计划里的 sha256 与当前来源一致。手机批准页在完整计划之外标出文件名、sha256 和声明地址，并写明不能直接导出私钥。默认广播关闭时，迁移完成停在 `READY_FOR_BROADCAST`，单独批准广播返回 403。新增 `test-v25/v3-keystore-landing.test.mjs`（2 项）通过；Keystore 导入与整机备份回归 42 项通过。正式 V2.5 未启动，真实私钥未导入，Nile 广播 0 笔。

2026-11-09：确认 V2.4 / V2.5 工程边界不变。设备中继仍是 `packages/syncnode-v2.4` 的 `npm.cmd start`，V2.5 HTTPS 仍是 `npm.cmd run workflow:v25`，状态机仍在 `packages/sync-node-tron/scripts/unified-workflow/`。两个进程不合并。官方 V3 Keystore 接入现有 B+A 授权：计划用 JCS 绑定文件名、sha256、KDF 和声明地址；DeviceApproval、Passkey/PRF、planHash 和 nonce 都通过之后才调用现有 `decryptKeystore` 和 `importAndSign`。浏览器只提交托管同意，解密凭证仍是预先配置的私有密码文件。没有第二套 KeyVault，也没有明文私钥入口。整机备份只做兼容性检测，`directKeyExport` 固定为 false。12 个工作流状态不变。读回或签名失败会清掉这次新写入的金库，不启用签名。Keystore 导入与整机备份回归 41 项通过，HTTPS 页面迁移 1 项通过；去掉 Keystore 摘要校验的临时 bug 会被拒绝用例抓住，校验已恢复。正式 V2.5 未启动，真实私钥未导入，广播 0 笔。iPhone 安装、真实 Passkey、真实 Keystore 迁移、Nile 广播和链上 Active #3 仍待单独取证。

2026-11-09：按用户要求，配对码可以不过期。`POST /admin/pairings` 接受 `{"noExpiry":true}`，签发的配对码在用掉一次或被作废之前一直有效；不带参数时仍是 5 分钟，原有调用方（manager、emulator-smoke、e2e）行为不变。新增 `DELETE /admin/pairings`，用于手动作废所有未使用的配对码。请求体只允许 `noExpiry` 一个布尔字段；存储中缺少有效过期字段的记录一律拒绝。`relay-pairing.mjs code` 改为签发不过期的配对码，并新增 `revoke`。新增 `test/pairing-expiry.test.mjs`（3 项），V2.4 共 7 项通过。"noExpiry 被忽略"和"缺少过期字段被当作永久有效"两个临时 bug 都被测试抓到。V2.5 HTTP 测试 18 项通过；其中一次整套运行里 key-import-http 偶发失败一次，单独运行和整套重跑均未复现，失败原因没有保留下来。运行中的中继需要重启后才会生效。

2026-11-09：真机安装前补强 iOS。App 出错时显示中继返回的 HTTP 状态和错误原因，不再只显示笼统的失败提示。构建工作流新增 Swift 与 Node 规范化 JSON 对照：真实引擎计划和边界值两项在 macOS 上一致（运行 42525350281），故意改错对照数据时失败（运行 42525459525，临时分支已删除）。新增本机配对工具 `scripts/relay-pairing.mjs`（code / verify）；只读的 verify 已对运行中的中继实测，TLS 固定证书和管理员认证正常。新 IPA 为 69725 字节，SHA-256 `cf00fd208edcc9009001c87f07534f0bcde3242a530c7ae502cac62a3fa366e6`，本机核对一致。文档中 DeviceApproval 的签名原文补上 `workflowId`，与服务器、Android、iOS 的实际实现一致。

2026-11-09：iOS 设备 App 首次编译通过。用 `scripts/export-ios-build-repo.ps1` 导出最小构建仓库（只有 iOS 源码、构建脚本和工作流，共 8 个文件），推送到 GitHub 私有仓库 `laoj88888888/syncnode-ios-build`，主仓库未提交。GitHub Actions 运行 42524704232：macOS 15、Xcode 16.4（16F6）、XcodeGen 2.46.0，结果 `BUILD SUCCEEDED`，只有 AppIntents 元数据和屏幕方向两条无害警告。未签名 IPA 为 68923 字节，SHA-256 `6f44db130e69bf12d15a12d1c7adc0a84780c4957d9ca9a0f902df0340f45d58`，本机下载后核对一致，存放在仓库外 `SyncNodeEvidence\ios-build\`。尚未安装到 iPhone，尚未配对。

2026-11-09：确定配对顺序为先 iOS 后 Android，两台都配对。新增 `scripts/build-ios-unsigned.sh`，在 macOS 上用 XcodeGen 和 xcodebuild 构建未签名 IPA，签名在安装时完成；`.gitignore` 忽略生成的 xcodeproj。按用户选择，中继通过 Funnel 8443 公开，但只挂载 `/enroll` 和 `/device`，已核实公网访问 `/admin/*` 返回 404，设备接口未授权时返回 401。iOS 尚未编译，配对尚未执行，广播 0 笔。

2026-11-09：按真机测试要求，访问令牌固定为本次启动生成的令牌，不设过期时间，不重启、不重新生成；撤销方法是关闭 Funnel 并停止进程。单个测试运行仍是 15 分钟。失效后页面会就地重新准备，因为刷新会丢失令牌。只改了页面脚本，运行中的服务直接提供新版本。探测测试 9 项通过，恢复逻辑已用临时 bug 验证。

2026-11-09：探测服务改为通过 Tailscale Funnel 公开，手机不用装 Tailscale。为此加了访问令牌：每次启动随机生成，放在链接的 `#` 片段里，页面加载后从地址栏去掉，之后只走 `x-probe-token` 请求头，缺失或错误为 401。每个运行只能保存一次报告，每次启动最多 40 份。Funnel 只指向探测服务，正式 Owner Vault 不启动，P 不导入。`workflow:v25:test` 107 项、V2.4 侧 18 项通过，令牌检查已用临时 bug 验证。

2026-11-09：探测页按评审意见增加三项检查。一是 PRF 凭据绑定：每次断言记录服务器验证过的凭据 ID 和 PRF 输入指纹，只有同一凭据、同一输入且已验证的 PRF 才参与一致性判断。二是正式域名记录：注册和断言都记录实际 Origin、RP ID、凭据 ID、算法和 PRF 扩展结果。三是钱包身份：`--owner` 必填，签名恢复地址必须是 A；未做钱包签名记为"未测"。报告不再包含 PRF 摘要。探测凭据显示为"探测专用（非正式 Vault）"并标注 `PROBE_ONLY`。新增 Passkey+PRF、钱包、同页三个总判断。`workflow:v25:test` 107 项通过。未启动服务，广播 0 笔。

2026-11-09：新增手机 Passkey 兼容性探测（`server/passkey-probe-main.mjs`、`web/probe/`、`passkey-probe.mjs`），用于真机第一步。服务器端验证 WebAuthn 注册、UV、ES256、PRF 及两次 PRF 是否一致，以及同页钱包签名是否来自 A。PRF 原值不离开手机，报告写入仓库外私有目录。探测不接触 KeyVault 或 P。浏览器能力查询加了超时，以防个别浏览器不返回结果。文档加入真实环境验收清单（全部待执行）和密钥生命周期的已知限制。`workflow:v25:test` 106 项通过，关键判断已用临时 bug 验证。未启动任何服务，广播 0 笔。

2026-11-07：实现 B+A Server-Side Unified Signer 的 Owner KeyVault（`owner-key-vault.mjs`）。KeyVault 为空时，P 在一次 R5.2 完整授权内迁移：钱包登录 → 计划确认 → DeviceApproval → 注册 PRF Passkey → 一次断言同时提交 P 并明确同意 → 服务器核对地址等于 A → 加密保存，并读回解密完成三种签名，运行中直接启用，不需要重启。解密同时需要服务器独立密钥（仓库外私有文件）与 Passkey PRF。A 可撤销，撤销后删除密文。新增配置 `ownerKeyVault`（与 `ownerVault` 二选一）和 `listenPort`，新增注册与撤销接口，页面加入迁移区（P 不持久化，提交后清空）。`/api/status` 的 `ownerVault` 增加 `configured`、`keyImport`。`workflow:v25:test` 98 项通过，三处关键检查已用临时 bug 验证；临时实例冒烟通过并已删除。正式配置未改，V2.5 仍停止，广播 0 笔；真实设备与链上验收待执行。

2026-11-07：金库设置页支持一个 https 公开地址（`setup-vault --instance <名称> --public-origin <https 地址> --port <端口>`），供手机通过 Tailscale 注册 Passkey。仍只监听本机回环，只接受该 Host/Origin；rpId 取该域名；私钥仍只在浏览器内加密。设置证明的 origin 格式同步放宽，浏览器签名前仍核对与页面 origin 一致。相关 47 项与 `workflow:v25:test` 75 项通过，Host 检查已用临时 bug 验证。Tailscale 已安装，域名 `syncnode.tail99c1b6.ts.net` 证书可签发；未建立金库，未启动 V2.5，广播 0 笔。

2026-11-07：新增 Owner 金库凭据导出工具 `vault-credential-export.mjs`，生成 V2.5 `ownerVault.credentialFile`。只读打开本地钱包数据库，校验凭据与金库及 A 的对应关系，通过 V2.5 启动同一构造检查后，写入仓库外私有目录。`workflow:v25:test` 75 项通过，关键检查已用临时 bug 验证。正式配置未改，V2.5 仍停止，广播 0 笔。

2026-11-07：R5.2 增量集成。设备中继增加独立 DeviceApproval API 及解绑；Android 增加完整计划确认，iOS 增加 Secure Enclave/Keychain 配对与批准源码；V2.5 增加 Passkey/PRF 双通道 UAC、一次解锁三种独立签名、独立广播批准、SSE 与 policyHash。新增 SQLite 表，不迁移既有钱包/TronLink 数据。默认广播关闭，真实设备及链上验收仍待执行。依赖锁文件不变，第三方许可证沿用既有记录。

2026-11-07：最终 Owner 授权模式冻结为 B+A · Server-Side Unified Signer（手机 Passkey 授权，服务器解锁 KeyVault，用 P 完成三种签名）。记录于 `.cursor/rules/syncnode-v25-integration-baseline.mdc` 与 `SYNCNODE-V2.5.md`。代码无改动；验收状态不变。

2026-11-07：R5.1 增量。

- 独立测试配置在 HTTPS 上验证：缺少手机批准时，dry-run 和真实提交都被拒绝。
- 新增可选的设备↔Owner 绑定 `v24DeviceOwners`。
- 新增路径 B Owner 金库 HTTP 接口（金库会话登录、按计划授权），按选择在服务器端用 Passkey PRF 解锁。断言由 `@simplewebauthn/server` 校验，挑战一次性并绑定计划；签名器只签固定模板。可选配置 `ownerVault`，`/api/status` 增加 `ownerVault`。
- `workflow:v25:test` 50 项通过，关键检查已用临时 bug 验证。
- 正式配置未改，V2.5 服务已重启（广播关闭、`ownerVault:null`）。签名交易 0 笔，广播 0 笔；R5 四批验收仍待执行。

2026-11-07：R5 双模式 Owner 授权（增量）。新增 DeviceApproval 关卡：只读 V2.4 中继 `state.json` 的已配对设备，P-256 签名绑定 owner/planHash/nonce/有效期，nonce 持久化防重放；V2.5 配置写了 `v24StateFile` 才启用，否则桌面 TronLink 路径不受影响。激活接口接受 `deviceApproval`，`/api/status` 增加 `deviceApprovalRequired`。新增路径 B Owner 签名器，复用现有 local-wallet 金库，只签 A 的未签名权限更新。`workflow:v25:test` 36 项通过（新增 11 项，三道关键检查已用临时 bug 验证）；以 A 为账户的 Nile 只读冒烟 9/9 通过。签名交易 0 笔，广播 0 笔；R5 四批验收均待执行。

2026-11-07：钱包接入阶段八项按真实证据更新为已通过（桌面 Chrome + TronLink，原钱包 A `TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`，Nile）。服务端直连 Nile 回读的 Owner/Active 与页面一致；`workflow:v25:smoke` 以 A 为探测账户 9 段通过。未请求 Owner 批准，签名交易 0 笔，广播 0 笔；九项待执行清单与 TronLink 冻结表不变。

2026-11-07：连接按钮优先使用 TronLink 的 TIP-1193 provider `window.tron`（`eth_requestAccounts`），钱包锁定时由 TronLink 弹出解锁/连接窗口；旧版 `tronLink.request` 仅作回退（锁定时返回空值、不弹窗）。页面同时监听 `window.tron` 的账户/网络/断开事件并撤销会话。V2.5 页面 CSP 增加 `connect-src 'self' https://*.trongrid.io https://*.nileex.io`：TronLink 注入的 tronWeb 在页面内直连所选节点核对创世块，原默认策略只允许本源，导致授权后报 `Network Error`。

2026-11-07：钱包接入阶段准备。新增会话保护的只读接口 `GET /api/account` 和页面权限区：连接 TronLink 后显示原钱包 A 的 Owner/Active 权限、计划给 S 的 business 权限（合约类型只有 31），并比对 S 配置。真实 TronLink 与地址 A 的八项验收仍待执行。

2026-11-07：工程集成阶段实际运行。修复两个真实运行才出现的断点：`v25-main.mjs` 读取带 BOM 的配置（Windows PowerShell 5 `Set-Content -Encoding utf8`）；`sync-node-tron/scripts/chain.mjs` 在延长签名窗口后删除 TronWeb 写回的 `undefined` 字段，以前真实 Nile 构建的交易会在规范化哈希处被拒。新增 `workflow:v25:smoke` 只读检查，8 段通过，签名交易 0 笔，广播 0 笔。九项待执行事项状态不变。

2026-11-07：V2.5 工程集成基线正式固定。四部分职责不再改。五条验收规则生效：两本账本独立、TronLink 表保持已冻结 1 项与待执行 7 步、真实 Nile 广播未执行不得标记通过、九项待执行须逐项取证。

2026-11-07：确定 V2.5 集成边界。本包 `npm.cmd start` 只记设备中继验收；`npm.cmd run workflow:v25` 只记网页与 HTTPS 工作流。状态机仍在 `packages/sync-node-tron/scripts/unified-workflow/`。模拟器通过记录不改写 V2.5 或 TronLink 验收。

2026-11-06：增设隔离的 V2.5 HTTPS 入口 `server/v25-main.mjs` 和 `web/v25/` 管理界面，复用 `../sync-node-tron/scripts/unified-workflow/`。增加严格 Owner 会话、一次初始化批准、独立签名、持久化预算与未知广播结果恢复；默认禁止广播。未改动 V2.4 Android DEVICE_INFO 服务白名单和既有 Android 验收。新验收及来源记录见 `../sync-node-tron/docs/v25-merge-validation.json`，运行说明见 `../sync-node-tron/docs/SYNCNODE-V2.5.md`。

2026-11-06：新建隔离 SyncNode V2.4 工程。集成 Express 5.1.0、Helmet 8.1.0、开发证书工具 selfsigned 3.0.1 与 OkHttp 4.12.0；增加 HTTPS relay、Windows CLI、Android Test App、协议集成测试与 Root Lab 显式串号脚本。上游 security-samples clone 无代码改动，仅本地设置 core.longpaths=true 以适配 Windows 长路径。未创建远程 fork；未修改 TronLink。

新应用代码未指定对外开源许可证；上游各自许可证保留于 licenses/ 和原仓库。

2026-11-06：将集成复制为 D:/my-uniswap-interface-main/packages/syncnode-v2.4 独立包；原始交付保留。父 package.json 只新增该目录的 workspace 排除项；父 yarn.lock 和 resolutions 未修改。保留包内 npm 锁文件与上游固定 commit 源码快照，不迁入 .git、开发证书/私钥、设备数据或历史报告。新路径验收单独记录，不更新 TronLink 验收表。

2026-11-06：补齐包内 Temurin JDK17、Android SDK35、Build Tools35、ADB、Gradle8.9；修复构建脚本入口、Windows 短 TEMP 路径与 Android SDK_HOME 冲突，添加依赖锁和 SHA256 校验清单。Android debug APK 构建、apksigner、lint（0 错误/6 警告）通过。修复 Android15 窗口边距、UID 解析及 onPause 取消连接时机，新增生物识别取消、备份/迁移排除规则。专用 App AVD 实际通过 HTTPS/Keystore/JSON 和前后台/重启重连验收；Node 4 项测试通过。增加设备准备、独立签名与 ADB 身份核验、AVD 启动与自动验收脚本。Root Lab 增加拒绝 App AVD 的保护；没有执行 adb root，实体手机/生物识别成功/跨网/Root Lab 验收仍待执行。没有修改 TronLink 基线和验收表。
