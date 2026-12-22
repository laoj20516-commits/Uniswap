# SyncNode V2.4 本地集成

**新用户手机入口（已冻结 · 方案 C）：** iPhone Safari 打开 Funnel `https://syncnode.tail99c1b6.ts.net:8443/pwa/`（Zero IPA）。**完全动态 Owner**：不内置默认钱包；Owner 由 Windows 绑定 + 设备签名 `/api/owner-backup/target` 下发。步骤见 [新用户首次使用](docs/NEW-USER-FIRST-RUN.zh-CN.md)。不另建通信系统；广播保持关闭。

本地接口接入前先运行 `npm.cmd run integration:preflight`；此命令不读取密钥或启动签名器。中文边界与操作说明见 [本地集成准备](docs/LOCAL-INTEGRATION.zh-CN.md)，本轮测试与未执行项见 [脱敏验收](docs/INTEGRATION-ACCEPTANCE-2026-11-13.zh-CN.md)。结构预检通过不代表 Owner KeyVault READY。

新增 R5.2 DeviceApproval、iOS 源码及统一授权网页，仍保持设备中继与 V2.5 工作流两个进程。见 [实施说明](../sync-node-tron/docs/R5.2-IMPLEMENTATION.md) 与 [独立验收](../sync-node-tron/docs/R5.2-ACCEPTANCE.md)。新版 APK 独立输出到 `artifacts/r52/`；旧设备验收和 TronLink 表不改写。

正式包路径：`D:/my-uniswap-interface-main/packages/syncnode-v2.4`。本包独立于 TronLink 基线与验收表，使用本地 `package-lock.json`；已排除父仓库 Yarn workspaces，以免根 resolutions 将 Express 5 改为 4。

在仓库根目录可执行：

```powershell
npm.cmd --prefix packages/syncnode-v2.4 ci
npm.cmd --prefix packages/syncnode-v2.4 test

cd D:\my-uniswap-interface-main\packages\syncnode-v2.4
npm run stack:restart

```

其余命令先 `Set-Location D:/my-uniswap-interface-main/packages/syncnode-v2.4`。上游安全示例以固定 commit 的源码快照保留在 `upstream/security-samples/`，不含嵌套 Git；原 clone 仍保留在原始目录。迁入时未复制开发 TLS 私钥、设备数据或旧运行报告。

本包有两条独立进程。`npm.cmd start` 是 V2.4 设备中继：Android 配对、Keystore 签名、DEVICE_INFO、前后台重连。`npm.cmd run workflow:v25` 是 V2.5 网页与 HTTPS 工作流，状态机在 `packages/sync-node-tron/scripts/unified-workflow/`。两条进程分开验收。集成边界见 [SyncNode V2.5](../sync-node-tron/docs/SYNCNODE-V2.5.md)。

**正确启动（Windows · 复制即用）：** 见 [R5.37-STACK-START.zh.md](automation/r535/docs/R5.37-STACK-START.zh.md)「〇、一键启动」。摘要：

```powershell
Set-Location D:\my-uniswap-interface-main\packages\syncnode-v2.4
npm run data:init          # 首次；统一 %LOCALAPPDATA%\SyncNode\{v24,v25}
npm run tools:install
npm run stack:restart      # :8443 + :8785
npm run stack:status
```

R5.37 Mac/无线导航在 **Mac** 上跑 `scripts/start-r537-mac-nav.sh`，不要用 Windows Appium 冒充无线出证。  
数据根：[data-home/README.zh.md](data-home/README.zh.md)；工具链：[tools/README.zh.md](tools/README.zh.md)。

## 双 CLI 完整落地（R5.36）

依赖已写入本包：`@tron-walletcli/wallet-cli`（查询/dry-run）与 `@tronlink/tronlink-cli`（弹扩展批签）。`npm install` 后本地 bin 存在即自动启用；`npm run cli:probe` 冒烟。HTTP：`/api/r536/wallet-cli*`、`/api/r536/tronlink-cli*`（扩展签：`sign/options` → 手机 DeviceApproval → `sign` 须 `confirmExtensionSign:true` + `deviceRequestId`）。详见 [R5.36-WALLET-CLI-INTEGRATION.zh.md](automation/r535/docs/R5.36-WALLET-CLI-INTEGRATION.zh.md)。不替代 KeyVault/SignPort/DeviceApproval。

V2.4 状态：Android debug APK 已构建并通过签名验证；专用 Android 15 模拟器已通过配对、Keystore 签名、DEVICE_INFO、Windows CLI、前后台停止/恢复与服务重启重连。实体手机、生物识别成功认证、跨网和 Root Lab 仍待执行。这些记录只属于设备中继。当前完整记录见 [Android 验收](docs/ANDROID-ACCEPTANCE.md) 与 provenance/android-validation.json。

