/**
 * Production routing alignment for quoteService / Trading API / URA.
 *
 * Rules (official Uniswap production path):
 * - Cross-chain → BRIDGE (Across); same as POST /v1/quote BEST_PRICE + indicative_quote.
 * - Same-chain routingPreference: FASTEST→DUTCH_V2, UNISWAPX→DUTCH_V3, else CLASSIC.
 * - WRAP/UNWRAP only when native↔wrapped on the same chain (detected by Trading API / quoteService).
 * - URA response.routing must equal the *aligned* final routing type — never echo raw
 *   configs[0].routingType after WRAP/UNWRAP validation or other fallbacks.
 * - Invalid WRAP/UNWRAP → CLASSIC; DUTCH_V3 unavailable → CLASSIC.
 */

export function isCrossChainQuote(tokenInChainId: number, tokenOutChainId: number): boolean {
  return tokenInChainId !== tokenOutChainId
}

/** Same rule as Trading API BEST_PRICE + indicative_quote: cross-chain → BRIDGE. */
export function resolveSameOrCrossChainRoutingType(
  tokenInChainId: number,
  tokenOutChainId: number,
): 'CLASSIC' | 'BRIDGE' {
  return isCrossChainQuote(tokenInChainId, tokenOutChainId) ? 'BRIDGE' : 'CLASSIC'
}

/**
 * When chains differ, force BRIDGE regardless of requested CLASSIC / UniswapX / etc.
 * Same-chain and already-BRIDGE requests are unchanged.
 */
export function alignRoutingTypeForCrossChainSwap<T extends string>(
  routingType: T,
  tokenInChainId: number,
  tokenOutChainId: number,
): T | 'BRIDGE' {
  if (isCrossChainQuote(tokenInChainId, tokenOutChainId) && routingType !== 'BRIDGE') {
    return 'BRIDGE'
  }
  return routingType
}

/**
 * Trading API POST /v1/quote routing selection (production closed loop).
 * WRAP/UNWRAP win on same-chain native↔wrapped; any cross-chain pair is BRIDGE;
 * same-chain preference maps to UniswapX / CLASSIC.
 *
 * Production web (`useQuoteRoutingParams`) often omits `routingPreference` on same-chain
 * swaps and only sends `protocols` including `UNISWAPX_V2`. Honor that the same way as
 * `FASTEST` (DUTCH_V2); quote handler still falls back to CLASSIC when UniswapX fails.
 */
export function resolveTradingApiQuoteRoutingType(params: {
  tokenInChainId: number
  tokenOutChainId: number
  isWrap: boolean
  isUnwrap: boolean
  routingPreference?: string | null
  protocols?: readonly string[] | null
}): 'WRAP' | 'UNWRAP' | 'BRIDGE' | 'DUTCH_V2' | 'DUTCH_V3' | 'CLASSIC' {
  const { tokenInChainId, tokenOutChainId, isWrap, isUnwrap, routingPreference, protocols } = params

  if (isWrap) {
    return 'WRAP'
  }
  if (isUnwrap) {
    return 'UNWRAP'
  }
  if (isCrossChainQuote(tokenInChainId, tokenOutChainId)) {
    // Frontend useQuoteRoutingParams forces BEST_PRICE for bridging; treat all cross-chain as BRIDGE
    // (including FASTEST/UNISWAPX) — UniswapX is same-chain only.
    return 'BRIDGE'
  }
  if (routingPreference === 'FASTEST') {
    return 'DUTCH_V2'
  }
  if (routingPreference === 'UNISWAPX') {
    return 'DUTCH_V3'
  }
  // Explicit classic / best-price preferences win over UniswapX protocol flags.
  if (
    routingPreference === 'CLASSIC' ||
    routingPreference === 'BEST_PRICE' ||
    routingPreference === 'BEST_PRICE_V2' ||
    routingPreference === 'V2_ONLY' ||
    routingPreference === 'V3_ONLY'
  ) {
    return 'CLASSIC'
  }
  const protocolSet = new Set((protocols ?? []).map((p) => String(p).toUpperCase()))
  if (protocolSet.has('UNISWAPX_V3')) {
    return 'DUTCH_V3'
  }
  if (protocolSet.has('UNISWAPX_V2') || protocolSet.has('UNISWAPX')) {
    return 'DUTCH_V2'
  }
  return 'CLASSIC'
}

/**
 * URA / Trading API response discriminant after alignment.
 * Callers must pass finalRoutingType (never raw configs[0].routingType).
 */
export function uraQuoteResponseRouting<T extends string>(finalRoutingType: T): T {
  return finalRoutingType
}

/** Invalid native↔wrapped pair under WRAP/UNWRAP → fall through to CLASSIC swap quote. */
export function alignInvalidWrapUnwrapToClassic<T extends string>(
  finalRoutingType: T,
): T | 'CLASSIC' {
  if (finalRoutingType === 'WRAP' || finalRoutingType === 'UNWRAP') {
    return 'CLASSIC'
  }
  return finalRoutingType
}

/** DUTCH_V3 requested but not available on chain → CLASSIC (same fallthrough as Trading API). */
export function alignUnavailableDutchV3ToClassic<T extends string>(
  finalRoutingType: T,
  dutchV3Enabled: boolean,
): T | 'CLASSIC' {
  if (finalRoutingType === 'DUTCH_V3' && !dutchV3Enabled) {
    return 'CLASSIC'
  }
  return finalRoutingType
}

/**
 * Whether pool / classicProto / V4 fetch should run for this routing type.
 * Includes WRAP/UNWRAP/DUTCH_V3 because invalid or unavailable paths fall through to CLASSIC
 * after route build — classic pool data must already be loaded.
 */
export function needsClassicPoolDataForRouting(finalRoutingType: string): boolean {
  return finalRoutingType !== 'BRIDGE'
}

/**
 * Whether classic protocol flags / V4 pool fetch should treat this as a classic-capable path.
 * BRIDGE never; WRAP/UNWRAP/DUTCH_V3 may fall through to CLASSIC and need V4 coverage.
 */
export function isClassicCapableRoutingForPoolFetch(finalRoutingType: string): boolean {
  return (
    finalRoutingType === 'CLASSIC' ||
    finalRoutingType === 'WRAP' ||
    finalRoutingType === 'UNWRAP' ||
    finalRoutingType === 'DUTCH_V3' ||
    finalRoutingType === 'DUTCH_V2' ||
    finalRoutingType === 'DUTCH_LIMIT' ||
    finalRoutingType === 'PRIORITY' ||
    finalRoutingType === 'LIMIT_ORDER'
  )
}
