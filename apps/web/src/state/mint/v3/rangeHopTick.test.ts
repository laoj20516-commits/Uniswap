import { FeeAmount, nearestUsableTick, TICK_SPACINGS, TickMath } from '@laotl5342/v3-sdk'

import { alignHoppedTick } from 'state/mint/v3/rangeHopTick'

describe('alignHoppedTick', () => {
  it('should return ticks that satisfy TickMath.getSqrtRatioAtTick after hopping below MIN_TICK', () => {
    const spacing = TICK_SPACINGS[FeeAmount.MEDIUM]
    const minUsable = nearestUsableTick(TickMath.MIN_TICK, spacing)
    const raw = minUsable - spacing * 2
    const tick = alignHoppedTick(raw, spacing)
    expect(() => TickMath.getSqrtRatioAtTick(tick)).not.toThrow()
    expect(tick).toBeGreaterThanOrEqual(TickMath.MIN_TICK)
    expect(tick).toBeLessThanOrEqual(TickMath.MAX_TICK)
  })

  it('should return ticks that satisfy TickMath.getSqrtRatioAtTick after hopping above MAX_TICK', () => {
    const spacing = TICK_SPACINGS[FeeAmount.MEDIUM]
    const maxUsable = nearestUsableTick(TickMath.MAX_TICK, spacing)
    const raw = maxUsable + spacing * 2
    const tick = alignHoppedTick(raw, spacing)
    expect(() => TickMath.getSqrtRatioAtTick(tick)).not.toThrow()
    expect(tick).toBeGreaterThanOrEqual(TickMath.MIN_TICK)
    expect(tick).toBeLessThanOrEqual(TickMath.MAX_TICK)
  })
})
