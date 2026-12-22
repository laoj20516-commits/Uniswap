/**
 * Canonical token addresses expected by the web interface (`packages/uniswap/src/constants/tokens.ts`).
 * Used for diagnostics (`QUOTE_INTERFACE_ALIGNMENT_CHECK`) and routing: `quoteService.poolStablecoinPreference`
 * drops legacy USDC.e pools when the request uses canonical USDC on Optimism so the built route matches the app.
 *
 * Frontend `validateTrade` / `areOptimismUsdcFamilyAddresses` (`packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts`)
 * treats canonical + legacy as equivalent so Classic quotes that end in USDC.e still validate against `USDC_OPTIMISM`.
 *
 * Keep decimals/symbol in sync when you change frontend constants.
 */
export const INTERFACE_CANONICAL_TOKENS = {
  optimism: {
    /** USDC_OPTIMISM — same as frontend `USDC_OPTIMISM` */
    usdc: '0x0b2c639c533813f4aa9d7837caf62653d097ff85',
    /**
     * Legacy bridged USDC.e on Optimism — pools may still route through this while the app requests native USDC.
     * Not equivalent for on-chain safety; listed only to explain "Mismatched address in swap trade" warnings.
     */
    usdcBridgedLegacy: '0x7f5c764cbc14f9669b88837ca1490cca17c31607',
  },
} as const

/** Lowercase 0x address for comparison */
export function addrLower(a: string | undefined | null): string {
  if (!a || typeof a !== 'string') {return ''}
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
