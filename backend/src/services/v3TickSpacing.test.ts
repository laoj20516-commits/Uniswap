import { describe, expect, it } from '@jest/globals'
import { FeeAmount, TICK_SPACINGS } from '@laotl5342/v3-sdk'
import {
  calculateTickSpacingFromFeeAmount,
  resolveV3TickSpacingFromFee,
} from './v3TickSpacing.js'

const STANDARD_FEE_TICK_CASES: Array<[FeeAmount, number]> = [
  [FeeAmount.LOWEST, TICK_SPACINGS[FeeAmount.LOWEST]],
  [FeeAmount.LOW_200, TICK_SPACINGS[FeeAmount.LOW_200]],
  [FeeAmount.LOW_300, TICK_SPACINGS[FeeAmount.LOW_300]],
  [FeeAmount.LOW_400, TICK_SPACINGS[FeeAmount.LOW_400]],
  [FeeAmount.LOW, TICK_SPACINGS[FeeAmount.LOW]],
  [FeeAmount.MEDIUM, TICK_SPACINGS[FeeAmount.MEDIUM]],
  [FeeAmount.HIGH, TICK_SPACINGS[FeeAmount.HIGH]],
]

describe('resolveV3TickSpacingFromFee', () => {
  it.each(STANDARD_FEE_TICK_CASES)(
    'should map standard FeeAmount %s to TICK_SPACINGS',
    (fee, expected) => {
      expect(resolveV3TickSpacingFromFee(fee)).toBe(expected)
    },
  )

  it('should fall back to MEDIUM spacing for invalid fee', () => {
    expect(resolveV3TickSpacingFromFee(0)).toBe(TICK_SPACINGS[FeeAmount.MEDIUM])
    expect(resolveV3TickSpacingFromFee(Number.NaN)).toBe(TICK_SPACINGS[FeeAmount.MEDIUM])
    expect(resolveV3TickSpacingFromFee(-1)).toBe(TICK_SPACINGS[FeeAmount.MEDIUM])
  })

  it('should use calculateTickSpacingFromFeeAmount for non-standard fees', () => {
    expect(resolveV3TickSpacingFromFee(1000)).toBe(calculateTickSpacingFromFeeAmount(1000))
    expect(resolveV3TickSpacingFromFee(1000)).toBe(20)
  })
})

describe('calculateTickSpacingFromFeeAmount', () => {
  it('should always return an integer >= 1', () => {
    expect(calculateTickSpacingFromFeeAmount(1)).toBe(1)
    expect(calculateTickSpacingFromFeeAmount(50)).toBe(1)
    expect(calculateTickSpacingFromFeeAmount(0)).toBe(1)
    expect(calculateTickSpacingFromFeeAmount(Number.NaN)).toBe(1)
  })
})
