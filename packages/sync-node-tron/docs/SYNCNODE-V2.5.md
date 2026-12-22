# SyncNode V2.5 — Unified Workflow Engine

R5.2 独立增量已实现：运行配置、双通道与 UAC 见 [R5.2-IMPLEMENTATION.md](R5.2-IMPLEMENTATION.md)，实际验证及未执行项见 [R5.2-ACCEPTANCE.md](R5.2-ACCEPTANCE.md)。以下 R5.1 历史记录保持独立。

工程集成基线已正式固定，四部分职责后续不再改变。规则见 [syncnode-v25-integration-baseline.mdc](../../../.cursor/rules/syncnode-v25-integration-baseline.mdc)。已有模块保持原入口。验收依据是真实源码、实际运行结果和链上证据。

## 工程结构

| 部分 | 真实目录 | 职责 |
| --- | --- | --- |
| V2.4 设备中继 | `packages/syncnode-v2.4`，`npm.cmd start` | Android 配对、Android Keystore 签名、DEVICE_INFO、设备前后台重连 |
| V2.5 网页与 HTTPS | `packages/syncnode-v2.4/server/v25-main.mjs`，`npm.cmd run workflow:v25` | `/workflow/`、HTTPS、`createUnifiedWorkflow`、`createTronAdapters`、本地签名器 |
| V2.5 状态机 | `packages/sync-node-tron/scripts/unified-workflow/` | 授权计划验证、工作流状态、TRON 交易编排、签名、广播和回执验证 |
| V2.5 浏览器钱包 | `packages/syncnode-v2.4/web/v25/tronlink.mjs` | 注入的 TronLink / TronWeb、Nile 识别、创世块核对、原钱包地址绑定 |

| 项目 | V2.4 设备中继 | V2.5 工作流 |
| --- | --- | --- |
| 启动命令 | `npm.cmd start` | `npm.cmd run workflow:v25` |
| Android 配对 | 是 | 不负责 |
| Keystore | 是 | 调用本地签名器 |
| TronLink | 不负责 | 是 |
| 工作流网页 | 否 | 是 |
| TRON Nile 执行 | 不负责 | 是 |

本次没有改动 TronLink 解密路径、APK 获取流程及冻结验收表。TronLink 仍是已冻结 1 项、待执行 7 步。这里调用的是钱包公开签名接口。

独立签名器的链上授权只走 `createUnifiedWorkflow`。`vendor/syncnode-v2.5-interface-merge` 里的 `activateIndependentSigner` 只保留给原 ZIP 测试，生产入口不调用它。

| 模块 | 现有连接 |
| --- | --- |
| Unified Workflow Engine | `packages/sync-node-tron/scripts/unified-workflow/engine.mjs` |
| TronLink Provider | `packages/syncnode-v2.4/web/v25/tronlink.mjs` |
| Permission Manager | `native-permission-core.mjs`，经 `createTronAdapters` |
| Independent Signer | `packages/sync-node-tron/scripts/unified-workflow/signer.mjs` |
| TRON Executor | `chain.broadcastOnce`，默认 `V25_ALLOW_BROADCAST` 关闭 |
| Receipt Verifier | `requireConfirmed`，核对 solidity 回执、区块成员和签名恢复 |

`STANDING_ACTIVE` 只在 `PERMISSION_VERIFIED` 和带真实证明交易 `proofTxId` 的 `SIGNER_VERIFIED` 都出现后写入 `signerActivation.status`。签名器地址存在本身不算通过。后续「确认授权并执行」使用已激活的 S，不再弹出 TronLink 交易签名。

## 验收账本

规则：

1. V2.4 设备中继账本独立记录。
2. V2.5 工作流自动化测试独立记录。
3. TronLink 验收表保持原样：已冻结 1 项、待执行 7 步。
4. 真实 Nile 广播未执行，不得标记通过。
5. 下面九项保持待执行，必须逐项取得实际证据才能更新。

已有记录：

- V2.4：Android 15 模拟器配对、Keystore 测试、DEVICE_INFO、前后台重连。证据在 `packages/syncnode-v2.4/reports/emulator-smoke/acceptance.json`。
- V2.5：接口及状态机的既有自动化测试。交易 ID 来自合成夹具，只证明自动化测试。
- V2.5 工程集成（2026-11-07，Nile 只读）：真实启动 `npm.cmd run workflow:v25`，`npm.cmd run workflow:v25:smoke` 8 段通过（该报告文件之后已被钱包接入阶段以地址 A 重跑的 9 段结果覆盖）。HTTPS 按 `cert.pem` 校验；服务使用 `NILE_RPC` 适配器和配置里的本地签名器；网页资源可加载；Origin 和钱包会话门禁生效；登录请求实际读到 Nile 账户；进程内引擎用真实适配器对公开 Nile 账户构建出未签名权限更新，并停在 `AWAITING_OWNER_APPROVAL`。签名交易 0 笔，广播 0 笔。这一段使用进程内会话，不算 TronLink 登录。

待执行：

1. 实体 Android 手机测试。
2. 真实生物识别认证。
3. 跨网络 HTTPS 中继。
4. Root Lab。
5. Android 浏览器打开 V2.5 HTTPS 网页。
6. TronLink 连接原钱包地址 A。
7. TRON Nile 真实授权、签名和广播。
8. 链上 Owner/Active 权限回读。
9. 真实交易回执及 JSON 证据验收。

实施顺序：

1. 工程集成：核查网页服务、状态机、适配器和接口调用。
2. 钱包接入：验证 TronLink、Nile、原钱包地址 A。
3. 独立签名器：验证本地签名身份与链上 Active Permission。
4. 真实 Nile 端到端：取得明确批准后，执行签名、广播、回执和权限回读。

## 钱包接入阶段

连接 TronLink 并验证会话后，页面自动调用 `GET /api/account`，显示原钱包 A 的 Owner、Active、Witness 权限，以及计划新增的 business 权限：只含 S、阈值 1、合约类型只有 31 TriggerSmartContract。页面同时比对 S 是否与服务配置一致，以及 S 是否已持有其他权限。此时「保存 JSON 报告」保存的是钱包接入记录：provider、A、Nile 创世块、会话、权限和 S 比对。这一步只读，不请求 Owner 批准，也不签交易。

