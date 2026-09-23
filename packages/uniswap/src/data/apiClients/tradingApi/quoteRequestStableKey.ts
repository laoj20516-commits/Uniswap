/**
 * Recursively sort object keys so logically identical Trading API `params` produce one React Query key segment.
 * Used by quote, indicative quote, swap, LP calldata, approval, wallet helpers, swappable tokens, etc.
 */
function sortKeysDeep(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value
  }
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep)
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  const out: Record<string, unknown> = {}
  for (const k of keys) {
    const v = obj[k]
    if (v === undefined) {
      continue
    }
    out[k] = sortKeysDeep(v)
  }
  return out
}

/** Deterministic JSON key segment for Trading API hooks (not sent on the wire). */
export function stableTradingApiParamsKey(params: Record<string, unknown>): string {
  return JSON.stringify(sortKeysDeep(params))
}

export function tradingApiParamsKeyOrSkip(
  params: Record<string, unknown> | undefined | null,
): string {
  if (params == null) {
    return 'SKIP_TRADING_API_REQUEST'
  }
  return stableTradingApiParamsKey(params)
}

/** @deprecated Prefer {@link stableTradingApiParamsKey} */
export const stableTradingApiQuoteParamsKey = stableTradingApiParamsKey
