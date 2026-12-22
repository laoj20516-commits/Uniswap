# 实际验收记录

当前广播能力说明（2026-11-03 更新）：专用验收服务以 `enableBroadcast:false` 启动，`/api/broadcast` 固定拒绝；默认启动没有真实广播入口。`--enable-nile-broadcast` 现在只创建 `NileRelay`（固定 `nile.trongrid.io`、固定账户、每笔 `RELAY` + `BROADCAST` 两次确认、提交前落盘、不自动重发）；原 `NileNode` 和 `NileFlow` 继续始终禁止真实广播。新增 8 项测试：NileRelay 缺开关/模拟节点/非固定节点/缺固定账户均拒绝创建；缺或错的确认不提交；对固定节点仅提交一次并经固化回读验收；响应丢失后重启不重发并回查成功；非固定账户拒绝；模拟队列不能以真实模式重开；验收状态 `relayed` 的确认绑定、禁止取消、回读验收与过期解锁。全套 91 项测试与类型检查通过；临时去掉 BROADCAST 确认、固定账户检查、启动开关检查和过期宽限期后对应测试失败，恢复后通过。真实中继广播尚未执行。签名（消息、TIP-712、交易）由 `src/signature-store.mjs` 恢复地址、与服务端固定账户比对后完整保存到 git 忽略的 `cache/signatures/`。下文较早记录中提到的可选广播开关已过时。

能力逐项请求流程（2026-11-03）：目录 50 项能力全部映射到一种触发方式；广播类 2 项没有调用入口（`REAL_BROADCAST_DISABLED`）。新增 `verify-only` 策略（消息签名、TIP-712、`wallet_watchAsset`），与 `unsupported-v1` 一样永不路由。新增 16 项测试，用公开一次性测试私钥做真实密码学签名（signMessageV2、TIP-712、带 Permission_id 的 multiSign）并经服务端恢复签名者，覆盖错误私钥判为失败、拒签不重试、篡改交易拒绝、报错不写注册表、页面卸载中止只读检查、未收到事件保持 `declared`。全套 68 项测试与类型检查通过；临时植入“报错写入注册表”和“去掉广播拦截”两处缺陷后对应测试失败，恢复后通过。验收服务已以广播关闭方式重启（实查 `broadcastEnabled:false`，适配器 SHA-256 与清单一致）；HTTP 冒烟：新增模块均返回 200，`/api/verify-signature` 对测试向量恢复出正确地址，不支持的签名类型返回 400，无 token 返回 403；无钱包浏览器中能力表渲染 50 行，广播 2 行仅显示“固定关闭”。真实 TronLink 上的逐项请求尚未执行；本轮无签名、无广播、无 Git 提交。

源码复现与历史证据新增验收（2026-11-03）：补齐 10 份验证项目源码并用固定官方历史编译器本地编译，14646 字节运行时执行部分、初始化执行部分、构造参数和 ABI 匹配；完整 metadata 不匹配，严格全字节校验按预期返回退出码 2，未伪造整段精确复现成功。历史部署区块 7086002 的两个端点固化记录、完整交易 Merkle 叶子、区块头哈希及签名均可离线核验；不声称完整共识链或历史状态树证明。49 项测试与类型检查通过；原始归档 19 项哈希及新增研究 25 项哈希检查通过。完整记录见 `contracts/nile/TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf/REPRODUCTION.zh-CN.md`。本轮无新签名、广播或 Git 提交。

新增真实写入验收准备阶段：本地 45 项测试和类型检查通过；独立工具支持 TRX、固定 Nile USDT 的 1 USDT 和权限收紧。用户指定的代币合约及附件字节码已经只读核实；本地账户当时持有 100 Nile USDT、0 TRX，且截图仅为当前权限，因此仍需明确收紧目标并具备支付费用的测试 TRX。未开展真实签名/广播。详见 `TRIAL.zh-CN.md`；既有只读证据不自动升级为签名验证成功。

日期：2026-11-03，Asia/Shanghai。

交付目录：`D:\my-uniswap-interface-main\packages\sync-node-nile-orchestrator`。

- 已参考 `sync-node-tron/package.json`、`native-permission-core.mjs`、`native-account-core.mjs`、`native-permission-service.mjs`、`v33-network.mjs`、广播锁模块，以及 `tron-policy` 依赖与 Node 客户端测试。
- 独立安装：Node.js v22.13.1；TronWeb 实际安装 6.5.1；package-lock.json 已生成。未执行依赖安装脚本。根目录原有 TronWeb 为 6.0.3，未替换。
- `npm run test --workspaces=false`：退出码 0；20 项通过、0 失败、0 跳过；本次报告测试耗时约 1.47 秒。
- 两阶段模拟：权限先签名、单独确认模拟提交、固化模拟回读；再预览并独立确认转账。最终两阶段 verified、simulated=true、atomic=false。完整审计日志可通过 `node test/demo.mjs` 生成。
- 安全失败路径：非法 QR、额外权限/脚本字段、非 Nile、危险金额、过期、owner/密钥修改、权限扩大、拒签、网络/账户切换、权限快照变化、protobuf 不一致、多合约、钱包替换交易、无效签名、重复/并发操作、取消、回执缺失/失败/串单、未固化、权限回读不符、owner 多签账户均有测试覆盖。
- 原 API 禁止广播验收：`NileNode.broadcast()` 始终拒绝；对 `NileFlow.submit()` 即使提供自定义 broadcast 回调且完成两次确认，该回调调用次数仍为 0，只有包内内存链可模拟提交。此测试不覆盖后来新增的可选真实广播验收路径。
- 只读 Nile 探测：退出码 0。创世块 `0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc`；节点报告版本 `4.8.2.4.PQ1_build1`；当时固化高度 `72371697`。探测仅调用公共节点的创世块、节点信息及固化区块接口。

