# TronLink 4.11.2 / TronWeb 6.5.1 / Nile 能力证据集成

在仓库中分别进入 `packages/syncnode-security-lab`、`packages/syncnode-v2.4` 或 `packages/sync-node-tron`，运行 `npm run wallet:capabilities`。命令只读取仓库内的原始 JSON 文件，输出版本键、历史探测来源、时间与能力状态。独立打包时，这个仓库级命令需要同级的 `sync-node-nile-orchestrator` 源码和证据文件。

- Security Lab 用输出核对钱包探测和模拟验收基线。
- V2.4 用输出核对 V2.5 浏览器钱包接入基线。实际账户连接与 Nile 核对仍由浏览器钱包入口负责。
- SyncNode TRON 用输出审阅签名与执行依赖。实际交易继续使用现有确认与签名校验。
- Orchestrator 保存唯一证据文件，并提供 schema 1 的 Capability Registry 和统一钱包适配器。版本键由钱包、扩展版本、TronWeb 版本和网络组成。

`detected` 表示发现运行时接口，`declared` 表示声明的接口或事件，`verified` 表示 2026-11-03 指定探测会话中有记录的四项观察，`absent-layer` 表示该会话未发现钱包适配器层。`tronWeb.trx.sign` 为 `detected`，`adapter.signTransaction` 为 `absent-layer`。审计输出始终标记 `historicalOnly: true` 和 `realSignatureVerified: false`。真实签名需要当前会话独立产生和校验签名证据。

导入器核对 schema、钱包版本键与发现来源、Nile 完整创世块与链 ID、探测会话、验证清单及逐项状态。来源校验针对仓库内固定历史记录的数据一致性，依赖仓库本身的可信版本控制。

## 离线验证范围（能力证据入口）

相关测试共 **29** 项（Orchestrator 17 · Security Lab 8 · V2.4 1 · SyncNode TRON 3）。三入口 `npm run wallet:capabilities` 只读仓库内 JSON；未联网、未广播、未读取或输出钱包凭据。现有连接/签名/交易仍用各自实时校验。

## R5.43 服务接入

- Security Lab、V2.5 HTTPS 及 TRON 钱包执行服务均提供 `GET /api/wallet/capabilities`。Security Lab 沿用本地会话令牌校验。API 与审计命令共用同一报告生成器，报告中的钱包和 SDK 版本来自历史探测证据。
- 三个项目页面可查看或下载 TronLink 历史能力证据。报告附带四项观察的原文与时间。
- V2.5 钱包页使用 Orchestrator 的 TIP-6963 发现模块；连接后使用共享检查器生成**独立的运行时探测报告**。页面可见的钱包版本来自 Provider 自报，缺失时保持未知。
- 连接时优先请求唯一的 TronLink 宣告 Provider，兼容旧版注入。账户、链和断线事件作废当前会话；Nile 校验对比完整创世块哈希。
- Registry 按探测会话更新条目。**同版本重新探测从本次观察开始，历史 `verified` 状态不会被继承**；`realSignatureVerified` 仍为 `false`。历史重放先核对原始导出摘要，结果只保存在 `cache/`。
- Owner / Active、DeviceApproval、独立签名器及广播走已有服务。历史报告供审计，与实时会话和交易授权独立。

Security Lab 独立压缩包仍可启动。若没有随仓库提供的同级 Orchestrator，能力证据端点返回 503。

## 当前 Windows 验收判断（冻结口径）

**现行主流程已通过离线定向验收**，覆盖：手机批准、Windows 初始化 KeyVault、显式解锁，以及生成待广播的授权计划。最后一次调整后的迁移与浏览器定向复测 **4 项全通过**，Windows ACL **12 项全通过**。

**整体仍未完成验收。**

| 范围 | 最近口径 |
| --- | --- |
| Orchestrator | 161 通过 |
| Security Lab | 98 通过 |
| V2.5 全量 | 100 通过 / 5 失败 |
| TRON Node 全量 | 1027 通过 / 53 失败 |
| 定向：迁移 + 浏览器 | 4/4 通过 |
| 定向：Windows ACL | 12/12 通过 |

剩余失败集中在旧 Passkey/PRF 授权用例；V2.5 全量还包含一项随后定向通过的迁移浏览器用例。

**仍未验证：** 实体 iPhone、真实签名、权限变更、Nile 广播，以及 USDT 链上回执与事件。

### 回归修正（已合入）

- 首次迁移完成后停止交接轮询，避免进度回读覆盖后续授权工作流；换账户时停止旧会话轮询。
- 迁移 Worker 对错误 Owner 的拒绝输出使用固定错误码。
- Windows ACL 使用子进程自带的安全模块，避免从 PowerShell 7 启动时载入错误版本。
- 钱包 Provider 账户、网络或断线事件会使当前适配器的签名调用失效；若旧登录请求在切换后返回令牌，页面会请求撤销该会话。
- DeviceApproval 启动时校验已配置的设备与 Owner 绑定；空绑定表允许后续自动配对，设备完成绑定前无法批准 Owner 操作。
- Windows 迁移状态根据 InitializeOnly 实际进度显示手动操作或自动进度。
- 链下 v3.3 Vault ABI 的 `usedBatchIds(bytes32)` 参数声明与已编译的 TVM getter 一致。
- iOS 源码回归检查当前的粘贴、扫码与相册二维码界面，以及服务端绑定的动态 Owner；Windows 源码检查无法替代实体 iPhone 验收。

### 较早一次 Windows 离线回归（留档）

- Orchestrator 160 通过。Security Lab 98 通过，类型检查通过。
- V2.4 主测试 48 通过。V2.5 全量 94 通过、11 失败。新增证据接口、Provider 切换及浏览器工作流的定向测试通过。
- SyncNode TRON Node 全量 1021 通过、59 失败。钱包页与执行核心定向测试 18 通过。Foundry 离线命令未产生结果并停止。
- 未执行真钱包签名、权限修改或真实广播。

## 变更记录

- 2026-11-19 · 三个项目加入共享离线审计入口。收紧固定证据导入规则，并覆盖错误版本、来源、网络、会话、状态及签名提权字段的拒绝测试。
- 2026-11-19 · R5.43：三服务 `GET /api/wallet/capabilities`；页面可查看/下载历史证据；V2.5 连接后独立运行时探测报告；同版本重探测不继承历史 `verified`；主流程离线定向验收通过，整体验收未完成。
