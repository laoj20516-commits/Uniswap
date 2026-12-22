# WEB-3628 / B — Pool liquidity chart tick data validation

This document describes how **subgraph (GraphQL) tick data** relates to **on-chain** state for **high-density pools** (e.g. `FeeAmount.LOWEST`, tick spacing 1), and how to **manually verify** the UI after code changes.

## Data chain (web app)

1. **REST** `ListPools` (`useGetPoolsByTokens`) → `tick`, `liquidity`, `sqrtPriceX96` for the selected pool.
2. **GraphQL** `v3Pool.ticks` / `v4Pool.ticks` (`useAllV3TicksQuery` / `useAllV4TicksQuery`) → sorted initialized ticks with `liquidityNet`.
3. **`getActiveTick`** — floors `tickCurrent` to the pool’s **real `tickSpacing`** (from pool metadata when present).
4. **`findLiquidityTicksPivotIndex`** — finds pivot for `computeSurroundingTicks` (tick `0` must not be treated as falsy).
5. **`computeSurroundingTicks`** — walks `liquidityNet` to build `liquidityActive` per tick. **WEB-3672:** values are **clamped to ≥ 0** (`clampLiquidityActiveNonNegative`) when subgraph ordering/net drift would otherwise produce negative active liquidity.
6. **`usePoolActiveLiquidity`** — REST `pool.liquidity` for the active tick is **clamped** the same way before the tick walk.
7. **`useLiquidityBarData`** — bar heights, tooltip token amounts; **spacing** for mock ticks and active-range % uses **`resolveChartTickSpacing(feeTier, poolTickSpacing)`** so V4 / dynamic pools are not forced onto the static `TICK_SPACINGS[feeTier]` map when API provides spacing.
8. **WEB-3672 chart rows** — PDP liquidity chart uses **`filterPlottableLiquidityBars`**; add-liquidity density chart uses **`isPlottablePoolLiquidityValue`** so zero / NaN active liquidity is not drawn.

## Subgraph vs RPC / app.uniswap.org (manual B checklist)

| Check | How |
| -------- | ----- |
| Current tick | Compare PDP pool price / tick with **Etherscan** pool contract `slot0()` tick (or Basescan, etc.). |
| Initialized ticks | Spot-check a few **liquidityNet** values vs **chain `ticks(tick)`** for the same pool (heavy for spacing 1; sample around current price). |
| TVL shape | Compare **liquidity chart silhouette** with **app.uniswap.org** for the same pool + chain (qualitative). |
| Tooltip | Hover bars near the active range; amounts are **model-based** (mock ticks around each bar), not a full vault balance — small differences vs explorers are expected. |

If **REST tick** and **slot0 tick** disagree by 1 on spacing-1 pools, the chart will follow **REST** today; record discrepancies for backend/indexer follow-up.

## Automated coverage

- **Unit:** `poolLiquidityChartMath.test.ts` — `getActiveTick`, pivot with tick `0`, `resolveChartTickSpacing`, WEB-3672 plottable liquidity helpers.
- **Unit:** `computeSurroundingTicks.test.ts` — surrounding liquidity walk; WEB-3672 clamp (V3 + V4 never emit negative `liquidityActive`).
- **Integration:** `usePoolActiveLiquidity.integration.test.tsx` — mocked REST + GraphQL; asserts **`activeTick === 0`** when pool `tick` is `0` (regression guard for falsy-0 bugs).

## References

- WEB-3628: LOWEST / dense tick tooltip and pivot correctness.
- WEB-3672: negative `liquidityActive` — mitigated by `clampLiquidityActiveNonNegative` (tick walk + REST pool liquidity), `filterPlottableLiquidityBars` / `isPlottablePoolLiquidityValue` for charts; indexer accuracy still helps root cause.
