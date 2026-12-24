# TronLink.org Lab + Unified Mock Wallet (v1.1 runtime · v1.2 acceptance)

| 路径 | 用途 |
| --- | --- |
| `/` | 官网镜像首页（保留） |
| `/login.html` | **完整 Mock Login（直接打开，无跳转）** |
| `/lab/login.html` | 简洁手机登录 |
| `/unified-lab/` | 统一实验控制台 |
| `/api/lab/*` | Lab Session API |
| `/pwa/*`（`/pwa/lab` 除外） | 转发到 V2.4 HTTPS `8443` 的网页与控制器脚本 |

共享组件：`mock-shared/`（与 V2.5 `web/pwa/lab/` 同源）。

## 启动

`Start-Lab.cmd` 或 `node server.cjs`（`0.0.0.0:4174`）

`/pwa` 默认转到 `https://192.168.8.133:8443`。若该地址连不上，再试 `https://127.0.0.1:8443`。可用环境变量 `PWA_UPSTREAM` 覆盖。8443 需先启动。

- 本机：<http://127.0.0.1:4174/login.html>  
- 手机：<http://192.168.8.133:4174/login.html>  

**v1.2 已冻结为 `INTEGRATION_CANDIDATE`（运行时 v1.1，不增功能）。**

- 回归：`packages/syncnode-v2.4` → `npm run lab:mock:test`（47/47）
- 现场：`field/P12-FIELD-RUNBOOK.zh-CN.md` · F01—F15 = **0/15 PENDING**
- 证据：`automation/r535/evidence/unified-mock-wallet-v1.2/`
- `FINAL_RELEASE=BLOCKED` · 正式 ZIP 未生成
