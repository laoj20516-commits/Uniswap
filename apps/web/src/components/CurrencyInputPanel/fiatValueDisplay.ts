import { Currency, CurrencyAmount } from '@uniswap/sdk-core'

/** True when the panel has a parsed, non-zero token amount (eligible for a USD subline). */
export function hasPositiveCurrencyAmount(
  currencyAmount?: CurrencyAmount<Currency>,
): boolean {
  return currencyAmount != null && currencyAmount.greaterThan(0)
}
