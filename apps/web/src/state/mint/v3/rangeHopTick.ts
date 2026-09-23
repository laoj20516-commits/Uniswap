import { nearestUsableTick, TickMath } from '@laotl5342/v3-sdk'

/**
 * {@link tickToPriceV3} / {@link tickToPriceV4} call {@link TickMath.getSqrtRatioAtTick}, which
 * requires ticks in [MIN_TICK, MAX_TICK]. Range-hop UI uses `tick ± tickSpacing`; at the min/max
 * usable ticks for a fee tier that arithmetic can step outside the interval and triggers
 * `Invariant failed: TICK`. Clamp first, then re-align to spacing.
 */
export function alignHoppedTick(rawTick: number, tickSpacing: number): number {
  const clamped = Math.min(Math.max(rawTick, TickMath.MIN_TICK), TickMath.MAX_TICK)
  return nearestUsableTick(clamped, tickSpacing)
}
