/**
 * Trading API shared constants (native placeholder, Optimism USDC family).
 * Used by backend quote alignment / pool preference and frontend `validateTrade`.
 *
 * Native placeholder: {@link ZERO_ADDRESS_NATIVE_SENTINEL} in `utilities/src/tokens/constants.ts`.
 */
import {
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  isNativeTokenAddressInput,
  NATIVE_TOKEN_REQUEST_PLACEHOLDER,
  ZERO_ADDRESS_NATIVE_SENTINEL,
} from 'utilities/src/tokens/constants.js'

/** Trading API request/response native currency sentinel (`0x0000…`). */
export const NATIVE_ADDRESS_FOR_TRADING_API = ZERO_ADDRESS_NATIVE_SENTINEL

/**
 * Native asset symbols accepted by Uniswap Routing / Trading API style requests
 * (`SwapRouterNativeAssets` / Landing `address: 'ETH'`), lowercase for comparison.
 */
export const TRADING_API_NATIVE_ASSET_SYMBOLS = [
  'eth',
  'matic',
  'bnb',
  'avax',
  'mon',
  'sol',
] as const

/**
 * True when a quote request `tokenIn` / `tokenOut` denotes native currency
 * (0x0000…, 0xeeee…, `NATIVE`, or native asset symbols like `ETH`).
 * Route hops may still show wrapped native (WETH) — same as frontend `validateTrade`.
 */
export function isTradingApiNativeRequestToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') {
    return false
  }
  const trimmed = token.trim()
  if (!trimmed) {
    return false
  }
  if (isNativeTokenAddressInput(trimmed)) {
    return true
  }
  const lower = trimmed.toLowerCase()
  if (lower === DEFAULT_NATIVE_CURRENCY_ADDRESS.toLowerCase()) {
    return true
  }
  if (lower === NATIVE_TOKEN_REQUEST_PLACEHOLDER.toLowerCase()) {
    return true
  }
  return (TRADING_API_NATIVE_ASSET_SYMBOLS as readonly string[]).includes(lower)
}

/**
 * Canonical token addresses expected by the web interface (`packages/uniswap/src/constants/tokens.ts`).
 */
export const INTERFACE_CANONICAL_TOKENS = {
  optimism: {
    /** USDC_OPTIMISM — same as frontend `USDC_OPTIMISM` */
    usdc: '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
    /**
     * Legacy bridged USDC.e on Optimism — pools may still route through this while the app requests native USDC.
     */
    usdcBridgedLegacy: '0x7f5c764cbc14f9669b88837ca1490cca17c31607',
  },
} as const

/** Lowercase 0x address for comparison */
export function addrLower(a: string | undefined | null): string {
  if (!a || typeof a !== 'string') {
    return ''
  }
  return a.trim().toLowerCase()
}

/** True if `actual` is the interface canonical USDC for Optimism or its known legacy bridged form. */
export function isOptimismUsdcFamily(actual: string): boolean {
  const x = addrLower(actual)
  return (
    x === INTERFACE_CANONICAL_TOKENS.optimism.usdc ||
    x === INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy
  )
}

/**
 * True when both addresses are the same Optimism USDC “family” (native USDC vs legacy USDC.e).
 * Keeps frontend `validateTrade` aligned with backend `analyzeClassicQuoteInterfaceAlignment`.
 */
export function areOptimismUsdcFamilyAddresses(a: string, b: string): boolean {
  const al = addrLower(a)
  const bl = addrLower(b)
  if (al === bl) {
    return true
  }
  const family = new Set<string>([
    INTERFACE_CANONICAL_TOKENS.optimism.usdc,
    INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy,
  ])
  return family.has(al) && family.has(bl)
}
