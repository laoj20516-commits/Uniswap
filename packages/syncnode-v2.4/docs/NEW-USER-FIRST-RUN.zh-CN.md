# SyncNode 新用户首次使用（纯 Safari / Zero IPA · 动态 Owner）

**正式入口（已冻结）：** iPhone **Safari PWA**。不再把 Sideloadly、TestFlight 或原生 SyncNodeDevice 作为首次迁移必要条件。USB 不作运行时通道。

**Owner 规则（已冻结）：** SyncNode 是多钱包动态管理系统，**不属于任何一个固定钱包**。客户端与服务端均不内置默认 Owner；缺少明确绑定/授权时拒绝初始化。

通信仍为现有 V2.4 HTTPS 中继 + Funnel 路径分流 + V2.5 ECDH Deposit，不另建系统。

## 手机入口

在 iPhone **Safari** 打开（可「添加到主屏幕」）：

```text
https://syncnode.tail99c1b6.ts.net:8443/pwa/
```

不要用 `/workflow/` 当手机注册页（`/workflow/` 是 Windows 侧 InitializeOnly / V3 密码解锁）。

## 连续步骤

| 步 | 操作 | 系统 |
| --- | --- | --- |
| 1 | 欢迎 → 开始使用 | PWA |
| 2 | 扫描 Windows 配对二维码 | V2.4 `/enroll`（WebCrypto P-256 设备身份） |
| 3 | Windows 将 `deviceId → Owner` 写入 `v24DeviceOwners`（管理员或持有人明确指定） | V2.5 配置 |
| 4 | Safari 经设备签名调用 `/api/owner-backup/target` 动态获取 Owner | V2.5 |
| 5 | 粘贴 TronLink 官方 V3 → 确认与绑定 Owner 一致 → 密码 | PWA |
| 6 | 提交 ECDH Deposit | Funnel `/api` → V2.5 → DROP |
| 7 | Windows `/workflow/`：持有人会话 Owner + InitializeOnly + DeviceApproval（无 Passkey）→ 显式 V3 Keystore 密码解锁（15m） | V2.5 |
| 8 | Worker：`deriveAddress(P)` 必须等于本次计划 Owner | V2.5 |
| 9 | Owner KeyVault READY | 广播保持关闭 |

## Windows 操作侧

1. V2.4 `:8443` + V2.5 `:8785`（`broadcastEnabled=false`）。推荐：`npm run stack:restart`（见 [R5.37-STACK-START.zh.md](../automation/r535/docs/R5.37-STACK-START.zh.md)）。
2. Funnel：`/pwa`/`/enroll`/`/device`→V2.4；`/api`/`/workflow`→V2.5。
3. **不要**在配置里依赖任何默认钱包地址。可选 `migrationOwner` 仅作显式钉扎；缺省则 Owner 完全来自 `v24DeviceOwners` + 持有人会话。
4. `node scripts/relay-pairing.mjs qr`（手机已打开 `/pwa/` 后再扫）。
5. 配对成功后，将新 `deviceId` **明确绑定**到本次 Owner（`v24DeviceOwners`）。未绑定则 Deposit / target 拒绝。
6. Deposit 落地后浏览器打开 `/workflow/`，以持有人钱包登录并发起 InitializeOnly。

## 禁止项

- 客户端硬编码 Owner
- 服务端默认回退到某一固定钱包
- Owner 自动绑定到历史「钱包 A」
- 测试/启动路径静默回退到固定地址
- 缺少 Owner 配置仍初始化 KeyVault

更换 Owner：重新绑定、重新授权、重新验证（不得沿用旧计划）。

## R5.35 口令说明（手动核对）

SyncNode 解锁口令 = **能解密本次授权 V3 Keystore 的密码**。产品文案写「V3 Keystore 密码」，不要写「App 锁屏密码」。

**手动清单（不做自动化假阳性断言）：** 用真实 TronLink 导出一份 V3，分别用 App「解锁密码」与导出时设定的 Keystore 密码尝试服务端 `password/unlock`；记录是否为同一口令。不得仅因 UI 都叫「解锁」就等同。

## 与原生 IPA 的关系

- **首次迁移验收：** Safari PWA。
- 仓库内原生 SyncNodeDevice / unsigned IPA 仅作可选对照，**不是**门禁前置。
- TronLink → 原生 Share Extension 不在本路径；本路径为 **复制 → Safari 粘贴**。

## 最终验收

Owner KeyVault READY：`INITIALIZATION_COMPLETE`，地址匹配**本次计划 Owner**，Vault 读回成功，签名/广播计数为 0。
