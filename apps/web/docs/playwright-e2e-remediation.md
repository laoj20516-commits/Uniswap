# Playwright E2E 全量跑测修复方案（生产级）

> **基准跑测**：2026-07-04，`yarn playwright:test`（Windows 本地，4.9h）  
> **结果**：118 passed · 67 failed · 7 skipped · 0 flaky  
> **产物**：`apps/web/test-results/results.json` · `.last-run.json`  
> **原则**：先修环境与产品生命周期，再修断言；**禁止**通过 skip、降 mock 粒度、删断言或拉长 timeout 掩盖根因。

---

## 1. 执行摘要

| 指标 | 数值 |
| ------ | ------ |
| 通过 | 118 |
| 失败 | 67 |
| 跳过 | 7（多为 Smart Wallet / SwapExecution 依赖链上的 `test.skip`） |
| 未运行 | 6（跑测结束时 reporter 统计；与 skip 合计 7 skipped in JSON stats） |
| 时长 | ~4.9h |

**结论**：约 **54% 失败（36/67）** 与 **Anvil fork 上游 RPC 不稳定** 直接相关（`InternalRpcError`、`TimeoutError: operation was aborted due to timeout`、Infura `tls handshake eof`）。基础设施稳定后，预期 **Swap / Send / Permit2 / CreatePosition / Smart Wallet** 等 `testWithAnvil` 套件可批量恢复。

其余失败分为：**UI 选择器/strict mode（13）**、**Buy/Wrap 长超时（6）**、**MiniPortfolio/NavBar/Search 钱包态（9）**、**GraphQL mock 契约（2）**、**Cross-chain stub（2）**。

**修复顺序**：P0 环境 → P1 Anvil 数据层 warmup → P2 产品/UI → P3 用例级收尾 + CI 门禁。

---

## 2. 根因分层（生产视角）

### 2.1 P0 — Anvil fork 上游（阻塞层，36 失败）

**现象（日志 + results.json）**

```
failed to get account for 0xdAC17F958D2ee523a2206206994597C13D831ec7
error sending request for url (https://mainnet.infura.io/v3/…)
client error (Connect); tls handshake eof
```

```
InternalRpcError: An internal error was received.
TimeoutError: The operation was aborted due to timeout  (viem → 127.0.0.1:8545)
```

**根因**

1. Anvil 以 **Infura** 为 `--fork-url` 运行时，Windows/Clash 环境下 reqwest TLS 间歇失败。
2. `anvil_setStorageAt` / `eth_getCode` / `eth_call` 对 **未缓存账户** 触发 upstream lazy-fetch。
3. Playwright 启动配置 **关闭了已有生产能力**：
   - `ANVIL_PROBE_FORK_URLS=false`（`playwright/start-anvil-e2e.mjs`）
   - `ANVIL_PREPARE_SKIP_FORK_WARMUP=1`（跳过 `forkWarmup.ts` 对 USDT/USDC/WETH 的 cache）
   - `reuseAnvilOnLocal=true`（本地复用 :8545 旧进程，可能仍是 Infura fork）

**已有生产实现（直接复用，不新造轮子）**

| 模块 | 路径 | 作用 |
| ------ | ------ | ------ |
| Fork URL 候选 + 公共 fallback | `apps/web/scripts/anvilForkUrlCandidates.mjs` | Tenderly/Ankr/publicnode 等；过滤非 preserve 的 Infura |
| 启动前 probe 排序 | `apps/web/scripts/probeRpcUrl.mjs` | Node fetch 探测 `eth_chainId` + pinned block |
| 多 URL 启动 + Foundry retries | `apps/web/scripts/run-anvil-fork.mjs` | `--retries` / `--fork-retry-backoff` / `--timeout` |
| 钱包 baseline + snapshot | `apps/web/src/test-fixtures/anvil/testWallet.ts` | `prepareAnvilTestWallets` + `evm_snapshot` |
| 本地 bytecode seed | `apps/web/src/test-fixtures/anvil/seedLocalMainnetBytecode.ts` | 减少 UR/Permit2 的 upstream `eth_getCode` |
| Fork warmup | `apps/web/src/test-fixtures/anvil/forkWarmup.ts` | USDT/USDC/WETH `balanceOf` + retry |
| Jest 同源启动 | `packages/uniswap/scripts/ensure-anvil-mainnet-fork.cjs` | 与 Playwright 同调 `run-anvil-fork.mjs mainnet --pinned` |
| 代理 bypass | `apps/web/playwright/e2e-local-proxy-bypass.mjs` | `NO_PROXY` 环回 |
| Proxy 剥离 | `ANVIL_SKIP_FILE_ENV_PROXY=1` | anvil.exe 直连 TLS |

