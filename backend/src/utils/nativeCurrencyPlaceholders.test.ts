declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => { toBe: (expected: unknown) => void }

import {
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  isEvmNativeCurrencyPlaceholder,
  ZERO_ADDRESS_NATIVE_SENTINEL,
} from './nativeCurrencyPlaceholders.js'

describe('nativeCurrencyPlaceholders', () => {
  it('matches utilities sentinels', () => {
    expect(isEvmNativeCurrencyPlaceholder(ZERO_ADDRESS_NATIVE_SENTINEL)).toBe(true)
    expect(isEvmNativeCurrencyPlaceholder(DEFAULT_NATIVE_CURRENCY_ADDRESS)).toBe(true)
    expect(isEvmNativeCurrencyPlaceholder('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')).toBe(false)
  })
})
