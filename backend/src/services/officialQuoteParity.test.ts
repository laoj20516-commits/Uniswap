import { describe, expect, it } from '@jest/globals'
import {
  buildOfficialTradingApiAuthHeaders,
  getOfficialTradingApiQuoteUrl,
  getUnifiedRoutingQuoteFallbackProvider,
  shouldFallbackFromOfficialQuoteProxy,
} from './officialQuoteParity.js'

describe('officialQuoteParity', () => {
  it('shouldFallbackFromOfficialQuoteProxy matches gateway failure statuses', () => {
    expect(shouldFallbackFromOfficialQuoteProxy(200)).toBe(false)
    expect(shouldFallbackFromOfficialQuoteProxy(400)).toBe(false)
    expect(shouldFallbackFromOfficialQuoteProxy(403)).toBe(true)
    expect(shouldFallbackFromOfficialQuoteProxy(409)).toBe(true)
    expect(shouldFallbackFromOfficialQuoteProxy(502)).toBe(true)
  })

  it('getOfficialTradingApiQuoteUrl defaults to trading-api-labs paths', () => {
    delete process.env.UNIFIED_ROUTING_OFFICIAL_TRADING_QUOTE_URL
    delete process.env.UNIFIED_ROUTING_OFFICIAL_INDICATIVE_QUOTE_URL
    delete process.env.UNIFIED_ROUTING_OFFICIAL_TRADING_API_BASE
    expect(getOfficialTradingApiQuoteUrl('quote')).toBe(
      'https://trading-api-labs.gateway.uniswap.org/v1/quote',
    )
    expect(getOfficialTradingApiQuoteUrl('indicative_quote')).toBe(
      'https://trading-api-labs.gateway.uniswap.org/v1/indicative_quote',
    )
  })

  it('buildOfficialTradingApiAuthHeaders includes x-api-key when configured', () => {
    const prev = process.env.UNISWAP_API_KEY
    process.env.UNISWAP_API_KEY = 'test-key'
    expect(buildOfficialTradingApiAuthHeaders()).toEqual({ 'x-api-key': 'test-key' })
    if (prev === undefined) {
      delete process.env.UNISWAP_API_KEY
    } else {
      process.env.UNISWAP_API_KEY = prev
    }
  })

  it('getUnifiedRoutingQuoteFallbackProvider defaults to alpha-router', () => {
    delete process.env.UNIFIED_ROUTING_QUOTE_FALLBACK_PROVIDER
    expect(getUnifiedRoutingQuoteFallbackProvider()).toBe('alpha-router')
  })
})
