import { Currency } from '@uniswap/sdk-core'
import type { Pair } from '@laotl5342/v2-sdk'
import type { ComponentProps } from 'react'
import type SwapCurrencyInputPanel from 'components/CurrencyInputPanel/SwapCurrencyInputPanel'

export function formatCurrencySymbol(currency?: Currency): string | undefined {
  return currency && currency.symbol && currency.symbol.length > 20
    ? currency.symbol.slice(0, 4) +
        '...' +
        currency.symbol.slice(currency.symbol.length - 5, currency.symbol.length)
    : currency?.symbol
}

/** `data-testid` for the currency selector button in {@link SwapCurrencyInputPanel}. */
export function currencySelectorTestId(pair: Pair | null, currency?: Currency | null): string {
  if (pair) {
    const { chainId, symbol } = pair.liquidityToken
    return `currency-${chainId}-${symbol}`
  }
  if (currency) {
    return `currency-${currency.chainId}-${currency.symbol}`
  }
  return 'currency-undefined-undefined'
}

/** Default props for V2 LP amount rows (Migrate / remove / add liquidity). */
export function buildLpPairSwapCurrencyInputPanelProps(
  pair: Pair,
  overrides: Partial<ComponentProps<typeof SwapCurrencyInputPanel>> = {},
): ComponentProps<typeof SwapCurrencyInputPanel> {
  return {
    pair,
    currency: pair.liquidityToken,
    showMaxButton: true,
    ...overrides,
  } as ComponentProps<typeof SwapCurrencyInputPanel>
}
