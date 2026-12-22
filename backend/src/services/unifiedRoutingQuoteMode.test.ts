declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
}

import {
  getUnifiedRoutingQuoteProvider,
  getOfficialUnifiedRoutingQuoteUrl,
  getUnifiedRoutingQuoteProxyTimeoutMs,
} from './unifiedRoutingQuoteMode.js'

describe('unifiedRoutingQuoteMode', () => {
  it('maps provider aliases correctly', () => {
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'proxy'
    expect(getUnifiedRoutingQuoteProvider()).toBe('proxy-official')

    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'sor'
    expect(getUnifiedRoutingQuoteProvider()).toBe('alpha-router')

    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'local'
    expect(getUnifiedRoutingQuoteProvider()).toBe('local')
  })

  it('returns local when provider is unknown', () => {
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'unknown-provider'
    expect(getUnifiedRoutingQuoteProvider()).toBe('local')
  })

  it('prefers env official quote url', () => {
    process.env.UNIFIED_ROUTING_OFFICIAL_QUOTE_URL = 'https://example.com/quote'
    expect(getOfficialUnifiedRoutingQuoteUrl()).toBe('https://example.com/quote')
  })

  it('uses default timeout when env is invalid', () => {
    process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS = '123'
    expect(getUnifiedRoutingQuoteProxyTimeoutMs()).toBe(45000)
  })

  it('uses env timeout when valid', () => {
    process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS = '12000'
    expect(getUnifiedRoutingQuoteProxyTimeoutMs()).toBe(12000)
  })
})
