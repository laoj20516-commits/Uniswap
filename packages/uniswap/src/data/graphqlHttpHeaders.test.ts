/**
 * `jest-setup-after-env` loads `test/mocks/gql/provider` → `data/links` → this module before
 * per-file `jest.mock` runs. Reload SUT with `jest.isolateModules` + `jest.doMock` so headers bind
 * to deterministic test doubles (same constraint as production: real module path, mocked deps).
 */
import { UNISWAP_GRAPHQL_DEMO_API_KEY } from 'uniswap/src/data/graphqlHttpHeaders'
import {
  assignGlobalWindowForTest,
  clearGlobalWindowForTest,
  restoreGlobalWindowAfterTest,
} from 'uniswap/src/test/assignGlobalWindowForTest'

const mockConfigState = {
  uniswapApiKey: 'test-uniswap-api-key',
  requestOriginOverride: 'https://ssr-config-origin.example',
}

const mockUniswapUrls = {
  requestOriginUrl: 'https://fallback-origin.example',
}

const mockConstants = {
  REQUEST_SOURCE: 'uniswap-test',
  getVersionHeader: (): string => '9.9.9-test',
}

type GraphqlHttpHeadersModule = typeof import('uniswap/src/data/graphqlHttpHeaders')

function loadGraphqlHttpHeadersModule(): GraphqlHttpHeadersModule {
  let mod: GraphqlHttpHeadersModule
  jest.isolateModules(() => {
    jest.doMock('uniswap/src/config', () => ({ config: mockConfigState }))
    jest.doMock('uniswap/src/constants/urls', () => ({ uniswapUrls: mockUniswapUrls }))
    jest.doMock('uniswap/src/data/constants', () => mockConstants)
    mod = require('uniswap/src/data/graphqlHttpHeaders') as GraphqlHttpHeadersModule
  })
  return mod!
}

function setMockedUniswapApiKey(key: string): void {
  mockConfigState.uniswapApiKey = key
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
    const { normalizeUniswapGraphqlApiKeyForGateway } = loadGraphqlHttpHeadersModule()
    expect(normalizeUniswapGraphqlApiKeyForGateway(input)).toBe(expected)
  })
})

describe('isEligibleUniswapGraphqlApiKeyForGateway', () => {
  it('should return false for demo-key and empty', () => {
    const { isEligibleUniswapGraphqlApiKeyForGateway } = loadGraphqlHttpHeadersModule()
    expect(isEligibleUniswapGraphqlApiKeyForGateway(undefined)).toBe(false)
    expect(isEligibleUniswapGraphqlApiKeyForGateway('')).toBe(false)
    expect(isEligibleUniswapGraphqlApiKeyForGateway(UNISWAP_GRAPHQL_DEMO_API_KEY)).toBe(false)
  })

  it('should return true for non-placeholder keys', () => {
    const { isEligibleUniswapGraphqlApiKeyForGateway } = loadGraphqlHttpHeadersModule()
    expect(isEligibleUniswapGraphqlApiKeyForGateway('real-key')).toBe(true)
  })
})

describe('isLocalOrRelativeGraphqlHttpUrl', () => {
  it('should return true for relative GraphQL paths', () => {
    const { isLocalOrRelativeGraphqlHttpUrl } = loadGraphqlHttpHeadersModule()
    expect(isLocalOrRelativeGraphqlHttpUrl('/v1/graphql')).toBe(true)
  })

  it('should return true for loopback hosts', () => {
    const { isLocalOrRelativeGraphqlHttpUrl } = loadGraphqlHttpHeadersModule()
    expect(isLocalOrRelativeGraphqlHttpUrl('http://localhost:4000/v1/graphql')).toBe(true)
    expect(isLocalOrRelativeGraphqlHttpUrl('http://127.0.0.1:4000/v1/graphql')).toBe(true)
    expect(isLocalOrRelativeGraphqlHttpUrl('http://0.0.0.0:4000/v1/graphql')).toBe(true)
  })

  it('should return false for production gateway URLs', () => {
    const { isLocalOrRelativeGraphqlHttpUrl } = loadGraphqlHttpHeadersModule()
    expect(
      isLocalOrRelativeGraphqlHttpUrl('https://interface.gateway.uniswap.org/v1/graphql'),
    ).toBe(false)
  })
})

