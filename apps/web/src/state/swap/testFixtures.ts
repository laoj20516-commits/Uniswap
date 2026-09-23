import type { Currency } from '@uniswap/sdk-core'
import { EMPTY_CURRENCY_STATE, normalizeCurrencyState } from 'state/swap/currencyState'
import type { SwapAndLimitContextType } from 'state/swap/types'
import { SwapTab } from 'uniswap/src/types/screens/interface'

/** Typed mock for `SwapAndLimitContext.Provider` in unit tests (matches production context shape). */
export function createMockSwapAndLimitContext(
  overrides: Partial<SwapAndLimitContextType> = {},
): SwapAndLimitContextType {
  const { currencyState: currencyStateOverride, ...rest } = overrides
  return {
    setCurrencyState: jest.fn(),
    currentTab: SwapTab.Limit,
    setCurrentTab: jest.fn(),
    ...rest,
    currencyState: normalizeCurrencyState({
      ...EMPTY_CURRENCY_STATE,
      ...currencyStateOverride,
    }),
  }
}

export function createMockSwapAndLimitContextWithCurrencies(
  inputCurrency: Currency | null,
  outputCurrency: Currency | null,
  overrides: Partial<Omit<SwapAndLimitContextType, 'currencyState'>> = {},
): SwapAndLimitContextType {
  return createMockSwapAndLimitContext({
    ...overrides,
    currencyState: { inputCurrency, outputCurrency },
  })
}
