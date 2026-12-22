# SyncNodeDevice Web Clip

这个描述文件只在 iPhone 主屏幕添加一个图标。图标打开现有页面 `https://syncnode.tail99c1b6.ts.net:8443/pwa/`。它不创建 Passkey，不生成配对码，不登记设备，也不是 MDM 注册描述文件。

载荷类型是 Apple 的 `com.apple.webClip.managed`。描述文件未签名。iOS 安装时会提示描述文件未签名，需要在本机确认后才会添加图标。

## 方式 A：单台 iPhone 手动安装

1. 用 Safari 打开 `https://syncnode.tail99c1b6.ts.net:8443/pwa/SyncNodeDevice.mobileconfig`。
2. 允许下载配置描述文件。
3. 打开「设置」，进入已下载的描述文件（较新系统在「通用 › VPN 与设备管理」）。
4. 安装，并按提示输入这台 iPhone 的设备密码。
5. 主屏幕出现 SyncNodeDevice。点图标会全屏打开 PWA。

删除描述文件后，iOS 会按系统行为移除这个 Web Clip。`IsRemovable` 为 true，描述文件本身也允许移除。

## 方式 B：以后由 MDM 下发

同一份 Web Clip 载荷可以交给以后的 MDM 服务下发。当前工程没有 MDM 服务器，也没有设备注册描述文件。见 `mdm/enrollment/device-enrollment.md`。
