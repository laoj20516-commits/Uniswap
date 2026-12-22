/**
 * EVM native currency placeholder addresses (aligned with utilities/src/tokens/constants).
 */
import {
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  ZERO_ADDRESS_NATIVE_SENTINEL,
} from 'utilities/src/tokens/constants.js'

export { DEFAULT_NATIVE_CURRENCY_ADDRESS, ZERO_ADDRESS_NATIVE_SENTINEL }

const ZERO_LOWER = ZERO_ADDRESS_NATIVE_SENTINEL.toLowerCase()
const DEFAULT_NATIVE_LOWER = DEFAULT_NATIVE_CURRENCY_ADDRESS.toLowerCase()

/** Trading API / UI native sentinels (`0x000…` or `0xeeee…`), not chain-specific POL/CELO addresses. */
export function isEvmNativeCurrencyPlaceholder(addr: string): boolean {
  const l = (addr ?? '').trim().toLowerCase()
  return l === ZERO_LOWER || l === DEFAULT_NATIVE_LOWER
}
