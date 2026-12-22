/**
 * Try official Trading API quote proxy before local fallback (byte-level parity).
 */

import type { Request } from 'express'
import { getLogger } from '../utils/logger.js'
import {
  extractOfficialQuoteClientForward,
  shouldFallbackFromOfficialQuoteProxy,
} from './officialQuoteParity.js'
import { proxyOfficialTradingApiQuote } from './quoteOfficialProxy.js'
import { shouldAttemptOfficialQuoteProxy } from './unifiedRoutingQuoteMode.js'

function isUsdSpotQuoteBody(body: unknown): boolean {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as { isUSDQuote?: boolean }).isUSDQuote === true
  )
}

export type OfficialTradingApiPassthrough =
  | { handled: true; status: number; body: unknown }
  | { handled: false }

export async function tryOfficialTradingApiQuotePassthrough(
  operation: 'quote' | 'indicative_quote',
  req: Request,
  body: unknown,
): Promise<OfficialTradingApiPassthrough> {
  if (!shouldAttemptOfficialQuoteProxy()) {
    return { handled: false }
  }
  // Production Trading API synthesizes USD spot (`isUSDQuote`) from prices — no official hop.
  if (isUsdSpotQuoteBody(body)) {
    return { handled: false }
  }
  const proxied = await proxyOfficialTradingApiQuote({
    operation,
    body,
    universalRouterVersionHeader: req.get('x-universal-router-version')?.trim(),
    requestSourceHeader: req.get('x-request-source') || undefined,
    clientForward: extractOfficialQuoteClientForward(req),
  })
  if (!shouldFallbackFromOfficialQuoteProxy(proxied.status)) {
    return { handled: true, status: proxied.status, body: proxied.body }
  }
  getLogger().warn(
    'tryOfficialTradingApiQuotePassthrough',
    operation,
    'official Trading API quote unavailable; using local fallback chain',
    {
      upstreamStatus: proxied.status,
      upstreamPreview:
        typeof proxied.body === 'object' && proxied.body !== null
          ? JSON.stringify(proxied.body).slice(0, 200)
          : String(proxied.body).slice(0, 200),
    },
  )
  return { handled: false }
}