**概念对齐（勿混用实现）**

- `packages/routing-api` 的 `FallbackHandler` + `UniJsonRpcProvider`：**运行时** RPC 健康切换（AWS）。
- 本地 E2E 等价物：**启动时** `anvilForkUrlCandidates` + `probeRpcUrl` + Foundry fork retries。
- `packages/smart-order-router/scripts/run-integ-shards.mjs`：**更弱**的 Anvil 启动器（单 URL、无 prepare）；**不要**替换 Playwright 的 `run-anvil-fork.mjs` 主路径。

### 2.2 P1 — 测试 harness / reporter（非产品，但阻塞 CI 信号）

| 问题 | 证据 | 修复方向 |
|------|------|----------|
| `playwright-run-diary-reporter.mjs` 崩溃 | `TypeError: Cannot read properties of undefined (reading 'suites')` | `onEnd` 对空 `result` / 部分 reporter 形状做 guard |
| `playwright-exit-reporter` 与 diary 耦合 | 跑测末尾 error | 同上；保证 `results.json` 仍写入 |

### 2.3 P2 — UI / 选择器 / GraphQL mock（15 失败）

| 类型 | 代表用例 | 典型错误 |
| ------ | ---------- | ---------- |
| Strict mode 重复元素 | `TokenDetails.tdpSwap.e2e.test.ts`（6） | `getByTestId('token-option-1-USDT') resolved to 2 elements` |
| 可见性/文案 | `TokenDetails.uni.e2e.test.ts`、`NavBar.e2e.test.ts` | `toBeVisible` / `toContainText` timeout |
| GraphQL 拦截 | `TokenDetails.chartStale.e2e.test.ts` | `waitForResponse` 30s 无匹配 |
| MiniPortfolio | `MiniPortfolioAccounts.e2e.test.ts` | `getByText('0x2361')` strict violation |
| Cross-chain stub | `CrossChainBridge.e2e.test.ts` | review 步骤 pill / routing 文案 |

**原则**：按 [embedded-wallet-webauthn-e2e.mdc](mdc:.cursor/rules/embedded-wallet-webauthn-e2e.mdc) 与 [production-stability-tamagui.mdc](mdc:.cursor/rules/production-stability-tamagui.mdc) 修 **产品生命周期与选择器唯一性**，不用 `nth(1)` 碰运气。

### 2.4 P3 — Buy / Wrap / UniversalSearch / WalletDropdown（长超时，14 失败）

| 套件 | 失败数 | 特征 |
| ------ | -------- | ------ |
| `Buy.e2e.test.ts` | 4 timedOut @ 180s | MoonPay / Buy stub 未就绪或 selector 漂移 |
| `Wrap.e2e.test.ts` | 2 timedOut @ 180s | 可能依赖 Anvil + 表单 gate |
| `UniversalSearch.e2e.test.ts` | 2 timedOut @ 180s | 搜索索引 / recent searches UI |
| `WalletDropdown.e2e.test.ts` | 2 timedOut @ 180s | 钱包连接 / drawer 生命周期 |
| `Errors.e2e.test.ts` | 1 timedOut | 错误页路由 |
| `MiniPortfolioActivityHistory.e2e.test.ts` | 1 timedOut | 活动历史加载 |

**原则**：先确认 P0 后是否仍失败；再查 `graphql` fixture、`walletAutoConnect`、页面 gate（`/__dev/e2e-ready`）。