Chrome 需要先信任本机开发证书（只限测试，用完可删）：

```powershell
certutil -user -addstore Root D:\my-uniswap-interface-main\packages\syncnode-v2.4\certs\cert.pem
```

然后在 Chrome 中：解锁 TronLink → 切到 Nile → 打开 `https://localhost:8785/workflow/` → 点「连接 TronLink 并验证会话」→ 在 TronLink 中只批准连接和登录消息 → 核对页面上的地址是原地址 A → 截图并保存 JSON。不要点「批准并初始化」，不要开启广播。

| 验收项目 | 当前状态 | 证据（2026-11-07，桌面 Chrome + TronLink 扩展） |
| --- | --- | --- |
| TronLink Provider 检测 | 已通过 | 页面检测到 `window.tron`，点击连接后 TronLink 弹出解锁窗口和连接请求 |
| 原钱包 A 连接 | 已通过 | TronLink 授权 `TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`（用户确认的原钱包 A），页面「账户 A」与之一致 |
| Nile 创世块验证 | 已通过 | TronLink 显示「TRON Nile 测试网」；页面记录 `nileGenesisVerified: true`、`chainId: 3448148188` |
| 真实钱包会话 | 已通过 | TronLink 签署 “SyncNode V2.5 Wallet Session” 登录消息；服务端按 A 的 Owner 权限核验，`sessionVerified: true`，过期 2026/11/7 01:32:04 |
| Owner 权限读取 | 已通过 | 页面：#0 owner 阈值 1，A 权重 1。服务端直连 `nile.trongrid.io/wallet/getaccount` 回读一致 |
| Active 权限读取 | 已通过 | 页面：#2 active 阈值 1，A 权重 1，40 种合约类型（0–6、8–20、30–33、41–45、48、49、51–59）。直连回读一致 |
| 签名器 S 配置比对 | 已通过 | S `TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi` 与服务配置一致；S 未持有 A 的任何权限；本地密钥签名恢复为 S（`workflow:v25:smoke`） |
| 权限更新计划展示 | 已通过 | 计划 ADD #3 business：阈值 1，只含 S（权重 1），只允许 31 TriggerSmartContract；页面标注「尚未批准」 |

证据：用户 Chrome 截图（连接、登录签名、页面权限区与执行结果 JSON）；页面「保存 JSON 报告」导出的钱包接入记录，归档为 `packages/syncnode-v2.4/reports/v25-wallet-access.json`（SHA-256 `0B8E34F465CEF0997993728182897F16F3AF19935E0269368C2706C5025BACDB`，`checkedAt` 2026-11-06T17:02:05.640Z，含 `signerMatchesConfiguration: true`、`ownerApproval: "not requested"`、`broadcast: false`）；`npm.cmd run workflow:v25:smoke` 以 A 为探测账户 9 段通过，报告 `packages/syncnode-v2.4/reports/v25-chain-smoke.json`（readAccount：ownerThreshold 1、activeIds [2]、ADD #3、`ready: true`；进程内引擎生成未签名权限更新 `d67909e3…9acb` 并停在 `AWAITING_OWNER_APPROVAL`，该交易未签名、未广播，不是链上证据）。本阶段未请求 Owner 批准，签名交易 0 笔，广播 0 笔。

S 的三项链上核验中，只有「本地密钥恢复为 S」已完成；「Owner 批准的配置包含 S」和「S 的 Active 只限已批准操作」需要第 4 阶段真实权限更新后回读，仍待执行。上面九项待执行清单不因本表改变。

## R5：手机 + 本地服务器双模式 Owner 授权

R5 在现有引擎上增量实现，不新建平行模块。已有部分照原样复用：完整权限更新构建（保留 Owner 与 Active #2）、Owner 批准与防重放、Owner 交易验签、链上回读、固定策略执行、广播开关。R5 负面矩阵中的错误 Owner 签名、错误 Permission ID、改收款地址、超单笔/累计/次数、策略过期、S 被撤销，已由 `test-node/unified-workflow.test.mjs` 覆盖。

新增：

| 模块 | 位置 | 作用 |
| --- | --- | --- |
| DeviceApproval | `scripts/unified-workflow/device-approval.mjs` | 验证已配对手机对某一计划的批准；只读 V2.4 设备账本 |
| 路径 B Owner 签名器 | `scripts/unified-workflow/owner-vault-signer.mjs` | 复用现有 local-wallet 金库（Passkey 解锁），只签 A 的那一笔未签名权限更新 |
| 设备 nonce 防重放 | `store.mjs` 表 `wf25_device_nonces` | 每个设备 nonce 只能用于一个工作流 |

规则：

- DeviceApproval 只证明手机用户批准了某一计划，不是 Owner 签名。它用 Android Keystore 的 P-256 密钥签名；Owner 权限仍按 A 的 secp256k1 Owner 密钥和阈值单独校验，两者不能互相替代。
- 手机配对仍归 V2.4 中继。V2.5 只读 V2.4 的 `state.json`，每次校验都重新读取，设备从 V2.4 移除后立即失去信任。设备 ID 与签名方案和 V2.4 完全一致：设备 ID 为 SPKI 公钥 DER 的 sha256，签名为 SHA256withECDSA。
- 可选：V2.5 配置里写了 `v24StateFile`（V2.4 中继 `state.json` 的绝对路径），才强制要求手机批准；不写时，桌面 TronLink 路径 A 照常可用。`/api/status` 的 `deviceApprovalRequired` 显示当前状态。
- 校验顺序：先验设备批准（无副作用，dry-run 不消耗 nonce），再验 Owner 批准，最后在消费 Owner 批准的同一步消费设备 nonce。任何一项失败都不会签名或广播。
- 路径 B 签名器只接受：动作为 ADD、单一 `AccountPermissionUpdateContract`、`owner_address` 为 A、未签名、`txID` 与交易体一致的交易，否则不解锁金库。解锁后要求私钥推导地址等于 A。签出的交易仍由引擎按当前 Owner 权限重新校验。

