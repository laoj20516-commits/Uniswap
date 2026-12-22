# P5-R02 — 族 A：持有人批准证据语义评审（仅评审，未改代码）

## 决定

撤回候选 A-1（`hasHolderApprovalEvidence = 有效绑定设备数 > 0`）。理由与用户评审一致：账户已有一个合法绑定设备，不代表**其他**设备自动获得批准。

## 现状（只读核对）

| 位置 | 证据口径 |
| --- | --- |
| `device-binding-routes.mjs` `/options`（L70）、`/preflight`（L381） | 不传 `hasHolderApprovalEvidence` → validator 视为 `false`；`boundDeviceCount` 用**账本**计数（含孤儿） |
| `device-trust-snapshot.mjs` L163 | `hasHolderApprovalEvidence = boundDeviceCountValid > 0`（**账户级**，非逐设备） |
| `web/pwa/device-trust-validator.js` L271 | K03 = `effectiveBound && hasPubkey && !hasApproval`；`hasApproval` 取自 handoff 的 `validBoundCount>0`/`boundDeviceCount>0`（同为账户级） |

要点：

1. 路由与 snapshot **口径不一致**（路由恒为 false，snapshot 为账户级 true），这是族 A 失败的直接原因。
2. 但**把路由改成与 snapshot 相同的账户级口径，只是把一个弱语义复制到第二处**：snapshot 的账户级口径本身就违反"不得将其他设备的批准视为当前设备批准"。A-1 因此不采用。
3. `/options` 的候选设备（正要被绑定的设备）**按定义**还没有绑定记录与批准；K03 针对的是"已 BOUND 的设备缺少批准"，不应因候选设备尚无批准而触发。

## 修订候选 A-2（待下一轮独立评审后才实施）

证据改为**逐设备、逐账户、逐请求**：

`holderApprovalEvidenceFor(owner, deviceId)` 仅在同时满足时为 true：

1. 该设备对该 Owner 为 `VALID_BOUND`（Relay 有凭证 + 账本绑定，同一 owner 的 hexAddress 规范化后相等）；
2. 存在可追溯的批准记录，且与 **owner + deviceId + deviceRequestId（及 planHash）** 一致。来源：`device-owner-binding.jsonl` 审计中的 commit 事件；
3. 无 `unboundDevices` 撤销墓碑覆盖该记录之后的时间；
4. 配置引导绑定（autobind / 旧账本）**没有**逐设备批准记录者，必须显式标注为 `LEGACY_LEDGER_BINDING`，**不得**冒充持有人批准；对它们 K03 维持不一致（需用户决定迁移策略：重新批准 / 保持拒绝）。

K03 评估口径改为对**每个已 BOUND 设备**分别检查，候选（尚未绑定）设备不参与 K03。

## 必须保留的拒绝（A-2 回归清单，P5-R06 已为底层网关落测试）

- 孤儿绑定（账本绑定、Relay 无凭证）→ 409
- 撤销墓碑 → 403 `DEVICE_TRUST_REVOKED`
- 跨账户（仅绑定到其他 Owner）→ 403
- 缺少持有人批准的已绑定设备 → 仍 INCONSISTENT
- 同账户存在孤儿时，其它有效设备的敏感操作仍被阻断
- 设备 B 的批准不得满足设备 A（A-2 实施时须新增此反例测试）

## 未决项（需用户确认后才能进入实施）

- 旧账本/autobind 绑定无逐设备批准记录：保持拒绝，还是提供显式迁移流程？
- 审计文件作为证据源的可信边界（文件完整性、被截断时的失败行为：应 fail-closed 返回 INCONSISTENT）。

## 状态

`P5_FAMILY_A = SECURITY_REVIEW_REQUIRED`；本轮**未修改**路由、snapshot 或 validator；族 A 的 3 项失败保持（device-binding-http ×2、S05）。
