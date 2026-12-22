# P12 真机联合验收操作手册

**前提：** v1.2 `INTEGRATION_CANDIDATE` 已冻结 · 不新增功能 · `broadcast=OFF`

## Windows 准备

1. 打开 `packages/sync-node-tron/upstream/tronlink/tronlink-org-lab`
2. 运行 `Start-Lab.cmd`（`node server.cjs` → `0.0.0.0:4174`）
3. 本机验证：<http://127.0.0.1:4174/login.html>
4. 确认 PC 与 iPhone 同一可信 Wi-Fi
5. 仅使用虚构账户 LAB-001 / LAB-002 / LAB-003

## 手机入口

| 项 | URL |
| --- | --- |
| F01 完整登录 | <http://192.168.8.133:4174/login.html> |
| 简洁页 | <http://192.168.8.133:4174/lab/login.html> |
| 控制台 | <http://192.168.8.133:4174/unified-lab/> |

## 执行顺序

按 F01→F15 依次执行；每项在对应 `field/Fxx/` 放入：

- 截图（Safari / Windows）
- 可选：`curl` / 浏览器 Network 日志
- 更新同目录 `RESULT.json`：`status=PASS|FAIL`、`observedAt`、`operator`

全部 PASS 后回写根目录 `FIELD-ACCEPTANCE.json` 与 `FINAL-ACCEPTANCE.json`。

## 隔离硬规则（F14）

- Mock token **不得**调用 `/api/r548`、真实 Owner / DeviceApproval 生产门禁
- 不输入真实密码 / 私钥 / 助记词
- 虚拟交易 `broadcast=false`，无链上广播

## 禁止事项

- 不修改运行时核心模块
- 不覆盖 `regression/` 下 P11 原始记录
- 未满 15/15 不得生成正式 ZIP / 不得置 `FINAL_RELEASE=PASS`
