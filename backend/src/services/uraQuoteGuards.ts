/**
 * URA response discriminators — align with Trading API / routing-api classic branch checks
 * (`routing === 'CLASSIC' && 'route' in quote`).
 */

import type { ClassicQuoteData, URAQuoteResponse } from './quoteService.types.js'

export type ClassicUraQuoteResponse = URAQuoteResponse & {
  routing: 'CLASSIC'
  quote: ClassicQuoteData
}

/** Narrow URA response to classic quote (has `route` / amount fields). */
export function isClassicUraResponse(ura: URAQuoteResponse): ura is ClassicUraQuoteResponse {
  if (ura.routing !== 'CLASSIC' || ura.quote == null || typeof ura.quote !== 'object') {
    return false
  }
  if (!('route' in ura.quote)) {
    return false
  }
  const q = ura.quote as ClassicQuoteData
  return Array.isArray(q.route) && typeof q.blockNumber === 'string'
}