手机需要签名的内容（`POST /api/workflows/:id/activate` 的 `deviceApproval` 字段）：

```json
{"deviceId":"<64 位十六进制>","ownerAddress":"<A>","planHash":"<计划 planHash>","nonce":"<16–128 位 [A-Za-z0-9_-]>","expiresAt":<毫秒时间戳>,"signature":"<base64 DER>"}
```

签名原文为 `canonical({domain:"SyncNode.V25.DeviceApproval",deviceId,ownerAddress,workflowId,planHash,nonce,expiresAt})`（`workflowId` 存在时纳入；Android 与 iOS 都会带上） 的 UTF-8 字节（键名按字母排序的紧凑 JSON）。`expiresAt` 必须晚于当前时间、不超过 5 分钟，且不晚于计划过期时间。

R5 失败原因与实现的对应（不新增顶层状态，状态机保持冻结时的 12 个状态）：

| R5 失败原因 | 实现 |
| --- | --- |
| `DEVICE_APPROVAL_REQUIRED` / `DEVICE_APPROVAL_REJECTED` / `PLAN_HASH_MISMATCH` | 设备关卡抛出的错误 `code` |
| `OWNER_SIGNATURE_INVALID` | `validateOwnerTransaction`：交易体改动、签名格式或 Owner 阈值不满足 |
| `POLICY_EXCEEDED` | `transferOf` / `reserve`：超出策略或预算 |
| `BROADCAST_DISABLED` | `allowBroadcast` 未开启 |
| `CHAIN_PERMISSION_MISMATCH` | `verifyPermission`：链上回读与批准目标不一致 |
| `SIGNER_REVOKED` | `assertStanding`：权限变化后要求 Owner 重新批准 |

自动化证据：`test-node/unified-workflow-r5.test.mjs` 11 项（设备批准正确计划通过；错误 planHash、错误 owner、过期、未配对、伪造签名、篡改字段、跨工作流重放 nonce 均拒绝；设备批准不能充当 Owner 批准或 Owner 交易签名；无设备关卡时桌面路径正常；路径 B 金库签名可激活；非 A 金库或错误 Passkey 拒绝；签名器拒绝签任何其他交易且不解锁）。三道关键检查各用临时 bug 验证过测试会失败。

R5.1 独立测试配置（`test-v25/workflow-http.test.mjs`）：在真实 HTTPS 上，用临时 V2.4 `state.json` 和 P-256 模拟手机启用设备关卡，`/api/status` 报告 `deviceApprovalRequired:true`；缺少手机批准时 dry-run 与真实提交都返回 400「Paired device approval required」，夹具链零提交；带正确批准后才能 dry-run 和激活。默认配置报告 `deviceApprovalRequired:false`。用临时 bug（缺少批准时放行）验证过该测试会失败。正式配置 `v25.local.json` 未改，仍不强制手机批准。

设备与 Owner 绑定（可选）：配置 `v24DeviceOwners`（`{"<deviceId>":["<Owner 地址>",...]}`，需同时配置 `v24StateFile`）后，设备只能批准所列 Owner 的计划，否则拒绝为 `DEVICE_OWNER_NOT_BOUND`；格式错误在启动时拒绝。不配置时任何已配对设备都可批准（单用户中继的已知限制）。

### R5.1 路径 B：Owner 金库 HTTP 接口

按已确认的选择实现：金库在本地服务器上解锁（手机把 Passkey 断言和 PRF 输出发给服务器）；路径 B 的会话登录、Owner 批准消息和权限更新交易全部由金库签名，不需要 TronLink。

2026-11-15 正式冻结为 **R5.35 · Password Unlock + DeviceApproval + Timed Unlock Session**（确认 1B+2B）：保留服务器端统一签名与动态 Owner；**取消** Passkey/PRF 强制解锁。口令 = 能解密本次授权 V3 Keystore 的密码（不是 App 锁屏密码）。

架构事实：在 15 分钟解锁会话内，服务器持有可解开 P 的 wrapKey。这是明确的服务器端密钥管理模式。解锁会话 ≠ 无限制签名权；每项敏感操作仍要 DeviceApproval。

| 接口 | 鉴权 | 作用 |
| --- | --- | --- |
| `POST /api/owner-vault/password/unlock` | V3 Keystore 密码（用完即擦） | 校验口令 → 解锁 → 返回 `unlockToken` + `expiresAt`（15m）并建立钱包会话 |
| `DELETE /api/owner-vault/password/unlock` | `unlockToken` | 主动锁定并擦除内存密钥材料 |
| `GET /api/status` | 无 | `ownerUnlock: { mode:'PASSWORD_SESSION', ttlMs:900000, unlocked, expiresAt? }`；`passkeyRequired:false` |
| `POST /api/unified/:id/authorize` | 会话 + `unlockToken` + DeviceApproval | 在有效解锁窗口内签三种固定模板；拒绝仅 Passkey 旧体 |
| 原 `/api/owner-vault/session*` | — | R5.35 下 404 / deprecated |

绑定方式（不把浏览器的「认证成功」当作已解锁）：

- 挑战一次性，用即作废（验证失败也作废）。每个挑战绑定用途（会话或授权）、工作流 ID 和计划摘要，5 分钟过期。
- 断言用金库凭据在配置中登记的公钥由 `@simplewebauthn/server` 验证，同时核对 origin、rpId 和用户验证（UV）。凭据 ID 必须是金库绑定的那一个。
- 断言验证通过后才使用 PRF 输出。PRF 不对时 AES-GCM 解密失败；解出的私钥推导地址必须等于配置的 A。
- 签名器在解锁前先核对模板：只签本服务器 origin、A 的会话挑战原文，该计划的 Owner 批准消息，以及该计划中 A 的未签名权限更新。
- PRF 缓冲区用完即清零。私钥不出现在任何响应、日志或账本中。

启用方式（可选，默认不启用）：V2.5 配置增加：

```json
"ownerVault": {"vaultFile":"<金库信封绝对路径>","vaultId":"<金库标识>","owner":"<A>","credentialFile":"<凭据 JSON 绝对路径>"}
```

