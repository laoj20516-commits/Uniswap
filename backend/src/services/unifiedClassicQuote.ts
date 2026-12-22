/**
 * Classic GET /api/quote 与 POST /api/quote 使用同一套「统一询价模式」分支。
 */
import {
  generateUnifiedRoutingQuote,
  generateUnifiedRoutingQuoteAfterOfficialFallback,
} from './generateUnifiedRoutingQuote.js'
import type { QuoteRequest, URAQuoteResponse } from './quoteService.types.js'
import { getUnifiedRoutingQuoteProvider } from './unifiedRoutingQuoteMode.js'

export async function generateUnifiedClassicQuote(
  request: QuoteRequest,
  options?: { universalRouterVersion?: '1.2' | '2.0' | '2.2.0' },
): Promise<URAQuoteResponse> {
  const mode = getUnifiedRoutingQuoteProvider()
  if (mode === 'proxy-official') {
    return generateUnifiedRoutingQuoteAfterOfficialFallback(request, options)
  }
  return generateUnifiedRoutingQuote(request, options)
}
