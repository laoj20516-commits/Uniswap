/**
 * Official Uniswap Trading API / routing-api `TokenInRoute.decimals`
 * (OpenAPI `type: string`; routing-api Lambda emits `token.decimals.toString()`).
 *
 * Production models must use {@link TokenInRouteDecimals} (`string`) only.
 * Prefer {@link formatTokenInRouteDecimals} when emitting; {@link parseTokenInRouteDecimals}
 * at sdk-core boundaries (`Token` constructor expects `number`).
 */

/** Official wire TokenInRoute.decimals (OpenAPI / routing-api). */
export type TokenInRouteDecimals = string

/**
 * Pre-sanitize / ingress values that may still be JSON numbers.
 * Do **not** put this on `TokenInRoute` — normalize to {@link TokenInRouteDecimals} first.
 */
export type TokenInRouteDecimalsInput = string | number

/**
 * Parse TokenInRoute wire decimals into sdk-core Token decimals (`number`).
 * Throws on missing / non-finite / out-of-range values — do not silently coerce.
 */
export function parseTokenInRouteDecimals(decimals: TokenInRouteDecimalsInput): number {
  if (typeof decimals === 'number') {
    if (!Number.isFinite(decimals) || decimals < 0 || decimals > 255) {
      throw new Error(`Invalid TokenInRoute decimals: ${decimals}`)
    }
    return Math.floor(decimals)
  }
  const trimmed = String(decimals).trim()
  if (trimmed === '') {
    throw new Error('Invalid TokenInRoute decimals: empty string')
  }
  const parsed = Number.parseInt(trimmed, 10)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 255) {
    throw new Error(`Invalid TokenInRoute decimals: ${decimals}`)
  }
  return parsed
}

/**
 * Serialize token decimals for classic route wire (routing-api Lambda parity: string).
 */
export function formatTokenInRouteDecimals(decimals: number): TokenInRouteDecimals {
  if (!Number.isFinite(decimals) || decimals < 0 || decimals > 255) {
    throw new Error(`Invalid token decimals for TokenInRoute wire: ${decimals}`)
  }
  return String(Math.floor(decimals))
}
