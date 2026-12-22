# SyncNode Nile 独立交易编排包

源码重编译和历史部署证据：`contracts/nile/TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf/REPRODUCTION.zh-CN.md`。本轮 49 项测试通过；编译执行代码匹配、完整 metadata 尚未匹配，历史区块包含证据可离线核验。

完整链上合约代码存档位于 `contracts/nile/`，包含 USDT 的部署/运行时完整 hex 与二进制、ABI、原始参考源码、节点响应及校验清单；使用 `npm run verify:contract-archive --workspaces=false` 离线复核。目录说明见 `contracts/nile/README.zh-CN.md`。

真实签名/广播验收的独立 TRX、固定 Nile USDT 与权限收紧工具，见 `TRIAL.zh-CN.md`。下文关于默认禁止广播和仅 TRX 的说明仍适用于原 `NileFlow`/`NileNode`；新增工具必须独立显式启动，不能将 USDT 当成 TRX 执行。

钱包证据按用户要求保留真实账户地址和 TIP-6963 UUID。`cache/` 保存本地原始数据并保持 git 忽略；`evidence/` 保存可提交的完整证据。运行 `npm run save:wallet-evidence --workspaces=false` 会保留原始导出逐字节副本，并用 `correctRawWalletExport` 自动更正（版本拆分、legacy `missing`→`declared`、写入本轮宿主核验证据）后生成完整证据与源文件哈希；不连接钱包、不签名、不广播，也不执行 git 提交。该脚本回放的是探测会话 `tronlink-4.11.2-nile-readonly-2026-11-03` 的历史钉扎（扩展版本来源与 4 项核验），重新运行不等于新探测；未来探测须换用新的导出与观察记录。探测页导出同时保存连接返回值、真实账户地址快照和钱包 UUID；未提供的字段保留 null，不能编造。

**R5.42（统一授权门禁）：** 在同一 `src/wallet/` 层接入钉死证据 → `UnifiedWalletAdapter` / `R542AuthorizationEngine` / `R542TransactionEngine`（不另建孤立模块；`realSignatureVerified` 仍为 false 时拒绝生产签道路与日常一键）。说明见 [docs/R5.42-UNIFIED-AUTH.zh-CN.md](docs/R5.42-UNIFIED-AUTH.zh-CN.md)；查询：`npm run r542:evidence --workspaces=false`。

**离线能力审计入口：** `syncnode-security-lab` / `syncnode-v2.4` / `sync-node-tron` 与本包均提供 `npm run wallet:capabilities`，共用本包 schema 1 Capability Registry、统一适配器与 `evidence/TronLink-4.11.2-nile.capabilities.json`。说明见 [docs/TRONLINK-CAPABILITY-INTEGRATION.zh-CN.md](docs/TRONLINK-CAPABILITY-INTEGRATION.zh-CN.md)。不替代各项目实时连接/签名/交易校验。

位置：`D:\my-uniswap-interface-main\packages\sync-node-nile-orchestrator`。Node.js 22+、ESM、TronWeb 固定为 6.5.1。参照现有 `sync-node-tron` 的 Node 测试风格、权限快照、交易检查、Nile 创世块核验；不导入其签名服务、密钥管理或自动授权模块。未改动已有包、根 package.json 或根 yarn.lock。

## 支持范围

这是独立的编排 SDK，包含已解码二维码文本的解析、结构化交易预览、独立权限限制提案、TronLink 签名适配器、节点只读/构造客户端、固化回读和内存链验收。它不包含摄像头扫码界面或现有网页集成。核心依赖 Node 内置 crypto/Buffer，不能直接作为未配置构建的浏览器组件使用；接入界面须通过受控桥接传递明确确认和钱包签名请求，不应把钱包私钥传给服务端。

本包真实广播默认禁用。原 `NileNode.broadcast()` 始终抛错；原 `NileFlow.submit()` 仅调用包内模拟提交函数，不调用注入节点对象的 broadcast，这两个 API 没有启用真实广播的开关。独立验收服务 `tools/serve-nile-transfer-trial.mjs` 以 `enableBroadcast:false` 启动，`/api/broadcast` 固定拒绝，`NileTransferTrial` 自带的直接广播路径在该服务中不可达。默认启动时没有任何真实广播入口；只有显式加 `--enable-nile-broadcast` 启动，才会创建 `NileRelay`（`src/simulation-relay.mjs`）：只提交到固定的 `nile.trongrid.io`，只接受服务端固定账户签名的交易，每笔需先输入 `RELAY <txID> <预期内容哈希>` 入队、再输入 `BROADCAST <txID>` 提交；提交前落盘、超时或响应丢失记为 `submission-unknown` 且不自动重发，靠固化交易/回执/高度回查定结果。签名只保存在被 git 忽略的 `cache/signatures/`，中继队列在 `cache/relay/`。详见 `TRIAL.zh-CN.md`。已有测试仅使用公开一次性测试向量离线签名，未调用真实 TronLink 签名。

