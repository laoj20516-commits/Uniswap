/**
 * Trading API quote slippage resolution — shared between POST /v1/quote and quoteService.
 * Constants mirror production UI (`packages/uniswap`) and backend validation.
 */

/** Slippage tolerances are percentages (e.g. 5 = 5%). */

/** Auto slippage lower bound (%). */
export const MIN_AUTO_SLIPPAGE_TOLERANCE = 0.5

/** Auto slippage upper bound (%) — production default when `autoSlippage: DEFAULT`. */
export const MAX_AUTO_SLIPPAGE_TOLERANCE = 5.5

/** User custom slippage upper bound (%). */
export const MAX_CUSTOM_SLIPPAGE_TOLERANCE = 100

/** Quote API / critical slippage ceiling (%) — matches routing-api max and UI warning threshold. */
export const QUOTE_SLIPPAGE_TOLERANCE_MAX = 20

/** UI critical slippage threshold (%) — alias of {@link QUOTE_SLIPPAGE_TOLERANCE_MAX}. */
export const SLIPPAGE_CRITICAL_TOLERANCE = QUOTE_SLIPPAGE_TOLERANCE_MAX

/** OpenAPI `AutoSlippage`; frontend `AutoSlippage.DEFAULT`. */
export enum AutoSlippage {
  DEFAULT = 'DEFAULT',
}

export type TradingApiQuoteSlippageInput = {
  slippageTolerance?: number | string
  autoSlippage?: AutoSlippage
}

export type ResolvedTradingApiQuoteSlippage = {
  slippageTolerance?: number
  classicSlippageTolerance?: string
}

/**
 * Map POST /v1/quote slippage fields into quoteService / AlphaRouter inputs.
 * Parity with GET /api/quote `classicSlippageTolerance` and frontend `useQuoteSlippageParams`.
 */
export function resolveTradingApiQuoteSlippage(
  requestBody: TradingApiQuoteSlippageInput,
): ResolvedTradingApiQuoteSlippage {
  if (requestBody.slippageTolerance != null) {
    const n =
      typeof requestBody.slippageTolerance === 'number' ?
        requestBody.slippageTolerance
      : Number(requestBody.slippageTolerance)
    if (!Number.isFinite(n)) {
      return {}
    }
    return {
      slippageTolerance: n,
      classicSlippageTolerance: String(n),
    }
  }
  if (requestBody.autoSlippage === AutoSlippage.DEFAULT) {
    return {
      slippageTolerance: MAX_AUTO_SLIPPAGE_TOLERANCE,
      classicSlippageTolerance: String(MAX_AUTO_SLIPPAGE_TOLERANCE),
    }
  }
  return {}
}

/**
 * Production swap path: when POST /v1/quote omits slippage fields, AlphaRouter / UR encoding
 * still applies {@link MAX_AUTO_SLIPPAGE_TOLERANCE} (same as `autoSlippage: DEFAULT` on the wire).
 * USD spot (`isUsdSpotQuote`) intentionally omits slippage — returns `undefined`.
 */
export function resolveEffectiveClassicSlippagePercent(
  resolved: ResolvedTradingApiQuoteSlippage,
  options?: { isUsdSpotQuote?: boolean },
): number | undefined {
  if (resolved.slippageTolerance != null && Number.isFinite(resolved.slippageTolerance)) {
    return resolved.slippageTolerance
  }
  if (options?.isUsdSpotQuote === true) {
    return undefined
  }
  return MAX_AUTO_SLIPPAGE_TOLERANCE
}

/** Fill production auto-slippage default when the client omitted both slippage fields (non-USD spot only). */
export function applyProductionDefaultQuoteSlippage(
  resolved: ResolvedTradingApiQuoteSlippage,
  options?: { isUsdSpotQuote?: boolean },
): ResolvedTradingApiQuoteSlippage {
  const percent = resolveEffectiveClassicSlippagePercent(resolved, options)
  if (percent == null) {
    return resolved
  }
  if (resolved.slippageTolerance != null && resolved.classicSlippageTolerance != null) {
    return resolved
  }
  return {
    slippageTolerance: percent,
    classicSlippageTolerance: String(percent),
  }
}
