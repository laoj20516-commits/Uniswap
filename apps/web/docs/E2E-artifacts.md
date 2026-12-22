# E2E 测试目录与产物（Playwright + Cypress）

本文说明 `apps/web` 下 Playwright 与 Cypress 的**源码目录**、**运行产物**和 **CI 收集路径**。路径均以 `playwright.config.ts` / `cypress.config.ts` 所在目录（`apps/web/`）为锚点，符合 Playwright 官方约定（`outputDir` 相对配置文件，而非 `testDir` 或 `src/`）。

## 总览

```
apps/web/
├── playwright.config.ts          # Playwright 配置锚点
├── cypress.config.ts             # Cypress 配置锚点
│
├── playwright/                   # Playwright Node 脚本（起栈、URL、进程工具）
├── src/playwright/               # Playwright 测试基础设施（fixtures、mocks、utils）— 源码，非产物
├── src/**/*.e2e.test.ts          # Playwright 用例
│
├── cypress/                      # Cypress 规格、support、plugins
│   ├── e2e/                      # Cypress 用例（迁移中，新用例优先 Playwright）
│   ├── scripts/                  # Cypress harness（起栈、报告、summary）
│   ├── downloads/                # 运行时下载（gitignored）
│   ├── screenshots/              # 失败截图（gitignored）
│   └── .tmp/                     # harness 单次运行目录（gitignored）
│
└── test-results/                 # 稳定 CI 报告根（gitignored）
    ├── results.json              # Playwright JSON reporter
    ├── results.xml               # Playwright JUnit reporter
    ├── …                         # Playwright trace / video / 附件（outputDir）
    └── cypress/
        ├── results.json          # Cypress harness（Playwright 形 JSON）
        └── results.xml           # Cypress harness（JUnit）
```

**不要把 `test-results/` 放到 `src/playwright/`。** `src/` 只放可提交的测试辅助代码；每次跑测生成的 JSON/JUnit/trace 属于输出目录，与 `build/`、`coverage/` 同类。

## Playwright

| 路径 | 内容 | 何时写入 |
| ------ | ------ | ---------- |
| `test-results/results.json` | JSON reporter（`playwright.config.ts` → `json`） | 每次 `yarn playwright:test` / `playwright:smoke` |
| `test-results/results.xml` | JUnit reporter | 同上 |
| `test-results/`（其余） | trace、video、`outputDir` 附件 | 失败时 retain-on-failure 等 |
| `test-results/.playwright-anvil-pid` | global setup 记录的 Anvil pid | 使用 Playwright 自带 Anvil 时 |

### 单次运行日记（`.tmp/playwright/`，对齐 `packages/smart-order-router/.tmp`）

每次 `yarn playwright:*`（默认开启，`PLAYWRIGHT_RUN_DIARY=0` 可关）会在 **`apps/web/.tmp/playwright/<run-type>/<YYYYMMDD-HHMMSS>/`** 写入：

| 文件 | 说明 |
| ------ | ------ |
| `summary.md` / `summary.tsv` | 栈步骤（Anvil/Backend/Frontend）+ 每个 spec + 整次 run |
| `logs/anvil.log` / `backend.log` / `frontend.log` | webServer 子进程 stdout 镜像 |
| `logs/spec-*.log` | 每个 `*.e2e.test.ts` 的结果摘要 |
| `results.json` / `results.xml` | 从 `test-results/` 复制的 Playwright 报告 |
| `run-meta.json` | CI/SKIP_* 环境、argv |
| `traces/*.json` | 失败 spec 的应用内 trace/issue 快照（`tracing/e2eTraceCollector`） |

`run-type` 优先按实际选中的 spec 路径一一对应（例如 `wallet`、`universal-search`、`pool`）；也可用 `PLAYWRIGHT_RUN_TYPE` 显式指定。未带任何 spec 过滤的全量跑仍落在 `test`。另外还有命令级别名：`smoke`、`live-backend`、`production-smoke`、`batch2`…

### Playwright 分批（Cypress e2e 对齐）

单源：`playwright/e2e-batches.cjs`（覆盖全部 `*.e2e.test.ts`，与 `cypress/e2e/` 分类对齐并扩展）。

| 命令 | 日记目录 |
| ------ | ---------- |
| `yarn playwright:test:batch:wallet` | `.tmp/playwright/wallet/<ts>/` |
| `yarn playwright:test:batch:swap` | `.tmp/playwright/swap/<ts>/` |
| `yarn playwright:test:batches` | 默认闭环各 batch 各写一份日记 |
| `yarn playwright:test:batch:list` | 打印全部分批 |

