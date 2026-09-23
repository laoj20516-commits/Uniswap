import { CurrencyAmount } from '@uniswap/sdk-core'
import { hasPositiveCurrencyAmount } from 'components/CurrencyInputPanel/fiatValueDisplay'
import { WETH } from 'uniswap/src/test/fixtures'

describe('hasPositiveCurrencyAmount', () => {
  it('should return false when currency amount is undefined', () => {
    expect(hasPositiveCurrencyAmount(undefined)).toBe(false)
  })

  it('should return false when currency amount is zero', () => {
    expect(hasPositiveCurrencyAmount(CurrencyAmount.fromRawAmount(WETH, 0))).toBe(false)
  })

  it('should return true when currency amount is greater than zero', () => {
    expect(hasPositiveCurrencyAmount(CurrencyAmount.fromRawAmount(WETH, 1))).toBe(true)
  })
})
