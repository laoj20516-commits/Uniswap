# R5.59.1 — 本地源码防御性审查（SOURCE_REVIEW）

**日期：** 2026-12-14  
**范围：** monorepo `packages/syncnode-v2.4`（非外部 ZIP 上传；本仓即为实现源）  
**约束：** `FEATURE_FREEZE=true` · 本文件只审查、不扩功能 · **不新增正式 PASS**  
**证据包：** `R559.1-SOURCE-REVIEW-PACK.zip`

## 状态口径（勿把已报告实现改回「未实施」）

| 编号 | 缺陷 | 仓内实现 | 正式/FIELD 验收 |
| --- | --- | --- | --- |
| A01 | Relay vs 绑定不一致 | Snapshot 分类 `VALID_BOUND`/`ORPHAN_BOUND` | 待 FIELD |
| A02 | Deposit vs Trust 冲突 | `ensureBrowserDeviceBoundForDeposit` 拒绝 orphan/INCONSISTENT | 待 FIELD |
| A03 | Handoff 缺信任字段 | `handoff-status` 共用 Snapshot + `DEVICE_TRUST_STATUS` | 待 FIELD |
| A04 | 服务端门禁覆盖 | **A04 安全修复已接线敏感突变入口**（见 `A04-COVERAGE-INVENTORY.zh.md`） | 待 FIELD / 独立复核 |

## Snapshot 接线核验（是否「真正共用」）

| 模块 | 是否调用 `buildDeviceTrustSnapshot` | 结论 |
| --- | --- | --- |
| Diagnostics `GET /api/device-binding/diagnostics` | ✓ | 统一数据源 |
| Handoff `GET /api/owner-migration/handoff-status` | ✓ | 与 diagnostics 同源 |
| Bind options / preflight | ✓（经 `evaluateServerDeviceTrust` + orphan gate） | 服务端拒绝 |
| `POST /api/owner-migration/options` | ✓ `assertValidBoundDevice` | 已接 |
| G3/G4/G5 UI | 消费 handoff/diagnostics；本地 validator 作补充 | 优先服务端字段 |
| Deposit UI | 读 diagnostics；orphan → throw | 客户端门禁 + 服务端字段 |
| Account KeyVault routes | ✓ `evaluateBoundDeviceGate`（A04 修复后） | 敏感突变已接 |
| `workflows/.../unified/options` 等 | ✓ 已接 | 敏感突变已接 |
| owner-signing / r536 sign options | ✓ 已接 | 敏感突变已接 |
| readiness / WC `isDeviceBound` | 只读/辅助仍可扫 owners | 非突变放行路径 |

**结论：** A01–A03 为 REPORTED；A04 敏感突变入口已 `REPORTED_LAB`（≠ FIELD PASS）。`DEVICE_TRUST_VERIFIED` 仍 false；独立批准保留。

## 枚举对照

仓内 `DEVICE_TRUST_STATUS`（validator）：`UNPAIRED`/`PAIRED`/`BOUND`/`INCONSISTENT`/`TRUST_VERIFIED`/`REVOKED`/`BLOCKED`。  
建议中的 `UNKNOWN`/`NOT_PAIRED`/`NOT_BOUND`/`EXPIRED` **尚未**作为独立枚举落地；能力由 classification + gate codes（如 `DEVICE_NOT_PAIRED`）覆盖。`TRUST_VERIFIED` ≠ DeviceApproval。

## F01–F10（实施 vs 验收）

| 编号 | 仓内 | FIELD/独立验收 |
| --- | --- | --- |
| F01–F02 | REPORTED（定位+分类） | NOT_RUN |
| F03–F06 | REPORTED_IMPLEMENTED / LAB | NOT_RUN（FIELD-F01–F06） |
| F07 | 既有 account vault 测试存在；本轮未新跑完整 mock KeyVault 包 | 待完成 |
| F08 | DeviceApproval 机制保留；未因 Snapshot 跳过 | 待完整验证 |
| F09 | 无完整「正常+异常」单一 E2E 宣称 | 待执行 |
| F10 | `npm run r559:test` **50/50** + HTTP orphan | REPORTED；≠ FIELD |

## 发布门禁（不变）

```text
VERSION                     = R5.59.1
FEATURE_FREEZE              = true
SOURCE_REVIEW               = REPORTED_LOCAL_COMPLETE
TRUST_SNAPSHOT              = REPORTED_IMPLEMENTED
UNIT_TEST                   = REPORTED_PASS_54/54
HTTP_ORPHAN_GATE            = REPORTED_PASS
FIELD_SECURITY_PASS         = 0/6
ROOT_CAUSE_FIX_VERIFIED     = false
SERVER_ENFORCEMENT_VERIFIED = false
A04_FULL_COVERAGE           = REPORTED_LAB
SECURITY_REMEDIATION        = REPORTED_IMPLEMENTED_LAB
AUTO_TRUST_REPAIR           = false
DEVICE_APPROVAL_REQUIRED    = true
BROADCAST_ENABLED           = false
FINAL_RELEASE               = BLOCKED
```

## 下一步（不扩功能）

1. 独立方打开 `R559.1-SOURCE-REVIEW-PACK-unpacked/` 或 ZIP 复核 A04 接线。  
2. F07–F09 模拟验收加深后进入 FIELD-F01–F06。  
3. 未填满 FIELD 不得标 `ROOT_CAUSE_FIX_VERIFIED` / 正式 PASS。