默认闭环（暖栈）：`smoke` → `redirects` → … → `embedded-wallet`。特殊批：`live-backend`、`production-smoke`（不进 `--all-default`）。

### E2E 问题跟踪（`src/tracing`）

与生产 `trace()` / `performance.measure` 对齐的 Playwright 闭环：

| 层级 | 机制 |
| ------ | ------ |
| 应用内 | `trace()` 完成时写入 ring buffer；swap 失败等调用 `recordE2eIssue` |
| Dev proxy | `POST/GET/DELETE /__dev/e2e-traces`（sendBeacon 聚合） |
| Playwright | 失败时 `page.evaluate` → `traces/<spec>.json` 写入 run diary |
| 诊断 | `yarn workspace @uniswap/interface playwright:diagnose:traces` |

Window hooks（E2E bundle）：`__playwrightReadE2eTraces__` / `__playwrightClearE2eTraces__`。

跑完后终端 stderr 会打印 `Output directory: ...` 指向最新 `summary.md`。

**源码（非产物）：**

| 路径 | 用途 |
|------|------|
| `playwright/` | `start-backend-e2e.mjs`、`start-frontend-e2e.mjs`、`resolve-e2e-urls.mjs` 等 |
| `src/playwright/` | fixtures、mocks、selectors、Anvil 锁等，供 `*.e2e.test.ts` import |

### Trading API `simulateTransaction`（Anvil 生产闭环）

Playwright E2E 栈（`start-backend-e2e.mjs`）设置 `REACT_APP_LOCAL_ANVIL_FORK=true` + `REACT_APP_LOCAL_ANVIL_RPC_1=http://127.0.0.1:8545`。

- **前端**：classic swap 在 `alreadyApproved` 时发送 `simulateTransaction: true`（与生产一致）。
- **`stubTradingApiEndpoint`**：默认**透传**该字段，不再强制 `false`。
- **Backend**：`createSwapService` → `provider.call`（`getRpcProviderByChainId`）打到 **Anvil**，与钱包同一 fork 状态。
- **例外**：FOT 等 Anvil 无法正确 `eth_call` 的用例可在单测里显式 `simulateTransaction: false`（见 `Swap.fotTdp.e2e.test.ts`）。
- **不要**用 Tenderly Simulation API 替代：云端主网视图看不到 Anvil 注资钱包。

**常用命令：**

```bash
yarn workspace @uniswap/interface playwright:test
yarn workspace @uniswap/interface playwright:smoke

# 本地迭代（官方路径）：Terminal 1 起栈 → 等到 `[Frontend] stack readiness OK`；
# Terminal 2 preflight + test。首次 Tamagui 冷编译可能 >10 min（Windows 常见）。
yarn workspace @uniswap/interface playwright:e2e:stack
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test

# 可选：warm/recompile 轮询（10 min 默认；首次冷启动可能超时 — 以 Terminal 1 信号为准）
yarn workspace @uniswap/interface playwright:e2e:stack:wait-ready

# 强制冷启动（不复用已有栈；诊断用）
yarn workspace @uniswap/interface playwright:test:cold

# CI / 生产构建 parity（CRA build + wrangler；webServer 30 min 含 build）
PLAYWRIGHT_PRODUCTION_BUILD=1 yarn workspace @uniswap/interface playwright:test:production

# webServer 超时固定于 resolve-e2e-urls.mjs（dev 10m / production 30m），不可 env 覆盖。
# 显式 first-cold 自动化：PLAYWRIGHT_E2E_STACK_WAIT_READY_MS=<ms>
# Anvil boot 默认跳过 upstream fork warmup（仍本地 seed bytecode）；恢复完整 warmup：
# ANVIL_PREPARE_SKIP_FORK_WARMUP=0
# Fork upstream 重试（run-anvil-fork.mjs → anvil --retries，等价 forge --fork-retries）：
# ANVIL_FORK_RETRIES=10

# 已有手动栈且跳过 webServer 管理时（playwright:test 本地默认路径）：
# playwright:test 自动设置 PLAYWRIGHT_SKIP_* + PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP=1
```

## Cypress

### 稳定报告（CI / 与 Playwright 同级）

| 路径 | 内容 |
|------|------|
| `test-results/cypress/results.json` | `after:run` → `harness-report-writer.mjs`（Playwright 形结构） |
| `test-results/cypress/results.xml` | 同上，JUnit |

