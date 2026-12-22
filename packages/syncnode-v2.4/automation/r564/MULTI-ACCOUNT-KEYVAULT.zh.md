# 多账户独立 KeyVault

入口 `/workflow/account-vault.html`。服务重载后生效。每次先连接 TronLink，并签署登录挑战创建经过验证的钱包会话。后端从该会话选择 Owner，不接受路径、查询或 body 中的 Owner 覆盖。

## 隔离与兼容

新增账户保存到配置 `ownerKeyVault.dir/accounts/<规范化 hex41 Owner>/owner-key-vault.json`，各账户独立 handoff 目录、V3/DPAPI 密码文件、迁移实例与内存解锁会话。服务器使用已有 serverKey 派生带 Owner 上下文的子密钥，不修改原有 V3 KDF 或加密格式。需保留原 serverKey 作为恢复依赖。

已有旧库继续留在原位置，原 Owner 通过 legacy 实例访问；不移动、不复制、不覆盖旧库。新接口不会列出其他账户。账户目录检查路径安全与 ACL；已存在的库必须与目录 Owner 匹配。

## 使用流程

1. 在页面连接并验证本次 Owner。
2. 在已有配对设备上打开此页面，主动选择官方导出的 V3，填写该 V3 的密码并明确同意加密交接。未配对设备不能交接。复用既有 Device 签名 + ECDH/HKDF/AES-GCM + MAC/地址校验 + Windows DPAPI 路径，材料进入该账户独立目录。首次官方导出仍须持有人完成。
3. 填写绑定 deviceId，准备本账户独立托管方案。审阅、勾选托管同意并在批准设备确认 DeviceApproval 后自动初始化。
4. 单独解锁本账户，或单独锁定。解锁不代表批准交易或自动广播。

新 `/api/account-vault` 接口：GET `/status`；POST `/handoff/session`、`/handoff/commit`、`/migration/options`、`/migration/:id/commit`、`/unlock`、`/lock`、`/revoke`；GET `/migration/:id/device/:requestId`；DELETE `/migration/:id`。所有接口要求当前 Owner 的已验证 Bearer 会话，交接另要求设备签名，迁移另要求具体方案 DeviceApproval。

页面在账户变化或离开时尝试锁定当前账户并撤销登录会话；断网时不能保证通知送达，服务端仍以既有解锁 TTL 自动失效。页面不将密码或解锁令牌写入存储。

旧 `/workflow/` 与原统一交易执行器仍保留旧库路径；本次不把新账户的解锁令牌自动注入旧交易工作流。多账户交易授权编排需后续明确对接，不宣称已完成新账户链上 E2E。新接口在服务未加载注册表时返回 ACCOUNT_VAULTS_UNAVAILABLE，不回退到旧库。

## 验证范围

测试使用独立合成密钥。验证两库真实加密封存、签名恢复读回、重建实例、跨库令牌/密码拒绝、单账户锁定与撤销隔离、非法路径拒绝、旧库兼容、认证路由不能通过 caller Owner 改选账户、外国 DeviceApproval 拒绝，以及 HTTPS 页面连接/状态/锁定。不等于用户真实 V3 导出、真实双账户 DPAPI 交接或链上交易验收。

2026-11-22：相关测试 17/17 通过；服务已重载。线上独立页面控制器加载无错误；未登录调用账户状态接口返回 401。旧账户仍 configured=true、unlocked=false，broadcastEnabled=false。没有迁移、解锁或签署真实用户账户。