凭据 JSON 为 `{credentialId, rpId, publicKey(base64url COSE), counter?, transports?}`。可信绑定（vaultId、rpId、credentialId）和 A 来自配置，不取自金库信封；三者与信封不一致、或 rpId 不能服务当前 origin 时，服务拒绝启动。`/api/status` 的 `ownerVault` 字段显示是否启用。正式 `v25.local.json` 未配置此项，当前为 `null`。

在手机可访问的域名上建立金库（独立实例，不动其它实例）：

```powershell
node scripts/local-wallet-admin.mjs setup-vault --instance <实例名> --public-origin https://<域名>:10000 --port <本机端口>
tailscale serve --bg --https=10000 http://127.0.0.1:<本机端口>
```

- 设置服务只监听 `127.0.0.1:<本机端口>`，由本机 TLS 代理（`tailscale serve`，仅 tailnet 可达）以该 https 地址提供。
- 只接受这一个 Host 与 Origin，本机 `localhost` 也会被拒绝。
- rpId 取该域名，写入金库后不能更换。V2.5 的 `origin` 必须是同一主机名（端口可以不同）。
- 私钥仍只在浏览器内加密，设置服务只接收密文与公开信息。完成后撤销代理：`tailscale serve --https=10000 off`。
- 该实例的本地钱包服务（rpId 固定为 `localhost`）不能加载这个金库。这个实例只用于为 V2.5 保存 A 的金库。

凭据 JSON 由导出工具生成，在建立金库、注册手机 Passkey 后当场执行：

```powershell
node scripts/unified-workflow/vault-credential-export.mjs --vault <金库信封绝对路径> --vault-id <金库标识> --owner <A> --db <本地钱包 sqlite 绝对路径> --origin <V2.5 https origin> --out <仓库外凭据 JSON 绝对路径>
```

- 金库标识和 A 由操作者给出，不取自信封；凭据 ID 与 rpId 取自信封绑定。
- 数据库只读打开，按信封绑定的凭据 ID 查 `lw_credentials`。凭据必须存在且未撤销，所属用户未停用且绑定 A，公钥必须是 COSE EC2 P-256 / ES256。
- 结果先经 V2.5 启动所用的同一构造检查（含 rpId 能否服务 `--origin`），再写入私有目录。不覆盖已有文件，也不写入仓库内。
- 输出只含公钥、计数和传输方式，并打印可直接填入的 `ownerVault` 配置片段。不读取、不输出私钥或 PRF。
- 测试：`test-node/vault-credential-export.test.mjs` 3 项（导出结果驱动真实断言、九类拒绝、独占写入与仓库外限制）。

自动化证据：

- `test-node/unified-workflow-owner-vault.test.mjs` 8 项，用真实 P-256 软件 Passkey 生成真实断言并由 `@simplewebauthn/server` 校验。覆盖：
  - 完整路径 B；
  - 错误 origin、错误 rpId、无 UV、他人密钥、篡改签名、他人凭据 ID、缺 PRF、未知挑战均在解锁前拒绝（解锁次数 0）；
  - 错误 PRF 在解密阶段失败；
  - 挑战重放、改动计划、换工作流、混用用途、过期均拒绝；
  - 模板外内容不签且不解锁；
  - REUSE 只签批准；
  - 配置不一致拒绝启动；
  - 手机域名 rpId（父域）可用。
- `test-v25/workflow-http.test.mjs` 新增两项：在真实 HTTPS 上，全程不用 TronLink，经金库 Passkey 登录、金库授权、P-256 手机批准（含设备↔Owner 绑定）完成激活；缺手机批准被拒，伪造断言登录被拒；未配置金库时接口返回 404。
- 临时 bug 验证：跳过断言验证、不作废挑战、不核对计划绑定三种情况，测试分别失败。

`workflow:v25:test` 合计 50 项通过。这些是合成密钥、软件 Passkey 与夹具链上的自动化测试，不是真实手机、真实 Passkey 或链上证据。

尚未完成：

- 手机端生成 DeviceApproval 的 Android 代码；
- 网页上的金库登录与授权按钮（需在手机浏览器调用 `navigator.credentials.get` 并回传 PRF）；
- 在手机可信 HTTPS 域名上注册 Passkey，并为该凭据重新包装金库（需要域名和证书）；
- Nile 只读与模拟签名联调，以及独立 JSON 验收报告。

R5 四批验收：

| 批次 | 验收内容 | 状态 |
| --- | --- | --- |
| A | 手机配对与认证（实体设备） | 待执行 |
| B | Owner 双模式授权（两条签名路径分别真实验证） | 待执行 |
| C | 真实权限更新（Nile 回执成功、权限回读一致） | 待执行 |
| D | S 自动执行（策略内成功、超限拒绝，真实链上） | 待执行 |

C、D 需要真实 Nile 广播，必须取得明确批准并单独开启 `V25_ALLOW_BROADCAST=true` 后才能执行。

### Owner KeyVault（B+A Server-Side Unified Signer 的实现）

服务器持有 A 的私钥 P，并用它完成 Owner 签名。P 只导入一次，在一次 R5.2 完整授权内完成，导入时不用重启服务。

首次迁移按以下顺序进行。这时 KeyVault 为空，A 用钱包签名登录。

1. 钱包 Session Login。
2. 审核完整计划，并向配对手机发送。
3. 手机 DeviceApproval。
4. 本页注册 Passkey：只接受 ES256，要求 UV 和 PRF。
5. 一次 Passkey 断言，同时提交 P 和"同意服务器托管"。
6. 服务器核对 P 派生的地址等于计划的 A。
7. 服务器重新核对设备配对，并消耗 nonce。
8. 服务器加密写入，再读回并解密，完成三种签名。
9. 状态进入 READY_FOR_BROADCAST，广播仍需单独批准。

加密和存储：

- 解密需要两个秘密。解包密钥是 `HMAC-SHA256(服务器密钥, 标签‖vaultId‖credentialId ‖ PRF 输出)`。只有 PRF，或只有服务器密钥，都无法解密（有测试锁定）。
- 服务器密钥是 32 字节，存放在仓库外的私有文件中，首次启动时自动生成。
- 记录 `owner-key-vault.json` 只含 A、rpId、凭据公钥/计数和加密信封，不含 P、PRF 或服务器密钥。
- 恢复路径是撤销后重新迁移，不设离线恢复码。