以上测试不是实际链上权限更新/转账验收。未启动现有包中的签名、解锁、赞助、部署或代理服务；未读取账户密钥文件、未调用真实钱包签名、未广播任何真实交易，也未动用资产。没有运行整个大型仓库的测试；验证范围是新增独立包。

## 钱包能力适配层（2026-11-03 追加）

- `npm run test --workspaces=false`：31 项通过（原 20 项 + 钱包层 11 项），0 失败。
- `npm run typecheck --workspaces=false`（TypeScript 5.9.3）：退出码 0；`test/types-check.ts` 确认真实 `TronLinkAdapter` 可赋给 `WalletAdapterLike`，且路由器类型拒绝广播类需求。
- 适配器目录与真实 `@tronweb3/tronwallet-adapter-tronlink@1.3.0` 原型逐项比对通过（仅读原型，不实例化，避免其检测定时器）。
- 植入缺陷验证：令 `assertNile` 恒放行、或将探测改为 `typeof target[name]`（会触发 getter），分别导致网络与探测相关测试失败；已还原。
- 浏览器冒烟：`tools/serve-wallet-inspector.mjs` 页面在内置浏览器加载全部模块；注入假 TIP-6963 钱包（Nile 创世、`api.nileex.io`）后，发现、连接、读取网络、探测、记录均正常；假钱包实际被调用的仅有 `eth_requestAccounts` 与 `getBlockByNumber`。

## 真实 TronLink 只读探测：已完成（2026-11-03 05:17，Asia/Shanghai）

状态：TronLink 4.11.2，Nile 创世块核验通过；无签名、无广播、无交易。

- 环境：Chrome 本机配置，TronLink 扩展 4.11.2（版本取自扩展 `manifest.json`，页面无法读取），注入 TronWeb 6.5.1，通过 TIP-6963 发现（`rdns` = `org.tronlink.www`）。
- 用户在 TronLink 弹窗中同意连接 `TCbZ6avoQM3isTbw1AbyU5598aze5aibwd`；未签名、未广播、未发起任何交易。
- 钱包节点：fullNode / solidityNode 均为 `https://nile.trongrid.io`；0 号区块哈希与 Nile 创世一致（chainId `0xcd8690dc`）。此前"TronLink 的 Nile 可能使用 `api.nileex.io`"的推测，在此版本上不成立。
- 结果（键 `TronLink@4.11.2+tronweb.6.5.1/nile`）：已探测到 22 项，仅文档声明 9 项，已验证 4 项（`eth_requestAccounts`、provider `accountsChanged`、旧版 `postMessage connect`、`getBlockByNumber`），adapter 层 14 项不适用（直接使用注入的 provider）。`tronWeb.trx.sign` 为**已探测到、策略允许路由，但未经真实签名验证**（注册表状态 `detected`，不是 `verified`）；`sendRawTransaction`、`sendTransaction`、`signMessageV2` 都探测到了，但策略为 `blocked`，不可路由。
- 证据保存策略已按用户明确要求更新：`cache/` 原始文件完整保留真实地址和 TIP-6963 UUID，继续忽略版本控制；`evidence/syncnode-wallet-capabilities.raw.json` 是原始导出的逐字节副本，`evidence/TronLink-4.11.2-nile.capabilities.json` 由 `correctRawWalletExport` + `npm run save:wallet-evidence` 从该原始导出自动更正生成（版本拆分、legacy `missing`→`declared`、写入本轮宿主核验证据），不做占位替换，允许进入版本控制。`realSignatureVerified` 仍为 false。旧脱敏副本已由完整证据取代。
- 版本钉扎与 4 项宿主核验绑定探测会话 `tronlink-4.11.2-nile-readonly-2026-11-03`（`observedAt` 2026-11-03 05:17 +08；扩展版本来源为 Profile 5 的 `manifest.json`）。`provenance.probeSession` / `verificationSource` / `scope` 标明：重新运行 save 只是回放该次历史更正，**不是**新的钱包探测或新的验证结果；未来探测须使用各自的导出、版本来源与观察记录。
- 原始导出暴露两处问题，已修复并加测：把注入的 TronWeb 版本当成钱包版本（现拆为 `version` 与 `tronWebVersion`）；旧版 `postMessage` 事件被标为缺失，实际仍会推送（现标为 `declared`，页面观察到即记为 `verified`）。`correctRawWalletExport` 覆盖上述更正路径；修复后连续运行测试均通过；TypeScript 检查退出码 0。
- 仍未验证：`wallet_switchEthereumChain`、`chainChanged` / `disconnect` 事件，以及真实 `trx.sign` 签名。本轮不开展签名测试。

