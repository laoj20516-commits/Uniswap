jest.mock('uniswap/src/config', () => {
  const configState = {
    uniswapApiKey: 'test-uniswap-api-key',
    requestOriginOverride: 'https://ssr-config-origin.example',
  }
  return { config: configState }
})

jest.mock('uniswap/src/constants/urls', () => ({
  uniswapUrls: {
    requestOriginUrl: 'https://fallback-origin.example',
  },
}))

jest.mock('uniswap/src/data/constants', () => ({
  REQUEST_SOURCE: 'uniswap-test',
  getVersionHeader: (): string => '9.9.9-test',
}))

import { config as mockedUniswapConfig } from 'uniswap/src/config'
import {
  buildDefaultGraphqlHttpHeaders,
  buildGraphqlWsConnectionParams,
  isEligibleUniswapGraphqlApiKeyForGateway,
  isLocalOrRelativeGraphqlHttpUrl,
  normalizeUniswapGraphqlApiKeyForGateway,
  UNISWAP_GRAPHQL_DEMO_API_KEY,
} from 'uniswap/src/data/graphqlHttpHeaders'
import {
  assignGlobalWindowForTest,
  clearGlobalWindowForTest,
  restoreGlobalWindowAfterTest,
} from 'uniswap/src/test/assignGlobalWindowForTest'

/** Jest mock 的 `config` 运行时可改；`Config` 类型里 `uniswapApiKey` 为只读。 */
function setMockedUniswapApiKey(key: string): void {
  (mockedUniswapConfig as { uniswapApiKey: string }).uniswapApiKey = key
}

describe('normalizeUniswapGraphqlApiKeyForGateway', () => {
  it.each([
    [undefined, undefined],
    ['', undefined],
    ['   ', undefined],
    ['demo-key', undefined],
    [`  ${UNISWAP_GRAPHQL_DEMO_API_KEY}  `, undefined],
    ['prod-key', 'prod-key'],
    ['  trimmed  ', 'trimmed'],
  ])('should map %p to %p', (input, expected) => {
    expect(normalizeUniswapGraphqlApiKeyForGateway(input)).toBe(expected)
  })
})

describe('isEligibleUniswapGraphqlApiKeyForGateway', () => {
  it('should return false for demo-key and empty', () => {
    expect(isEligibleUniswapGraphqlApiKeyForGateway(undefined)).toBe(false)
    expect(isEligibleUniswapGraphqlApiKeyForGateway('')).toBe(false)
    expect(isEligibleUniswapGraphqlApiKeyForGateway(UNISWAP_GRAPHQL_DEMO_API_KEY)).toBe(false)
  })

  it('should return true for non-placeholder keys', () => {
    expect(isEligibleUniswapGraphqlApiKeyForGateway('real-key')).toBe(true)
  })
})

describe('isLocalOrRelativeGraphqlHttpUrl', () => {
  it('should return true for relative GraphQL paths', () => {
    expect(isLocalOrRelativeGraphqlHttpUrl('/v1/graphql')).toBe(true)
  })

  it('should return true for loopback hosts', () => {
    expect(isLocalOrRelativeGraphqlHttpUrl('http://localhost:4000/v1/graphql')).toBe(true)
    expect(isLocalOrRelativeGraphqlHttpUrl('http://127.0.0.1:4000/v1/graphql')).toBe(true)
    expect(isLocalOrRelativeGraphqlHttpUrl('http://0.0.0.0:4000/v1/graphql')).toBe(true)
  })

  it('should return false for production gateway URLs', () => {
    expect(isLocalOrRelativeGraphqlHttpUrl('https://interface.gateway.uniswap.org/v1/graphql')).toBe(false)
  })
})

describe('buildDefaultGraphqlHttpHeaders', () => {
  const originalWindow = globalThis.window

  afterEach(() => {
    restoreGlobalWindowAfterTest(originalWindow)
    setMockedUniswapApiKey('test-uniswap-api-key')
  })

  it('should omit X-API-KEY for local URLs and include identity headers', () => {
    const h = buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: 'http://localhost:4000/v1/graphql' })
    expect(h['Content-Type']).toBe('application/json')
    expect(h['x-request-source']).toBe('uniswap-test')
    expect(h['x-app-version']).toBe('9.9.9-test')
    expect(h['X-API-KEY']).toBeUndefined()
    expect(h.Origin).toBeUndefined()
  })

  it('should include X-API-KEY for remote URLs when key is eligible', () => {
    const h = buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql' })
    expect(h['X-API-KEY']).toBe('test-uniswap-api-key')
  })

  it('should omit X-API-KEY for remote URLs when key is demo-key', () => {
    setMockedUniswapApiKey(UNISWAP_GRAPHQL_DEMO_API_KEY)
    const h = buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql' })
    expect(h['X-API-KEY']).toBeUndefined()
  })

  it('should omit X-API-KEY for remote URLs when key is blank', () => {
    setMockedUniswapApiKey('   ')
    const h = buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql' })
    expect(h['X-API-KEY']).toBeUndefined()
  })

  it('should set Origin only when addSsrOrigin and no window', () => {
    clearGlobalWindowForTest()
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
      addSsrOrigin: true,
    })
    expect(h.Origin).toBe('https://ssr-config-origin.example')
  })

  it('should not set Origin in browser even when addSsrOrigin', () => {
    assignGlobalWindowForTest({})
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
      addSsrOrigin: true,
    })
    expect(h.Origin).toBeUndefined()
  })
})

describe('buildGraphqlWsConnectionParams', () => {
  afterEach(() => {
    setMockedUniswapApiKey('test-uniswap-api-key')
  })

  it('should mirror HTTP identity headers without Content-Type', () => {
    const p = buildGraphqlWsConnectionParams('wss://interface.gateway.uniswap.org/v1/graphql')
    expect(p['x-request-source']).toBe('uniswap-test')
    expect(p['x-app-version']).toBe('9.9.9-test')
    expect(p['X-API-KEY']).toBe('test-uniswap-api-key')
    expect(p['Content-Type']).toBeUndefined()
    expect(p.Origin).toBeUndefined()
  })

  it('should omit X-API-KEY for local WebSocket URLs like HTTP', () => {
    const p = buildGraphqlWsConnectionParams('ws://localhost:3000/v1/graphql')
    expect(p['X-API-KEY']).toBeUndefined()
    expect(p['x-request-source']).toBe('uniswap-test')
  })

  it('should omit X-API-KEY when HttpLink URI is relative (same as HTTP), regardless of resolved WS host', () => {
    setMockedUniswapApiKey('test-uniswap-api-key')
    const p = buildGraphqlWsConnectionParams('/v1/graphql')
    expect(p['X-API-KEY']).toBeUndefined()
    expect(p['x-request-source']).toBe('uniswap-test')
  })

  it('should omit X-API-KEY for remote WS when config key is demo-key', () => {
    setMockedUniswapApiKey(UNISWAP_GRAPHQL_DEMO_API_KEY)
    const p = buildGraphqlWsConnectionParams('wss://interface.gateway.uniswap.org/v1/graphql')
    expect(p['X-API-KEY']).toBeUndefined()
  })
})
