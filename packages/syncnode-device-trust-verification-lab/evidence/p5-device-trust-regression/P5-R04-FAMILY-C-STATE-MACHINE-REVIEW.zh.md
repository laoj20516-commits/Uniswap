# P5-R04 — 族 C：独立实验状态机评审（仅评审，未改 K04 / depositReady）

## 决定（采纳用户方案）

选择"独立中间状态"方案，**不修改现有 K04 实现**，不改 `depositReady`，不伪造完整性状态，不放宽门禁。

## 问题复述（证据：`sandbox-diag.log`）

账户流程 "备份已存入 → InitializeOnly" 之间，`depositReadyClaim=true` 而 `vaultIntegrityVerified=false`，validator K04（`DEPOSIT_READY_WITHOUT_INTEGRITY`）判 INCONSISTENT，`depositReady` 恒为 false。K04 与 validator 单测（"声称就绪但缺完整性 → INCONSISTENT"）一致且正确；冲突在于生产代码把"已存入"当作"声称就绪"传入。

## 独立实验状态模型（仅用于模拟环境，不接入生产路径）

| 状态 | 含义 | 授权就绪 |
| --- | --- | --- |
| LAB_NOT_CONFIGURED | 未配置 | 否 |
| LAB_DATA_STORED | 实验数据已保存 | 否 |
| LAB_INITIALIZATION_PENDING | 等待实验初始化 | 否 |
| LAB_INTEGRITY_FAILED | 完整性验证失败 | 否 |
| LAB_INTEGRITY_VERIFIED | 实验完整性验证通过 | 否 |
| LAB_APPROVAL_PENDING | 等待独立批准 | 否 |

任何状态都不等于 `depositReady` 或授权就绪；"就绪"仅可在独立批准（DeviceApproval，本项目外的既有门禁）之后产生，且本模型不产生该事件。

### 迁移规则（评审用）

`NOT_CONFIGURED → DATA_STORED → INITIALIZATION_PENDING → (INTEGRITY_VERIFIED | INTEGRITY_FAILED) → APPROVAL_PENDING`

- `INTEGRITY_FAILED` 为终态（不得自动回退或重试覆盖）；
- 无后向跳转到 `INTEGRITY_VERIFIED` 的捷径（必须经 INITIALIZATION_PENDING）；
- 任一状态下 K04 判定输入 `depositReadyClaim` 只由"声称金库已就绪/可授权"产生，不由 `DATA_STORED` 产生。

## 对 K04 的约束（保持）

- 缺完整性证据却声称就绪 → 仍 INCONSISTENT（`automation/r548/tests/device-trust-validator.test.mjs` S05 继续锁定）。
- 不得以修改 `depositReady`、`vaultIntegrityVerified` 或测试预期来消除 R5.36 / r558-p02 失败。

## 下一步（尚未执行，需另行授权）

1. 在 lab 包内以纯模型（无 IO）实现上表状态机 + `fast-check`/表驱动测试（含非法迁移、完整性失败终态）；
2. 评审生产 handoff 是否应把"已存入"以独立字段（如 `labDataStored`）传出，而不是复用 `depositReadyClaim`——这会触及生产语义，需独立安全评审。

## 状态

`P5_FAMILY_C = SEPARATE_SEMANTIC_REVIEW`；`K04_ENFORCEMENT = UNCHANGED`；族 C 的 2 项失败保持（R5.36 HTTP、r558-p02）。
