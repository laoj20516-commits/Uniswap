# SyncNode R5.35 生产集成实施手册

**正式状态基线（2026-11-16）：** [R5.35-STATUS-BASELINE.zh.md](./R5.35-STATUS-BASELINE.zh.md) — R5.35 实施冻结快照 + R5.36 集成顺序；本地 12/12 ≠ Nile 验收。

**R5.36 真实设备验收进度基线：** [R5.36-PROGRESS.zh.md](./R5.36-PROGRESS.zh.md)。  

**#1 完成：** Live deps + `/api/r536/*`。  
**#2 真机验收执行基线：** [R5.36-2-V3-HANDOFF.zh.md](./R5.36-2-V3-HANDOFF.zh.md) — 服务保持运行；强刷网页；确认 Funnel；真实 V3 交接。证据：`C:\Users\Administrator\SyncNodeEvidence\R536`。放行门：真实 `OWNER_KEYVAULT_READY=true`。READY 前不放行 #3。

## 交付边界

本目录是**已接入现有 V2.4/V2.5 模块的编排层**，不是独立伪造成功的演示。  
R5.36 延伸：`wallet-cli-adapter.mjs` + [R5.36-WALLET-CLI-INTEGRATION.zh.md](./R5.36-WALLET-CLI-INTEGRATION.zh.md)。  
PWA：`web/pwa` 文案已改为 R5.35（DeviceApproval + V3 密码）；从 TronLink 返回时可自动尝试读剪贴板 V3（仍须确认 Owner/密码）。

| 已连接 | 模块 |
| --- | --- |
| 生产 ECDH Deposit | `migration-transport.mjs`（`DEPOSIT_TRANSPORT_INFO`） |
| V3 MAC / 解密 | `migration-v3.mjs`（冻结路径 3） |
| Owner KeyVault | `owner-key-vault.mjs`（**PASSWORD_V1** · R5.35） |
| DeviceApproval | `device-approval.mjs` / V2.4 registry |
| USDT 执行 | `engine.execute`（默认 dry-run；广播需显式开启） |

**冻结授权模式：** R5.35 · V3 Keystore 密码解锁 + DeviceApproval + 15 分钟 unlockToken。  
**不是** Passkey/PRF 强制。产品文案写「V3 Keystore 密码」。

架构图：`r535-architecture.jpg`（步骤示意；图中 Face ID / Passkey 文案以本手册 R5.35 为准）。

本包**不会**在缺少链上证据时标记 `PRODUCTION_E2E_SUCCESS`。

## 1. 环境

Windows 11、Node.js 22+。路径：

```text
D:\my-uniswap-interface-main\packages\syncnode-v2.4\automation\r535
```

## 2. 本地测试

```powershell
cd 'D:\my-uniswap-interface-main\packages\syncnode-v2.4\automation\r535'
npm test
npm run demo
```

期望：加密测试通过；demo 显示 `roundtrip: true`、`productionDepositRoundtrip: true`、`authMode: PASSWORD_V1`、`productionReady: false`（未注入 live deps 时）。

也可从包根：`npm run automation:r535:test`。

## 3. 真机 / 生产操作流程（与现网一致）

1. iPhone **Safari PWA** `/pwa/`：扫码配对 → `v24DeviceOwners` 绑定 Owner → `/api/owner-backup/target` → 粘贴官方 V3 → ECDH Deposit。  
2. Windows `/workflow/`：持有人会话 + InitializeOnly + **DeviceApproval**（无 Passkey）→ DROP 密码封存 **PASSWORD_V1**。  
3. 显式输入 **V3 Keystore 密码** → `POST /api/owner-vault/password/unlock`（15 分钟）。  
4. 完整授权计划：手机 DeviceApproval + 有效 `unlockToken` → 三种固定模板签名。  
5. 单独批准后广播 AccountPermissionUpdate → 回读 Active #3。  
6. 独立签名器 S 按策略执行 USDT；核对 SUCCESS、Transfer、JSON 审计。

Appium（可选）：仅导航至 TronLink 官方导出页；持有人完成官方验证。导航 ≠ 导出成功。优先 Safari 剪贴板交接，不要 OCR 密码。**Share Extension 非前提。** 自动化获取通道见 [R5.37-V3-ACQUISITION.zh.md](./R5.37-V3-ACQUISITION.zh.md)。

## 4. 编排入口

```js
import {createProductionAdapters} from './src/production-adapters.mjs';
import {receiveAndInitialize,executeApprovedUsdt,auditEvidence} from './src/workflow.mjs';

const adapters = createProductionAdapters({
  deviceGate, engine, services, ownerVault, migration, backupDeposit,
  broadcastEnabled: false, // 与 V2.5 默认一致
});
```

| 适配器 | 现网实现 |
| --- | --- |
| `verifyDeviceApproval` | V2.4 DeviceApproval gate |
| `decryptAndVerifyV3` | `migration-v3.decrypt` |
| `verifyOwnerChallenge` | `deriveAddress(P) == session.owner` |
| `initializeVault` | 已有 PASSWORD_V1 vault 或 `migration.commit` |
| `getCanonicalPlan` / `validatePolicy` | `engine.get` + policy |
| `broadcastAndWait` | `engine.execute`（默认 dry-run） |

## 5. 生产验收证据

迁移：`OWNER_KEYVAULT_READY`、V3 digest、MAC、地址一致、readback。  
链上：权限更新 txID、SUCCESS、Active #3 回读。  
USDT：真实 txID、SUCCESS、Transfer、策略快照、脱敏 JSON。  

任一项缺失 → **不得**标记 `PRODUCTION_E2E_SUCCESS`。

## 6. 与 starter ZIP 的关系

原独立 starter 的 demo-compat ECDH 仅保留给单元测试。  
**生产交接必须使用** `encryptProductionDeposit` / Deposit HTTP API，与 Safari PWA 一致。
