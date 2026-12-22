/**
 * Production routing alignment for quoteService / Trading API / URA.
 *
 * Rules (official Uniswap Trading API — developers.uniswap.org):
 * - Cross-chain → BRIDGE (Across); same as POST /v1/quote BEST_PRICE.
 * - Same-chain `routingPreference=FASTEST` → CLASSIC only (AMM). Official: UniswapX is NOT considered.
 * - Same-chain `BEST_PRICE` (or omitted) + `protocols` including UNISWAPX_* → UniswapX (DUTCH_V2/V3),
 *   with CLASSIC fallback in the quote handler when X fails.
 * - Same-chain AMM-only `protocols` (or no UniswapX protocols) → CLASSIC.
 * - WRAP/UNWRAP only when native↔wrapped on the same chain.
 * - URA response.routing must equal the *aligned* final routing type.
 * - Invalid WRAP/UNWRAP → CLASSIC; DUTCH_V3 unavailable → CLASSIC.
 */

export function isCrossChainQuote(tokenInChainId: number, tokenOutChainId: number): boolean {
  return tokenInChainId !== tokenOutChainId
}

/** Same rule as Trading API BEST_PRICE: cross-chain → BRIDGE. */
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
 * Trading API POST /v1/quote routing selection (official closed loop).
 *
 * @see https://developers.uniswap.org/docs/api-reference/aggregator_quote
 * @see AMM vs UniswapX Routing — FASTEST excludes UniswapX; BEST_PRICE + protocols controls X.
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

  // Official: FASTEST prioritizes quote response speed and does NOT consider UniswapX.
  if (routingPreference === 'FASTEST') {
    return 'CLASSIC'
  }

  if (routingPreference === 'UNISWAPX') {
    return 'DUTCH_V3'
  }

  const protocolSet = new Set((protocols ?? []).map((p) => String(p).toUpperCase()))
  // BEST_PRICE (default) with UniswapX protocols — X is eligible; handler falls back to CLASSIC.
  if (protocolSet.has('UNISWAPX_V3') || protocolSet.has('UNISWAPX_LATEST')) {
    return 'DUTCH_V3'
  }
  if (protocolSet.has('UNISWAPX_V2') || protocolSet.has('UNISWAPX')) {
    return 'DUTCH_V2'
  }

  // Explicit classic-only prefs, BEST_PRICE without UniswapX protocols, or AMM-only protocols.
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
