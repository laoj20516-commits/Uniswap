import {
  isGraphqlWebSocketUpgrade,
  isWebSocketUpgradeRequest,
  proxyRequestToBackend,
  resolveBackendOrigin,
  resolveGraphqlMountPath,
  shouldProxyPathnameToBackend,
} from './proxyToBackend'

describe('shouldProxyPathnameToBackend', () => {
  it('should proxy /api permit2 and /v1 graphql', () => {
    expect(shouldProxyPathnameToBackend('/api/permit2/health')).toBe(true)
    expect(shouldProxyPathnameToBackend('/v1/graphql')).toBe(true)
    expect(shouldProxyPathnameToBackend('/v2/data.v1.DataApiService/GetStats')).toBe(true)
    expect(shouldProxyPathnameToBackend('/web/tokenlist.json')).toBe(true)
  })

  it('should not proxy dedicated function routes', () => {
    expect(shouldProxyPathnameToBackend('/api/image/tokens/ethereum/0x0')).toBe(false)
    expect(shouldProxyPathnameToBackend('/api/config/diagnostics')).toBe(false)
  })

  it('should not proxy SPA paths', () => {
    expect(shouldProxyPathnameToBackend('/')).toBe(false)
    expect(shouldProxyPathnameToBackend('/swap')).toBe(false)
  })
})

describe('resolveBackendOrigin', () => {
  it('should prefer BACKEND_ORIGIN binding', () => {
    expect(
      resolveBackendOrigin({
        REACT_APP_BACKEND_BASE_URL: 'http://localhost:4000',
        BACKEND_ORIGIN: 'http://127.0.0.1:5000',
      }),
    ).toBe('http://127.0.0.1:5000')
  })

  it('should trim trailing slashes', () => {
    expect(resolveBackendOrigin({ BACKEND_ORIGIN: 'http://127.0.0.1:4000/' })).toBe('http://127.0.0.1:4000')
  })
})

describe('GraphQL WebSocket upgrade detection', () => {
  it('should detect upgrade on the configured graphql mount path', () => {
    const request = new Request('http://localhost:3000/v1/graphql', {
      headers: { Upgrade: 'websocket', Connection: 'Upgrade' },
    })
    expect(isWebSocketUpgradeRequest(request)).toBe(true)
    expect(isGraphqlWebSocketUpgrade(request, {})).toBe(true)
    expect(isGraphqlWebSocketUpgrade(request, { BACKEND_GRAPHQL_PATH: '/custom/graphql' })).toBe(
      false,
    )
  })

  it('should ignore non-graphql websocket upgrades', () => {
    const request = new Request('http://localhost:3000/wc-relay', {
      headers: { Upgrade: 'websocket' },
    })
    expect(isGraphqlWebSocketUpgrade(request, {})).toBe(false)
  })

  it('should resolve graphql mount path from env', () => {
    expect(resolveGraphqlMountPath({ BACKEND_GRAPHQL_PATH: '/custom/graphql' })).toBe(
      '/custom/graphql',
    )
  })
})

describe('proxyRequestToBackend', () => {
  const originalFetch = global.fetch

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('should forward method, path, and query to the backend origin', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response('ok', { status: 200 }))

    await proxyRequestToBackend(
      new Request('http://localhost:3000/api/permit2/health?x=1', { method: 'GET' }),
      { BACKEND_ORIGIN: 'http://127.0.0.1:4000' },
    )

    expect(global.fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:4000/api/permit2/health?x=1',
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('should inject x-request-id when Playwright E2E is enabled', async () => {
    const prev = process.env.PLAYWRIGHT_E2E
    process.env.PLAYWRIGHT_E2E = '1'
    global.fetch = jest.fn().mockResolvedValue(new Response('ok', { status: 200 }))

    try {
      const response = await proxyRequestToBackend(
        new Request('http://localhost:3000/v1/graphql', { method: 'GET' }),
        { BACKEND_ORIGIN: 'http://127.0.0.1:4000' },
      )
      const [, init] = jest.mocked(global.fetch).mock.calls[0] ?? []
      const headers = init?.headers as Headers | undefined
      expect(headers?.get('x-request-id')).toBeTruthy()
      expect(response.headers.get('x-request-id')).toBeTruthy()
      expect(response.headers.get('x-e2e-proxy-route')).toBe('/v1/graphql')
    } finally {
      if (prev === undefined) {
        delete process.env.PLAYWRIGHT_E2E
      } else {
        process.env.PLAYWRIGHT_E2E = prev
      }
    }
  })

  it('should forward POST bodies to the backend', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response('ok', { status: 200 }))
    const payload = JSON.stringify({ query: '{ __typename }' })

    await proxyRequestToBackend(
      new Request('http://localhost:3000/v1/graphql', {
        method: 'POST',
        body: payload,
        headers: { 'Content-Type': 'application/json' },
      }),
      { BACKEND_ORIGIN: 'http://127.0.0.1:4000' },
    )

    const [, init] = jest.mocked(global.fetch).mock.calls[0] ?? []
    expect(init).toMatchObject({ method: 'POST' })
    expect(init?.body).toBeDefined()
  })
})
