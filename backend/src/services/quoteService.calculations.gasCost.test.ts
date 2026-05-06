import { describe, expect, it } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { calculateGasCostInOutputToken } from './quoteService.calculations.js'

describe('calculateGasCostInOutputToken', () => {
  it('should not throw when token USD price rounds to zero cents', () => {
    const gasUseEstimate = BigNumber.from(150000)
    const gasPriceWei = BigNumber.from('20000000000')

    expect(() =>
      calculateGasCostInOutputToken(gasUseEstimate, gasPriceWei, 18, '0.000001', 3000),
    ).not.toThrow()

    const out = calculateGasCostInOutputToken(gasUseEstimate, gasPriceWei, 18, '0.000001', 3000)
    expect(out.gasUseEstimateQuote.isZero()).toBe(true)
    expect(out.gasUseEstimateUSD.gt(0)).toBe(true)
  })
})