v1 支持原生 TRX，金额为整数字符串 SUN；不支持 TRC20、approve、Permit2、任意 calldata、代理转账、owner/witness 更换或多签收集。当前 owner 必须为账户自身的单一密钥、threshold 1。节点必须返回显式 owner/active 权限；缺失时拒绝，不猜测默认权限。权限提案只允许保留 owner/witness、全部 active 槽位/密钥/权重并提高 active 阈值或减少 operations；拒绝增加密钥、减少阈值或扩大可执行操作。提高阈值也可能降低可用性，因此仍需完整展示并单独确认。

## 安装与本地执行

在本目录运行：

```powershell
npm ci --workspaces=false --ignore-scripts --no-audit --no-fund
npm run test --workspaces=false
npm run demo --workspaces=false
npm run probe:readonly --workspaces=false
```

本包自带 package-lock.json 和独立 node_modules。仓库根 `packages/*` 通配符会发现该包，但本次未更新 Yarn 工作区解析/锁文件；上述命令用于独立验证。现有根 TronWeb 安装为 6.0.3，不能作为本包 6.5.1 的验证结果。

## 二维码格式

只接受 JSON 白名单字段，地址可为校验通过的 Base58Check 或 41 前缀十六进制；内部统一为 hex。`expiresAt` 为毫秒 Unix 时间，须在未来 10 分钟内。以下为格式示例，调用者必须填入自己的合法测试地址和未来时间：

```json
{
  "version": 1,
  "network": "nile",
  "asset": "TRX",
  "to": "412222222222222222222222222222222222222222",
  "amountSun": "1000000",
  "expiresAt": 1800000300000,
  "requestId": "example-0001"
}
```

二维码不能携带权限变更、URL 跳转、脚本或自动执行要求。它是未经认证的付款请求，不证明收款人身份；用户必须核对完整地址和金额。相机/二维码解码器仅将文本交给 `parseQR`，解析后不触发签名。

## 调用流程与明确确认

入口 `src/index.mjs` 导出 `NileFlow`、`NileNode`、`TronLinkSigner`、解析和权限策略函数，以及下文钱包能力适配层的全部导出。

1. 创建 flow：`new NileFlow({node, wallet, account, qr})`，只解析并记录扫码预览。
2. 可选地调用 `proposePermissions(target)`。目标必须由独立权限编辑表单提供，不能来自二维码。返回的 proposal 包含 before/after 全量权限、实际 unsigned transaction、费用说明、Nile 身份、到期时间与非原子警示。
3. 界面必须显示完整 before/after 密钥、阈值、operations，以及账户、费用与到期时间。只有用户点击本阶段确认后，才把返回的 `signConfirmation` 传给 `sign(id, confirmation)`。不应把预览返回的确认字符串自动回传。字符串是防串单绑定，不是可信用户手势的密码学证明；宿主负责真实 UI 手势与访问控制。
4. `sign` 在钱包签名前后重新校验账户、网络、权限快照和期限，并核对 JSON/protobuf/txID、单一合约、预期内容及签名恢复地址。用户拒签或异常后停止，不自动重试。TronLinkSigner 使用钱包 `trx.sign`，不使用消息签名绕过交易确认，也不管理私钥。
5. `sign` 返回独立 `submitConfirmation`。再次明确确认后调用 `submit`。当前版本只允许包内内存链模拟；真实节点必定被阻止。签名成功不代表广播成功或链上成功。
6. `reconcile(id)` 从 walletsolidity 读取交易、回执和固化高度，核对 txID、原始字节、签名、执行成功。权限阶段还需固化账户权限与 after 完全相符。缺失回执返回 `{verified:false}`，失败或不匹配阻止后续阶段。没有轮询后台任务或自动重发。
7. 权限 verified 后才能 `proposeTransfer()`。必须重新预览账户、完整收款地址、SUN 金额、费用、实际交易和期限，并再次经过签名确认与提交确认；不会继承权限阶段的同意。也可跳过权限阶段直接提案转账。

