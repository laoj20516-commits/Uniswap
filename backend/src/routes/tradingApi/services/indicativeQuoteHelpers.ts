/**
 * Indicative quote routing — aligned with POST /v1/quote production path (BEST_PRICE + cross-chain → BRIDGE).
 */
import type {
  BridgeQuoteData,
  ClassicQuoteData,
  URAQuoteResponse,
} from '../../../services/quoteService.types.js'
import { resolveSameOrCrossChainRoutingType } from '../../../services/resolveCrossChainQuoteRouting.js'

export type IndicativeQuoteRoutingType = 'CLASSIC' | 'BRIDGE'

/** Cross-chain indicative quotes use BRIDGE (Across), same as /v1/quote with routingPreference BEST_PRICE. */
export function resolveIndicativeQuoteRoutingType(
  tokenInChainId: number,
  tokenOutChainId: number,
): IndicativeQuoteRoutingType {
  return resolveSameOrCrossChainRoutingType(tokenInChainId, tokenOutChainId)
}

export function extractIndicativeOutputAmount(response: URAQuoteResponse): string {
  if (response.routing === 'CLASSIC' && response.quote && 'quote' in response.quote) {
    return (response.quote as ClassicQuoteData).quote
  }
  if (response.routing === 'BRIDGE' && response.quote) {
    const bridgeQuote = response.quote as BridgeQuoteData
    return bridgeQuote.output?.amount ?? '0'
  }
  return '0'
}
