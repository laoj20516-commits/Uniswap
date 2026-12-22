# 设备注册说明

当前只实现 Web Clip 配置描述文件。安装它不会把 iPhone 注册进 MDM，也不会登记 SyncNode 设备。

以后若要自动部署到多台已受管理的设备，由独立的 MDM 服务下发同一份 `com.apple.webClip.managed` 载荷。Apple 的用户注册、设备注册和自动设备注册是 MDM 自己的注册流程，不属于这个 Web Clip 文件。

本目录不生成 `com.apple.mdm` 载荷，也不保存 Apple Developer 证书。