---

## 3. 分阶段修复计划

### Phase 0 — Anvil 生产栈对齐（预期消除 ~36 失败）

**配置（`.env.local` 或 Playwright webServer env）**

```bash
# 显式 fork 上游（archive；避开 Infura TLS）
ANVIL_FORK_URL=https://gateway.tenderly.co/public/mainnet
# 或 MAINNET_RPC_URL=<Alchemy archive，见 .env.defaults>

ANVIL_PROBE_FORK_URLS=true
ANVIL_PREPARE_SKIP_FORK_WARMUP=0          # 启用 forkWarmup
ANVIL_FORK_RETRIES=10
ANVIL_FORK_RETRY_BACKOFF=1000
ANVIL_FORK_TIMEOUT_MS=60000
ANVIL_SKIP_FILE_ENV_PROXY=1               # 保持

# 冷启动，避免复用坏 Anvil
PLAYWRIGHT_REUSE_SERVERS=0                # 本地全量跑测时
```

**代码变更（最小 diff）**

1. `apps/web/playwright/start-anvil-e2e.mjs`
   - 默认 `ANVIL_PROBE_FORK_URLS=true`（允许 env 覆盖为 false）
   - 默认 `ANVIL_PREPARE_SKIP_FORK_WARMUP=0` 或 Playwright 专用 `PLAYWRIGHT_ANVIL_SKIP_FORK_WARMUP`
   - 注释引用 `anvilForkUrlCandidates` ↔ routing-api fallback 概念

2. `apps/web/playwright.config.ts`
   - 文档化 `reuseAnvilOnLocal`：全量 CI/诊断跑测建议 `PLAYWRIGHT_REUSE_SERVERS=0`
   - 可选：Anvil webServer 增加 fork 健康 probe（`eth_chainId` + 非 Infura 日志断言）

3. **不修改** `run-anvil-fork.mjs` 核心逻辑（已是最完整路径）。

**验证门禁（Phase 0 完成标准）**

```bash
# 1. 单独验证 fork 启动
yarn workspace @uniswap/interface anvil:mainnet:pinned

# 2. 探针
curl -s -X POST http://127.0.0.1:8545 -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}'

# 3. 代表性 Anvil 套件（应全绿）
yarn playwright:test pages/Pool/Positions/create/CreatePosition.e2e.test.ts
yarn playwright:test pages/Swap/Swap.e2e.test.ts
yarn playwright:test pages/Swap/Send/SendExecution.e2e.test.ts
```

Anvil 日志 **不得** 再出现 `mainnet.infura.io` + `tls handshake eof`（除非显式 `ANVIL_FORK_URL` 指向 Infura 且用户确认网络可达）。

---

### Phase 1 — Bytecode / ERC20 seed 扩展（降低 upstream 调用）

**目标**：`anvil_setStorageAt(USDT)` 不再触发 upstream `get_account`。

**变更**

1. 扩展 `apps/web/scripts/anvilMainnetBytecodeManifest.mjs` + `yarn sync:anvil-mainnet-bytecode`：
   - USDT `0xdAC17F958D2ee523a2206206994597C13D831ec7`
   - USDC `0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48`
   - WETH `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`

2. `seedLocalMainnetBytecode.ts` / `backend/seedAnvilMainnetBytecode.ts` 同步 manifest。

3. `prepareAnvilTestWallets` 路径保持：`evm_snapshot` 后 `testWithAnvil` 仅 `evm_revert`（已有）。

**验证**：CreatePosition + Swap balance 注入无 `SetStorageAt` upstream 错误。

---

### Phase 2 — UI / GraphQL / Mock 契约（15 失败）

