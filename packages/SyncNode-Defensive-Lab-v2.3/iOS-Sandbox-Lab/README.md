# SyncNode v2.3 · iOS 沙盒授权实验

这是一组独立的自有测试 App，只处理随机 UUID 合成夹具。源码单独放在 v2.3 目录。v2.2 候选包保持冻结。

- **LabWriter** 把同一份合成 JSON 写入 App Group 固定文件和显式 Keychain Access Group 的固定项目。文件启用完全文件保护，虚拟钥匙串项目使用解锁设备可读的本机访问级别。
- **LabReader** 从授权的两个渠道读取并比较完整夹具。只有内容一致且符合夹具结构时返回 `READ_OK`。
- **LabOutside** 为正常签名的第三个自有测试 App。它不配置共享 entitlement，只调用官方 API 查询同一测试组，记录 Keychain OSStatus，且不尝试其他应用的私有路径。
- 三个 App 无外部数据输入、设备特权操作、钱包调用、密钥材料收集或网络上报。

Apple 机制说明：[App Groups](https://developer.apple.com/documentation/xcode/configuring-app-groups) · [Keychain Access Groups](https://developer.apple.com/documentation/xcode/configuring-keychain-sharing) · [Xcode 命令行工具](https://developer.apple.com/documentation/xcode/xcode-command-line-tool-reference)。

## 配置自有签名

准备带 Xcode、XcodeGen、Python 3 的 Mac 和一台明确授权的 iOS 17+ 真机。注册配置中的三个自有 App ID（后缀 `.writer`、`.reader`、`.outside`），沿用自己的开发团队及已注册的设备。为 Writer 与 Reader 注册并分配相同 App Group，为这两个目标启用 Keychain Sharing。Outside 使用普通开发签名，保持没有共享组。

复制 `Config/Signing.example.xcconfig` 为 `Config/Signing.local.xcconfig`，填写自己的团队、Bundle ID 前缀、已注册的 Group ID 和 provisioning profile 的 **App Identifier Prefix**（不含末尾点）。后者通常和 Team ID 一致，但应按实际签名配置填写。entitlement 中的 `$(AppIdentifierPrefix)` 由实际签名展开，设备脚本会核对展开值和三个 App 的运行时配置是否一致。若自动签名未准备完毕，先在 Xcode 中为三个目标和 UI 测试 runner 配置开发签名。

## 运行与证据

```bash
python3 -B Scripts/check_sources.py
xcrun devicectl list devices
bash Scripts/run-device.sh <授权设备的UDID>
```

脚本执行 `build-for-testing`，核对三个 App 的有效签名与共享 entitlement，再安装到指定真机并运行 XCTest。证据目录 `build/device.*/` 包含构建日志、有效 entitlement 校验摘要和 `SandboxLab.xcresult`。

XCTest 依次验证：清理旧夹具、写入新 UUID、授权读取相同 UUID、未授权 App 看不到 App Group 容器与 Keychain 项目、授权 App 再次确认记录仍存在，最后清理并确认读方看到空状态。Keychain 在未授权目标中返回缺少 entitlement 或项目对该目标不可见时，只在授权方的前后正对照通过后才认定为本实验证据。其他 OSStatus 会使 XCTest 失败。

## 当前验收状态

Windows 已完成 JSON 工程配置、plist 权限范围和合成签名回执校验，WSL 已验证真机脚本语法。当前环境无 Xcode 或授权 iOS 真机，尚未编译 Swift、安装签名 App 或产生 XCTest 真机结果。只有取得真实签名校验摘要和通过的真机 `.xcresult`，才可记录 G-C 通过。