当前限制：没有摄像头/网页界面，Node 核心不能直接无配置装入浏览器；只有原生 TRX 和收紧 active 权限；owner/witness 保留，现有 owner 须为本账户单签；无跨进程持久化、重启恢复或跨设备请求去重；没有总费用估算；没有真实 TronLink 版本联调。相关接入约束、确认边界与非原子失败语义详见 README.zh-CN.md。

服务端中继本地模拟追加验收（2026-11-03）：新增 SimulationRelay，验证每笔确认绑定的 txID 与提案哈希、交易原文及当前 owner 签名权限；独立目录持久化队列、按 txID 去重，提交前落盘 submission-unknown，超时不自动重发，重启后通过固化交易及回执回读确认。新增 5 项本地测试，包括过期拒绝、真实传输拒绝、队列恢复、只读超时、提交成功但响应丢失后的恢复。npm run test --workspaces=false：83 通过、0 失败；npm run typecheck --workspaces=false：退出码 0。只用了公开测试密钥与内存模拟链，没有真实钱包签名、真实广播或 Git 提交。未接入验收网页，真实广播仍关闭。

独立服务端账户签名追加验收（2026-11-03）：新增 src/server-account-signer.mjs 与 7 项测试。仅使用公开一次性测试密钥，在内存链上离线签名，未使用聊天披露密钥。独立账户、Nile、收款白名单、单笔金额/费用策略、策略有效期和累计次数限制；签名前落盘预留次数，相同请求幂等，未知结果不自动重签。签名证据保存于独立 TrialJournal，不扫描 cache/signatures，不调用真实广播。新账户尚未配置，未增加网页接口或启动后台签名进程。全套测试 98 通过、0 失败，类型检查退出码 0。没有真实签名账户操作、真实广播或 Git 提交。

服务端独立账户落地接入（2026-11-03）：新增 ServerSigningWorkflow、createSigningHttpServer、8768 独立页面和专用启动器。网页只提交付款字段，构造交易必须精确匹配请求；自动签名保存后展示证据，再由每笔页面确认进入中继。默认真实签名服务关闭广播；显式启动参数可启用 Nile 中继，但仍必须逐笔确认。离线模拟支持 TRX；真实签名分支支持 TRX 和固定 Nile USDT，真实账户和密钥尚未配置。新增 5 项工作流/HTTP 集成测试，覆盖请求构造篡改、未经确认不提交、重启恢复、重复提交去重、白名单与额度、余额不足、HTTP 同源和 token。全套 103 通过，类型检查退出码 0。HTTP 页面实测 200，公开测试账户模拟进程已启动，但最后一次更新后的重启操作被自动审批检查拒绝，因此需要手动重启以加载全部最新修改。没有真实账户签名、真实广播或 Git 提交。

托管钱包追加验收（2026-11-03）：新增 CustodyVault，随机创建专用用户账户，HKDF-SHA256 派生密钥及 AES-256-GCM 加密保存。元数据含用户/钱包绑定并纳入认证，无网页私钥上传、私钥导出或 TronLink 私钥提取接口。新增管理员创建命令和 8769 专用服务，真实模式强制访问凭据登录，15 分钟 HttpOnly/SameSite 会话、登录限速、同源/Host/token 检查。每个实例绑定一个用户钱包，真实广播默认关闭且启用后仍逐笔确认。新增 6 项测试覆盖密文重开与签名、错误主密钥、篡改密文/用户归属、跨用户/跨实例拒绝、登录限速以及完整策略签名/中继模拟。全套 109 通过、0 失败，类型检查退出码 0，页面脚本语法校验通过。8769 临时演示已启动，mode=simulation、realBroadcastEnabled=false；HTTP 200，完成 1 笔 1 SUN 的纯内存模拟签名/确认/回读，finalState=verified 且证据已保存。没有导入用户私钥，没有真实节点请求、链上广播或 Git 提交。该演示是临时账户，禁止充值；生产主密钥、访问凭据与正式托管账户尚未配置。

已有账户本机导入追加（2026-11-03）：新增 CustodyVault.importFromEnvironment 与 custody:import 命令；预期地址与私钥派生地址必须一致，使用现有 AES-GCM 密钥库，无网页私钥上传和私钥命令行参数。公开测试向量离线验收，110 项测试通过、类型检查退出码 0；未执行真实用户密钥迁入、真实账户签名或广播。此前泄露账户的签名拒绝规则保持不变。