任意 headless `cypress run` 都会更新上述路径（含单独 `yarn cypress:run`，不要求走 wallet harness）。

### Harness 单次运行（完整栈 + 日志）

Wallet / mini-portfolio harness 还会在 **`cypress/.tmp/<run-type>/<YYYYMMDD-HHMMSS>/`** 写入当次产物（对齐 `packages/smart-order-router/.tmp`）：

| 文件 | 说明 |
| ------ | ------ |
| `logs/*.log` | free-ports、backend、frontend、cypress 等步骤日志 |
| `results.json` / `results.xml` | 与 `test-results/cypress/` 同内容的一份副本 |
| `summary.tsv` / `summary.md` | 步骤 PASS/FAIL/SKIPPED 汇总 |

环境变量：

- `CYPRESS_HARNESS_RESULTS_DIR` — harness 设置，指向当次 `.tmp/.../` 目录；Cypress `after:run` 双写此处 + `test-results/cypress/`。
- `CYPRESS_HARNESS_TMP` — 可选，覆盖 `.tmp` 根目录（默认 `cypress/.tmp`）。

**常用命令：**

```bash
yarn cypress:open
yarn cypress:run                    # full cypress/e2e + staging (auto stack)
yarn cypress:test                   # alias
yarn turbo run cypress:run --filter=@uniswap/interface
yarn cypress:run:wallet             # 全栈 harness + wallet 规格
yarn cypress:run:mini-portfolio
```

### Cypress 运行时产物（非 JSON/JUnit）

| 路径 | 内容 | 何时出现 |
| ------ | ------ | ---------- |
| `cypress/screenshots/` | 失败截图 | 用例断言失败时（**不是** `downloads/`） |
| `cypress/downloads/` | 浏览器触发的文件下载 | 仅当页面执行「下载文件」操作时 |
| `test-results/cypress/results.*` | JSON / JUnit 报告 | 每次 `cypress run` 结束 |
| `cypress/.tmp/wallet-e2e/<ts>/logs/` | harness 起栈 + Cypress  stdout | `yarn cypress:run:wallet` |

**`cypress/downloads/` 为空是正常的。** Cypress 官方 `downloadsFolder` 只收集被测页面发起的下载（导出 CSV、保存文件等），**不会**把测试失败、后端日志或 TRM 筛查结果写进该目录。失败排查请看：

- `cypress/screenshots/<spec>/`
- `test-results/cypress/results.json`
- harness：`cypress/.tmp/wallet-e2e/<最新>/summary.md` 与 `logs/cypress.log`

配置加载时会自动 `mkdir` `downloads/`、`screenshots/`、`test-results/cypress/`（见 `cypress.config.ts`）。

### Harness 后端健康检查与 TRM 日志

Wallet harness 启动 backend 后会探测 `POST /api/v1/screen`（探针地址 `0x000…0001`）。**期望响应为 `{ "block": false }`**——表示路由可用、地址未被风控拦截，**不是错误**。

探针请求在后端会静默（不打印 `Address screened (no block)` 等 DEBUG）。若仍看到 TRM 相关日志，检查 `LOG_LEVEL`；Cypress harness 默认强制 `LOG_LEVEL=info`。

## CI 收集建议

上传 **`apps/web/test-results/`** 即可同时拿到：

- Playwright：`results.json`、`results.xml`、失败 trace/video
- Cypress：`cypress/results.json`、`cypress/results.xml`

需要排查 harness 起栈问题时，再附加 **`cypress/.tmp/wallet-e2e/<最新时间戳>/`**（含 `logs/` 与 `summary.md`）。

## 相关配置

| 文件 | 职责 |
| ------ | ------ |
| `playwright.config.ts` | `outputDir`、`json`/`junit` reporter 路径 |
| `cypress.config.ts` | `downloadsFolder`、`screenshotsFolder`；注册 `registerHarnessReports` |
| `cypress/scripts/cypress-paths.mjs` | 产物路径常量（harness `.tmp`、`test-results/cypress`） |
| `cypress/scripts/harness-report-writer.mjs` | Cypress → Playwright 形 JSON + JUnit |
| `.gitignore` | `/test-results`、`cypress/.tmp/`、`cypress/downloads`、`cypress/screenshots` |

## 进一步阅读

- [cypress/README.md](../cypress/README.md) — Cypress 规格与迁移对照
- [cypress/scripts/README.md](../cypress/scripts/README.md) — harness 脚本清单
- [playwright/README.md](../playwright/README.md) — Playwright 起栈脚本