先读 [选型](docs/SELECTION.md)、[验收](docs/VALIDATION.md)。

## Windows 本机启动

**日常（V2.4+V2.5）：** 用上一节 `data:init` → `tools:install` → `stack:restart`；不要只跑 `npm start`。

**仅调试中继（旧路径，单进程）：** 在本目录执行（Node 22）：

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run cert
# 优先：npm run stack:restart（自动读 SyncNode\v24 secrets + v25 配置）
# 若必须手起中继：
$env:ADMIN_TOKEN = (Get-Content "$env:LOCALAPPDATA\SyncNode\v24\secrets\relay-admin-token.txt" -Raw).Trim()
$env:DATA_DIR = "$env:LOCALAPPDATA\SyncNode\v24\data"
npm.cmd start
```

保留 ADMIN_TOKEN，在同目录的另一个 PowerShell 窗口设置相同值，然后执行：

```powershell
npm.cmd run manager -- pair
npm.cmd run manager -- state
npm.cmd run manager -- task <DEVICE_ID>
npm.cmd run manager -- state
```

pair 返回一次性 code，5 分钟有效；App 输入 code、HTTPS 地址并点击确认。完成配对后，从 state 取得 deviceId。state 展示并保存 reports/manager-state.json；服务端原始签名及解码证据原子保存至 data/state.json。签名覆盖 base64 payload 解码后的原始 UTF-8 字节，不依赖跨语言 JSON 排序。ECDSA SHA-256/P-256，DER 签名；nonce 防重放、时间窗口 60 秒、任务 challenge 绑定、完成后拒绝重复提交。身份来自公钥哈希，未声称硬件证明/Root 状态证明。

## Android 构建与使用（已构建，实体手机验收待执行）

完整 JDK 17、SDK platform 35/build-tools 35.0.0、网络可访问 Google Maven/Maven Central/Gradle 后：

```powershell
.\scripts\build-android.ps1 -Jdk17 'C:\path\to\jdk17' -Sdk 'C:\path\to\Android\Sdk'
```

输出 mobile/app/build/outputs/apk/debug/app-debug.apk。脚本首次生成 Gradle SHA256 验证元数据，须与可信制品源独立核对后纳入发布基线；首次生成不是供应链可信证明。Gradle 8.9 wrapper 与分发 ZIP SHA256 已固定。AGP 8.7.3、OkHttp 4.12.0 固定；Android 传递依赖已由 mobile/app/gradle.lockfile 固定，构建插件 AGP 固定为 8.7.3；校验清单位于 mobile/gradle/verification-metadata.xml。首次下载的来源仍需独立审查，后续构建默认执行已有校验。

安装后输入 HTTPS origin（模拟器访问宿主使用 <https://10.0.2.2:8443）。实验时把> certs/cert.pem 全文贴入 CA PEM 栏；生产使用受系统信任证书并留空。标准证书链及主机名校验始终开启，无 trust-all。默认服务只监听 127.0.0.1；模拟器或真实设备接入时设置 BIND 为选定可达接口，且证书 SAN 必须匹配实际域名/IP。现生成证书仅含 localhost/127.0.0.1/10.0.2.2，不适用于任意局域网 IP。

用户点击确认才生成身份并提交持有证明。配对完成点击 Start，窗口保持前台，再从 Windows 下发任务。Stop/离开界面会停止轮询。DEVICE_INFO 仅含 manufacturer/model/sdk/release/appUid。独立按钮执行本地生物识别密钥签名验证；不远程触发认证、不上传生物模板。缺少传感器/录入/锁屏或密钥失效时显示失败原因。重新配对需要清除 App 数据（会丢弃原身份），服务端撤销功能尚未实现。

## Root Lab（待执行）

准备单独 AOSP userdebug/eng emulator；不使用实体手机或 Google Play production 镜像作为可 root 假设：

```powershell
.\root-lab\verify-emulator.ps1 -Serial emulator-5554 -Adb 'C:\path\to\adb.exe'
```

脚本检查 emulator 串号、ro.kernel.qemu、build type，然后 adb root 并验证 UID，输出独立 JSON；不会注册到实体手机任务通道。AOSP 全量编译需按官方 Linux 构建要求另行准备环境。

## 本地实验边界

仅单进程/单实例；JSON 包含身份与设备信息，应使用 Windows ACL 限制目录访问。生产还需数据库事务、多租户/管理员凭据轮换、设备撤销、限流/容量控制、任务过期/审计、证书生命周期、进程服务托管和真实网络验收。没有执行公网部署、打开防火墙或安装手机 App。运行目录 certs/data/reports 已排除 Git；分享证据前检查其内容。
