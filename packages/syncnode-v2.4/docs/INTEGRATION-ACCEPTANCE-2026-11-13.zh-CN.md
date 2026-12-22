# 本地接口准备脱敏验收（2026-11-13）

范围：本机 syncnode-v2.4，直接修改现有包。已检查 README、package scripts、V2.4 设备批准路由、HTTPS relay client、V2.5 启动与控制器、Owner KeyVault 和关联测试。保留父仓库既有改动。

源码结果：V2.5 index、engine、owner-key-vault、owner-migration、device-approval 均存在。现有入口已使用这些模块；未创建平行参考工程。新增结构预检入口及四项测试，中文操作说明见 LOCAL-INTEGRATION.zh-CN.md。

实测结果：

- `npm.cmd test`：36/36 通过，失败/跳过均为 0。
- `npm.cmd run workflow:v25:test`：79/79 通过，失败/跳过均为 0（包含本轮新增四项）。现有测试覆盖 HTTPS、会话、Origin、重放、双通道授权、Owner Vault、迁移及广播门禁，使用测试夹具。
- `node scripts/integration-preflight.mjs`：输出 `PUBLIC_CONFIG_REQUIRED`，结构检查未通过，符合无配置时阻断预期。PowerShell 外层可能映射退出码；Node CLI 设置退出码 2。

阻塞与未执行：没有为本轮明确提供经审核的公开运行配置，未扫描已有私有配置。依赖可运行上述测试，但真实服务配置、目录 ACL、TLS、relay 连通性及设备绑定均未运行验收。未启动会读取或创建密钥的真实服务，未执行真实导入、Passkey/PRF、实体设备批准、钱包地址签名验证、Nile 权限回读、广播或回执获取。源码存在和测试通过不意味着真实钱包可用。

最终状态：`ownerKeyVaultReady=false`、`productionReady=false`、`chainVerified=false`、`broadcastExecuted=false`。后续只能依据真实操作和证据更新，不可手动把这些状态改为通过。

本报告不含真实地址、密钥、密码、凭据、设备账本、配置值或交易标识。
