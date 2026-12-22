# R5.64 — 物理导航 + 生产接口组合

**基线：** [R5.64-STATUS-BASELINE.zh.md](../r535/docs/R5.64-STATUS-BASELINE.zh.md)

## 原则

现场设备准备、模板采集、实测校准与配置生成工具已加入；见 [FIELD-SETUP.zh.md](../r564-physical/FIELD-SETUP.zh.md)。入口 `npm run r564:setup`、`npm run r564:site -- inventory`。现场数据缺失不会生成可执行导航配置。

- 物理导航（`automation/r564-physical`）只做普通 UI；结束后状态为 `NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER`。
- **不得**根据触控报告自动推进 V3 / KeyVault / R5.48 / R5.49。
- Nile Active #3 只读以 `npm run r549:verify-permissions`（经 `automation/r564/nile-verify.mjs`）为准。
- `PRODUCTION_E2E_SUCCESS` 永不由导航报告置位。

## 编排门面

```text
可选 r564:nav → AWAIT_HOLDER
  → 持有人：密码 / 官方导出确认 / 签名批准
  → 既有接口：/api/r537 · owner-vault · /api/r548 · r549:*
  → r564:evidence-check（拒绝对机器人源冒充 V3）
```

代码：`orchestration.mjs`（`planNext` / `assertNoAutoAdvance`）。

## npm 脚本（在 `packages/syncnode-v2.4`）

| 脚本 | 作用 |
| --- | --- |
| `r564:docs` | 打印基线路径 |
| `r564:probe` | 摄像头 + Arduino 探测（无触控） |
| `r564:nav-test` | Python 安全单测（无硬件） |
| `r564:provider-ui-taps` | 门禁式系统 Deep Link / 账户分享继续触控 |
| `r564:evidence-check` | 证据评估（需传入 bundle JSON） |
| `r564:nile` | Nile SoT 包装（= r549 verify） |

遗留 `controller.run` allow 演示：仅当 `SYNCNODE_R564_LEGACY_DEMO=1` 且非生产入口。

**Provider UI 门禁：** 标志 `I_AUTHORIZE_PROVIDER_UI_TAPS_UNVERIFIED`；状态 `PROVIDER_UI_TAPS_UNVERIFIED`；永不 `auto_advance` / E2E。步骤白名单见 `r563_safety.PROVIDER_UI_STEP_ALLOWLIST`。

## 证据

- TronLink 连接：`%USERPROFILE%\SyncNodeEvidence\R564\wallet-connection.json`（`source: TRONLINK_PROVIDER_CALLBACK`）
- 评估器：`node automation/r564/evidence-evaluate.mjs <bundle.json>`

## 审查后证据约束（2026-11-22）

每份阶段记录须保留自身原有 `planHash`、证据 ID 和发生时间；不能把缺失绑定或其他计划记录补绑到当前任务。现有原始生产 JSON 若不带任务哈希，需由生产采集层建立可核验的任务关联后再导入，评估器不会自动补造关联。官方 V3 导出要求显式导出成功状态及允许的来源，不以通用 HTTP `ok=true` 代替。USDT STEP_6 适配要求成功回执、匹配的 Transfer 以及落盘标记；金额为正整数 base units。

`complete=true` 仅代表输入记录通过结构检查；`validationScope=STRUCTURE_ONLY_NOT_CHAIN_ATTESTATION`，`production_e2e_success` 固定 false。真实来源、签名和链上状态仍按既有生产接口独立验证。

物理配置须填写 `tron_address` 与 `tron_signer`（或对应显式环境变量），非 probe 时缺失会在任何硬件动作前停止。`navigation.example.yaml` 中空身份及示例硬件地址不得用于生产验收。

## Owner 签名独立验证

生产 R5.48 签名回传现接入 V2.5 原有 `validateOwnerTransaction`，验证通过后写独立 `wallet-owner-signature-*.json`。该记录绑定 Owner、actionId、planHash 和 txID；不包含私钥。它与仅由客户端报告的 `TRONLINK_PROVIDER_CALLBACK` 连接工件分开保存，也不表示 Provider 此刻仍在线。缺少生产验证器/上下文会在交易下发前失败；REUSE 不会自动产生新的 Owner 签名证据。真实签名必须由持有人在 TronLink 确认，本轮仅完成源码集成与回归测试。