撤销：

- 必须由 A 的会话发起，再做一次新的 Vault Passkey 断言，并明确确认。
- 撤销后先写入只含元数据的撤销记录，再用零覆盖并删除密文。

P 的处理边界：

- P 只在 authorize 请求里离开页面一次，页面提交后立即清空输入框。
- P 不写入 sessionStorage/localStorage 或报告。
- 服务端校验后立即删除 P；错误信息只带错误代码，不回显 P。
- P 只能来自钱包官方的导出功能。本服务不读取 TronLink 或 imToken 的私有存储，HTTPS 授权也不等于可以读取这些存储。

配置（与 `ownerVault` 二选一）：

```json
"origin": "https://<tailnet 域名>",
"listenPort": 8785,
"ownerKeyVault": {"dir":"<仓库外绝对路径>","serverKeyFile":"<仓库外绝对路径>"}
```

- rpId 默认取 origin 的主机名，写入后不能更换。
- 服务挂在 TLS 前端之后时（例如 `tailscale serve` 的 443），用 `listenPort` 指定本机监听端口。
- `/api/status` 的 `ownerVault` 返回 `{configured, owner, rpId, keyImport}`。

接口：

- `POST /api/unified/:id/passkey/register {response}`
- `POST /api/unified/:id/authorize`：在原有字段上增加 `keyImport: {privateKey, consentToServerCustody:true}`。仅 KeyVault 为空时必需；有密钥时会被拒绝。
- `POST /api/owner-key-vault/revoke/options`
- `POST /api/owner-key-vault/revoke {response, confirm:true}`

自动化证据：

- `test-node/unified-workflow-key-import.test.mjs` 9 项（含子项共 22 个用例），覆盖：
  - 完整迁移，读回解密后完成三种签名，重启后仍可用；
  - 双密钥都必须具备；
  - 他人私钥、未同意、非法私钥、多余字段都被拒绝，且不落盘、不解锁；
  - 未注册不能授权；
  - 错误 origin/rpId、无 UV、无 PRF、挑战不符的注册被拒；
  - 伪造断言和已解绑设备被拒；
  - 撤销；
  - 服务器密钥文件的位置、权限和长度；
  - 记录被换绑或权限不安全时拒绝启动。
- `test-v25/key-import-http.test.mjs`：真实 HTTPS 页面和接口，钱包登录 → 手机批准 → Passkey 注册 → 一次迁移 → 广播（夹具）→ 之后只用 Passkey 登录 → 撤销。同时断言 P 只出现在一次 authorize 请求里，没有留在浏览器存储或报告中。
- 临时 bug 验证：去掉"P 必须派生 A"、去掉服务器密钥混合、页面不清空 P 三种情况，测试分别失败。
- `workflow:v25:test` 合计 98 项通过。

这些仍是合成密钥、软件 Passkey 与夹具链上的测试。真实手机、真实 Passkey/PRF 和 Nile 验收都尚未执行。

密钥生命周期的已知限制（需纳入正式密钥生命周期审查，代码不能消除）：

- **浏览器内存**：清空输入框只是去掉页面上的引用。JavaScript 字符串不可变，P 的副本可能留在浏览器内存里，直到被垃圾回收或页面关闭，页面代码无法擦除。迁移完成后应关闭该标签页。
- **服务器内存**：P 解码后的 Buffer 会在用后擦除，但 JSON 请求体里的原始字符串同样无法擦除。
- **磁盘**：撤销时先用零覆盖密文再删除，但 SSD 的磨损均衡和 NTFS 日志不保证物理块被覆盖。真正的保护来自加密本身：服务器密钥和 PRF 缺一不可。要彻底作废，应同时销毁服务器密钥文件，并在手机上删除该 Passkey。

### 手机兼容性探测（真机第一步）

目的：在接入正式流程前，回答"同一个正式 HTTPS 页面，在 Android 和 iPhone 上能否完成钱包签名、Passkey 注册和 PRF 获取"。

```powershell
node server/passkey-probe-main.mjs --origin https://syncnode.tail99c1b6.ts.net --port 8790 --evidence-dir <仓库外绝对路径> --owner TCbZ6avoQM3isTbw1AbyU5598aze5aibwd
tailscale funnel --bg --https=443 http://127.0.0.1:8790
# 测完：tailscale funnel --https=443 off，然后停止探测进程
```

- 用 Tailscale Funnel 公开 HTTPS，手机不用装 Tailscale。启动后控制台打印带访问令牌的链接 `https://syncnode.tail99c1b6.ts.net/probe/#t=<令牌>`，手机打开这个完整链接。依次注册测试 Passkey，再取 PRF 两次；在钱包内置浏览器里再做一次钱包签名。最后保存报告。
- **公开暴露规则**：Funnel 只指向这个独立探测服务，不指向正式 V2.5 / Owner Vault。正式 KeyVault 不启动，P 不导入，广播保持关闭。
- **访问令牌**：每次启动随机生成 32 字节。令牌放在链接的 `#` 片段里，不进服务器访问日志，页面加载后立即从地址栏去掉。之后它只作为 `x-probe-token` 请求头发送，没有令牌的 API 请求一律 401。只有拿到链接的人能使用，测完关闭 Funnel 和进程后令牌即失效。
- 令牌本身不设过期时间。撤销方法：执行 `tailscale funnel --https=443 off` 关闭公网入口，然后停止探测进程。令牌只保存在进程内存里，进程停止后永久失效。
- 其他限制：单个测试运行（从准备到保存）15 分钟后失效，同时最多 50 个。失效后页面会就地重新准备，提示从 1 重新开始，不需要刷新，因为刷新后地址栏里已经没有令牌；全局每分钟 300 次请求；每个运行只能保存一次报告，每次启动最多保存 40 份。
- 所有结果由服务器验证。PRF 输出不离开手机，只上传长度和 SHA-256；带 PRF 原值的请求会被拒绝。
- 探测服务只监听本机回环，只接受该域名的 Host 和 Origin。它不接触 KeyVault、P 或工作流账本，测试 Passkey 可以删除。
- rpId 与正式 V2.5 相同，所以兼容结论直接适用于正式页面。如果正式产品以后改用自己的域名和 RP ID，必须在那个域名下重新做 Passkey 注册验证，`*.ts.net` 的结果不能套用。

