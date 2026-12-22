# ADR 0001：PDP 内嵌 Swap 场景下的 Modal DOM 足迹与挂载策略

| 字段 | 内容 |
|------|------|
| **状态** | 提议（Proposed） |
| **日期** | 2026-05-12 |
| **范围** | Web：`PoolDetailsStatsButtons` 内嵌 `<Swap />` → `SwapFormWarningModals` / `Modal.web` → `AdaptiveWebModal`；快照与 a11y、关窗动画 |
| **决策者** | 前端基础设施 + Swap 交易域 |

## 背景与问题

池子详情（PDP）在页面内嵌完整 Swap 子树。即使未打开任何警告弹窗，Jest 快照仍出现 **多处 `AdaptiveWebModal` / `DialogTitle`（`h2`）类 sr-only 结构**，导致 `PoolDetailsStatsButtons` 等快照脆弱。根因候选：

1. **多 Modal 并行挂载**：`SwapFormWarningModals` 同时挂载 `LowNativeBalanceModal`、`ViewOnlyModal`、`BridgingModal`、`TokenWarningModal` 等，各自经 `Modal.web` → `AdaptiveWebModal`。
2. **`Modal.web` 策略**：`(isModalOpen \|\| !fullyClosed)` 时保留壳以支撑 **关窗动画** 与 **与 native 一致的 mount 语义**；关闭态仍可能保留部分 a11y 外壳。
3. **测试环境**：React **Strict Mode** 双挂载会放大「重复结构」在快照中的表象。

## 目标（必须可验收）

| 维度 | 目标 |
|------|------|
| **DOM** | PDP / Swap 路径在 **所有弹窗未打开** 时，减少无交互意义的 Dialog 相关节点（可量化：同类 `role="heading"` / `DialogTitle` 计数或 snapshot 行数趋势）。 |
| **a11y** | 弹窗 **打开** 时仍满足：可聚焦、标题与 `aria-*` 与现有行为一致；不出现「多个未命名 dialog」或焦点落入隐藏层等回归。 |
| **动画** | 关窗 **exit** 与再打开 **enter** 与现网一致，无闪断、无内容提前卸载导致的布局跳动。 |
| **工程** | 快照或 E2E 对 Tamagui/Radix 内部结构升级具备 **可控韧性**（缩小断言面或稳定 mock 边界）。 |

## 可选方案与取舍

### A. 改 `AdaptiveWebModal`（或等价 Tamagui 层）

- **利**：一处收敛，凡经该组件的弹窗在 `isOpen=false` 时均可减少标题槽 / 壳 DOM。
- **弊**：影响面 **全站 + extension** 等所有消费者；与 Tamagui 升级强耦合；需与库行为对齐，回归成本高。
- **适用**：已确认「多余节点」主要来自 **单组件在 closed 仍渲染标题槽**，且愿意做 **全站 a11y + 动画** 联合验收。

### B. 改 `Modal.web` 全局挂载策略（例如 `isModalOpen=false` 即不挂 `AdaptiveWebModal`）

- **利**：DOM 降幅可能最大。
- **弊**：直接冲击现有注释所依赖的 **`(isModalOpen \|\| !fullyClosed)`** 与 **exit 动画**；破坏「关窗过程中仍挂壳」的假设时，易出现动画断裂或焦点泄漏。
- **适用**：仅在有 **明确的壳/内容分离设计**（例如：关闭后仅保留不可见 transition host，或动画改由其他层承载）且全站 modal 回归通过时。

### C. 改 `SwapFormWarningModals`（及 PDP 特有路径）**懒挂载 / 条件挂载**

- **利**：风险 **局部**在 Swap 警告域；不改变 `Modal` 全局契约即可减少 PDP 未打开时的并行 Modal 数；与产品「不需要就不挂」一致。
- **弊**：需在「首次需要警告 / 低余额 / bridge / view-only」前定义清晰触发条件；可能引入轻微 **首次打开延迟**（若配合 `import()`）。
- **适用**：**首选**：先验证壳数量主要来自 **多个并行 Modal**，而非单一 `AdaptiveWebModal` bug。

