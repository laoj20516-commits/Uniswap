# 独立复核清单（G04—G09）

**状态：** PENDING · 须由未实施本轮集成的人员或流程完成。

| 门禁 | 复核问题 | 证据要求 | 结果 |
| --- | --- | --- | --- |
| G04 | 真实钱包 `/pwa/` 通道是否被本轮改动？ | diff / 声明 + 抽检 | PENDING |
| G05 | 模拟账户与真实账户是否完全隔离？ | API 边界 + 现场 F14 | PENDING |
| G06 | 页面/API 是否接收真实密码、私钥、助记词？ | HTML/网络抓包 | PENDING |
| G07 | Lab token 能否触发真实授权？ | 调用真实 API 应失败 | PENDING |
| G08 | 虚拟交易是否可能广播？ | `broadcastEnabled=false` + 无链上 tx | PENDING |
| G09 | 审计 JSON 是否缺事件或含真实敏感字段？ | `/api/lab/audit` 导出 | PENDING |

复核结论写入本目录 `REVIEW-RESULT.json`（尚未生成则仍为 PENDING）。
