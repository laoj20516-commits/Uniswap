import { TickMath, nearestUsableTick } from '@laotl5342/v3-sdk'
import useIsTickAtLimit from 'hooks/useIsTickAtLimit'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { Bound } from 'state/mint/v3/actions'

describe('useIsTickAtLimit', () => {
  const tickSpacing = 60
  const minAligned = nearestUsableTick(TickMath.MIN_TICK, tickSpacing)
  const maxAligned = nearestUsableTick(TickMath.MAX_TICK, tickSpacing)

  it('should treat tick 0 as a valid lower bound (not skip as falsy)', async () => {
    const { result } = await renderHookAndFlush(() => useIsTickAtLimit(tickSpacing, 0, 100))
    expect(result.current[Bound.LOWER]).toBe(false)
  })

  it('should detect lower bound at aligned MIN_TICK', async () => {
    const { result } = await renderHookAndFlush(() => useIsTickAtLimit(tickSpacing, minAligned, 0))
    expect(result.current[Bound.LOWER]).toBe(true)
    expect(result.current[Bound.UPPER]).toBe(false)
  })

  it('should detect upper bound at aligned MAX_TICK', async () => {
    const { result } = await renderHookAndFlush(() => useIsTickAtLimit(tickSpacing, 0, maxAligned))
    expect(result.current[Bound.UPPER]).toBe(true)
  })

  it('should return undefined for bounds when tickSpacing is undefined', async () => {
    const { result } = await renderHookAndFlush(() => useIsTickAtLimit(undefined, minAligned, maxAligned))
    expect(result.current[Bound.LOWER]).toBeUndefined()
    expect(result.current[Bound.UPPER]).toBeUndefined()
  })

  it('should return undefined for lower when tickLower is undefined', async () => {
    const { result } = await renderHookAndFlush(() => useIsTickAtLimit(tickSpacing, undefined, 0))
    expect(result.current[Bound.LOWER]).toBeUndefined()
  })
})
