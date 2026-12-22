# G5 安全验收（独立）

**冻结基线：R556**（2026-12-12）。不启动 G6/G7。不关闭 DeviceApproval。不宣称 `G5_SECURITY_VERIFIED`。

## 真机进度

| 时刻 | 结果 |
| --- | --- |
| 15:39 | G5 UI 出，清单仍占位 |
| 15:51 | R556 自动诊断：`inventory=12`；预检 `DEVICE_NOT_PAIRED`；本账户 bound=0 |

## 门禁（与 15:51 对齐）

```text
G3_UI_RENDER                 = PASS
G4_DIAGNOSTIC_RENDER         = PASS
G5_INVENTORY_RENDER          = PASS
G5_INVALID_DEVICE_REJECT     = PASS

G5_SECURITY_VERIFIED         = false
DEVICE_BINDING_VERIFIED      = false
DEVICE_APPROVAL_VERIFIED     = false
ACCOUNT_KEYVAULT_CONFIGURED  = false
KEYVAULT_OWNER_MATCH         = false
KEYVAULT_INTEGRITY_VERIFIED  = false
PRODUCTION_E2E_SUCCESS       = false
FINAL_RELEASE                = BLOCKED
```

## 清单披露范围审查（15:51「已有归属」）

**结论：不是把其他 Owner 身份泄露给当前会话，但仍属有意披露。**

| 披露 | 是否返回 | 说明 |
| --- | --- | --- |
| 全部已配对 `deviceId` | 是 | G1 追加绑定必须能选目标设备 |
| `deviceType` / `hasPublicKey` | 是 | 凭证**存在性**；≠ 持有证明 / ≠ 有效签名 |
| `boundToThisOwner` | 是 | 相对本会话 |
| `hasAnyOwnerBinding` | 是（仅布尔） | 「有人已绑定」；**不**返回地址或 Owner 列表 |
| 其他 Owner 地址 / `owners[]` | **否** | 单测锁定；真机 JSON 不得出现 |

`p256` = NIST P-256 设备密钥类型；`pubkey` = relay 存有公钥。存在公钥 ≠ 已取得该设备签名，也 ≠ 当前账户有权使用。

## 自动化（`yarn g5:security-acceptance` / `test-v25/g5-security-acceptance.test.mjs`）

- 清单无其他 Owner 地址；`hasAnyOwnerBinding` 仅为 boolean
- 未认证 401；未配对 preflight 拒绝；无持有人批准则 commit → `DEVICE_APPROVAL_REQUIRED`
- 审计无 token
- 门禁常量保持 `G5_SECURITY_VERIFIED=false`

跨账户 KeyVault 阻断见 `multi-owner-isolation`；绑定持久化/重启见 `device-binding-restart`。`DEVICE_NOT_PAIRED` ≠ 全部跨账户场景已验收。

## 冻结后优先（独立实验账户）

1. 选清单中一台 → 发起绑定 → **设备持有人**批准 → commit  
2. 复测 `boundDeviceCount≥1` + 重启恢复  
3. 账户独立 KeyVault 配置与隔离；完整性探针仍单独项  
4. 独立核验审计文件  

单测通过 ≠ 真机 G5 全过；不得把 12 台已配对设备自动视为当前账户授权设备。
