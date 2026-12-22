# 源码修改清单（v1.5.2 Offline Lab）

## 新增（本包）

| 文件 | 作用 |
| --- | --- |
| `src/lifecycle.mjs` | 批准生命周期诊断（沿用 R5.48 错误码，新增离线 / 未送达区分） |
| `src/approval-service.mjs` | 模拟批准服务：幂等去重、过期、送达回执、账户/设备隔离、落盘重启恢复 |
| `src/mocks.mjs` | 模拟钱包、模拟设备持有人（`LAB` 前缀，非有效 TRON 地址） |
| `src/keyvault.mjs` | 实验 KeyVault：AES-256-GCM + scrypt，仅封存合成材料 |
| `src/gstate.mjs` | G3/G4/G5 单一快照推导 |
| `src/guard.mjs` | 实验范围校验 + 真实流程隔离门 |
| `src/redact.mjs` | 日志脱敏 |
| `src/server.mjs` | 仅回环地址的实验 HTTP 服务 |
| `web/index.html`, `web/app.js` | 操作页：状态显示、去重、超时/刷新/重启恢复、崩溃保护 |
| `tests/unit/*.test.mjs` | 单元测试 |
| `tests/e2e/lab.spec.mjs`, `tests/e2e/lab-server.mjs` | Playwright 端到端（真实服务进程） |
| `playwright.config.mjs`, `package.json`, `.gitignore` | 配置 |
| `scripts/run-all.mjs` | 实际运行全部测试并生成证据、ACCEPTANCE、SHA256SUMS、ZIP；核验 Full Archive 并只读运行 offline-lab152 测试 |
| `README.zh-CN.md`, `MANIFEST.md` | 文档 |

## 仓库其他位置的修改

| 文件 | 修改 |
| --- | --- |
| `package.json`（根） | `workspaces` 排除本包与 v1.4.1 包 |
| `AGENTS.md` | 增加 v1.4.1 与本包入口 |
| `packages/syncnode-v1.4.1-path-inspector/` | 上一轮集成；原始 17 个文件未修改 |

## 未修改

- `packages/syncnode-v2.4/`（R5.48 产品代码、`device-binding-ui.js`、lab host 脚本）：**未改动**。
- `packages/syncnode-v2.4/automation/offline-lab152/`（归档组件集成，另一会话维护）：**未改动**，`run-all.mjs` 只读运行其测试。
- 真实钱包连接、Owner 验证、网络核验、真实账户绑定与批准流程：**未改动**。
