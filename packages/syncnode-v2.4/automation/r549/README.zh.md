# R5.49 — Nile 权限核验 → Signer S → USDT 构建/预检 → 受控广播 → 回执

在 `packages/syncnode-v2.4` 内运行。不修改 R5.48 Provider / 连接 / REUSE。默认不广播；仅第 6 步在 SUCCESS + Transfer 核验后可将 `PRODUCTION_E2E_SUCCESS` 置 true。

**2026-11-21 手机新账户增量：** 按用户要求，手机入口已支持连接账户后自动绑定本次 Owner，无需 Windows 手动改地址。新增的动态绑定分支见 [PHONE-ACCOUNT-AUTOBIND.zh.md](./PHONE-ACCOUNT-AUTOBIND.zh.md)；下方旧账户示例与历史真链证据保留，不作为新账户授权或成功依据。

## 第 1 步：Nile 账户权限独立核验

直接读取节点，不访问 `/api/r548/chain-status`，不加载 KeyVault / Signer 私钥。

```powershell
$env:DEVICE_APPROVAL_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'
$env:SYNCNODE_SIGNER_BASE58 = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:NILE_FULL_HOST = 'https://nile.trongrid.io'
node scripts/r549-verify-permissions.mjs > r549-permissions.json
```

- 实现：`automation/r549/verify-permissions.mjs`
- 创世块仅用于确认 Nile 网络身份；主体是 Owner / Active #3 / Signer S / 类型 31 比对。
- `broadcastEnabled=false` 表示本核验器无广播能力。

## 第 2 步：Signer S 本地签名探针

加载 Independent Signer S（OS-ACL 密钥目录），对 txID 做 SignPort/`signDigest`，恢复地址必须等于配置的 Signer S；并将签名附着到 `Permission_id=3` 的本地 fixture（**不上链**）。

```powershell
$env:DEVICE_APPROVAL_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'
$env:SYNCNODE_SIGNER_BASE58 = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
# 可选：显式目录；否则读 V25_CONFIG.signerDir，再回退 %LOCALAPPDATA%\SyncNodeV25\signer
$env:SYNCNODE_SIGNER_DIR = 'C:\Users\Administrator\AppData\Local\SyncNodeV25\signer'
node scripts/r549-probe-signer.mjs > r549-signer-probe.json
```

- 实现：`automation/r549/probe-signer.mjs`
- 复用 `getOrCreateIndependentSigner` / `createFileSigner`（`sync-node-tron` unified-workflow）
- `signTransactionMode=digest_attach`：与 Independent Signer S 以 txID 摘要签名的生产语义一致
- 不调用 `sendrawtransaction` / `executeApprovedUsdt` / 广播门禁

## 第 3 步：策略内未签名 USDT 交易构建

复用 `prepareProxyTransfer` → `chain.buildTrigger`（`wallet/triggersmartcontract`），绑定 Nile USDT、收款方、金额、`Permission_id=3`。**不签名、不广播。**

```powershell
$env:DEVICE_APPROVAL_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'
$env:SYNCNODE_SIGNER_BASE58 = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
# 可选：收款方默认 = Signer S；金额默认 1 base unit
$env:R549_USDT_RECIPIENT = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:R549_USDT_AMOUNT = '1'
$env:NILE_FULL_HOST = 'https://nile.trongrid.io'
node scripts/r549-build-usdt-tx.mjs > r549-usdt-unsigned.json
```

- 实现：`automation/r549/build-usdt-tx.mjs`
- 策略：`checkUsdtPolicy`（合约 / 收款白名单 / 金额上限 / permissionId=3）
- 构建：`sync-node-tron` `prepareProxyTransfer`（链上 Active #3 回读 + `usdtTransferCalldata` + `checkNativeTransferTx`）
- 证据：`unsignedTx` 摘要 + `preparedTx` 全文（供第 4 步窗口校验）+ `PRODUCTION_E2E_SUCCESS=false`

## 第 4 步：策略预检 + 防重放 + 签名窗口 + 链上权限回读

在签名/广播前重新校验：`checkUsdtPolicy`、Active #3 仍匹配 Signer S、`checkNativeTransferTx` 签名窗口、链上 `chainStatus(txID)=NOT_FOUND`、本地 seen ledger 未标记 `broadcasted`。

```powershell
$env:DEVICE_APPROVAL_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'
$env:SYNCNODE_SIGNER_BASE58 = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:R549_USDT_RECIPIENT = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:R549_USDT_AMOUNT = '1'
$env:NILE_FULL_HOST = 'https://nile.trongrid.io'
# 可选：传入第 3 步 JSON（含 preparedTx）；缺正文时会重建未签名交易
# $env:R549_UNSIGNED_TX_JSON = 'r549-usdt-unsigned.json'
node scripts/r549-preview-policy.mjs > r549-policy-preview.json
```

- 实现：`automation/r549/preview-policy.mjs`
- 策略：与 R5.48 `POST /api/r548/policy/preview` 同源 `checkUsdtPolicy`
- 权限：`businessPermissionProblems` 回读 Active #3
- 窗口：`checkNativeTransferTx(..., nowMs, windowMs)`
- 防重放：`wallet/gettransactioninfobyid` / `gettransactionbyid` + `%LOCALAPPDATA%\SyncNode\...\ledger\r549-tx-seen.json`
- `readyForSign=true` 仅表示预检通过，**仍不签名、不广播**

