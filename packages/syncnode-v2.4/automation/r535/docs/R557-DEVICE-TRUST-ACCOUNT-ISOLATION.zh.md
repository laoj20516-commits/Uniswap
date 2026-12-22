# SyncNode R557 — Device Trust & Account Isolation

**状态（2026-12-12）：** R557 诊断/隔离接线已收敛；后续研发见 **[R558-STATUS-BASELINE.zh.md](./R558-STATUS-BASELINE.zh.md)**（设备信任 + 实验金库 + DeviceApproval E2E）。  
**不关闭 DeviceApproval；不宣称 `PRODUCTION_E2E_SUCCESS`。**

## 安全门禁（保持）

```text
DEVICE_BINDING_VERIFIED              = false
KEYVAULT_CRYPTOGRAPHIC_VERIFIED      = false
DEVICE_APPROVAL_VERIFIED             = false
PRODUCTION_E2E_SUCCESS               = false
FINAL_RELEASE                        = BLOCKED
```

## 对账户 `TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg` 的结论

钱包连接 / Owner 会话已 PASS。重复「连接并授权」**无法**前进。

| 阻断 | 性质 | 解法 |
| --- | --- | --- |
| P01 `boundDeviceCount=0` | **操作缺口**（G1 API 已有） | 清单选设备 → 发起绑定 → **配对设备持有人**批准 `DEVICE_OWNER_BINDING` → 提交；不可改 sessionStorage / 库表冒充 |
| P02 全局金库归属不匹配 | **代码缺口（部分已修）** | handoff 按本会话账户判断独立 KeyVault（R557-04） |
| P03 完整性 | **代码缺口（部分已修）** | 结构探针；`vaultCryptographicIntegrityVerified` 仍 false |
| Active #3 / Signer S | **代码缺口（R557-08 实验已接线）** | `resolveVault` + `resolveAccountVaultForPlan`；真机/实验账户仍须绑定 + 账户金库 + DeviceApproval 后才能验收 |

`deviceApprovalHandoff=true` 仅表示探测步骤跑过，**≠** `deviceApprovalVerified`。

## 完整流程（实验账户）

```text
S01 Provider              ✅
S02 账户连接              ✅
S03 Owner 会话            ✅
S04 选已配对设备 + 预检   ← 操作
S05 设备持有人批准绑定    ← 操作（P01）
S06 本账户 KeyVault 存入/InitializeOnly  ← 操作 + /api/account-vault
S07 结构完整性            ← R557-05（crypto 仍待）
S08 DeviceApproval 计划批准
S09–S12 Active #3 / Signer ← R557-08 已按账户选 vault；真机 E2E 仍 BLOCKED
```

## 本增量已实现

| ID | 内容 |
| --- | --- |
| R557-04 | `handoff-status` 优先账户 KeyVault；`vaultScope`；结构完整性字段 |
| R557-05 | `server/vault-integrity.mjs` 结构探针；handoff 上 `vaultCryptographicIntegrityVerified` 仍 false |
| R557-05b | `verifyOwnerKeyVaultCryptographic` + `POST /api/account-vault/integrity/verify`（unlock + 会话消息验签）；错误凭证/vaultId 篡改拒绝；**生产门禁仍 false** |
| R557-03 | 仍用现有 `/api/device-binding/*`；真机持有人批准才能 PASS |
| R557-08 | `resolve-account-vault.mjs` + `createUnifiedAuthorization({resolveVault})`；`v25-main` 在 `accountVaults` 之后接线；handoff `unifiedUsesAccountVault`；隔离/签名单测 `r557-08-permission-isolation.test.mjs` |

## 未验收（下一刀）

| ID | 内容 |
| --- | --- |
| R557-01/02/03 | 真机设备信任：批准、持久化、撤销 |
| R557-09/10 | 实验 Active #3 广播关 + 完整 E2E（门禁仍 false） |

## 命令

```bash
node --test test-v25/vault-integrity.test.mjs
node --test test-v25/resolve-account-vault.test.mjs
node --test test-v25/r557-08-permission-isolation.test.mjs
node --test --test-name-pattern="handoff-status" test-v25/device-binding-http.test.mjs
node --test test-v25/multi-owner-isolation.test.mjs
```

`integrity/verify` 单次 `cryptographicVerified:true` ≠ `KEYVAULT_CRYPTOGRAPHIC_VERIFIED` 生产门禁。

服务需 `stack:restart`。真机：先完成 P01 持有人批准，再为本账户做独立 KeyVault；R557-08 实验接线≠生产 PASS。
