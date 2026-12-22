# SyncNode Android 构建与设备验收

本记录只属于 `packages/syncnode-v2.4` 的设备中继进程（`npm.cmd start`）。模拟器上的配对、Keystore、DEVICE_INFO 和前后台重连只记在这本账上。V2.5 网页、TronLink 连接和 TRON Nile 执行另见 [SyncNode V2.5](../../sync-node-tron/docs/SYNCNODE-V2.5.md)。TronLink 的获取、分析与验收仍按其冻结基线单独执行。

## 可重复构建

在本包目录 PowerShell 中运行：

```powershell
.\scripts\setup-android.ps1 -InstallSdk
$jdk = Join-Path (Get-Location) '.toolchain/jdk/jdk-17.0.20.1+1'
$sdk = Join-Path (Get-Location) '.toolchain/sdk'
.\scripts\build-android.ps1 -Jdk17 $jdk -Sdk $sdk
```

工具下载 URL 与校验值固定在 `provenance/android-toolchain.json`。安装脚本会验证 SHA256；SDK 许可由 sdkmanager 展示。已有 SDK 许可可使用 `-ExistingLicenseDirectory <原SDK的licenses目录>`，本次复用本机已有许可。工具、缓存与临时目录只放在包内，不修改系统 Java 配置。

构建包含 assembleDebug、lintDebug、testDebugUnitTest，成功后验证 APK 签名并输出 `artifacts/syncnode-v2.4-debug.apk`、`apk-signature.txt`、`android-build.json`。debug 签名只用于测试。`testDebugUnitTest` 没有 Android 用例时会显示 NO-SOURCE，不能当作设备测试通过。

首次依赖解析或有意更新时才使用 `-RefreshVerification`；生成的 Gradle 验证元数据是本次下载的校验基线，尚须独立核实来源。后续构建默认校验既有元数据；Gradle 依赖锁文件记录已解析版本。

## 设备准备（需要连接测试设备）

```powershell
.\.toolchain\sdk\platform-tools\adb.exe devices -l
.\scripts\prepare-device.ps1 -Serial '<明确选择的设备串号>'
```

脚本只安装/更新 `com.syncnode.test`，验证 APK 签名与系统版本、启动 App，并记录安装证据。它不会把安装成功写成 HTTPS、Keystore 或生物识别验收通过。现有设备必须处于 device 状态，用户需在设备上授权 USB 调试；不会自动确认设备授权。

## HTTPS 与 Keystore 身份验收

1. 在包目录生成开发证书（已有证书保留），设置随机 `ADMIN_TOKEN`，启动 HTTPS relay，使用管理 CLI 创建配对码。详见 README。
2. 本机 USB 验收可显式运行 `adb -s <串号> reverse tcp:8443 tcp:8443`，App 填 `https://localhost:8443` 并粘贴 `certs/cert.pem`。这是 USB 转发验证，跨网验收仍独立待执行。模拟器可使用 `https://10.0.2.2:8443`。
3. App 点取消应不注册；用户确认后生成 Keystore 身份并配对。旧 code 再次使用应拒绝；过期 code 应拒绝。测试需要录屏/日志，不能仅看服务端代码推断。
4. App 点击 Start 并保持前台。Windows 下发 `DEVICE_INFO`，再执行 `npm.cmd run manager -- state` 保存本次 JSON。
5. 立即核验（结果时间不超过 10 分钟）：

```powershell
node scripts/verify-device-result.mjs '<串号>' '<DEVICE_ID>' '<TASK_ID>'
```

核验器独立验证签名、任务 challenge、设备信息和已安装 App 的 UID；读取准备阶段设备指纹，避免将模拟报告计作实体设备验收。通过后生成 `reports/device-info-acceptance.json`，仅标记 DEVICE_INFO 这一项通过。

## 仍需设备实际操作的项目

- Stop/离开 App 后轮询停止；重新进入并 Start 能恢复。
- 断网后恢复、服务重启后恢复；保存每个分支的任务 ID 和原始签名报告。
- 独立生物识别按钮：成功、取消、未录入/不可用、录入变化导致密钥失效；保存原始 UI/日志。身份密钥与每次认证密钥分别使用，不能用 DEVICE_INFO 签名通过替代生物识别验收。
- 使用实际跨网络地址与匹配域名证书重复闭环；USB reverse 不计跨网通过。
- Root Lab 使用独立 emulator-* 和 userdebug/eng 镜像，按原脚本留证，不能计入实体手机权限。

设备报告、日志和开发密钥存放在被 Git 忽略的目录；分享报告前检查设备身份等内容。

## 专用 AVD 自动验收

本轮创建的 `SyncNode_App_API35` 放在包内 `.android-user/avd/`，使用独立 AOSP API 35 镜像。App 在普通应用 UID 下运行，流程不调用 `adb root`，不作为 Root Lab 验收。启动前设置 `ANDROID_HOME` 为包内 `.toolchain/sdk`，`ANDROID_AVD_HOME` 为包内 `.android-user/avd`。

连接专用 AVD、安装本轮 APK 后可运行：

```powershell
.\scripts\start-test-emulator.ps1 -InstallImage -Wait
.\scripts\prepare-device.ps1 -Serial emulator-5580
node scripts/emulator-smoke.mjs emulator-5580
```

该自动测试会清空选定模拟器内 **SyncNode Test App** 的数据，重新生成身份并模拟点击确认；脚本拒绝实体设备。测试用的 HTTPS 服务只监听本机，使用 ADB 端口反向转发，结束时停止 App、移除自己创建的转发并关闭服务。

测试报告在 `reports/emulator-smoke/acceptance.json`，包含实际运行到的分支。设备型号/UID 与已安装 App 对照后才记录 DEVICE_INFO 通过。生物识别只记录实际 UI 结果，未录入条件下的失败不计成功认证通过；实体手机、跨网和 Root Lab 独立待执行。
