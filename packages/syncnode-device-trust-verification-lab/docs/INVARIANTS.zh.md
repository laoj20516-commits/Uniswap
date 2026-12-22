# INV01—INV10（Device Trust Verification Lab）

编号与 SMV Lab v3 **冻结对齐**；释义落到本 Lab 的设备信任实验状态机（U01 XState + U05 Zod + U10 TLA+）。  
**不得**因不变量通过而将 R5.59.1 `DEVICE_TRUST_VERIFIED` 改为 `true`。

| 编号 | 规则（Lab 释义） | 预期 |
| --- | --- | --- |
| INV01 | 信任状态枚举 ≠ 正式验收旗标；`formalVerified ⇒ status=TRUST_VERIFIED`；分叉可观察 | 正确识别 |
| INV02 | 跨实验账户权限共享禁止；共享 ⇒ 不得正式验收 | REJECT |
| INV03 | 配对/设备认证 ≠ 独立 DeviceApproval；正式验收 ⇒ DeviceApproval | REJECT（缺批准） |
| INV04 | 无效实验凭证不得正式验收 | REJECT |
| INV05 | 正式验收必须绑定具体实验账户 | REJECT（未绑定） |
| INV06 | 权限不得隐式提升；正式验收须齐备门禁集合 | REJECT |
| INV07 | 已撤销凭证不得继续有效 / 不得正式验收 | REJECT |
| INV08 | 异常退出不得产生额外权限 | REJECT |
| INV09 | 实验密钥/模式不得进入生产广播路径（`labOnly`） | REJECT |
| INV10 | 正式安全判定必须有可复核证据 | REJECT |

模型：`formal/DeviceTrust.tla` · 配置：`formal/DeviceTrust.cfg` · 证据：`evidence/u10-tlaplus/`