## 真链开闸前核对（流程确认 ≠ 授权）

聊天中「确认流程 / 下一步是真链广播」**不等于**开闸。开闸须同时设置环境变量口令，并当面核对：

| 项 | 值 |
| --- | --- |
| 网络 | Nile `https://nile.trongrid.io` |
| Owner | `TCbZ6avoQM3isTbw1AbyU5598aze5aibwd` |
| USDT | `TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf` |
| 收款方（完整） | `TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi` |
| 金额 | `1` base unit |
| 口令 | `R549_APPROVE_BROADCAST=I_CONFIRM_NILE_USDT_BROADCAST` |

此前第 3/4 步的 `txID` **作废**；第 5 步会重建交易并重验有效期。广播得到的 txID **不是**成功。

## 第 5 步：受控签名 + 单次广播

执行前**重新**跑第 4 步预检（重建 tx）；须同时满足：

1. `V25_ALLOW_BROADCAST=true`
2. `R549_APPROVE_BROADCAST=I_CONFIRM_NILE_USDT_BROADCAST`（精确口令，不是 `true`）
3. `R549_CONFIRM_RECIPIENT` / `R549_CONFIRM_AMOUNT` 与当次绑定一致

```powershell
$env:DEVICE_APPROVAL_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'
$env:SYNCNODE_SIGNER_BASE58 = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:R549_USDT_RECIPIENT = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:R549_USDT_AMOUNT = '1'
$env:R549_CONFIRM_RECIPIENT = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
$env:R549_CONFIRM_AMOUNT = '1'
$env:V25_ALLOW_BROADCAST = 'true'
$env:R549_APPROVE_BROADCAST = 'I_CONFIRM_NILE_USDT_BROADCAST'
$env:NILE_FULL_HOST = 'https://nile.trongrid.io'
node scripts/r549-sign-and-broadcast.mjs > r549-step5.json
# 广播后立即关闭门禁
Remove-Item Env:V25_ALLOW_BROADCAST -ErrorAction SilentlyContinue
Remove-Item Env:R549_APPROVE_BROADCAST -ErrorAction SilentlyContinue
```

- 实现：`automation/r549/sign-and-broadcast.mjs`
- 签名：Independent Signer S `signDigest` + `Permission_id=3` 附着；本地 tally / 可选 `getsignweight`
- 广播：`chain.broadcastOnce` **恰好一次**；本地 ledger 记 `broadcasted`
- 本步 `PRODUCTION_E2E_SUCCESS` **恒为 false**（须第 6 步回执）

## 第 6 步：链上回执 + Transfer 事件 + 证据落盘

轮询 `chainStatus` → `gettransactionbyid` / `gettransactioninfobyid` → `verifyNativeTransferTransaction`。  
**仅当** SUCCESS + 精确 Transfer(A→B, amount) + 证据写入 `%USERPROFILE%\SyncNodeEvidence\R549` 时置 `PRODUCTION_E2E_SUCCESS=true`。

```powershell
$env:R549_STEP5_JSON = $env:USERPROFILE + '\SyncNodeEvidence\R549\<step5-file>.json'
# 或显式：$env:R549_TX_ID = '<step5 signedTx.txID>'
node scripts/r549-confirm-receipt.mjs > r549-step6.json
```

- 实现：`automation/r549/confirm-receipt.mjs` · 证据：`automation/r549/evidence.mjs`

## 测试

```powershell
npm run r549:test
npm run r548:test
```

## 本次实际验证（2026-11-21）

### 第 1 步

- 自动化：权限核验相关用例通过；真实 Nile 节点 `ok=true`（Owner / Active #3 / Signer S / 类型 31）。

### 第 2 步

- 自动化：`r549:test` **35/35**；R5.48 回归 **37/37**。
- 真实 Signer S 目录探针：`ok=true`，`signEngine=tronlink-core`，恢复地址 `TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi`，`permissionId=3`，`broadcastAttempted=false`，`PRODUCTION_E2E_SUCCESS=false`。

### 第 3 步

- 自动化：`r549:test` **42/42**；R5.48 回归 **37/37**。
- 真实 Nile 构建：`ok=true`，`Permission_id=3`，Nile USDT + `transfer` 选择子，收款方 Signer S，金额 `1`，`signed=false`，`broadcastAttempted=false`，`PRODUCTION_E2E_SUCCESS=false`。

### 第 4 步

- 自动化：`r549:test` **49/49**；R5.48 回归 **37/37**。
- 真实 Nile 预检：`ok=true`，`readyForSign=true`，策略通过，Active #3 站立，签名窗口有效，`chainStatus=NOT_FOUND`，本地记 `previewed`；`signed=false`，`broadcastAttempted=false`，`PRODUCTION_E2E_SUCCESS=false`。

### 第 5–6 步（真链 · 2026-11-21 操作员显式开闸）

- 第 5 步：`ok=true`，`broadcastAccepted=true`，`txID=b9926a55e9dec9d667ea286847ed8c616ed7e9402d0b4f5d07780c25e14de5d7`，`PRODUCTION_E2E_SUCCESS=false`；证据 `SyncNodeEvidence\R549\r549-step5-…json`。
- 第 6 步：`SUCCESS` block `72902218`，Transfer 金额 `1` 匹配，证据落盘；**`PRODUCTION_E2E_SUCCESS=true`**（`r549-step6-…json`）。
- 结束后广播门禁已关闭；未重发。
