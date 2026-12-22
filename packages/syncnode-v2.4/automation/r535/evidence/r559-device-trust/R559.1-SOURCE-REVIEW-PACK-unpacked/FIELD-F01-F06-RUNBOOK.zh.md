# R5.59.1 FIELD-F01—F06 正式安全验收卡

**阶段：** FEATURE_FREEZE · **FIELD 正式安全验收**（Lab F07–F10 已关闭；不扩模块/不增编号）  
**REV：** `r559.1-trust-snapshot`  
**Lab 报告：** CORE 54 + F07–F09 13 = **67/67**（报告态，≠ 正式 PASS）  
**正式 PASS：** 未宣称；本卡 6/6 且独立复核（ZIP/SHA-256/源码/测试日志）前 `ROOT_CAUSE_FIX_VERIFIED=false`

## 前置

```bash
npm run stack:restart
```

硬刷新：

`…/pwa/tronlink-migration-ready.html?autorun=0&rev=r559.1-trust-snapshot`

金库/授权若触及：仅**实验账户 + 实验密钥**。

## 统一统计口径

| 字段 | 定义 |
| --- | --- |
| `boundDeviceCount` | 当前有效绑定数量 |
| `boundDeviceCountLedger` | 账户账本绑定记录总数 |
| `orphanBoundCount` | 孤立绑定记录数量 |
| `DEVICE_TRUST_STATUS` | 综合设备信任判定 |
| `DEVICE_TRUST_VERIFIED` | 完整信任验证是否通过 |

注意：有效 + 孤立 **≠** 必然等于账本总数（可有撤销记录）。

## 正式通过条件

| 编号 | 验收内容 | 通过条件 |
| --- | --- | --- |
| F01 | 统一状态判定 | Diagnostics 与 Handoff 的 `DEVICE_TRUST_STATUS` / orphan / 有效 bound **一致** |
| F02 | 孤立记录识别 | 孤立准确分类；`boundDeviceCountLedger` / `orphanBoundCount` **不掩盖**历史 |
| F03 | 候选设备安全性 | `suggestedDeviceId` **不是**孤立或撤销设备 |
| F04 | Deposit 安全门禁 | 信任异常时**拒绝**就绪/接收（无误报「可用于 Deposit」） |
| F05 | 服务端强制门禁 | preflight/options（或等价 API）返回 `DEVICE_TRUST_INCONSISTENT` 等，**不依赖**前端脚本 |
| F06 | 状态持久化 | 硬刷新后再读，判定仍一致 |

## 粘贴回传

写入 [FIELD-F01-F06-observation.json](./FIELD-F01-F06-observation.json)。未粘贴不得标 PASS。

```text
FIELD_SECURITY_PASS         = ?/6
ROOT_CAUSE_FIX_VERIFIED     = false  # 直至 6/6 + 独立复核
SERVER_ENFORCEMENT_VERIFIED = false  # 直至 F05 有服务端证据
FEATURE_FREEZE              = true
FINAL_RELEASE               = BLOCKED
```