报告内容（每个浏览器一份）：

- 结论项：WebAuthn 注册、UV、ES256、PRF 已启用、两次 PRF 来自同一凭据和同一输入、PRF 32 字节且两次一致、Origin 与 RP ID 为正式域名、钱包签名有效、签名恢复地址是 A。
- **PRF 凭据绑定**：每次断言都由服务器用注册时的公钥验证，并记录凭据 ID 和 PRF 输入指纹（输入值的哈希前缀）。只有两次以上已验证、凭据相同、输入相同的 PRF 才参与"是否一致"的判断。其他 Passkey 的断言即使冒用同一凭据 ID，也会被判为未验证、不计入。
- **正式域名记录**：注册和每次断言都记录服务器验证过的实际 Origin 与 RP ID，以及凭据 ID、公钥算法和 PRF 扩展结果（是否启用、注册时是否已返回、长度）。
- **钱包身份**：`--owner` 必填。签名恢复出的地址必须等于原钱包 A（`TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`），只弹出签名窗口不算通过。没做钱包签名记为"未测"，不记为失败。
- 三个总判断：本浏览器 Passkey + PRF 满足要求；钱包签名满足要求；两者是否都在同一页面满足（即单页首次迁移是否可行）。
- **与正式 Vault 区分**：探测凭据在手机上显示为"SyncNode 探测专用（非正式 Vault，可删除）"，报告也标明 `PROBE_ONLY`。KeyVault 只接受它在自己的迁移流程里新注册的 Passkey，探测凭据进不了 Vault。
- **PRF 摘要**：摘要只在内存里用于当次比较，不写进报告。每次运行的 PRF 输入都是随机的，所以摘要也无法跨运行关联。报告文件写入仓库外的私有目录，只有当前账户可读。

自动化测试：`test-v25/passkey-probe.test.mjs` 4 项（含子项共 9 个用例），覆盖：

- 服务器端结论与三个总判断；
- 每类失败如实标记（PRF 不一致、换 Passkey、无 PRF/UV、错误 origin、伪造断言、签名地址不是 A）；
- 拒收 PRF 原值和重放挑战；
- 报告中不含摘要；
- Host/Origin 限制、访问令牌（缺失或错误为 401，令牌从地址栏去掉且不进请求体）、每个运行只保存一次，以及页面全流程。

另做了临时 bug 验证。

验收矩阵（每个环境独立记录，不互相套用结果）：

| 设备 | 浏览器 | 钱包签名（地址为 A） | Passkey（注册 + UV + ES256） | PRF（同一凭据、32 字节、两次一致） |
| --- | --- | --- | --- | --- |
| Android | Chrome | 待测 | 待测 | 待测 |
| iPhone | Safari | 待测 | 待测 | 待测 |
| Android | TronLink 内置浏览器 | 待测 | 待测 | 待测 |
| Android/iOS | imToken 内置浏览器 | 待测 | 待测 | 待测 |

通过条件：钱包签名有效且地址为 A；Passkey 注册、UV、ES256 通过；PRF 两次稳定；服务器端验证结果全部正确。在 Owner Vault 正式初始化之前，不启动正式 KeyVault，也不导入 P。

不要默认钱包内置浏览器支持 WebAuthn/PRF。如果系统浏览器有 Passkey/PRF 但没有钱包注入，而钱包浏览器有钱包注入但没有 Passkey/PRF，那么当前的单页首次迁移流程无法在同一页面完成。届时需要另行决定 Session Login 的方式，不在这里擅自改变架构。

### 设备配对顺序与中继公网入口

两台手机都要配对：先 iOS，再 Android。服务器不区分平台：两者都用 P-256 签名，`deviceId = sha256(SPKI)`，DeviceApproval 也只读 V2.4 设备账本。

iOS 构建在云端 Mac 上进行：运行 `bash packages/syncnode-v2.4/scripts/build-ios-unsigned.sh`，得到未签名的 `ios/build/SyncNodeDevice-unsigned.ipa`。安装时再用安装者自己的 Apple ID 签名，仓库里不保存证书或团队 ID。云端构建使用 GitHub Actions：`scripts/export-ios-build-repo.ps1` 导出只含 iOS 源码、构建脚本和工作流的最小仓库，即私有仓库 `laoj88888888/syncnode-ios-build`，手动触发 `build-ios-unsigned`。首次构建（运行 42524704232，Xcode 16.4）编译通过，IPA 的 SHA-256 为 `6f44db13…0f45d58`，本机核对一致。编译通过不代表 iPhone 上的配对、Secure Enclave 和批准已经验收。

工作流在编译前先检查规范化 JSON：用 `swiftc` 把 App 的 `canonicalJSON` 和 `ios/ci/canonical/main.swift` 一起编译，对 `ios/ci/canonical-fixture.json` 里的每个值计算 SHA-256，要求与 Node 结果相同。对照数据由 `scripts/gen-ios-canonical-fixture.mjs` 生成，包括真实引擎产出的计划（合成密钥）和一组边界值：数字形式的键、空键、非 ASCII 和 emoji、控制字符、U+2028、安全整数上下限。运行 42525350281 两项均通过；故意改错对照数据的运行 42525459525 在这一步失败。App 出错时会显示中继返回的 HTTP 状态和错误原因，便于真机排查。

配对工具 `scripts/relay-pairing.mjs` 只走本机回环，TLS 固定信任 `certs/cert.pem`。管理员令牌从文件读取，从不打印：

```powershell
node scripts/relay-pairing.mjs code      # 生成一次性配对码，不过期，用一次即作废
node scripts/relay-pairing.mjs revoke    # 作废所有未使用的配对码
node scripts/relay-pairing.mjs verify --platform ios --evidence-dir C:\Users\Administrator\SyncNodeEvidence\v24-pairing --app-sha256 <IPA SHA-256> --build <运行号>
```

