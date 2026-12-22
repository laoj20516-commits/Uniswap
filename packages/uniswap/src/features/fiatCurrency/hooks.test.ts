import { FiatCurrency } from 'uniswap/src/features/fiatCurrency/constants'
import { parseFiatCurrencyFromQueryValue } from 'uniswap/src/features/fiatCurrency/hooks'

describe('parseFiatCurrencyFromQueryValue', () => {
  it('should parse a supported currency code case-insensitively', () => {
    expect(parseFiatCurrencyFromQueryValue('AUD')).toBe(FiatCurrency.AustralianDollar)
    expect(parseFiatCurrencyFromQueryValue('aud')).toBe(FiatCurrency.AustralianDollar)
    expect(parseFiatCurrencyFromQueryValue('Usd')).toBe(FiatCurrency.UnitedStatesDollar)
  })

  it('should accept the first string when qs returns an array', () => {
    expect(parseFiatCurrencyFromQueryValue(['AUD', 'USD'])).toBe(FiatCurrency.AustralianDollar)
  })

  it('should return undefined for unsupported or empty values', () => {
    expect(parseFiatCurrencyFromQueryValue(undefined)).toBeUndefined()
    expect(parseFiatCurrencyFromQueryValue('')).toBeUndefined()
    expect(parseFiatCurrencyFromQueryValue('NOT_A_CURRENCY')).toBeUndefined()
    expect(parseFiatCurrencyFromQueryValue(123)).toBeUndefined()
    expect(parseFiatCurrencyFromQueryValue([1, 2])).toBeUndefined()
  })
})
