/**
 * Official quote parity: proxy-first byte alignment + deterministic fallback chain.
 */

export type OfficialQuoteFallbackProvider = 'alpha-router' | 'local'

/** Upstream statuses that trigger SOR/local fallback (matches index.ts POST /api/quote). */
export function shouldFallbackFromOfficialQuoteProxy(status: number): boolean {
  return (
    status === 403 ||
    status === 401 ||
    status === 409 ||
    status === 429 ||
    (status >= 500 && status < 600)
  )
}

export function getOfficialTradingApiBaseUrl(): string {
  const raw =
    process.env.UNIFIED_ROUTING_OFFICIAL_TRADING_API_BASE?.trim() ||
    process.env.OFFICIAL_TRADING_API_BASE?.trim() ||
    'https://trading-api-labs.gateway.uniswap.org'
  return raw.replace(/\/$/, '')
}

export function getOfficialTradingApiQuotePath(
  operation: 'quote' | 'indicative_quote',
): '/v1/quote' | '/v1/indicative_quote' {
  return operation === 'indicative_quote' ? '/v1/indicative_quote' : '/v1/quote'
}

export function getOfficialTradingApiQuoteUrl(
  operation: 'quote' | 'indicative_quote' = 'quote',
): string {
  const override = process.env.UNIFIED_ROUTING_OFFICIAL_TRADING_QUOTE_URL?.trim()
  if (override && operation === 'quote') {
    return override
  }
  const indicativeOverride = process.env.UNIFIED_ROUTING_OFFICIAL_INDICATIVE_QUOTE_URL?.trim()
  if (indicativeOverride && operation === 'indicative_quote') {
    return indicativeOverride
  }
  return `${getOfficialTradingApiBaseUrl()}${getOfficialTradingApiQuotePath(operation)}`
}

/** After official proxy failure: alpha-router (SOR) then local generateQuote. */
export function getUnifiedRoutingQuoteFallbackProvider(): OfficialQuoteFallbackProvider {
  const raw = (process.env.UNIFIED_ROUTING_QUOTE_FALLBACK_PROVIDER || 'alpha-router')
    .trim()
    .toLowerCase()
  return raw === 'local' ? 'local' : 'alpha-router'
}

export type OfficialQuoteClientForward = {
  origin?: string
  referer?: string
  userAgent?: string
  acceptLanguage?: string
  appVersion?: string
}

export function extractOfficialQuoteClientForward(input: {
  get?: (name: string) => string | undefined
}): OfficialQuoteClientForward | undefined {
  if (!input.get) {
    return undefined
  }
  return {
    origin: input.get('origin'),
    referer: input.get('referer'),
    userAgent: input.get('user-agent'),
    acceptLanguage: input.get('accept-language'),
    appVersion: input.get('x-app-version'),
  }
}

export function buildOfficialTradingApiAuthHeaders(): Record<string, string> {
  const key = getOfficialUniswapApiKey()
  return key ? { 'x-api-key': key } : {}
}

/** x-api-key for official Uniswap gateway (URA / Trading API labs). */
export function getOfficialUniswapApiKey(): string {
  const uniswap = (process.env.UNISWAP_API_KEY || '').trim()
  if (uniswap) {
    return uniswap
  }
  const trading = (process.env.TRADING_API_KEY || process.env.REACT_APP_TRADING_API_KEY || '').trim()
  if (!trading || trading === 'dev') {
    return ''
  }
  return trading
}

export function hasOfficialUniswapApiKey(): boolean {
  return getOfficialUniswapApiKey().length > 0
}
