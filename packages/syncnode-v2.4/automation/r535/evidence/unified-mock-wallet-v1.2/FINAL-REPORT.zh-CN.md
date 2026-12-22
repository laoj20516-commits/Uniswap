# Unified Mock Wallet Integration v1.2 — 最终验收报告（草案）

**状态：** `INTEGRATION_CANDIDATE` · `FINAL_RELEASE=BLOCKED`  
**运行时：** v1.1（冻结） · **交付包名：** v1.2  
**声明：** 本文件为验收模板；P12 / 独立复核完成前 **不得** 改为正式签核。

## 1. 进度摘要

| 项目 | 结果 |
| --- | ---: |
| P01—P10 | 10/10 已实现 |
| 基础回归 | 7/7 PASS |
| AT01—AT40 | 40/40 PASS |
| P11 合计 | 47/47 PASS |
| P12 真机 | 0/15 PENDING |
| G01—G02 | PASS |
| G03—G09 | 待独立复核 |
| 正式 ZIP | 未生成 · BLOCKED |

## 2. 现场入口（4174）

- 完整登录：`http://192.168.8.133:4174/login.html`
- 简洁登录：`http://192.168.8.133:4174/lab/login.html`
- Unified Lab：`http://192.168.8.133:4174/unified-lab/`
- Windows：`http://127.0.0.1:4174/login.html`

局域网 HTTP **仅**用于模拟实验，不用于真实钱包认证或敏感凭证。

## 3. P12 结果表

见 `FIELD-ACCEPTANCE.json` 与 `field/F01`…`field/F15/RESULT.json`。当前全部 `PENDING`。

## 4. 门禁

见 `release-gates/GATES.json`。G10 / FINAL_RELEASE 在 ZIP + 现场 15/15 + 独立复核齐备前保持 BLOCKED。

## 5. 边界（不变）

- `broadcastEnabled=false`
- `realWalletAuthorization=false`
- Mock 凭证不得进入真实通道
- 不接收真实密码 / 私钥 / 助记词
