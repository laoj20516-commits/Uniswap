import type { Currency } from '@uniswap/sdk-core'

/**
 * Shared swap/limit currency selection. Use `null` for "no token selected" — not `undefined`.
 * `undefined` may appear only when normalizing from legacy URL/prefill; coerce at context boundaries.
 */
export interface CurrencyState {
  inputCurrency: Currency | null
  outputCurrency: Currency | null
}

export const EMPTY_CURRENCY_STATE: CurrencyState = {
  inputCurrency: null,
  outputCurrency: null,
}

/** True when the field has no selected currency (`null` or `undefined`). */
export function isCurrencyFieldEmpty(currency: Currency | null | undefined): boolean {
  return currency == null
}

/** Redux / URL → panel: always `Currency | null` for SwapCurrencyInputPanel. */
export function currencyForInputPanel(currency: Currency | null | undefined): Currency | null {
  return currency ?? null
}

/** Panel / Redux → routing & balance hooks: omit empty as `undefined`. */
export function currencyForOptionalApi(
  currency: Currency | null | undefined,
): Currency | undefined {
  if (currency == null) {
    return undefined
  }
  return currency
}

/** Coerce partial updates so cleared fields become `null`, not `undefined`. */
export function normalizeCurrencyState(state: Partial<CurrencyState>): CurrencyState {
  return {
    inputCurrency: state.inputCurrency ?? null,
    outputCurrency: state.outputCurrency ?? null,
  }
}

export function normalizeCurrencyStatePatch(
  patch: Partial<CurrencyState>,
): Partial<CurrencyState> {
  const next: Partial<CurrencyState> = { ...patch }
  if ('inputCurrency' in patch) {
    next.inputCurrency = patch.inputCurrency ?? null
  }
  if ('outputCurrency' in patch) {
    next.outputCurrency = patch.outputCurrency ?? null
  }
  return next
}
