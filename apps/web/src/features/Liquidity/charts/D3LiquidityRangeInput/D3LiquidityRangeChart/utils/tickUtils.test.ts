import { wouldCollapseOrInvertRange } from '~/features/Liquidity/charts/D3LiquidityRangeInput/D3LiquidityRangeChart/utils/tickUtils'

describe('wouldCollapseOrInvertRange', () => {
  it('should allow a step that keeps min below max', () => {
    expect(wouldCollapseOrInvertRange({ nextMinTick: 90, nextMaxTick: 110 })).toBe(false)
  })

  it('should reject a step that lands min on max', () => {
    expect(wouldCollapseOrInvertRange({ nextMinTick: 110, nextMaxTick: 110 })).toBe(true)
  })

  it('should reject a step that inverts the range', () => {
    expect(wouldCollapseOrInvertRange({ nextMinTick: 120, nextMaxTick: 110 })).toBe(true)
  })

  it('should not constrain a bound when the other side is unset', () => {
    expect(wouldCollapseOrInvertRange({ nextMinTick: 200 })).toBe(false)
    expect(wouldCollapseOrInvertRange({ nextMaxTick: 0 })).toBe(false)
  })
})
