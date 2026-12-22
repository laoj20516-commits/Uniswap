# Chart price fixture (`data.json`)

`apps/web/src/components/Charts/data.json` 由 **`generate-chart-price-fixture.mjs`** 从与 Token 详情页相同的 **`TokenPrice`** GraphQL 生成，供 `REACT_APP_CHART_PRICE_FIXTURE=1` 时离线/演示使用。

**周期单一事实源：** 与同目录下的 **`chartPriceFixture.durations.json`**（`chartPriceFixture.ts` 与生成脚本均读取此文件）。修改周期时只改该 JSON，并同步跑生成脚本与测试。

## 仓库内对齐的 canonical token

与 CI 工作流 **`.github/workflows/chart-price-fixture.yml`** 中 `CHART_FIXTURE_CHAIN` / `CHART_FIXTURE_ADDRESS` 保持一致：

| 字段 | 当前值 |
|------|--------|
| Chain | `ETHEREUM` |
| Address | `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`（主网 WETH） |

更换 token 时：**同时修改** 工作流里上述两个 env、本表，并本地跑一次生成脚本后提交 `data.json`。

## 本地生成

```bash
# 使用 .env.defaults 中的 GraphQL / 后端配置
yarn workspace @uniswap/interface generate:chart-price-fixture

# 或显式指定（覆盖 CHART_FIXTURE_* 环境变量）
yarn workspace @uniswap/interface generate:chart-price-fixture -- --chain ETHEREUM --address 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2
```

环境变量要点：

- `CHART_FIXTURE_GRAPHQL_URL`：GraphQL 根 URL（与 `REACT_APP_GRAPHQL_URL_OVERRIDE` 二选一即可；脚本优先读前者）。
- `CHART_FIXTURE_GRAPHQL_ORIGIN`：可选，例如 `https://app.uniswap.org`。
- `CHART_FIXTURE_CHAIN` / `CHART_FIXTURE_ADDRESS`：与 CI 对齐的默认 token。

## CI 定期刷新

- 工作流：**Actions → “Refresh chart price fixture”**
- **计划任务：** 每周一 06:00 UTC（`cron: '0 6 * * 1'`）
- **手动：** 同一工作流 **Run workflow**
- 有变更时会向默认分支开 PR（`automation/refresh-chart-price-fixture`）；无变更则不会创建 PR。
- 工作流在提 PR 前会 **忽略 `_meta.generatedAt`** 做对比：若各周期价史与 `HEAD` 一致，会还原文件，避免因时间戳单独变化而反复开 PR。

可选仓库 Secret **`CHART_FIXTURE_GRAPHQL_URL`**：若默认的 `https://graphql.interface.gateway.uniswap.org/v1/graphql` 不可用（网络、鉴权等），可改为你的后端或代理地址。

**与官方 TDP 一致：** Token 详情页价图时间范围来自 `apps/web/src/graphql/data/util.tsx` 的 `TimePeriod` / `toHistoryDuration`（1H、1D、1W、1M、1Y），**不包含** `FIVE_MINUTE`。生成脚本因此只拉取 `HOUR`…`YEAR` 与 `MAX`；`data.json` 不含 `fiveMinute` 键。若代码里仍出现 `HistoryDuration.FiveMinute`，`chartPriceFixture` 使用与 **hour** 相同的数据。
