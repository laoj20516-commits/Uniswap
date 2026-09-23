/**
 * USD spot from TokenSpotPrice-shaped GraphQL data.
 * Logic aligned with packages/uniswap/src/utils/tokenSpotPriceUsd.ts (backend-local to avoid
 * tsx/Node ESM named-export issues when importing from the `uniswap` workspace package).
 */

export type TokenUsdSpotPriceFields = {
  market?: { price?: { value?: number | null } | null } | null
  project?: {
    markets?: Array<{
      currency?: string | null
      price?: { value?: number | null } | null
    } | null> | null
  } | null
}

function toPositiveFiniteUsd(value: unknown): number | undefined {
  if (value == null) {
    return undefined
  }
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 0) {
    return undefined
  }
  return n
}

/**
 * Prefer `token.market(currency: USD)`, then `project.markets` entry with `currency === USD`.
 */
export function getUsdSpotPriceFromTokenSpotPriceToken(
  token: TokenUsdSpotPriceFields | null | undefined,
): number | undefined {
  if (!token) {
    return undefined
  }

  const fromTokenMarket = toPositiveFiniteUsd(token.market?.price?.value)
  if (fromTokenMarket != null) {
    return fromTokenMarket
  }

  const markets = token.project?.markets
  if (!markets?.length) {
    return undefined
  }

  const usdMarket =
    markets.find((m) => m?.currency === 'USD') ??
    markets.find((m) => toPositiveFiniteUsd(m?.price?.value) != null)

  return toPositiveFiniteUsd(usdMarket?.price?.value)
}
