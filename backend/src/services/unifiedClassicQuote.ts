/**
 * Classic GET /api/quote 与 POST /api/quote 使用同一套「统一询价模式」分支，
 * 避免长期分叉：alpha-router 走 SOR，proxy-official 与 POST 在官方不可用时的回退一致（本地 generateQuote），local 走本地。
 */
import { generateQuoteAlphaRouter } from './quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { generateQuote } from './quoteService.js'
import type { QuoteRequest, URAQuoteResponse } from './quoteService.types.js'
import { getUnifiedRoutingQuoteProvider } from './unifiedRoutingQuoteMode.js'

export async function generateUnifiedClassicQuote(
  request: QuoteRequest,
  options?: { universalRouterVersion?: '1.2' | '2.0' },
): Promise<URAQuoteResponse> {
  const mode = getUnifiedRoutingQuoteProvider()
  if (mode === 'alpha-router') {
    return generateQuoteAlphaRouter(request, options)
  }
  return generateQuote(request, options)
}
