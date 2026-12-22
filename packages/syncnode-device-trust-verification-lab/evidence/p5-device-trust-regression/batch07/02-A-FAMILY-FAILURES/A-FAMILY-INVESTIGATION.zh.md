# B07-03 A 族三项失败专项审查（作者侧 REPORTED；未改产品门禁）

## 失败清单（ST06 / 单独复现一致）

| ID | 测试 | 期望 | 实际 |
| --- | --- | --- | --- |
| A-1 | `device holder approval appends account B…`（`device-binding-http.test.mjs:84`） | `DEVICE_ALREADY_BOUND` | `DEVICE_TRUST_INCONSISTENT` |
| A-2 | `G5 preflight rejects unpaired ids…`（同文件 `:313`） | `DEVICE_ALREADY_BOUND` | `DEVICE_TRUST_INCONSISTENT` |
| A-3 | `S05: bindings, unbinds and tombstones…`（`device-binding-restart…:109`） | bind `200` | `409` + `DEVICE_TRUST_INCONSISTENT` |

单独复现 A-1：`node --test --test-name-pattern="device holder approval" test-v25/device-binding-http.test.mjs` → 同断言失败（非竞态）。

## 根因候选（强证据，待独立复核）

R5.59 `validateDeviceTrust` / `evaluateTrustConditions` 中的 **K03**：

```text
if (effectiveBound && hasPubkey && !hasApproval)
  → PUBKEY_WITHOUT_HOLDER_APPROVAL → DEVICE_TRUST_STATUS=INCONSISTENT
```

`/api/device-binding/options` 与 `preflight`（`device-binding-routes.mjs`）调用 `evaluateServerDeviceTrust(...)` 时**未传入** `hasHolderApprovalEvidence`（默认假）。

确定性复现（无 HTTP）：

| 输入 | `DEVICE_TRUST_STATUS` | `gateSensitiveDeviceAction` |
| --- | --- | --- |
| paired+bound+pubkey，**无** approval 标志 | `INCONSISTENT`（矛盾=`PUBKEY_WITHOUT_HOLDER_APPROVAL`） | `409 DEVICE_TRUST_INCONSISTENT` |
| 同上 + `hasHolderApprovalEvidence:true` | `TRUST_VERIFIED` | `ok` |

因此 INCONSISTENT 门禁在 `DEVICE_ALREADY_BOUND` 检查**之前**返回，测试永远看不到后者。

源码注释已记载同类问题：`device-trust-validator.js` FIX01 — “missing this flag invented K03 → false INCONSISTENT”。

## 与 A-2 安全原则的关系

| 原则 | 本批立场 |
| --- | --- |
| 不把账户绑定记录直接当作当前设备授权 | **保持**：不得用“ledger 有绑定”自动设 `hasHolderApprovalEvidence=true` |
| 账户/设备/请求隔离、撤销、缺证拒绝 | **保持** |
| 旧版 Ledger DEFAULT_DENY | **保持** |
| 自动绑定 ≠ 持有人批准 | **保持** |

## 规范冲突登记（不追求 269/269）

| 字段 | 值 |
| --- | --- |
| 编号 | `SPEC-B07-A-K03-VS-ALREADY-BOUND` |
| 冲突 | R5.59 K03（公钥≠持有证明 → INCONSISTENT） vs 既有 A 族测试语义（已绑定应返回 `DEVICE_ALREADY_BOUND`） |
| 安全偏好 | **宁可错误拒绝，也不要把绑定当批准** |
| 禁止的“修复” | 改测试接受 INCONSISTENT 并宣称功能已通；或 `bound ⇒ hasHolderApprovalEvidence` |
| 可考虑的安全修复方向（待独立审查批准后实施） | 仅当存在**可审计的持有人批准证据**（例如 `device_owner_bound` 审计且当时 `verifyBinding` 通过）时传入 `hasHolderApprovalEvidence`；或对 *options/preflight 已绑定短路* 在确认非 orphan 后返回 `DEVICE_ALREADY_BOUND`，且**不**放宽 Deposit/InitializeOnly 的 K03 |
| 状态 | `OPEN` / `SPEC_CONFLICT_REGISTERED` |

## 本批未做

- 未修改 `device-trust-validator.js` / `device-binding-routes.mjs` / A 族断言
- 未放宽超时/重试
- 未将绑定视为 DeviceApproval
