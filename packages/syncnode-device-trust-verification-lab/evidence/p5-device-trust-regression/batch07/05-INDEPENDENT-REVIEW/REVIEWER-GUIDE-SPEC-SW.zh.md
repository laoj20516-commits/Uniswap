# P5-R09 补充：SW10 + SPEC-A + SPEC-C 独立复核指南

**作者未执行、不能签核任何项。** 本文件是输入包，不是验收结论。  
产品授权逻辑在本阶段**禁止修改**；候选修复仅在复核方案获批后、于隔离模拟中验证。

## 三个复核闭环（优先于 Batch08）

1. **SW10 / B07-IR03–IR04** — 构建一致性  
2. **SPEC-A / B07-IR05–IR06** — 授权边界  
3. **SPEC-C / B07-IR07–IR08** — 状态语义与 K04  

矩阵：`B07-IR01-IR12.json`（补充原 P5-R09，不替换旧编号）。

---

## SW10（构建产物漂移）

作者侧 REPORTED 要点（须独立核对）：

- `web/pwa-dist/` **gitignore**；Batch03 仅有哈希，基线正文不可恢复。
- 触发：`npm run stack:restart:pwa` → `pwa:vite:build`（`SW09-TRIGGER-SOURCE.txt` / 本地终端 13）。
- 隔离重建因 `syncnode-pwa-vite.json` 的 `builtAt` **无法字节级复现**。
- **禁止**：恢复当前文件、改写 Batch03 哈希、删除差异记录来制造一致。

复核人应：核对工具版本、输入树、触发日志；自行决定 IR04 是否记为“预期构建漂移”或提出门禁分类调整（仍不伪造一致）。

---

## SPEC-A（K03 vs DEVICE_ALREADY_BOUND）

必须区分：

| 事实 | 安全语义 |
| --- | --- |
| 设备已注册 | ≠ 授权 |
| Relay 已配对 | ≠ 持有人批准 |
| 账户已绑定设备 | ≠ 本次请求获批 |
| `DEVICE_ALREADY_BOUND` | 状态描述 |
| HolderApproval | 独立批准证据 |
| DeviceApproval | 独立安全门禁 |

作者根因输入：options/preflight 未传 `hasHolderApprovalEvidence` → K03 → 在 `DEVICE_ALREADY_BOUND` 前返回 `DEVICE_TRUST_INCONSISTENT`（见 `K03-REPRO.json`）。

**禁止放行手段**：补设批准标志（尤其从 ledger）、复用他设备批准、调整判断顺序放行未授权请求。

独立模拟应验证：账户隔离、设备隔离、请求隔离、撤销/过期/缺证拒绝仍成立。

---

## SPEC-C（K04 vs Handoff Init）

独立实验状态语义：

| 状态 | 要求 |
| --- | --- |
| 数据已保存 | ≠ 完整性通过 |
| 等待初始化 | ≠ 金库就绪 |
| 初始化完成 | 仍需完整性验证 |
| 完整性失败 | 拒绝 |
| 完整性成功 | ≠ 交易授权 |
| 等待设备批准 | 保持授权阻断 |

作者根因输入：handoff 在 Init 前 `depositReadyClaim=true` + integrity=false → K04 `DEPOSIT_READY_WITHOUT_INTEGRITY`（见 `K04-REPRO.json`）。

**保留 K04**；不得通过修改生产就绪标志消灭测试失败。

---

## 判定标准（每项单独签核）

| 结论 | 后续处理 |
| --- | --- |
| `APPROVED` | 允许进入对应独立实验验证 |
| `APPROVED_WITH_CONDITIONS` | 完成指定条件后重新审查 |
| `REJECTED` | 退回对应 SPEC；不修改产品授权逻辑 |
| `INSUFFICIENT_EVIDENCE` | 补充原始证据；不标记 PASS |

**SW10、SPEC-A、SPEC-C 分别签核**——一项通过不得代替其他项。

正式移交：`HANDOFF-TO-INDEPENDENT-REVIEWER.zh.md`

## 签核边界

- 两项 SPEC 即使“审查通过”，**也不自动**批准生产授权流程。  
- 264/269 保留为真实结果；不为 269/269 削弱安全。  
- B07-IR12 / FINAL_RELEASE 在全部必要证据齐全前保持 **BLOCKED**。  
- 28 项冻结哈希在独立核验前仍属作者 **REPORTED**。