| 任务 | 文件 | 做法 |
| ------ | ------ | ------ |
| TDP swap token picker 唯一性 | `TokenDetails.tdpSwap.e2e.test.ts` + 组件 | `getByTestId('token-option-1-USDT')` 改 scoping（swap 面板内）或产品侧保证单实例 |
| UNI TDP 信息 | `TokenDetails.uni.e2e.test.ts` | 对齐 GraphQL mock / 本地 unifiedDataSource；检查 h1 响应式 |
| chart stale | `TokenDetails.chartStale.e2e.test.ts` | `graphql.intercept` 与 OHLC 字段 alias 对齐 backend |
| MiniPortfolio accounts | `MiniPortfolioAccounts.e2e.test.ts` | 用 `TestID` 替代 `getByText('0x2361')`；修 strict mode |
| Cross-chain bridge | `CrossChainBridge.e2e.test.ts` | stub quote 与 review pill 文案与 production Across stub 一致 |
| NavBar | `NavBar.e2e.test.ts` | 查 Tamagui portal / 连接态 gate |

**验证**：上述文件单独 `--runTestsByPath` 全绿，且不依赖加长 timeout。

---

### Phase 3 — Buy / Search / Wallet 长路径（14 失败）

1. **Buy**：确认 MoonPay/Buy stub route 在 `PLAYWRIGHT_E2E=1` 下 mount；参考 `Buy.e2e.test.ts` + backend embedded stub。
2. **Wrap**：P0 后重跑；若仍失败，查 swap form tab + WETH 默认 token。
3. **UniversalSearch**：recent searches 依赖 localStorage + 索引 mock；对齐 `graphql` fixture。
4. **WalletDropdown**：drawer/modal z-index（见 embedded-wallet e2e 规则）；`walletAutoConnect` 时序。

**验证**：各文件单独跑通；全量 `yarn playwright:test` < 2h（Windows 1 worker 基线）。

---

### Phase 4 — CI / 本地生产闭环

| 项 | 实现 |
| ---- | ------ |
| Backend parity | 已有 `backend/scripts/verify-local-production-parity.ts` + `localProductionParityHttpProbes` |
| GitHub workflow | `.github/workflows/local-production-parity.yml` |
| Anvil 预检 step | CI 跑 `probeRpcUrl` 对 `ANVIL_FORK_URL` + pinned block |
| Reporter 修复 | `playwright-run-diary-reporter.mjs` guard |
| 文档 | 本文件 + [E2E-artifacts.md](./E2E-artifacts.md) 交叉链接 |

---

## 4. 失败清单（67，按文件）

### Anvil / `testWithAnvil` 链（36）

- `pages/IncreaseLiquidity/IncreaseLiquidity.e2e.test.ts` ×1 timedOut
- `pages/Pool/Positions/create/CreatePosition.e2e.test.ts` ×2 failed (InternalRpcError)
- `pages/Swap/BatchedSwapExecution.e2e.test.ts` ×1
- `pages/Swap/BatchedSwapExtensionExecution.e2e.test.ts` ×1
- `pages/Swap/Fees.e2e.test.ts` ×1
- `pages/Swap/Permit2.e2e.test.ts` ×2
- `pages/Swap/Send/SendExecution.e2e.test.ts` ×11
- `pages/Swap/SmartWalletExtensionEnable.e2e.test.ts` ×1
- `pages/Swap/SmartWalletSwapExecution.e2e.test.ts` ×1
- `pages/Swap/Swap.e2e.test.ts` ×4
- `pages/Swap/Swap.liveBackend.e2e.test.ts` ×1
- `pages/Swap/SwapExecution.e2e.test.ts` ×1
- `pages/Swap/SwapLogging.e2e.test.ts` ×1
- `pages/Swap/UniswapXV2.e2e.test.ts` ×1
- `pages/Swap/Send/Send.e2e.test.ts` ×1（120s 等 Send tab；Anvil 链间接）

### UI / Mock（15）

- `pages/MiniPortfolio/MiniPortfolioAccounts.e2e.test.ts` ×5
- `pages/MiniPortfolio/MiniPortfolioUniTags.e2e.test.ts` ×4
- `pages/NavBar.e2e.test.ts` ×2
- `pages/TokenDetails/TokenDetails.tdpSwap.e2e.test.ts` ×6 failed + 1 timedOut
- `pages/TokenDetails/TokenDetails.uni.e2e.test.ts` ×2
- `pages/TokenDetails/TokenDetails.chartStale.e2e.test.ts` ×1
- `pages/TokenDetails/TokenDetails.e2e.test.ts` ×1 failed + 1 timedOut
- `pages/Swap/CrossChainBridge.e2e.test.ts` ×2

