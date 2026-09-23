import { FeeAmount } from '@laotl5342/v3-sdk'
import {
  filterPlottableLiquidityBars,
  findLiquidityTicksPivotIndex,
  getActiveTick,
  isPlottablePoolLiquidityValue,
  resolveChartTickSpacing,
} from 'utils/poolLiquidityChartMath'

describe('poolLiquidityChartMath (WEB-3628)', () => {
  describe('getActiveTick', () => {
    it('returns 0 when tickCurrent is 0 and spacing is 1 (0 is valid, not falsy)', () => {
      expect(getActiveTick(0, FeeAmount.LOWEST, 1)).toBe(0)
    })

    it('aligns tickCurrent 0 to spacing grid for larger spacing', () => {
      expect(getActiveTick(0, FeeAmount.MEDIUM, 60)).toBe(0)
    })

    it('returns undefined when tickCurrent is missing', () => {
      expect(getActiveTick(undefined, FeeAmount.LOW, 10)).toBeUndefined()
    })

    it('returns undefined when tickSpacing is 0', () => {
      expect(getActiveTick(100, FeeAmount.LOW, 0)).toBeUndefined()
    })

    it('floors to tick spacing', () => {
      expect(getActiveTick(523, FeeAmount.LOW, 10)).toBe(520)
    })
  })

  describe('findLiquidityTicksPivotIndex', () => {
    it('treats tick 0 as a real tick when comparing to activeTick (not falsy)', () => {
      const ticks = [{ tick: -10 }, { tick: 0 }, { tick: 10 }]
      // activeTick -1: first tick > -1 is 0 at index 1, pivot = 0 → tick -10
      expect(findLiquidityTicksPivotIndex(ticks, -1)).toBe(0)
      // activeTick 0: first tick > 0 is 10 at index 2, pivot = 1 → tick 0
      expect(findLiquidityTicksPivotIndex(ticks, 0)).toBe(1)
    })

    it('handles string ticks from GraphQL', () => {
      const ticks = [{ tick: '-5' }, { tick: '0' }, { tick: '5' }]
      expect(findLiquidityTicksPivotIndex(ticks, 0)).toBe(1)
    })

    it('skips null/undefined tick entries until a valid tick', () => {
      const ticks = [{ tick: undefined }, { tick: null }, { tick: 100 }]
      expect(findLiquidityTicksPivotIndex(ticks, 0)).toBe(1)
    })

    it('returns -1 when the first valid tick is already above activeTick', () => {
      expect(findLiquidityTicksPivotIndex([{ tick: 10 }], 5)).toBe(-1)
    })
  })

  describe('resolveChartTickSpacing', () => {
    it('uses pool metadata when valid', () => {
      expect(resolveChartTickSpacing(FeeAmount.MEDIUM, 200)).toBe(200)
    })

    it('falls back to TICK_SPACINGS when pool spacing missing', () => {
      expect(resolveChartTickSpacing(FeeAmount.MEDIUM, undefined)).toBe(60)
    })

    it('ignores non-positive pool spacing', () => {
      expect(resolveChartTickSpacing(FeeAmount.LOWEST, 0)).toBe(1)
      expect(resolveChartTickSpacing(FeeAmount.LOWEST, -1)).toBe(1)
    })
  })

  describe('WEB-3672 plottable liquidity', () => {
    it('isPlottablePoolLiquidityValue rejects non-finite and non-positive', () => {
      expect(isPlottablePoolLiquidityValue(1)).toBe(true)
      expect(isPlottablePoolLiquidityValue(0)).toBe(false)
      expect(isPlottablePoolLiquidityValue(-1)).toBe(false)
      expect(isPlottablePoolLiquidityValue(Number.NaN)).toBe(false)
      expect(isPlottablePoolLiquidityValue(Number.POSITIVE_INFINITY)).toBe(false)
    })

    it('filterPlottableLiquidityBars keeps only rows with liquidity > 0', () => {
      const rows = [
        { tick: 1, liquidity: 0 },
        { tick: 2, liquidity: 10 },
        { tick: 3, liquidity: Number.NaN },
        { tick: 4, liquidity: 0.5 },
      ]
      expect(filterPlottableLiquidityBars(rows)).toEqual([
        { tick: 2, liquidity: 10 },
        { tick: 4, liquidity: 0.5 },
      ])
    })
  })
})
