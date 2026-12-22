# SyncNode R5.58 — Account Trust & Authorization E2E

**冻结日：** 2026-12-12（现场更新 2026-12-13）  
**增量（2026-12-14）：** [D01—D08](./R5.58-D01-D08-ACCEPTANCE.zh.md) — P01 正式：HTTP/磁盘 OK，真机 SW 未核 → F01–F05 `0/5`；P02 lab REPORTED；现场主阻断仍 P02；`FINAL_RELEASE=BLOCKED`  

**继承：** R557（账户级 KeyVault 诊断、`resolveVault`、结构/密码学探针接线）  
**不重做：** 钱包连接 / Owner 会话 / Nile 网络（已 PASS）  
**不做：** 自动换候选 · 跳过 DeviceApproval · 他户 KeyVault · 改 Vue/Vite 架构 · 无证据新增 PASS · **本阶段不再增加功能**

## 与生产门禁的关系

| 门禁 | 值 | 说明 |
| --- | --- | --- |
| `PRODUCTION_E2E_SUCCESS` | **false** | 恒保持，直至真实持有人 + 真链独立验收 |
| `FINAL_RELEASE` | **BLOCKED** | 同上 |
| `LAB_E2E_SUCCESS` | 实验证据字段 | 仅虚拟账户 / 实验密钥 / 广播关；**≠** 生产 |

```text
DEVICE_BINDING_VERIFIED              = false   # 生产（现场已报告 BOUND，仍须独立验签/持久化复测）
KEYVAULT_CRYPTOGRAPHIC_VERIFIED      = false   # 生产
DEVICE_APPROVAL_VERIFIED             = false   # 生产
PRODUCTION_E2E_SUCCESS               = false
FINAL_RELEASE                        = BLOCKED
```

## 四种能力不可混同

| 技术能力 | 是否等同交易授权 |
| --- | --- |
| WalletConnect / TronLink 连接 | 否 |
| Owner 登录挑战 | 否 |
| WebAuthn / 设备认证 / DeviceApproval | 否（计划级批准，≠ 任意交易） |
| 账户持有人对明确交易的有效签名 | 是 |

账户级 KeyVault **不能**自动变成现有钱包 Owner 私钥；实验密钥闭环 **不能**认定为真实钱包已授权。  
Windows lab host 签名 **不能**视为 iPhone TronLink 交易授权。

## 当前现场（TZGYY）判定

| 项 | 状态 |
| --- | --- |
| WALLET / OWNER / NILE | PASS |
| ACCOUNT_VAULT_SCOPE | REPORTED（`vaultScope=account`，`unifiedUsesAccountVault=true`） |
| DEVICE_BINDING | **REPORTED PASS**（现场 handoff/G4/G5 一致 `boundDeviceCount=2`：lab host + Deposit 浏览器 `388429ae…`；生产验签仍 false） |
| HANDOFF_STATE_SYNC | **PASS**（不再改绑定计数/展示逻辑） |
| DEPOSIT_BROWSER_DEVICE | **REPORTED READY**（enroll/bind ok；clock-skew 已关闭） |
| ACCOUNT_KEYVAULT | **NOT_CONFIGURED** ← **当前唯一业务阻断** |
| KEYVAULT_INTEGRITY | NOT_VERIFIED |
| DeviceApproval / Active #3 / Signer S | BLOCKED / 未执行 |

**现场冻结判定（2026-12-13）：**

```text
P01_DEVICE_BINDING       = REPORTED_PASS
HANDOFF_STATE_SYNC       = PASS
BOUND_DEVICE_COUNT       = 2
P02_DEVICE_READINESS     = REPORTED_PASS
P02_V3_DEPOSIT           = NOT_COMPLETED   ← 下一步
KEYVAULT_INTEGRITY       = NOT_VERIFIED
PRODUCTION_E2E_SUCCESS   = FALSE
```

**研发重点已转向：** 独立实验 KeyVault 安全验收（`npm run r558:p02-lab`：实验 Owner B · ECDH Deposit · 错户拒绝 · InitializeOnly · integrity；≠ TZGYY 真机宣称）。  
真机 P02 仍须 G3 选**本账户**实验 V3 + 密码 + 授权后存入；**禁止**全局 DROP / 主资产 Keystore。

