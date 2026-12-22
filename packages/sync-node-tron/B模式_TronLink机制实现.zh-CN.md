# B 模式：TronLink 机制实现与验收边界

实现基线：沿原封装、原凭据、原 EOA 的链路完成，不用新建凭据替代

本次按用户要求，将 B 模式的设计基准明确为 TronLink 风格的主密钥/keyring 双入口。原 PRF Vault 文件和实现保留兼容研究，本次新增的 TRONLINK 来源入口不调用 PRF，也不将 PRF 支持作为启用条件。

## 密钥链路

```text
密码 → K = hex(SHA256(UTF8(password) || UTF8("<trlk>")))
                                                     ↓
Passkey UV 断言 → userHandle → W → 解 passkey_vault → 同一 K
                                                     ↓
               PBKDF2-SHA256(K_utf8, salt, 10000) → AES-256-GCM 解 keyring
                                                     ↓
                          提取 A 的原 P → 派生地址等于 A → 内存签名器
```

本地服务使用用户已主动导入、已绑定原地址的 TRONLINK 密文快照。不会自动扫描扩展存储，不调用扩展私有消息接口，也不复用扩展凭据。

## 术语：keyring 记录与密文快照

- **TronLink 的 keyring**：不是一个单独的文件，而是 TronLink 存在浏览器扩展存储（`chrome.storage.local`）里的一条记录，键名为 `keyring`，值是加密后的钱包数据（`browser-passworder` 密文：`data`、`iv`、`salt`）。这条记录实际写在 Chrome 用户目录 `…\<Profile>\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec\` 下的一组 LevelDB 数据库文件里，与 `passkey_vault` 等其他记录混在同一个数据库中（详见 `TronLink-解锁实现流程与验证.zh-CN.md` §2.1）。
- **SyncNode 的密文快照**：导入时由本机工具从数据库的一致副本里读出 `keyring` 记录，把它的 `data`、`iv`、`salt` 连同公开字段另存成一个真正的 JSON 文件，默认名 `local-wallet-tronlink-keyring.json`，位于实例的 `keys\` 目录。公开字段包括原地址 `owner`、密文摘要 `ciphertextSha256`、来源 `source.profile` / `source.extensionId`、导入时间 `importedAt`。快照只含密文和公开信息，不含口令、K 或私钥。
- 下文的「解密 keyring」「导入快照」都指 SyncNode 读取这个快照文件。服务运行时只读快照，不打开 Chrome 的 LevelDB；TronLink 之后修改了自己的记录，快照也不会自动跟着变，两者的 `ciphertextSha256` 是否一致就是判断依据。新增的 `<快照>.passkey.json` 和 `<快照>.original-envelope.json` 同样是 SyncNode 自己的文件，放在快照旁边。

## 编码与兼容性

现有 keyring 的 K 编码、PBKDF2 10000、32 字节 salt、16 字节 IV、16 字节 GCM tag 沿用现有实现。新增 `passkey_vault` 以 browser-passworder 风格加密 JSON 字符串形式的 K。

原逆向文档只写 `W=sha256(userHandle+salt)`，没有给出拼接编码的完整逐字节向量。本次 SyncNode 新格式固定为：原始 32 字节 userHandle 拼接原始 32 字节盐，SHA-256 后取小写十六进制 UTF-8 字节，作为 browser-passworder 口令。格式标识 `sha256-raw-userHandle-raw-salt-hex-v1`。

这是遵循文档链路的 SyncNode 独立封装格式；尚未证明与 TronLink 4.11.2 自身 passkey_vault 逐字节兼容。不导入或宣称能使用 TronLink 原有 Passkey。要声称原扩展格式互操作，仍需实际源码中的编码和已授权的互操作测试向量。

WebAuthn 标准不将 userHandle 定义为保密密钥。因此本实现不宣称与 PRF 的安全保证相同；获得 userHandle、盐与密文者可以离线计算 W。程序不将 userHandle、W、K、P 持久化到本次新增记录或审计日志，但这不构成对客户端/认证器环境的绝对保密保证。

## 首次启用

1. 使用已配置 TRONLINK 来源的本地测试实例，禁广播启动；本次不自动创建或更改真实实例。
2. 打开该实例 `/local-wallet`，用原钱包密码解密已导入 keyring，核对 A 与当前 owner 权限。
3. 点击“启用通行密钥解锁”。管理请求需要当前解锁会话和 CSRF。
4. 生成随机 32 字节 user.id，创建 SyncNode 自己的 ES256 可发现凭据，要求用户验证；不要求 PRF。
5. 验证注册响应后，再做一次真实 WebAuthn 断言；检查 origin、rpIdHash、challenge、UV、签名和返回 userHandle 与本次注册标识一致。
6. 用 W 封装内存 K，立即解封自检，通过后以受限 ACL、排他不覆盖方式写入 `<原快照路径>.passkey.json`。
7. 新文件只含密文、盐、凭据公钥/ID、初始计数器、网络上下文中的 owner/sourceVersion、RP ID 和 origin；不存 userHandle 或密钥明文。启用本身不签交易、不广播。

## 重启与日常使用

重启始终锁定；旧进程会话不能恢复签名器。用户可选密码或通行密钥解锁。Passkey 路径先验证本次单次挑战，再取返回的 userHandle 推导 W、解封 K，然后经过与密码入口相同的 keyring 解密、地址与 owner 权限核对、会话和审计记录流程。

解锁后不会自动付款。每笔转账仍需单独点击确认，沿用现有计划摘要、会话授权、身份租约、费用/交易字节校验、先落库后广播和结果未知恢复逻辑。

用户锁定、退出、TTL、配置/快照变化、租约丢失和进程退出时停用签名器并清空可控 K 缓冲区。JavaScript 字符串和运行时内部副本无法保证绝对擦除。注册/解锁挑战不落盘，5 分钟失效，失败尝试限流；锁定不能被在途异步解锁复活。

密码入口独立于新 Passkey 文件；凭据丢失、文件损坏、origin 迁移或导入快照更换时不能自动回退到其他账户/其他密文。当前版本拒绝覆盖已有绑定，更换/撤销凭据与跨设备迁移需要另行设计并验收。认证器不返回 32 字节 userHandle 时停止，不使用替代公开字段。

凭据计数器初始值保存在启用记录中，后续递增值仅在当前进程中维护；跨进程防重放依赖随机、单次且不持久化的挑战，不宣称具备持久化的克隆计数器检测。

## 接口

| 接口后缀（/local-wallet/passkey/） | 权限 | 用途 |
| --- | --- | --- |
| register/options | 解锁会话+CSRF；本次必须密码解锁 | 注册挑战 |
| register/verify | 解锁会话+CSRF | 验证注册并生成绑定断言挑战 |
| bind/verify | 解锁会话+CSRF | 验证断言并持久化封装 K |
| cancel | 解锁会话+CSRF | 清理暂存挑战 |
| unlock/options | 本机同源请求 | 单次解锁挑战 |
| unlock/verify | 本机同源请求+有效 WebAuthn 断言 | 解封 K 并创建解锁会话 |

普通 `/auth/login` 不适用于 TRONLINK 来源，避免只获得登录会话却没有解密钱包。解锁入口经过现有 Host、Origin 和请求大小门禁；HTTP 不接受原始 K 或任意私钥签名指令。

## 验收

自动化测试使用合成原账户、软件构造的真实 ES256 注册/认证数据及生产 SimpleWebAuthn 验签器，不用“恒返回通过”的验签桩。覆盖两种入口得到相同 K/A、重启锁定、原地址签名器恢复、错误 origin/RP/UV/签名/挑战/userHandle、重放、密文篡改、来源不匹配、绑定不可覆盖、锁定期间异步解锁和路由门禁。

软件测试通过不等于真实认证器或 Nile E2E 已通过。仍需本人在支持可发现凭据的真实认证器上完成：密码解锁→注册/绑定→锁定→Passkey 解锁→进程重启→再次解锁→明确授权 Nile 测试转账→核对回执与来源审计；广播须另有明确授权。原 35 项验收不得因此整体改为 PASS，主网保持 NOT APPROVED。

## 原版封装互操作补充（TronLink 4.11.2）

本轮已读取本机安装的 4.11.2 公共程序代码，未读取真实钱包数据库。原文公式的编码现在得到源码确认：断言 userHandle 先转为 64 位十六进制文本，salt 也以 64 位十六进制文本存储；`SHA256(UTF8(userHandleHex + saltHex))` 的小写 hex 文本作为 browser-passworder 口令 W。此前的 raw-byte SyncNode 独立格式保持原版本，不静默更换算法。

新增 `local-wallet-tronlink-original-envelope.mjs`：严格解析扩展存储里的 `keyring`、`passkey_vault`、`passkey_tronlink_salt`、`passkey_credential_id`、`passkey_credential_public_key`（P-256 SPKI 公钥）五条记录（它们是同一个 LevelDB 数据库里的五个键，不是一个文件里的五个字段）；兼容 Chrome JSON 字符串包装；按原规则解封 K，解密原 keyring 并核对原 EOA。另提供原格式封装辅助函数用于双向验证，不写回扩展。

`loadOriginalTronlinkEnvelope` 是显式本地读取入口，要求 Chrome 已关闭，只在受限、一致性校验的数据库副本上读取上述五条记录，失败不做 raw-scan/旧值回退。本轮只在合成数据库测试它，未运行于真实钱包 Profile。

`tl-original-envelope-oracle.mjs` 固定公共程序文件的 SHA-256，只载入原版 browser-passworder 与字节转换模块，并在纯内存环境执行原版 passkeyCreate/passkeySignIn 方法。合成向量已通过原版→SyncNode、SyncNode→原版和相同测试账户三项检查，保留公开源文件与方法 hash，未打包原扩展代码。

这些结果证明指定 4.11.2 编码的加密封装互操作，不证明原有真实凭据已被调用。原凭据 RP ID 为扩展 ID，原扩展的认证 helper 运行在该扩展来源；现有 tab API 不开放内部 Passkey 动作。当前网页扩展 API 路径状态为 BLOCKED，原因 OFFICIAL_BRIDGE_UNAVAILABLE；不能用新建 localhost 凭据、重放旧断言或修改扩展身份冒充成功。独立原生客户端等其他路径不在该已验证结论内，须另行核实平台授权机制与真实设备行为，不能据此断言所有平台路径都不可能。

因此当前仍是：原封装加密格式兼容 TESTED；原凭据网页接入 BLOCKED；真实原钱包/原凭据的整体闭环未 VERIFIED。

## Windows 原生授权通道（2026-11-01）

此前 BLOCKED 结论限定于 WEB_EXTENSION_API，仍然成立。本轮新增独立 Windows 原生客户端通道，不修改扩展、不冒充扩展网页来源，也不新建或导出凭据私钥。

### 授权链路

`用户显式导入原版加密封装 → 原凭据按钮 → SyncNode 本机确认窗 → WebAuthNAuthenticatorGetAssertion（原 RP ID、原 credential ID、UV required）→ 原公钥验证本次断言 → 原 userHandle 解原 passkey_vault → K 解原 keyring → 原地址 A 验证 → 原有内存签名器/会话/租约`。

这里的原生客户端是新的受信任组件。它请求原 RP ID `ibnejdfjmmkpcnlpebklmnkoeoihofec`，但 clientDataJSON 的 origin 如实固定为 `syncnode-native://original-tronlink`，不伪造 `chrome-extension://...`。这不是普通网页跨 RP 调用 WebAuthn，也不是原扩展给网页开放权限。Windows 与凭据提供方是否允许该原凭据在此原生客户端完成操作，必须以真实设备结果为准。

