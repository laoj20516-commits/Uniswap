/**
 * Pure helpers for pool liquidity chart / tooltip (WEB-3628 / WEB-3628-C / WEB-3672).
 * Avoid `value &&` guards on ticks — tick 0 and tickCurrent 0 are valid.
 */

import { FeeAmount, TICK_SPACINGS } from '@laotl5342/v3-sdk'

function toFiniteTick(tick: number | string | null | undefined): number | undefined {
  if (tick == null) {
    return undefined
  }
  const n = typeof tick === 'string' ? Number(tick) : tick
  return Number.isFinite(n) ? n : undefined
}

/**
 * Nearest tick at or below tickCurrent, aligned to tickSpacing (floor to spacing grid).
 */
export function getActiveTick(
  tickCurrent: number | undefined | null,
  feeAmount: number | undefined | null,
  tickSpacing: number | undefined | null,
): number | undefined {
  if (
    tickCurrent == null ||
    !Number.isFinite(tickCurrent) ||
    feeAmount == null ||
    !Number.isFinite(feeAmount) ||
    tickSpacing == null ||
    !Number.isFinite(tickSpacing) ||
    tickSpacing === 0
  ) {
    return undefined
  }
  return Math.floor(tickCurrent / tickSpacing) * tickSpacing
}

/**
 * Index of the pivot tick for computeSurroundingTicks: last initialized tick strictly before
 * the first tick with tick > activeTick (ticks must be sorted ascending by tick).
 */
export function findLiquidityTicksPivotIndex(
  ticks: ReadonlyArray<{ tick?: number | string | null }>,
  activeTick: number,
): number {
  const idx = ticks.findIndex((tickData) => {
    const t = toFiniteTick(tickData?.tick)
    return t !== undefined && t > activeTick
  })
  return idx - 1
}

/**
 * Prefer on-chain / API `tickSpacing` from pool metadata; fall back to v3-sdk static map by fee tier.
 * V4 and dynamic-fee pools may not match TICK_SPACINGS[feeTier].
 */
export function resolveChartTickSpacing(
  feeTier: FeeAmount,
  poolTickSpacing?: number | null,
): number {
  if (poolTickSpacing != null && Number.isFinite(poolTickSpacing) && poolTickSpacing > 0) {
    return poolTickSpacing
  }
  return TICK_SPACINGS[feeTier]
}

/**
 * WEB-3672: bar / density chart rows with non-positive active liquidity are not drawn; also rejects NaN.
 */
export function isPlottablePoolLiquidityValue(liquidity: number): boolean {
  return Number.isFinite(liquidity) && liquidity > 0
}

/**
 * WEB-3672: filter liquidity histogram bars after `liquidity` is computed from `liquidityActive`.
 */
export function filterPlottableLiquidityBars<T extends { liquidity: number }>(rows: readonly T[]): T[] {
  return rows.filter((row) => isPlottablePoolLiquidityValue(row.liquidity))
}