## P0 模块（本阶段研发焦点）

| 模块 | 要求 | 验收 |
| --- | --- | --- |
| Device Registry | 凭证真实性、配对有效、撤销 | 伪造 id 拒绝；配对可枚举 |
| Device Session | 候选 deviceId 可恢复（不发明设备） | 选择/登记后会话可回填；丢失≠解绑 |
| Device Binding | 持有人明确批准 + 持久化 | 现场已报告 `bound≥1`；生产验签/重启复测仍待 |
| Account KeyVault | 独立账户金库 InitializeOnly | `vaultConfigured=true` 且 `vaultOwnerMatchesSession=true` |
| Integrity Engine | unlock + 验签 | 单次 `cryptographicVerified=true`（生产门禁仍 false） |
| DeviceApproval | 计划绑定、nonce、防重放 | 授权上下文 READY；重放拒绝 |

P1（虚拟 Active #3 / Signer S / 交易 / 多环境回归）在 P0 实验室证据齐后再开。

## 实验闭环顺序

```text
实验 Owner 会话
 → 设备凭证 / 清单选择（会话记忆候选 id）
 → 持有人批准 DEVICE_OWNER_BINDING → 持久化   ← 现场已报告
 → 本账户 V3 ECDH Deposit（≠ 全局 DROP）
 → 独立 Account KeyVault InitializeOnly（lab host 可签本机设备）
 → integrity/verify（实验）
 → DeviceApproval → unified authorize（广播关）
 → （P1）虚拟 Active #3 / Signer S / 回读 / LAB_E2E 证据
```

## 真机主按钮（推荐）

首页 **「打开 TronLink 并继续」** → 授权页 autorun：

1. 连接 → Owner 验证  
2. **自动发起/提交设备绑定**（候选=清单/lab host）  
3. 绑定后 **刷新 G4/G5**（以 handoff/diagnostics 为准）  
4. **自动尝试账户 KeyVault InitializeOnly**（须本账户 `depositReady`；否则明确 `ACCOUNT_V3_DEPOSIT_REQUIRED`）  

若目标为已登记 Windows lab host，`DEVICE_OWNER_BINDING` / InitializeOnly 的 DeviceApproval 由服务端用 lab-host 私钥**明确签名**（仍验签；不批准其他手机）。

`rev=r558-auto-enroll`。须 `stack:restart` 使账户 InitializeOnly 的 lab-host 挂钩生效；pairing-image 自动发码依赖 relay `autoPairing`。

## Windows 统一入口（调试）

```bash
npm run r558:run                 # 须显式 R558_TARGET_OWNER + 可用会话
npm run r558:run -- --labs
npm run stack:restart            # 使 lab-host auto-approve（绑定 + InitializeOnly）生效
```

会话：目标 Owner = 显式 `R558_TARGET_OWNER` / `R558_OWNER_ADDRESS`（或已校验的 `R558_SESSION_TOKEN` 所属 Owner）。  
WC = 登录通道（challenge+sign），**不是**目标来源。  
未显式指定 → `TARGET_OWNER_REQUIRED`。金库解锁仅当 V3 地址=目标。

## P02 下一步（现场）

1. 手机硬刷新 `rev=r558-auto-enroll`，主按钮跑到 `ACCOUNT_V3_DEPOSIT_REQUIRED`。  
2. 主流程**自动**拉 Windows pairing-image → jsQR → enroll 本浏览器 → 自签绑定（**无需手扫 QR**；Deposit 设备 ≠ 仅 lab host）。  
3. 选择 **TZGYY** 官方 V3 + 密码 + 勾选授权 → **「存入本账户 V3 并自动 InitializeOnly」**。  
4. 复测 handoff：`vaultConfigured=true`、`vaultOwnerMatchesSession=true`、`turn=KEYVAULT_READY`。  
5. **不要**把全局 TCbZ6a DROP / 解锁当作 TZGYY 成功。

## 命令

```bash
npm run r558:run
npm run r558:test
node --test automation/r548/tests/device-binding-ui.test.mjs
node --test test-v25/r557-08-permission-isolation.test.mjs
node --test test-v25/vault-integrity.test.mjs
```

证据包若写出，文件名须含 `LAB_`，且 JSON 内 `PRODUCTION_E2E_SUCCESS:false`。