### 组件和接口

- `scripts/native/SyncNodeOriginalPasskey.cs`：Windows SDK WebAuthn P/Invoke；先本人点击 SyncNode 授权，再由系统完成 UV。API 只调用已有凭据断言，不调用创建、枚举或私钥导出。编译为受限临时目录里的进程，IPC 走继承管道，不经命令行传递响应，不保存断言/userHandle。
- `scripts/local-wallet-original-native.mjs`：原封装导入记录、原生进程调用、挑战/来源/RP/公钥/UV 验证、限流、单请求、90 秒超时和锁定代际检查；验证后共用原 runtime。原封装变化使服务停止签名，须重启核验。
- `POST /local-wallet/original-passkey/unlock`：只接受空对象；不接受网页提交的 userHandle、原始 K、断言、RP ID 或挑战。使用已有 Host/Origin/Content-Type 门禁；原生窗口和 UV 之前不能创建解锁会话。
- `scripts/local-wallet-original-passkey-import.mjs`：本机显式预览/导入，只保存密文和公开凭据元数据，绑定已经配置的 keyring 源版本。存在不同文件时拒绝覆盖。
- `scripts/local-wallet-original-native-probe.mjs`：只探测系统 API 和结构布局，不调用认证器认证。

### 本人设备验收步骤