## V2.5 的 Nile approve 与 transferFrom 入口

- `GET /api/r564/live/status` 显示适配器配置、广播开关和当前运行状态。状态探测不会证明链上验收通过。
- `POST /api/r564/live/run` 使用 V2.5 的同源限制和 Owner Bearer 会话。请求应包含 `network: "nile"`、`owner`、`spender`、`recipient`、字符串类型的 `amount` 或 `amountBaseUnits`。仅允许固定的 Nile USDT，`recipient` 必须是 Owner，`spender` 必须是 V2.5 配置的独立签名器。
- 运行还要求当次请求明确填写 `approveBroadcast: "I_CONFIRM_NILE_APPROVE_TRANSFERFROM"` 和一致的 `confirmOwner`、`confirmSpender`、`confirmRecipient`、`confirmAmount`。Owner 须在 Nile WalletConnect 会话中审阅并签署 approve。
- 广播需要 V2.5 公共配置显式设定 `liveNile: true`，以及服务进程的 `V25_ALLOW_BROADCAST=true` 和既有 R5.2 启动门禁。默认保持关闭。已启用时，旧的 `/api/r563/managed/run` 共用同一套门禁和恢复账本。
- 恢复账本位于 V2.5 `dataDir/r564-nile-recovery.sqlite`。提交结果不明时，使用同一计划再次调用以查询原交易 ID。服务持久化交易 ID 后不会重发该步骤。长期未出回执的记录需要核对原交易与额度后再处理。
- 证据默认写入 `%USERPROFILE%\SyncNodeEvidence\R564`，可用 `R564_EVIDENCE` 覆盖。既有 `R563_EVIDENCE` 可作为后备。文件同时记录两笔交易所在的已确认区块。重复请求会核验磁盘文件的摘要和交易绑定，文件丢失或修改时拒绝返回成功。
- 自动化验收使用本机模拟链、WalletConnect 请求和临时磁盘证据。实体钱包和 Nile 链上验收须另行执行。

## 官方钱包与共享会话证据

Windows 启动脚本让 V2.4 与 V2.5 使用同一个 `SYNCNODE_WALLET_SESSION_DB`。默认位置在 SyncNode 数据根目录的 `wallet-sessions/sessions.sqlite`。分别启动时，两端应使用同一个私有绝对路径。V2.5 验证 Owner 的登录挑战后写入账本，V2.4 可按 Owner 查询。账本保存签名摘要和权限指纹，浏览器会话令牌留在 V2.5。V2.5 退出、Owner 权限变更、过期和 V2.5 重启都会使相应记录退出有效会话列表。

- `GET /api/walletconnect/config` 返回锁定的 SDK 目录。浏览器包构建会校验实际安装的官方组件以及 AppKit 自己的 WalletConnect 版本。
- `GET /api/session/evidence` 使用当前 V2.5 Owner 会话。账本已启用且登录绑定到服务端 WalletConnect 配对时，返回已批准配对和已验证登录的记录。浏览器直接使用 AppKit 时，V2.5 可独立验证 Owner 签名，服务端配对字段为空。
- V2.4 的 `GET /admin/wallet-sessions/:owner` 使用既有的 V2.4 管理鉴权，返回同一账本的有效会话证据。
- `GET /api/r564/live/evidence?spender=<地址>&amount=<最小单位>` 使用 V2.5 Owner 会话，从现有恢复账本读取该 Owner 的两笔交易证据，并校验磁盘文件摘要。该请求可在广播关闭时核对已有证据。

现场验收应分别记录手机系统打开钱包、用户解锁、进入钱包主页，以及 WalletConnect 会话批准。原生钱包内部的密码结果和主页画面无法通过 WalletConnect 会话读取，账本会显示未知。真实 Nile 交易验收使用已确认区块和回执对应的交易 ID。