## 建议决策顺序（本 ADR 推荐）

1. **度量**：在 PDP + 内嵌 Swap、`swapModalOpen=false`、各 `is*Visible=false` 下，统计 `AdaptiveWebModal` / `[role="dialog"]` / `DialogTitle` 数量及来源栈（React DevTools 或临时计数日志）。
2. **若并行 Modal 为主** → 实施方案 **C**（懒挂载或「仅 `isOpen \|\| 曾打开过` 再 mount」等），必要时对 PDP 单独传 prop **缩减 Swap 内嵌子树**（若产品允许）。
3. **若单 Modal closed 仍渲染多余标题槽** → 实施方案 **A** 的 **窄修复**（仅 closed 时不渲染 sr-only `DialogTitle`，**不**先动整壳生命周期）。
4. **仅当 A/C 仍不足且明确需要** → 再评估 **B**，并单独 ADR 说明动画与 a11y 的替代实现。

## 回滚开关（Rollout / Rollback）

| 机制 | 说明 |
|------|------|
| **环境变量** | 例如 `REACT_APP_SWAP_WARNING_MODALS_LAZY_MOUNT=1`（命名以最终实现为准），默认 **off**，便于对照与秒级回滚。 |
| **功能开关** | 若已接 Statsig / 本地 feature flag，优先用远程开关做 **按百分比** 放量与回滚。 |
| **代码回滚** | 保持 PR 原子：基础设施改动与 PDP 行为改动 **分 PR**，任一 PR 可独立 revert。 |

## 测试矩阵（合并「打开 / 关闭 / 动画中 / StrictMode / 键盘」）

以下每条均需在 **Web 桌面 + 窄视口（sheet 路径若适用）** 各过一遍；自动化以 **RTL + 少量 E2E** 为主，快照为辅。

| # | 场景 | 操作 / 断言要点 |
|---|------|----------------|
| 1 | **冷启动未打开** | PDP 内嵌 Swap；所有 `is*Visible=false`；DOM 计数 / 快照基线 ≤ 目标；无 `aria-hidden` 误伤主内容。 |
| 2 | **打开 TokenWarning** | 触发警告流；焦点进入 dialog；**Tab** 循环在 trap 内；**Escape** 关闭（若可关闭）；关闭后焦点回到触发控件（若现有行为如此）。 |
| 3 | **关闭中（动画中）** | 关窗过程中快速连点背景 / 二次 Escape；无重复提交、无控制台错误；动画结束后壳与焦点符合预期。 |
| 4 | **再打开** | 同一 session 内二次打开；状态与订阅无泄漏（无重复 listener / 无 open handles）。 |
| 5 | **StrictMode** | `reactStrictMode: true` 下重复 1–3；快照或 DOM 断言 **不依赖** 具体内部节点次数（或接受双挂载下的稳定断言）。 |
| 6 | **键盘** | **Tab / Shift+Tab**、**Enter** 激活、**Escape**；屏幕阅读器关键路径（至少手动 VoiceOver 或 NVDA 抽样）。 |
| 7 | **PDP Swap 壳** | `pool-details-swap-modal` 开/关与 `Scrim` 交互；内嵌 Swap 与全页 Swap 行为一致。 |
| 8 | **回归套件** | `PoolDetailsStatsButtons`、与 `Modal`/`SwapFormWarningModals` 相关单测 + 关键 E2E；CI 上 `jest --detectOpenHandles` 无新增泄漏。 |

## 状态与后续

- 本 ADR **不预先裁定** 只动 `AdaptiveWebModal` 或只动 `SwapFormWarningModals`；以 **度量结果** 落锤。
- 实施 PR 应链接本文件，并在合并后把 **状态** 改为 **Accepted** 或 **Superseded**（附替代 ADR 编号）。
