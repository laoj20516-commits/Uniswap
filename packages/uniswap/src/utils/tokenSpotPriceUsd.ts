import { Currency } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Shape shared by `TokenSpotPrice` and similar token + USD price selections. */
export type TokenUsdSpotPriceFields = {
  market?: { price?: { value?: number | null } | null } | null
  project?: {
    markets?: Array<{
      currency?: Currency | string | null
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
 * USD spot from TokenSpotPrice-shaped data: prefer `token.market(currency: USD)`, then
 * `project.markets` entry with `currency === USD` (never blind `markets[0]`).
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
    markets.find((m) => m?.currency === Currency.Usd || m?.currency === 'USD') ??
    markets.find((m) => toPositiveFiniteUsd(m?.price?.value) != null)

  return toPositiveFiniteUsd(usdMarket?.price?.value)
}