`verify` 要求时间窗口内恰好新增一台设备，公钥必须是 P-256 SPKI 且 `deviceId = sha256(SPKI)`，证据写入仓库外的私有目录。

中继公网入口（Funnel 8443）只挂载设备接口，`/admin/*` 不进公网：

```powershell
tailscale funnel --bg --https=8443 --set-path=/enroll https+insecure://127.0.0.1:8443/enroll
tailscale funnel --bg --https=8443 --set-path=/device https+insecure://127.0.0.1:8443/device
# 配对完成后：tailscale funnel --https=8443 off
```

已核实：公网 `/admin/state`、`/admin/pairings`、`/` 由 Tailscale 直接返回 404，请求不到达中继；`/enroll` 和 `/device/*` 到达中继，没有有效配对码或未知设备一律返回 401。手机 App 填写的中继地址是 `https://syncnode.tail99c1b6.ts.net:8443`。配对码由本机管理接口生成，用一次即作废。真机配对按用户要求使用不过期的配对码（`POST /admin/pairings {"noExpiry":true}`）；不带参数时仍是原来的 5 分钟有效。未使用的配对码可以随时用 `DELETE /admin/pairings` 全部作废，已配对的设备不受影响。存储里缺少有效过期字段的配对记录一律拒绝，不会被当作永久有效。

### 真实环境验收清单（全部待执行）

首次初始化的目标状态是 READY_FOR_BROADCAST。真实 Nile 广播保持关闭，链上权限更新尚未执行。

兼容性：见上节"验收矩阵"，四个环境各自依据探测页报告填写。

双密钥与拒绝路径（正式实例）：

| 测试 | 预期 | 真实环境做法 | 状态 |
| --- | --- | --- | --- |
| 正确服务器密钥 + 正确 PRF | 解锁成功 | 迁移后用 Vault Passkey 登录 | 待执行 |
| 错误服务器密钥 | 解锁失败（DECRYPT_FAILED） | 临时实例：KeyVault 目录副本 + 另一个服务器密钥文件，用 Vault Passkey 登录；测完删除副本。需单独批准 | 待执行 |
| 错误 PRF | 解锁失败 | 真机上同一凭据的 PRF 是固定的，无法人为制造错误 PRF。真机只能验证"其他 Passkey 被拒"（凭据不符，解锁前就拒绝）。错误 PRF 由自动化测试锁定 | 待执行 |
| P 不对应 A | 拒绝导入，不落盘 | 迁移时故意填另一个测试私钥；该授权会作废，需重新发起 | 待执行 |
| 设备已解绑 | 拒绝授权 | 在中继解绑后点确认 | 待执行 |
| 授权过期 | 拒绝执行 | 手机批准后等待超过 5 分钟再确认 | 待执行 |

首次初始化：

| 项目 | 状态 |
| --- | --- |
| 原钱包 A 身份验证（Session Login） | 待执行 |
| 手机 DeviceApproval | 待执行 |
| Passkey + PRF | 待执行 |
| P 与 A 地址一致，Owner Vault 初始化（加密保存并读回） | 待执行 |
| 双密钥解锁 | 待执行 |
| UAC 验证（绑定同一 planHash 与 nonce） | 待执行 |
| Session Login / Owner Approval / Owner Transaction 三种签名分别验证 | 待执行 |
| 权限更新交易准备完成（READY_FOR_BROADCAST） | 待执行 |

## 已实现与验证边界

- 真实适配器复用已有 `chain.mjs`、`native-permission-core.mjs`、`gov-core.mjs`、`local-wallet-keyfile.mjs` 和安装中的 TronWeb/ethers。没有另写椭圆曲线签名、交易 protobuf 或权限位图算法。
- 默认 dry-run。真实提交同时需要服务端 `V25_ALLOW_BROADCAST=true`、本次请求 `dryRun:false`、当前 Owner 的有效批准及完整交易核验。仅支持 Nile USDT 的 `transfer` 白名单；不提供任意哈希签名或任意合约广播 API。
- 初始化：钱包签名登录 → 完整权限目标/策略/测试转账计划 → Owner 消息批准 → Owner 签权限更新 → 确认链回执/权限回读 → S 实际签名测试转账 → 确认交易与 Transfer 事件 → `STANDING_ACTIVE`。已有完全一致的 business 权限可复用，但仍需新的 Owner 策略批准和实际签名测试。
- 保留 Owner、已有 Active；Witness 等不支持的更新明确拒绝。签名器若已有 Owner/Witness/其他 Active 权限，要求换用新签名器。普通 Active 签名不能代替 Owner 初始化批准。
- 后续执行使用有期限、有白名单、金额/次数/累计上限的 standing policy，不再调用 Owner 交易签名器。每次签名和广播前回读当前权限、核对完整指纹、protobuf/JSON/txID、TAPOS、参数、费用及恢复出的签名地址。
- 初始化批准与每次执行授权分别持久化，记录政策哈希、内部会话 ID、准确参数和有效期。密钥不进入网页、请求体、账本或报告。
- 自有 SQLite/WAL 表与文件，不迁移已有钱包数据库。事务串行化 owner slot、额度和签名 claim；响应丢失只核对 txID，不自动重新签名/广播。保守额度包含初始化测试和失败/未决尝试，避免通过错误分支绕过累计限制。
- 已确认执行失败单独终结为 REJECTED，不能当作成功；未知、缺失或不一致证据保持未决。进程重启后从持久账本核对。
- 浏览器保留未决请求 ID，响应丢失后的重试不生成新转账；切换 dry-run 不能抹掉未决的真实提交。钱包变更/锁定清除本页会话；退出会话会阻止尚未广播的后续步骤。

本地核心/HTTPS/浏览器测试使用合成密钥和链响应夹具。真实 TronWeb protobuf 编码、签名和签名恢复参与测试，但测试中的交易 ID **不是 Nile 实际交易证据**。真实 Nile 公共节点只读网络检查已通过；Owner 权限更新、真实 S 测试交易及真实 TronLink/Android 浏览器仍待执行。