完整离线调用示例见 `test/demo.mjs`，内存链见 `src/simulation.mjs`。生产节点只允许固定 Nile HTTPS 地址的特定只读/构造接口，10 秒超时且禁止重定向。钱包侧网络按钱包节点返回的 0 号区块（创世哈希）判定，不比对域名：TronLink 4.11.2 实测使用 `nile.trongrid.io`，但用户可以自定义节点，所以节点地址只记录在上下文里供审计，不参与判断。

## 钱包能力适配层（`src/wallet/`，导出 `@syncnode/nile-orchestrator/wallet`）

浏览器可直接加载（无 Node 内置模块、无裸模块导入），类型见 `src/wallet/index.d.ts`。分层：

| 模块 | 作用 |
| --- | --- |
| `discovery.mjs` | TIP-6963 发现钱包，未公告时回退 `window.tron` / `window.tronLink` / `window.tronWeb`；支持 `AbortSignal`，不请求账户 |
| `catalog.mjs` | 公开能力目录：TIP-1193 provider、RPC、事件、注入 TronWeb、TronWallet Adapter；每项标注效果、是否钱包弹窗、SyncNode 策略 |
| `inspect.mjs` | 运行时探测：只读属性描述符，不调用函数、不触发 getter；RPC 与事件只能标为 `declared` |
| `network.mjs` | 用创世哈希（注入 TronWeb）或 adapter `network().chainId` 识别网络 |
| `registry.mjs` | 按"钱包名@版本/网络"记录 `detected` / `declared` / `verified` / `failed`；`verified` 必须附证据；可导出 / 导入 JSON |
| `signers.mjs` | `ProviderSigner`（注入 TronWeb 或 TIP-1193 provider；`TronLinkSigner` 为其别名）与 `AdapterSigner`（TronWallet Adapter），只有 `context` / `sign` |
| `router.mjs` | `SignerRouter`：仅 Nile 条目、仅 `sign.transaction`，且注册表显示底层函数可用时才交给 `NileFlow` |
| `events.mjs` | 统一 provider、adapter 与旧版 TronLink `postMessage` 事件，可幂等取消订阅 |
| `capability-flow.mjs` | 逐项请求流程：每个目录能力对应一种触发方式（自动只读、事件、构造预览、签名、用户点击、随其他请求、广播关闭）；只记录实际观察到的结果 |

策略固定：`sendRawTransaction` / `sendTransaction` 等广播类为 `blocked`，任何钱包都不能被路由到，逐项流程也没有调用入口（抛出 `REAL_BROADCAST_DISABLED`）。`signMessageV2` / `signTypedData`（注入与 adapter）/ `wallet_watchAsset` 为 `verify-only`：只能由用户点击一次以记录证据，签名由本地服务恢复签名者、与服务端固定账户比对，并连同原文完整保存到 `cache/signatures/`（重复提交不覆盖、校验文件完整性），永不路由给 `NileFlow`，也不广播。`multiSign` 仍为 `unsupported-v1`，同样只可验证、不可路由。`registry.supports()` 只对 `read` / `build` / `user-initiated` / `flow-gated` 返回 true。修改权限是 `AccountPermissionUpdateContract` 交易，钱包只负责签名，因此在目录中是 `build` 能力，不是"钱包可修改权限"。

逐项验证页：验收页 `http://127.0.0.1:8767/` 的「能力逐项验证」区。连接后自动跑只读检查（Nile 创世块、账户、余额、资源、链参数、固化的 USDT 部署交易及其回执、USDT `symbol()`/`balanceOf()` 常量调用、adapter 网络）；事件自动订阅，只有实际收到才记为已验证，早于 adapter 层探测到达的事件会保留到重新探测后写入；勾选确认构造参数后生成 7 种未签名预览（TRX 转账、USDT transfer、权限更新（原样不变）、质押/解锁/代理/取消代理），不签名也不广播。`trx.sign` / adapter `signTransaction` 两个签名通道（`createSigningChannel`）走原有「核对预览 → 勾选 → 点击」的签名流程，服务端接受签名且保存的证据与固定账户一致（`signingResult`）后才记为已验证，adapter 通道须先手动 `adapter.connect`。消息签名、TIP-712、`wallet_watchAsset` 和 multiSign 各自进入独立的证据编排：先生成固定内容，再输入 `EVIDENCE ...` 确认串，钱包只请求一次，签名存入 `cache/signatures/`，不进入 `NileFlow`，也不广播。切网、adapter 连接/断开仍是各自一个按钮。报错和跳过不写入注册表，只有钱包返回错误数据才记为 `failed`。质押、解锁、代理和回收资源在页面单独的「资源提案」区：预览完整交易，输入 `RESOURCE-SIGN` 确认串后只签名，默认不广播，并且不进入二维码 TRX、权限收紧或 1 USDT 的验收状态。适配器来自 `npm run build:adapter-bundle --workspaces=false` 生成的 `tools/vendor/tronlink-adapter.mjs`，服务启动与每次下发都核对清单中的 SHA-256。

