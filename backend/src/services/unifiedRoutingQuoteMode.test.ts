declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const afterEach: (fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
}

import {
  getUnifiedRoutingQuoteProvider,
  getOfficialUnifiedRoutingQuoteUrl,
  getUnifiedRoutingQuoteProxyTimeoutMs,
  shouldAttemptOfficialQuoteProxy,
} from './unifiedRoutingQuoteMode.js'

describe('unifiedRoutingQuoteMode', () => {
  const savedProvider = process.env.UNIFIED_ROUTING_QUOTE_PROVIDER
  const savedApiKey = process.env.UNISWAP_API_KEY
  const savedForce = process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY
  const savedForceAlpha = process.env.QUOTE_FORCE_ALPHA_ROUTER
  const savedSubgraphFirst = process.env.QUOTE_USE_SUBGRAPH_FIRST
  const savedLocalFirst = process.env.QUOTE_LOCAL_FIRST

  afterEach(() => {
    if (savedProvider !== undefined) {process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = savedProvider}
    else {delete process.env.UNIFIED_ROUTING_QUOTE_PROVIDER}
    if (savedApiKey !== undefined) {process.env.UNISWAP_API_KEY = savedApiKey}
    else {delete process.env.UNISWAP_API_KEY}
    if (savedForce !== undefined) {process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY = savedForce}
    else {delete process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY}
    if (savedForceAlpha !== undefined) {process.env.QUOTE_FORCE_ALPHA_ROUTER = savedForceAlpha}
    else {delete process.env.QUOTE_FORCE_ALPHA_ROUTER}
    if (savedSubgraphFirst !== undefined) {process.env.QUOTE_USE_SUBGRAPH_FIRST = savedSubgraphFirst}
    else {delete process.env.QUOTE_USE_SUBGRAPH_FIRST}
    if (savedLocalFirst !== undefined) {process.env.QUOTE_LOCAL_FIRST = savedLocalFirst}
    else {delete process.env.QUOTE_LOCAL_FIRST}
  })

  it('maps provider aliases correctly; official proxy requires FORCE flag', () => {
    process.env.UNISWAP_API_KEY = 'test-key'
    delete process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'proxy'
    expect(shouldAttemptOfficialQuoteProxy()).toBe(false)

    process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY = 'true'
    expect(getUnifiedRoutingQuoteProvider()).toBe('proxy-official')
    expect(shouldAttemptOfficialQuoteProxy()).toBe(true)
    delete process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY
    process.env.QUOTE_FORCE_ALPHA_ROUTER = 'true'
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'sor'
    expect(getUnifiedRoutingQuoteProvider()).toBe('alpha-router')

    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'local'
    expect(getUnifiedRoutingQuoteProvider()).toBe('local')
  })

  it('resolves proxy-official to alpha-router when FORCE is unset (non-Anvil default)', () => {
    process.env.UNISWAP_API_KEY = ''
    process.env.TRADING_API_KEY = 'dev'
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.QUOTE_LOCAL_FIRST
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'proxy-official'
    expect(shouldAttemptOfficialQuoteProxy()).toBe(false)
    expect(getUnifiedRoutingQuoteProvider()).toBe('alpha-router')
  })

  it('resolves proxy-official to local when QUOTE_LOCAL_FIRST is set', () => {
    process.env.UNISWAP_API_KEY = ''
    process.env.TRADING_API_KEY = 'dev'
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    process.env.QUOTE_LOCAL_FIRST = 'true'
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'proxy-official'
    expect(getUnifiedRoutingQuoteProvider()).toBe('local')
  })

  it('allows force official proxy without API key for debugging', () => {
    process.env.UNISWAP_API_KEY = ''
    process.env.TRADING_API_KEY = 'dev'
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'proxy-official'
    process.env.UNIFIED_ROUTING_FORCE_OFFICIAL_PROXY = 'true'
    expect(shouldAttemptOfficialQuoteProxy()).toBe(true)
    expect(getUnifiedRoutingQuoteProvider()).toBe('proxy-official')
  })

  it('returns local when provider is unknown', () => {
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'unknown-provider'
    expect(getUnifiedRoutingQuoteProvider()).toBe('local')
  })

  it('prefers env official quote url', () => {
    process.env.UNIFIED_ROUTING_OFFICIAL_QUOTE_URL = 'https://example.com/quote'
    expect(getOfficialUnifiedRoutingQuoteUrl()).toBe('https://example.com/quote')
  })

  it('uses default timeout capped to quote SLA when env is invalid', () => {
    delete process.env.QUOTE_REQUEST_DEADLINE_MS
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS = '123'
    expect(getUnifiedRoutingQuoteProxyTimeoutMs()).toBe(8500)
  })

  it('caps env timeout to quote request deadline', () => {
    delete process.env.QUOTE_REQUEST_DEADLINE_MS
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS = '12000'
    expect(getUnifiedRoutingQuoteProxyTimeoutMs()).toBe(8500)
  })

  it('honors env timeout when below quote deadline', () => {
    process.env.QUOTE_REQUEST_DEADLINE_MS = '8500'
    process.env.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS = '6000'
    expect(getUnifiedRoutingQuoteProxyTimeoutMs()).toBe(6000)
  })
})