1. 先运行只读能力探测：`node scripts/local-wallet-original-native-probe.mjs`。
2. 选定一个已有、经用户主动导入的 TRONLINK 测试实例，停止其服务；完全关闭该钱包 Profile 的 Chrome（含后台）。不要自动终止进程。
3. 预览：`node scripts/local-wallet-original-passkey-import.mjs --snapshot "<该实例已配置的 keyring 快照绝对路径>" --profile "Profile 29"`。Profile 只是示例，必须由本人核对。
4. 确认来源和原地址后，使用相同参数加 `--confirm`；只有这一命令会读取所选原数据库的一致副本并保存 `<快照>.original-envelope.json`。不解密、不认证凭据、不广播。与已有快照密文不一致则停止，不偷偷换原地址或原密钥来源。
5. 禁广播启动该测试实例。导入或修改原封装后必须重启服务。打开 `/local-wallet`，确认原地址和网络，点击“使用原 TronLink 凭据授权”。
6. 核对 SyncNode 原生窗口显示的原地址和解锁用途，点击授权，再完成 Windows Hello 或安全密钥 UV。取消、提供方拒绝、找不到凭据、缺失 userHandle 时保持锁定，不回退到新建凭据。
7. 页面只返回原地址和解锁状态；验证 unlockMethod=ORIGINAL_NATIVE_PASSKEY，随后锁定、退出、重启并复测。解锁不等于交易授权。
8. 只有另获明确广播授权后才做 Nile 最小金额真实交易及回执/来源审计；本轮未执行。

### 已验证与未验证

原生 C# 客户端在本机实际编译，系统 API 探测成功，结构布局与 Windows SDK 一致；探测报告 UI 未显示、凭据未访问。新增自动化测试用软件生成的真实 ES256 签名验证拒绝路径，不替代真实 Windows Hello/安全密钥。

本轮不主动导入真实 Profile，不自动触发本人凭据认证，不改变 R2/R3，不把 35 项产品验收整体提升，也不标记产品 VERIFIED。该原生客户端尚未作为签名生产安装包发布；真实原凭据是否可用、重启闭环和设备兼容性仍需按以上步骤验收。