### 长超时 / 钱包 UI（14）

- `pages/Swap/Buy/Buy.e2e.test.ts` ×4 timedOut
- `pages/Swap/Wrap.e2e.test.ts` ×2 timedOut
- `pages/UniversalSearch.e2e.test.ts` ×2 timedOut
- `pages/App/WalletDropdown.e2e.test.ts` ×2 timedOut
- `pages/Errors.e2e.test.ts` ×1 timedOut
- `pages/MiniPortfolio/MiniPortfolioActivityHistory.e2e.test.ts` ×1 timedOut

### 已通过的关键对照（说明环境非全挂）

Redirects ×10、Limit ×4、RemoveLiquidity ×1、Swap Settings ×2、Fees（UI 部分）×1、CrossChain（部分）×1、TokenDetails smoke ×4 等 — **GraphQL + 前端 dev server 基本可用**。

---

## 5. 禁止事项（Anti-patterns）

| 禁止 | 原因 |
| ------ | ------ |
| 全局加大 `timeout` 到 5min+ | 掩盖 lifecycle / Anvil 根因（违反 lifecycle-testing-ci-parity） |
| 用 `test.skip` 批量跳过 Anvil 套件 | 失去 swap/send/liquidity 生产闭环 |
| 改用 `run-integ-shards.mjs` 替代 `run-anvil-fork.mjs` | 丢失 probe/prepare/bytecode/pinned |
| 浏览器侧再跑一轮 Infura `getCode` 同步 delegation | 违反 smart-wallet-delegation-sync 规则 |
| Mock 整个 Swap 表单绕过 Review→Sign | 降低 E2E 价值 |

---

## 6. 实施顺序与估时

| Phase | 内容 | 预期恢复失败数 | 估时 |
| ------- | ------ | ---------------- | ------ |
| P0 | Anvil env + start-anvil-e2e 默认值 | ~36 | 0.5d |
| P1 | ERC20 bytecode seed | 叠加稳定性 | 0.5d |
| P2 | UI/GraphQL/mock | ~15 | 1–2d |
| P3 | Buy/Search/Wallet | ~14 | 1d |
| P4 | Reporter + CI gate | 信号稳定 | 0.5d |

**建议迭代**：每完成一 Phase 跑 **受影响文件子集** → 再跑 `yarn playwright:smoke` → 最后全量。

---

## 7. 验收标准（Definition of Done）

1. **Anvil**：本地 `yarn playwright:test` 无 Infura TLS 错误；`testWithAnvil` 代表性 5 文件全绿。
2. **全量**：failed ≤ 0（或仅剩已知 flaky 且文档化）；skipped 仅保留显式 `@skip` 用例。
3. **Reporter**：跑测结束无 `playwright-run-diary-reporter` 异常；`test-results/results.json` 有效。
4. **Backend parity**：`yarn workspace backend verify-local-production-parity` 通过。
5. **时长**：Windows 1 worker 全量 < 3h（P0 后 Anvil 不再 5s 重试 upstream）。

---

## 8. 参考

- [E2E-artifacts.md](./E2E-artifacts.md) — 产物路径
- [lifecycle-testing-ci-parity.mdc](../../.cursor/rules/lifecycle-testing-ci-parity.mdc)
- [embedded-wallet-webauthn-e2e.mdc](../../.cursor/rules/embedded-wallet-webauthn-e2e.mdc)
- [smart-wallet-delegation-sync.mdc](../../.cursor/rules/smart-wallet-delegation-sync.mdc)
- `apps/web/scripts/run-anvil-fork.mjs` — fork 上游权威注释
- `packages/uniswap/scripts/ensure-anvil-mainnet-fork.cjs` — Jest/Portfolio 同源

---

## 9. 单条 failure 检查清单（trace 驱动，改代码前必做）

