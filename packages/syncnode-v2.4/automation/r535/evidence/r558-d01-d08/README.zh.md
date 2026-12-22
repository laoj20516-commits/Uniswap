# R5.58 D01—D08 证据目录

正式验收各项默认 `NOT_RUN`。模拟 lab / 证据包 **不**等同正式 PASS。

| 文件 | 项 | 说明 |
| --- | --- | --- |
| `D01-provenance.json` | D01 | 标识来源证据 |
| `D02-pairing-consistency.json` | D02 | 配对一致性 |
| `D03-invalid-reject.json` | D03 | 失效拒绝 |
| `D04-error-classification.json` | D04 | 分阶段错误 |
| `D05-trust-isolation.json` | D05 | 跨账户隔离 |
| `D06-no-spurious-approval.json` | D06 | 无虚假审批 |
| `D01-D02-independent-lab-results.json` | D01–D02 lab | `npm run r558:d01-d02-lab` |
| `D03-D06-independent-lab-results.json` | D03–D06 lab | `npm run r558:d03-d06-lab` |
| `D07-independent-lab-results.json` | D07 lab | `npm run r558:d07-lab` |
| `D08-audit-pack.json` | D08 pack | `npm run r558:d08-audit` |
| `SHA256SUMS` | D08 | lab 校验和 |
| `FIELD-2026-12-14-TUR-observation.json` | FIELD run1 | 03:54 摘录 |
| `FIELD-2026-12-14-TUR-run2-observation.json` | FIELD run2 | 03:57 摘录 |
| `FIELD-2026-12-14-TUR-run3-observation.json` | FIELD run3 | 04:00 摘录 |
| `FIELD-2026-12-14-TUR-run4-observation.json` | FIELD run4 | 04:03；Safari 提示 vs TIP6963 |
| `FIELD-2026-12-14-TUR-run5-observation.json` | FIELD run5 | 04:06；466ms |
| `FIELD-2026-12-14-TUR-run6-observation.json` | FIELD run6 | 04:08；1136ms |
| `FIELD-2026-12-14-TUR-run7-observation.json` | FIELD run7 | 04:11；254ms |
| `FIELD-2026-12-14-TUR-compare.json` | FIELD | 七轮 7/7；重复复现 CLOSED |
| `E01-v24-relay-diagnostics.json` | E01 | Relay 注册表摘录（脱敏） |
| `E02-v25-binding-reject-logs.json` | E02 | 现场窗 7 条 DEVICE_NOT_PAIRED |
| `E03-device-registration-history.json` | E03 | 注册历史要点 |
| `E04-running-revision-hashes.json` | E04 | rev + SHA-256 |
| `E05-lab-deviceId-lifecycle.json` | E05 | lab 生命周期 |
| `E01-E05-root-cause-review.zh.md` | 复核 | 近因 CONFIRMED；来源未确认 |

约束：不自动换候选 · 不跳过 DeviceApproval · 不用他户 KeyVault · 不改 Vue/Vite 架构。  
同仓复核已 CLOSED。`FIELD_VERIFICATION=IN_PROGRESS`。完成前 **不**宣称 `D01_D08_VERIFIED`。
