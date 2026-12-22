# SyncNode V2.4 上游核实与选型（2026-11-06）

## 仓库检查

当前工作区初始只有空 outputs/ 与 work/，不是 Git 仓库；工作区及 Documents/Codex 内未发现 AGENTS.md。未找到 SyncNode 实现或冻结的 TronLink 基线；没有访问、替换其他位置的 TronLink 项目。引用对话已读取，其内容是架构与示例，不是已部署证据。
Node 22.13.1、Git 可运行。JDK 11 与 JRE 17 存在；未找到完整 JDK 17、Gradle、ADB。SDK 目录只含 emulator、空的 system-images 等，未见编译平台；emulator -list-avds 输出为空。

## 取舍

- [Express](https://github.com/expressjs/express)：MIT，使用 npm 固定 5.1.0 + lockfile。成熟 HTTP 路由，Windows 直接 Node 运行；TLS、ECDSA 使用 Node 标准库，不编写密码算法。
- [OkHttp](https://github.com/square/okhttp/tree/parent-4.12.0)：Apache-2.0，依赖 com.squareup.okhttp3:okhttp:4.12.0。固定 tag parent-4.12.0，git ls-remote 返回 f4ff8e57892a044840b1dbb279c840ffdba37b30（tag ref，未将其冒充解引用后的 commit）。许可证按此 tag 下载。当前 square/okhttp GitHub 页面重定向 lysine-dev/okhttp，因此不采用该重定向仓库当前 HEAD 作为依赖来源；正式发布前还应复核所有权及 Maven 制品来源。
- [Android Security Samples](https://github.com/android/security-samples)：Apache-2.0。本地原样 clone，commit 2ea592a337032cdec930b122415019aa1ff79428，未修改上游源码。README 标记旧 BiometricLogin 弃用，不据此声称其仍是受维护生产组件。只作为参考；应用身份使用 AndroidKeyStore P-256，生物识别测试使用单独的每次认证密钥 + BiometricPrompt CryptoObject。
- [TestDPC](https://github.com/googlesamples/android-testdpc)：Apache-2.0，企业 Device Owner/Profile Owner 策略示例；不是普通应用注册服务。保留候选记录，不在实体手机上执行配置/重置，也不集成管理权限。
- [DeviceFarmer STF](https://github.com/DeviceFarmer/stf)：源码 LICENSE 声明 Apache-2.0，GitHub 元数据为 NOASSERTION。适合 ADB 设备池；不是本次无 ADB、手机主动 HTTPS 的替代品。不部署其复杂服务栈。
- [Pigeon](https://github.com/firerpa/pigeon)：MIT，README 描述跨网管理与任务调度。其底层运行时、网络暴露与本项目白名单适配未验收，暂不集成。许可证仅针对已检查仓库，不能自动涵盖外部组件。
- [Droidline](https://github.com/KnifeLemon/Droidline)：MIT，提供无 ADB 的自动化入口。未对其发布稳定性/生产部署进行实测，不因功能相似就认定生产成熟，暂不集成。
- [AOSP build](https://source.android.com/docs/setup/build/building) 与 [Emulator](https://developer.android.com/studio/run/emulator-commandline)：选独立 userdebug/eng 实验环境。AOSP 是多许可证项目，不能统一按 Apache-2.0 处理；Emulator SDK 制品遵循对应 SDK 条款，未 clone 整套 AOSP 或下载镜像。Root 验证脚本只接受 emulator-* 串号且验证 qemu/build type。

所有候选的查询时间、commit、归档状态、上次 push 时间、许可证原文见 provenance/upstream-research.json 和 licenses/。push 时间不是质量或生产成熟度证明。没有创建远程 GitHub fork；执行的是本地 clone 与依赖集成。

## 实现范围

复用框架、TLS 和安全 API；自定义胶水只负责 5 分钟一次性配对、设备身份绑定、20 秒 HTTPS 长轮询、DEVICE_INFO 白名单、签名结果和 JSON 存储。Windows 管理端为 CLI，不额外引入 Electron。配对码手动输入，无扫码界面；App 仅前台运行。实验版单进程 JSON 数据库，不作为生产 MDM 发布。

## 目标仓库落位补充

2026-11-06：已落位 D:/my-uniswap-interface-main/packages/syncnode-v2.4。上面的“仓库检查”描述首次生成目录；目标仓库实际存在 AGENTS.md 与 .cursor/rules/tron-kdf-parameter-baseline.mdc，已读取。包内 Android 安全 API 测试只作用于 SyncNode 自有测试 App，不属于 TronLink APK/Keystore 分析，不更新其已冻结 1 项、待执行 7 步验收表。TronLink 获取路径继续为 Google Play 安装后执行 yarn tron:apk-acquire。