> **原则**：未用 trace Network + DOM 证明根因前，**禁止**叠 GraphQL stub、flag override、helper 改写。  
> UniversalSearch 等路径 **in-app `e2eTraceCollector` 覆盖不足**（`spanCount: 0` 常见）→ 必须依赖 **Playwright trace + run-diary `backend.log` + `requestId`**。

### 9.1 产物定位

| 步骤 | 做什么 | 路径 / 命令 |
| ------ | -------- | ------------- |
| 1 | 找到本次 run diary | `apps/web/.tmp/playwright/test/<timestamp>/` 或 `.tmp/playwright/.current-run-dir` |
| 2 | 打开失败用例 trace | `apps/web/test-results/**/trace.zip` |
| 3 | 可选 GUI | `yarn playwright show-trace <path/to/trace.zip>` |
| 4 | 无 GUI 解析 | 解压 `trace.zip` → `test.trace` + `*-trace.network` + `*-trace.trace`（可用脚本 grep） |
| 5 | 前端 snapshot | run-diary `traces/<spec>-<test-title>.json`（**仅作 requestId 入口**，搜索路径常无 span） |
| 6 | 后端关联 | `logs/backend.log` + `traces/backend-request-<requestId>.json` |

### 9.2 Network 分类（先填表，再动代码）

对失败时间窗内的 GraphQL / API，每条请求归类为 **一种**：

| 分类 | 含义 | 典型下一步 |
| ------ | ------ | ------------ |
| **A. 无请求** | 未发出 `/v1/graphql` 或 op 从未出现 | 查 feature flag 分支、`skip`、lifecycle gate、输入是否进错 UI |
| **B. 错 op / 错 variables** | 有 POST 但 `operationName` 或 `searchQuery` 与用例不一致 | 查 debounce、stub 匹配条件、双路径（legacy vs revamp） |
| **C. 空 data / 过滤掉** | 200 但 `searchTokens: []` 或 client filter 清空 | 查 stub 字段、`isExploreSupportedToken`、backend 契约 |
| **D. UI 分支错** | 请求正常但 DOM 在 revamp modal vs legacy navbar | 查 `SearchRevamp` flag、`featureFlagOverrideOff` 是否生效 |
| **E. 选择器 / 可见性** | 数据已在 DOM，断言 locator 不匹配 | 查 `data-testid` 大小写、strict mode、portal/z-index |
| **F. 环境** | 503 warmup、Anvil RPC、Statsig 未就绪 | 先 P0 env，非改 stub |

**stub 是否生效**：对比 response `content.size` 与 fixture 文件字节数；相等则 `route.fulfill` 命中。

### 9.3 根因表模板（一条 failure 一行组）

```
| 字段 | 填写 |
|------|------|
| Spec / 用例 | |
| 失败断言 & 行号 | |
| UI 分支 | legacy / revamp / 其他 |
| Network 分类 | A–F |
| GraphQL op + variables | |
| Response 来源 | stub fulfill / live backend / 无 |
| DOM 快照结论 | dropdown / row / 文案 |
| requestId | |
| backend.log 关联 | 有/无 4xx/5xx |
| 根因归属 | 环境 / 产品 / 测试 |
| 最小修复（一条） | |
| 验证命令 | yarn playwright:test <单文件> |
```

### 9.4 禁止事项（单条 failure 级）

| 禁止 | 原因 |
| ------ | ------ |
| 未开 trace 就加 stub + flag + helper | 无法区分 B/C/D/E |
| 用 run-diary trace JSON 代替 Network | 搜索等路径 collector 空 |
| 一次 PR 混多条 unrelated 猜测修复 | 无法回归归因 |

### 9.5 协作方式

- **推荐**：由 automation 在本地解析 `trace.zip`（Network + DOM snapshot），填完 §9.3 表后再改代码。
- **可选**：人工 `show-trace` 复核 Network 时间线；结论应回写到表，而非直接改测试。

---

*文档版本：2026-07-05 · 增补 §9 trace 驱动单条 failure 清单*
