/**
 * Canonical token addresses expected by the web interface (`packages/uniswap/src/constants/tokens.ts`).
 * Single source of truth: `packages/utilities/src/tradingApi/constants.ts` (also used by frontend helpers).
 *
 * Used for diagnostics (`QUOTE_INTERFACE_ALIGNMENT_CHECK`) and routing: `quoteService.poolStablecoinPreference`
 * drops legacy USDC.e pools when the request uses canonical USDC on Optimism so the built route matches the app.
 */
export {
  INTERFACE_CANONICAL_TOKENS,
  NATIVE_ADDRESS_FOR_TRADING_API,
  addrLower,
  areOptimismUsdcFamilyAddresses,
  isOptimismUsdcFamily,
} from 'utilities/src/tradingApi/constants.js'
