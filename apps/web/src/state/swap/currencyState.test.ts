import { DAI } from 'uniswap/src/constants/tokens'
import {
  EMPTY_CURRENCY_STATE,
  currencyForInputPanel,
  currencyForOptionalApi,
  isCurrencyFieldEmpty,
  normalizeCurrencyState,
} from 'state/swap/currencyState'

describe('currencyState', () => {
  it('should treat null and undefined as empty', () => {
    expect(isCurrencyFieldEmpty(null)).toBe(true)
    expect(isCurrencyFieldEmpty(undefined)).toBe(true)
    expect(isCurrencyFieldEmpty(DAI)).toBe(false)
  })

  it('should normalize empty fields to null in state', () => {
    expect(
      normalizeCurrencyState({
        inputCurrency: undefined,
        outputCurrency: DAI,
      }),
    ).toEqual({
      inputCurrency: null,
      outputCurrency: DAI,
    })
    expect(EMPTY_CURRENCY_STATE).toEqual({
      inputCurrency: null,
      outputCurrency: null,
    })
  })

  it('should map between panel null and API undefined', () => {
    expect(currencyForInputPanel(undefined)).toBeNull()
    expect(currencyForOptionalApi(null)).toBeUndefined()
    expect(currencyForInputPanel(DAI)).toBe(DAI)
    expect(currencyForOptionalApi(DAI)).toBe(DAI)
  })
})