describe('buildDefaultGraphqlHttpHeaders', () => {
  const originalWindow = globalThis.window

  beforeEach(() => {
    mockConfigState.uniswapApiKey = 'test-uniswap-api-key'
    mockConfigState.requestOriginOverride = 'https://ssr-config-origin.example'
  })

  afterEach(() => {
    restoreGlobalWindowAfterTest(originalWindow)
    setMockedUniswapApiKey('test-uniswap-api-key')
  })

  it('should omit X-API-KEY for local URLs and include identity headers', () => {
    const { buildDefaultGraphqlHttpHeaders } = loadGraphqlHttpHeadersModule()
    const h = buildDefaultGraphqlHttpHeaders({ graphqlHttpUrl: 'http://localhost:4000/v1/graphql' })
    expect(h['Content-Type']).toBe('application/json')
    expect(h['x-request-source']).toBe('uniswap-test')
    expect(h['x-app-version']).toBe('9.9.9-test')
    expect(h['X-API-KEY']).toBeUndefined()
    expect(h.Origin).toBeUndefined()
  })

  it('should include X-API-KEY for remote URLs when key is eligible', () => {
    const { buildDefaultGraphqlHttpHeaders } = loadGraphqlHttpHeadersModule()
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
    })
    expect(h['X-API-KEY']).toBe('test-uniswap-api-key')
  })

  it('should omit X-API-KEY for remote URLs when key is demo-key', () => {
    setMockedUniswapApiKey(UNISWAP_GRAPHQL_DEMO_API_KEY)
    const { buildDefaultGraphqlHttpHeaders } = loadGraphqlHttpHeadersModule()
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
    })
    expect(h['X-API-KEY']).toBeUndefined()
  })

  it('should omit X-API-KEY for remote URLs when key is blank', () => {
    setMockedUniswapApiKey('   ')
    const { buildDefaultGraphqlHttpHeaders } = loadGraphqlHttpHeadersModule()
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
    })
    expect(h['X-API-KEY']).toBeUndefined()
  })

  it('should set Origin only when addSsrOrigin and no window', () => {
    clearGlobalWindowForTest()
    const { buildDefaultGraphqlHttpHeaders } = loadGraphqlHttpHeadersModule()
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
      addSsrOrigin: true,
    })
    expect(h.Origin).toBe('https://ssr-config-origin.example')
  })

  it('should not set Origin in browser even when addSsrOrigin', () => {
    assignGlobalWindowForTest({})
    const { buildDefaultGraphqlHttpHeaders } = loadGraphqlHttpHeadersModule()
    const h = buildDefaultGraphqlHttpHeaders({
      graphqlHttpUrl: 'https://interface.gateway.uniswap.org/v1/graphql',
      addSsrOrigin: true,
    })
    expect(h.Origin).toBeUndefined()
  })
})

describe('buildGraphqlWsConnectionParams', () => {
  beforeEach(() => {
    mockConfigState.uniswapApiKey = 'test-uniswap-api-key'
  })

  afterEach(() => {
    setMockedUniswapApiKey('test-uniswap-api-key')
  })

  it('should mirror HTTP identity headers without Content-Type', () => {
    const { buildGraphqlWsConnectionParams } = loadGraphqlHttpHeadersModule()
    const p = buildGraphqlWsConnectionParams('wss://interface.gateway.uniswap.org/v1/graphql')
    expect(p['x-request-source']).toBe('uniswap-test')
    expect(p['x-app-version']).toBe('9.9.9-test')
    expect(p['X-API-KEY']).toBe('test-uniswap-api-key')
    expect(p['Content-Type']).toBeUndefined()
    expect(p.Origin).toBeUndefined()
  })

  it('should omit X-API-KEY for local WebSocket URLs like HTTP', () => {
    const { buildGraphqlWsConnectionParams } = loadGraphqlHttpHeadersModule()
    const p = buildGraphqlWsConnectionParams('ws://localhost:3000/v1/graphql')
    expect(p['X-API-KEY']).toBeUndefined()
    expect(p['x-request-source']).toBe('uniswap-test')
  })

  it('should omit X-API-KEY when HttpLink URI is relative (same as HTTP), regardless of resolved WS host', () => {
    setMockedUniswapApiKey('test-uniswap-api-key')
    const { buildGraphqlWsConnectionParams } = loadGraphqlHttpHeadersModule()
    const p = buildGraphqlWsConnectionParams('/v1/graphql')
    expect(p['X-API-KEY']).toBeUndefined()
    expect(p['x-request-source']).toBe('uniswap-test')
  })

  it('should omit X-API-KEY for remote WS when config key is demo-key', () => {
    setMockedUniswapApiKey(UNISWAP_GRAPHQL_DEMO_API_KEY)
    const { buildGraphqlWsConnectionParams } = loadGraphqlHttpHeadersModule()
    const p = buildGraphqlWsConnectionParams('wss://interface.gateway.uniswap.org/v1/graphql')
    expect(p['X-API-KEY']).toBeUndefined()
  })
})
