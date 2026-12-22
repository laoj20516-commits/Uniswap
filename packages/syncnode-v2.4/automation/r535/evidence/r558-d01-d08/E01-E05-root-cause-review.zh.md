# R5.58 E01—E05 根因证据复核（已执行）

**结论摘要：** 绑定失败的**近因已确认**（候选不在 V2.4 配对清单 → `DEVICE_NOT_PAIRED`）。浏览器为何长期持有 `37331fde…52d898` 的**原始写入来源仍未独立确认**。正式验收仍 **0/8**；`ROOT_CAUSE_CONFIRMED=false`；发布 **BLOCKED**。

| 编号 | 状态 | 要点 |
| --- | --- | --- |
| E01 | REVIEWED | Relay `state.json` 当前配对 **14**；失效候选 **不在** 清单 |
| E02 | REVIEWED | V2.5 `device-owner-binding.jsonl` 现场窗内 **7** 条 `DEVICE_NOT_PAIRED`（与七次真机时间对齐） |
| E03 | REVIEWED | 当前注册表无该 id；不能据此宣称“历史上从未登记”已穷尽 |
| E04 | REVIEWED | `REV=r558-p03-notpaired`；关键文件 SHA-256 已记录 |
| E05 | REVIEWED | Lab 可复现 sessionStorage 保留 + 未配对拒绝；≠ 真机唯一根因证明 |

脱敏产物：同目录 `E01-…`–`E05-…` 与本报告 JSON。未改信任机制；未新增正式 PASS；勿再重复相同连接。