多钱包：只装了 `@tronweb3/tronwallet-adapter-tronlink`（开发依赖，用于对齐真实接口与类型）。其他钱包的 adapter 只要满足 `WalletAdapterLike`（`connected`、`address`、`network()`、`signTransaction`、`on/off`）即可用 `AdapterSigner` 接入；聚合包 `@tronweb3/tronwallet-adapters` 会带入 Ledger、WalletConnect 等二十余个依赖，未引入。

实机探测：`npm run inspect:wallet --workspaces=false`，在装有 TronLink 的 Chrome 打开 `http://127.0.0.1:8766/`。页面只会调用两项：「连接」（`eth_requestAccounts`，钱包弹窗）和「读取网络」（0 号区块）。没有签名按钮。导出的 JSON 即该钱包版本在该网络上的能力记录。

## 非原子与故障语义

始终 `atomic:false`。权限修改和转账是不同交易：若第一阶段成功而第二阶段被拒绝、过期或失败，权限仍然保留。没有自动回滚；若将来需要恢复，也必须重新提案、预览、确认、签名并独立验收。不能用合约批量调用或多签收集冒充原生账户权限变更与转账的原子组合。

每个实例有互斥执行锁、阶段顺序与重复提交保护。提交前先记录 submission-unknown，错误后只可回读，不可重新发送。实例记录为内存状态；本包没有跨进程持久化、重启恢复、跨设备二维码去重或分布式锁。因此尚不适合启用真实写入。宿主应在任何未来生产接入前实现持久化 requestId/txID 唯一性、写前日志与恢复策略。

`audit()` 返回包含前条 hash 的复制记录，记录扫码、完整提案、确认、签名 txID、提交、回读与错误。它可检查日志内部一致性，但不是可信时间戳、不可抵赖的用户同意证明或防整体重写的存证。持久化与外部锚定由未来宿主实现。日志包含账户、金额、权限公钥等隐私数据，须由宿主控制访问；日志不记录私钥、助记词或原始签名。

权限更新费来自实时 chain parameters；额外带宽/多签费用明确标记为未估算，未声称能给出总费用上限。内存链不模拟真实资源收费或完整余额账本，其余额变化只用于本地验收。链上验收以固化的确切 TransferContract 和 SUCCESS 回执确认付款，不用易受并发交易影响的余额差推断付款成功。

## 实际验证（2026-11-03，Asia/Shanghai）

本地 Node.js v22.13.1，独立安装 TronWeb 6.5.1。验收结果见 `VERIFICATION.md`。仅连接公共 Nile 节点做创世块、节点版本和固化高度只读探测；没有用测试账户向节点构造、签名或广播交易。真实 TronLink 插件交互与真实链上两阶段执行没有验收，不能将内存链测试称为真实链上成功。

独立服务端签名模块：见 `SERVER-SIGNER.zh-CN.md`，导出路径 `@syncnode/nile-orchestrator/server-signer`。预先批准的 Nile 白名单/额度策略内无需 TronLink 弹窗；签名证据独立持久化。尚未接入网页、生产密钥托管或自动广播。

独立服务端账户落地服务现提供 `npm run demo:server-signer --workspaces=false`（8768，本地 TRX 模拟）和 `npm run serve:server-signer --workspaces=false -- --policy <本地策略路径>`（独立新账户环境密钥，默认广播关闭）。详细配置和限制见 SERVER-SIGNER.zh-CN.md 最新“专用页面和服务已接入”章节。此服务不使用 TronLink，也不替代原 8767 页面。

托管钱包本地版本：`npm run custody:demo --workspaces=false` 在 8769 演示服务端创建新账户、加密密钥库、自动签名与确认中继。管理员可用 `custody:create` 创建正式独立托管账户，`custody:serve` 启动绑定用户的钱包服务，默认关闭真实广播。真实模式需要环境主密钥和独立访问凭据。详见 CUSTODY.zh-CN.md；不从已连接的 TronLink 导出密钥，不是公开多人托管平台。