## 运行与首次配置

运行 Node 22.13.1；SQLite 使用与现有资源赞助模块相同的 `node:sqlite`。该 Node 版本会显示 ExperimentalWarning，测试没有隐藏它。先确保当前两个独立包的既有依赖已安装；浏览器测试复用 Monorepo 中的 Playwright 和本机 Chrome。

只读检查，在 `packages/sync-node-tron`：

```powershell
npm.cmd run workflow:v25 -- preflight
npm.cmd run workflow:v25:test
```

V2.5 网页在 `packages/syncnode-v2.4` 启动。V2.4 设备中继仍用同目录的 `npm.cmd start`，两条进程分开运行。开发证书已有时会保留，不会覆盖：

```powershell
Set-Location D:\my-uniswap-interface-main\packages\syncnode-v2.4
npm.cmd run cert
$env:V25_CONFIG = 'D:\my-uniswap-interface-main\packages\syncnode-v2.4\v25.local.json'
npm.cmd run workflow:v25
```

准备一份公开配置 JSON，例如 `v25.local.json`，只放路径和公开设置：

```json
{
  "signerDir": "D:/SyncNodeV25-private/signer",
  "dataDir": "D:/SyncNodeV25-private/ledger",
  "origin": "https://localhost:8785"
}
```

`signerDir`、`dataDir` 必须位于 Git 之外、无 reparse point，访问权限仅属于当前用户。启动时会为指定的独立目录自动创建新的 S（只在不存在时创建），并使用既有的排他写入、ACL 设置和回读校验。已有 S 不会被覆盖。当前实现为 **OS ACL 保护的本地原始密钥文件，并未加密，也未声称硬件保护**。不扫描或读取原钱包 A 的恢复材料。

已有独立签名器可改用 `signerAddress`、`signerKeyFile`，不能与 `signerDir` 混用。可选 `tlsKey`、`tlsCert` 指定正式证书。配置不允许私钥、助记词或密码字段。

默认仅监听本机，广播关闭。服务运行时，在同一 PowerShell 设置相同 `V25_CONFIG` 后执行 `npm.cmd run workflow:v25:smoke`，做只读调用链检查；它要求服务端广播关闭。使用受信任且主机名匹配的证书访问 `https://localhost:8785/workflow/`。原 Android 设备 relay 仍使用它自己的服务/端口与 DEVICE_INFO 白名单。

真实 Nile 验收前，先在页面准备完整计划，核对账户、S、全部权限、限额和测试转账。服务端明确启用提交时，仍在 `packages/syncnode-v2.4` 执行：

```powershell
$env:V25_ALLOW_BROADCAST = 'true'
npm.cmd run workflow:v25
```

此时还需用户在页面勾选本次真实提交并在 TronLink 中批准消息及权限更新交易。账户 A 需自行具有测试代币及费用；不会自动充值或委托资源。权限更新固定费/资源费与转账 `fee_limit` 不同，钱包和节点按链规则计费。

## 有效期、恢复与停用

会话有效期 30 分钟，过期后重新验证钱包消息；这不同于重复授权每笔转账。初始化计划 5 分钟内有效，standing policy 最长 24 小时。到期拒绝签名，不自动放宽权限。

`GET` 状态提供本地额度/阻塞原因；缓存状态不替代提交前的新链上权限检查。出现未决操作时使用页面「核对待确认交易」。核对只查原 txID；在确认失败或确认链已越过交易过期时间前，不释放不确定操作。签名中断且无法证明结果时也不会重新签名。

初始化中断：核对原权限更新/测试转账后继续初始化。若批准已过期或操作已拒绝，先处理全部未决记录，再停用并重新准备批准计划。历史记录保留；不通过删除数据库来重试。

「停用本地工作流」只关闭本地策略，**不删除链上的 Active 授权**。本地策略到期也不会让链上 Active 自动到期；链上撤销必须由 Owner 单独完成。S 的 TriggerSmartContract 权限在链上不能细分为本地代币/收款方/金额策略，这一点在页面完整展示。

多签 Owner 的后端支持收集多份同一批准消息签名及满足阈值的交易签名。当前网页向导只直接连接一个钱包；多签收集仍须通过 API 提交完整签名集合，不会把单个 Active/Owner 签名当作已满足阈值。

## 来源与接口

本轮独立工作流测试 24/24、既有原生权限回归 63/63、V2.4 回归 4/4、原 ZIP 参考测试 15/15 通过。浏览器证据使用合成钱包提供器和内存链，未弹出真实 TronLink 钱包，也未向 Nile 广播。只读 Nile 抽查中，受支持的 TriggerSmartContract 样本通过 protobuf、交易 ID 与区块归属核对；部分不在白名单中的 TransferContract 样本无法重编码，因此继续拒绝，未放宽校验。

会话绑定登录时的完整 Owner 权限指纹；每次受保护 HTTP 请求核对当前链上 Owner，变更即撤销会话。引擎还将会话指纹与初始化批准快照绑定。真实 TronLink、真实 Owner 权限更新、真实链上证明转账及跨网部署仍待执行。TronLink 冻结状态和验收表不纳入此处记录。

原 ZIP 原样保留在 `vendor/syncnode-v2.5-interface-merge/`，仅为参考快照，生产入口不导入其宽松模拟核心。原 `activateIndependentSigner` 对应新 `engine.activateIndependentSigner`，原适配器桥接由 `createTronAdapters` 实现。新 API 显式要求可信会话与持久账本，不维持原任意 signer/broadcaster 注入调用形式。

API：`/api/session/challenge`、`/api/session`、`/api/account`（只读权限）、`/api/workflows`、`/api/workflows/:id` 及其 `activate`、`execute`、`reconcile`、`retire` 子路由。除登录/状态外均需 Bearer 钱包会话；修改请求还需精确匹配 HTTPS Origin。

参考：[TRON 权限模型](https://developers.tron.network/docs/multi-signature)、[TronWeb 消息签名](https://tronweb.network/docu/docs/API%20List/trx/signMessageV2/)。来源、哈希、验证结果和未执行事项见 `docs/v25-merge-validation.json`。
