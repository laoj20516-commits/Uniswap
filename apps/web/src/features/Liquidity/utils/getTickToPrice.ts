import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, Price, Token } from '@uniswap/sdk-core'
import { tickToPrice } from '@uniswap/v3-sdk'
import { tickToPrice as tickToPriceV4 } from '@uniswap/v4-sdk'

/**
 * V3 `tickToPrice` requires SDK {@link Token} instances (`sortsBefore`).
 * Native currencies (and callers that pass display ETH) must use `.wrapped`.
 * Plain objects with an `isToken` field are not enough — `'isToken' in x` is true for NativeCurrency.
 */
function asV3TickTokens(
  baseCurrency: Currency,
  quoteCurrency: Currency,
): { baseToken: Token; quoteToken: Token } | undefined {
  const baseToken = baseCurrency.wrapped
  const quoteToken = quoteCurrency.wrapped
  if (
    !baseToken?.isToken ||
    !quoteToken?.isToken ||
    typeof baseToken.sortsBefore !== 'function' ||
    typeof quoteToken.sortsBefore !== 'function'
  ) {
    return undefined
  }
  return { baseToken, quoteToken }
}

/**
 * Converts a tick to a display price, handling price inversion.
 *
 * When priceInverted is true:
 * - The stored tick is in "visual" form (matches what user sees on chart)
 * - We negate the tick to get the canonical tick for price calculation
 * - We invert the result to get the display price
 *
 * @param tick - The tick value (visual tick if inverted, canonical tick if not)
 * @param baseCurrency - The base currency for price calculation
 * @param quoteCurrency - The quote currency for price calculation
 * @param priceInverted - Whether the price display is inverted
 * @param protocolVersion - V3 or V4 protocol
 * @returns The display price as a number, or undefined if calculation fails
 */
export function getDisplayPriceFromTick({
  tick,
  baseCurrency,
  quoteCurrency,
  priceInverted,
  protocolVersion,
}: {
  tick?: number
  baseCurrency?: Maybe<Currency>
  quoteCurrency?: Maybe<Currency>
  priceInverted: boolean
  protocolVersion: ProtocolVersion
}): number | undefined {
  if (tick === undefined || !baseCurrency || !quoteCurrency) {
    return undefined
  }
  const canonicalTick = priceInverted ? -tick : tick
  let price: Price<Currency, Currency> | undefined
  try {
    if (protocolVersion === ProtocolVersion.V3) {
      const tokens = asV3TickTokens(baseCurrency, quoteCurrency)
      if (!tokens) {
        return undefined
      }
      price = tickToPrice(tokens.baseToken, tokens.quoteToken, canonicalTick)
    } else {
      price = tickToPriceV4(baseCurrency, quoteCurrency, canonicalTick)
    }
  } catch {
    return undefined
  }
  return Number(price.toSignificant(8))
}

export function getTickToPrice({
  baseToken,
  quoteToken,
  tick,
}: {
  baseToken: Maybe<Token | Currency>
  quoteToken: Maybe<Token | Currency>
  tick?: Maybe<number>
}): Price<Token, Token> | undefined {
  if (!baseToken || !quoteToken || typeof tick !== 'number') {
    return undefined
  }
  const tokens = asV3TickTokens(baseToken, quoteToken)
  if (!tokens) {
    return undefined
  }
  try {
    return tickToPrice(tokens.baseToken, tokens.quoteToken, tick)
  } catch {
    return undefined
  }
}

export function getV4TickToPrice({
  baseCurrency,
  quoteCurrency,
  tick,
}: {
  baseCurrency?: Maybe<Currency>
  quoteCurrency?: Maybe<Currency>
  tick?: Maybe<number>
}): Price<Currency, Currency> | undefined {
  if (!baseCurrency || !quoteCurrency || typeof tick !== 'number') {
    return undefined
  }
  try {
    return tickToPriceV4(baseCurrency, quoteCurrency, tick)
  } catch {
    return undefined
  }
}
