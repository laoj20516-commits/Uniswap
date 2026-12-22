# 验证记录：2026-11-06

## 当前结论（Android 构建与模拟器复验完成）

Android debug APK 构建与签名验证通过；4 项 Node 测试通过；Android 单元任务为 NO-SOURCE，不计通过；lint 0 错误、6 警告。专用 Android15 模拟器实际通过配对确认/取消、Keystore 签名、DEVICE_INFO、Windows CLI、停止/恢复、前后台切换及服务重启重连。证据见 provenance/android-validation.json 和 reports/emulator-smoke/acceptance.json，执行方法见 ANDROID-ACCEPTANCE.md。这些结果只证明 V2.4 设备中继。V2.5 网页服务与状态机的自动化记录在 `packages/sync-node-tron/docs/SYNCNODE-V2.5.md`，真实 Nile 交易仍待执行。

实体手机、生物识别成功认证、跨网、独立 Root Lab 仍待执行。测试使用普通 App UID 10148，ADB reverse 上的真实 HTTPS 不计跨网。三次失败及修复保留为 attempt*.json；最后通过报告与 APK SHA256 一致。

下文为首次集成、迁入时的历史记录；其中“缺少工具链/未构建/无模拟器”的状态已由本节和最新证据取代。TronLink 的独立验收状态未更新。

## 已执行

- npm ci 对应 lockfile 已生成；npm test 实际通过（一个集成场景，多条独立边界断言）。执行环境 Windows、Node 22.13.1。
- 真实 Node HTTPS 服务 + 自签 CA 显式信任；模拟设备用 Node P-256 密钥，完成持有证明注册、主动长轮询领取 DEVICE_INFO、ECDSA 签名回传、管理 CLI 子进程读取与保存 JSON、服务重启后读取持久化结果。
- 拒绝未授权管理员、不受信任 TLS 证书、已消费配对码、SHELL 任务、重放 nonce、过期 timestamp、错误 challenge、无效签名、已完成任务再次回传。
- npm run cert 已生成仅本地开发使用的证书；默认监听 loopback，未部署到公网。npm audit 当前为 0 个已知漏洞，不能据此声称无安全缺陷。
- 上游 clone HEAD 与来源记录一致，git status 无上游代码修改；Windows 长路径 checkout 失败后，通过本地 core.longpaths 设置恢复了完整干净 checkout。

证据：reports/local-e2e.json（明确标注 Node 模拟设备），reports/manager-state.json（CLI 输出），reports/npm-audit.json。这些证据不包含 Android 真机数据。

## 待执行 / 阻塞条件

- Android 构建预检已实际执行并报 A full JDK 17 is required：存在的 Java 17 是 JRE，不含 javac；SDK 也缺 platform 35/build-tools。未启动 APK 编译，未生成 APK，不声明源码已编译通过。补齐环境后运行 scripts/build-android.ps1，审查制品 SHA256 验证清单。
- Android 安装与 UI、Keystore 真正持有签名、取消/错误配对、App 生命周期停止连接、网络断线恢复及 Java/Node 签名互通，全部待真机/模拟器验收。
- BiometricPrompt：有录入/无录入、成功/取消、强认证密钥实际受保护、设备是否硬件支持、密钥失效处理，待设备验收。身份密钥不要求生物识别；独立生物识别测试密钥要求每次认证。
- 一次性码 5 分钟过期的服务端实现存在，但本轮测试未等待完整 5 分钟；仍需补充时钟可控的过期测试。
- 跨网 HTTPS、正式域名/受信任证书、Windows 服务托管、网络容量、断电损坏恢复、并发/多实例，待部署验收。
- AVD 清单为空，未找到 ADB。Root Lab 未运行；不得将 root-lab 脚本存在等同于已获得 UID 0。AOSP 多许可证源码、SDK 镜像、宿主 Linux 资源需独立准备。

## 后续设备验收步骤

1. 补齐 JDK17/SDK35 后构建 APK，记录 APK SHA256、设备 OS/型号与 App 版本。
2. 为可达服务配置匹配 SAN 的 TLS 证书，显式信任开发 CA 或使用系统信任链；设备访问错误证书应失败。
3. Windows 创建 code；App 用户取消不注册，确认后生成身份；已使用 code 和过期 code 应拒绝。
4. App 前台 Start；Windows 使用真实 deviceId 创建 DEVICE_INFO；报告应显示真实型号/SDK/App UID，原始 envelope 签名校验通过。
5. 断网重连与服务重启后任务/证据不丢失；Stop/离开界面后停止轮询。收集日志，不把 Node 模拟证据混入真机报告。
6. 手动启动生物识别测试，验证成功/取消/不可用分支；它不属于远程白名单任务。
7. 在独立 userdebug/eng emulator 执行 root-lab 显式串号脚本，保留 UID/SELinux/指纹证据，与实体手机分开。

## 迁入目标仓库后的独立复验

2026-11-06：在 D:/my-uniswap-interface-main 执行 npm.cmd --prefix packages/syncnode-v2.4 ci 及 npm.cmd --prefix packages/syncnode-v2.4 test 均成功。HTTPS 模拟设备闭环及管理 CLI 在新包路径重新运行通过，JSON 写入本包 reports/。实际依赖 Express 5.1.0、Helmet 8.1.0、selfsigned 3.0.1。对照 414 个 TronLink 源码/基线及父 yarn.lock 文件哈希无变化；上游 358 个源码文件与原 clone 一致。记录详见 provenance/relocation-validation.json。此复验仅属于独立包；不计入 TronLink 验收表。TronLink 仍是已冻结 1 项、待执行 7 步，下一步只是连接测试设备后执行 `yarn tron:apk-acquire`。本段写的是迁入当时，Android 构建和设备验收尚未重跑。其后的模拟器结果见本文开头，并且只记入 V2.4 设备中继。
