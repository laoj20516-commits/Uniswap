# V2.4 / V2.5 本地接口集成准备

本次直接复用现有两个进程和 `../sync-node-tron/scripts/unified-workflow/`，没有新增签名器、解密算法或第二套 Vault。预检仅检查源码文件存在及公开配置的结构，不执行模块、不检查配置所指向文件，不读取真实密钥或凭据，不发送网络请求。

## 可安全执行的预检

在本包目录使用 Node 22：

```powershell
npm.cmd run integration:preflight
npm.cmd test
npm.cmd run workflow:v25:test
```

无配置时预检退出码为 2，报告 `PUBLIC_CONFIG_REQUIRED`。如需检查配置，持有人自行准备仅包含公开参数及文件路径的 JSON，再执行：

```powershell
npm.cmd run integration:preflight -- --public-config C:\ReviewedConfig\workflow-public.json
```

不要把助记词、私钥、密码、AWS 凭据或任何密钥文件当作此命令的输入。命令不自动读取 `V25_CONFIG`，也不扫描本机配置。输出只包含固定状态与阻塞代码，不包含配置值。退出码 0 仅表示结构检查通过，仍须接受实际启动入口的完整字段、地址、私有路径和 ACL 校验；预检不替代启动校验或安全审计。

本地 Owner KeyVault 模式需要：`r52: true`、精确 HTTPS `origin`、绝对路径 `dataDir` / `v24StateFile`、独立 signer 配置、`v24DeviceOwners`、HTTPS `v24ApprovalRelay` 和 `ownerKeyVault.dir/serverKeyFile`。`ownerVault` 与 `ownerKeyVault` 互斥。路径只是引用，不是已导入成功证据。

## 已有接口与安全边界

- V2.4：`/admin/device-approvals` 创建/查询计划批准，设备通过 `/device/approval/poll` 和 `/device/approval/result` 提交 P-256 签名。管理员 Bearer 和设备身份仍由原模块检查，DEVICE_INFO 白名单不扩展。
- V2.5：`/api/session/challenge`、`/api/session` 验证钱包会话；`/api/workflows/:id/unified/options` 连接配对设备批准；`/api/unified/:id/authorize` 保留 Passkey、计划摘要、nonce、设备签名及托管同意的验证。
- 空 Vault 使用现有 migration/options、`/api/owner-migration/:id/register` 和 commit 流程；不恢复旧的自动备份导入。HTTP 404 可以表示对应服务未配置，应核查公开配置及入口，不能据此声称钱包权限失败或成功。
- 浏览器设备批准不能代替 Owner 签名。服务器托管模式会接触解封的 Owner 密钥，其安全属性沿用原实现。不得从其他钱包应用提取密钥，不绕过设备隔离。
- 本地启动入口 `server/v25-main.mjs` 会访问配置指定的签名器、TLS 和 Vault 文件，甚至初始化独立签名器及服务器密钥；它不是无副作用预检。本次未启动该入口，未读取这些文件。

## 持有人后续操作与验收

持有人先核查私有目录在仓库外、ACL、TLS、设备到 Owner 绑定、Passkey RP/origin 和依赖安装；再分别启动既有 V2.4 与 V2.5 进程。默认保留广播关闭；不要为消除预检阻塞而开启广播。仅在持有人明确授权的本地流程完成备份选择及密码输入，不把秘密发送到聊天或验收报告。

READY 必须另有真实导入、地址匹配、Passkey/PRF 与设备批准、重新解封签名及链上 Owner 权限证据。生产联调还需实际网络、权限回读和交易回执。合成测试不满足这些条件。运行日志和设备账本可能敏感，禁止直接分享；只分享脱敏结果。
