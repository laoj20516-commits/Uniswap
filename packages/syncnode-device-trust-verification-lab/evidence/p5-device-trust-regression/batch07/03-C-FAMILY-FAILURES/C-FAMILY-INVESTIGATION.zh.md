# B07-04 C 族两项失败专项审查（作者侧 REPORTED；K04 / 生产栈未改）

## 失败清单

| ID | 测试 | 期望 | 实际 | 单独复现 |
| --- | --- | --- | --- | --- |
| C-1 | `R5.36 HTTP: standalone InitializeOnly…`（`password-unlock-http-r535.test.mjs:166`） | `turn=WINDOWS_INIT_ONLY` | `turn=DEVICE_TRUST_INCONSISTENT` | 是 |
| C-2 | `R558 P02 lab: experimental V3 ECDH deposit…`（`:258`） | `handoff.depositReady===true` | `false` | 是 |

二者均在 **InitializeOnly / 实验 KeyVault 状态机之前** 被设备信任快照挡住；本批**未**进入六状态机断言本身。

## 根因候选（强证据）

`v25-workflow` handoff 在 vault **尚未 configured** 时，若 `acquisitionStatus().supported===true`，会设 `depositReadyClaim=true`，同时 `vaultIntegrityVerified=false`，一并传入 `buildDeviceTrustSnapshot`。

`device-trust-validator` **K04**：

```text
depositReadyClaim && vaultIntegrityVerified !== true
  → DEPOSIT_READY_WITHOUT_INTEGRITY → DEVICE_TRUST_STATUS=INCONSISTENT
```

确定性复现（合成 paired+bound 设备）：

| 输入 | `DEVICE_TRUST_STATUS` | 矛盾码 |
| --- | --- | --- |
| `depositReadyClaim=false`, integrity=false | `TRUST_VERIFIED` | （无） |
| `depositReadyClaim=true`, integrity=false | `INCONSISTENT` | `DEPOSIT_READY_WITHOUT_INTEGRITY` |
| `depositReadyClaim=true`, integrity=true | `TRUST_VERIFIED` | （无） |

handoff 优先：

```text
if (snap.DEVICE_TRUST_STATUS==='INCONSISTENT' || orphanBoundCount>0) turn='DEVICE_TRUST_INCONSISTENT'
```

且 `depositReady = depositReadyClaim && DEPOSIT_DEVICE_READY && STATUS!==INCONSISTENT` → C-2 的 `depositReady=false`。

## 与 C 族约束 / 六状态机

| 约束 | 本批 |
| --- | --- |
| 不修改生产 K04 | **遵守**（未改 validator） |
| 不恢复真实钱包 V3 导入 | **遵守** |
| 不替代 Owner / DeviceApproval | **遵守** |
| 六状态（LAB_*）交易授权语义 | **未触达**（失败发生在 handoff 信任门） |

## 规范冲突登记

| 字段 | 值 |
| --- | --- |
| 编号 | `SPEC-B07-C-K04-VS-HANDOFF-INIT` |
| 冲突 | Handoff 需要在 InitializeOnly **之前**表达“备份已就绪 / 可发起 Init”（`depositReadyClaim`），与 K04“Deposit 就绪必须以金库完整性为前提”硬冲突 |
| 安全偏好 | **保持 K04 对真正 Deposit 就绪的硬拒绝**；不得为了绿灯而在 integrity=false 时宣称 DEPOSIT_READY |
| 禁止的“修复” | 删除 K04；或测试改认 `DEVICE_TRUST_INCONSISTENT` 为成功路径；或恢复真实 V3 / 放宽 Owner |
| 可考虑方向（待独立审查） | 拆分语义：`backupAcquisitionSupported`（导航用）≠ `depositReadyClaim`（信任/K04 用）；或 handoff turn 在无 orphan 时用前者计算 `WINDOWS_INIT_ONLY`，且响应中 `depositReady` 仍受 K04 约束并文档化 |
| 状态 | `OPEN` / `SPEC_CONFLICT_REGISTERED` |

## 与 A 族关系

A 族主因是 **K03**（options/preflight 未传 `hasHolderApprovalEvidence`）；C 族主因是 **K04**（handoff 的 depositReadyClaim）。同属 R5.59 信任门，但是**不同矛盾码**；不得合并为一次“关掉 INCONSISTENT”的修复。
