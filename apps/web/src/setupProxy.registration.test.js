/* eslint-env node */
const path = require('path')
const express = require('express')
const http = require('http')
const nock = require('nock')

const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS = require(path.join(
  __dirname,
  '../../../packages/utilities/src/time/connect-rpc-long-timeout-ms.json',
)).milliseconds

describe('setupProxy registration', () => {
  const ENV_KEYS = [
    'REACT_APP_BACKEND_BASE_URL',
    'BACKEND_BASE_URL',
    'SETUP_PROXY_SKIP_SSR_META',
    'REACT_APP_DEV_RPC_STUB_URL',
  ]
  /** @type {Record<string, string | undefined>} */
  let envSnapshot = {}

  function loadSetupProxyWithMockProxy() {
    /** @type {{ opts: Record<string, unknown>, upgradeMock: jest.Mock }[]} */
    const proxies = []
    jest.doMock('http-proxy-middleware', () => ({
      createProxyMiddleware: jest.fn((opts) => {
        const upgradeMock = jest.fn()
        proxies.push({ opts, upgradeMock })
        function noopProxy(_req, _res, next) {
          if (typeof next === 'function') next()
        }
        noopProxy.upgrade = upgradeMock
        return noopProxy
      }),
    }))
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const setupProxy = require('./setupProxy')
    return { setupProxy, proxies }
  }

  beforeEach(() => {
    jest.resetModules()
    jest.spyOn(console, 'log').mockImplementation(() => {})
    jest.spyOn(console, 'warn').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
    envSnapshot = {}
    for (const key of ENV_KEYS) {
      envSnapshot[key] = process.env[key]
      delete process.env[key]
    }
  })

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (envSnapshot[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = envSnapshot[key]
      }
    }
    jest.restoreAllMocks()
  })

  it('should register default proxies with 127.0.0.1 target and long timeouts on /v2 and /api', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    expect(app.use).toHaveBeenCalled()
    const v2 = proxies.find(
      (p) =>
        typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/suffix') === '/v2/suffix',
    )
    expect(v2).toBeDefined()
    expect(v2.opts.target).toBe('http://127.0.0.1:4000')
    expect(v2.opts.timeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)
    expect(v2.opts.proxyTimeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)

    const api = proxies.find(
      (p) => typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/rpc') === '/api/rpc',
    )
    expect(api).toBeDefined()
    expect(api.opts.target).toBe('http://127.0.0.1:4000')
    expect(api.opts.timeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)
  })

  it('should register /api/rpc to REACT_APP_DEV_RPC_STUB_URL when set (before generic /api)', () => {
    process.env.REACT_APP_DEV_RPC_STUB_URL = 'http://127.0.0.1:4001'
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const rpcStub = proxies.find(
      (p) =>
        typeof p.opts.pathRewrite === 'function' &&
        p.opts.pathRewrite('') === '/api/rpc' &&
        p.opts.pathRewrite('/extra') === '/api/rpc/extra',
    )
    expect(rpcStub).toBeDefined()
    expect(rpcStub.opts.target).toBe('http://127.0.0.1:4001')
    expect(rpcStub.opts.timeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)

    const api = proxies.find(
      (p) => typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/rpc') === '/api/rpc',
    )
    expect(api).toBeDefined()
    expect(api.opts.target).toBe('http://127.0.0.1:4000')
  })

  it('should use REACT_APP_BACKEND_BASE_URL when it is an absolute URL', () => {
    process.env.REACT_APP_BACKEND_BASE_URL = 'https://my-backend.test/'
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    expect(
      proxies
        .filter((p) => p.opts.target !== 'https://raw.githubusercontent.com')
        .filter((p) => p.opts.target !== 'https://relay.walletconnect.org')
        .filter((p) => p.opts.target !== 'wss://relay.walletconnect.org')
        .every((p) => p.opts.target === 'https://my-backend.test'),
    ).toBe(true)
  })

  it('should rewrite GraphQL path to /v1/graphql', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const gql = proxies.find(
      (p) =>
        typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/anything') === '/v1/graphql',
    )
    expect(gql).toBeDefined()
  })

  it('should rewrite /web paths to backend /web static', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const web = proxies.find(
      (p) => typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/a/b.png') === '/web/a/b.png',
    )
    expect(web).toBeDefined()
    expect(web.opts.target).toBe('http://127.0.0.1:4000')
  })

  it('should register /web/raw.githubusercontent.com to GitHub raw', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const raw = proxies.find(
      (p) =>
        p.opts.target === 'https://raw.githubusercontent.com' &&
        typeof p.opts.pathRewrite === 'function' &&
        p.opts.pathRewrite('/web/raw.githubusercontent.com/Uniswap/assets/master/web/token-logos/x.png') ===
          '/Uniswap/assets/master/web/token-logos/x.png',
    )
    expect(raw).toBeDefined()
  })

  it('should rewrite statsig and trading paths as in dev server', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const statsig = proxies.find(
      (p) =>
        typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/x') === '/v1/statsig-proxy/x',
    )
    expect(statsig).toBeDefined()

    const trading = proxies.find(
      (p) =>
        typeof p.opts.pathRewrite === 'function' &&
        p.opts.pathRewrite('/v1/quote') === '/api/trading/v1/quote',
    )
    expect(trading).toBeDefined()
  })

  it('should register readonly wc relay telemetry endpoint for local inspection', () => {
    const { setupProxy } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    const telemetryRoute = app.use.mock.calls.find(
      (call) => call[0] === '/__dev/wc-relay-telemetry' && typeof call[1] === 'function',
    )
    expect(telemetryRoute).toBeDefined()
  })

  it('should register readonly web vitals endpoint for local inspection', () => {
    const { setupProxy } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    const webVitalsRoute = app.use.mock.calls.find(
      (call) => call[0] === '/__dev/web-vitals' && typeof call[1] === 'function',
    )
    expect(webVitalsRoute).toBeDefined()
  })

  it('should aggregate web vitals samples by metric on GET', async () => {
    nock.enableNetConnect('127.0.0.1')
    /** @type {import('http').Server | null} */
    let server = null
    try {
      const { setupProxy } = loadSetupProxyWithMockProxy()
      const app = { use: jest.fn() }
      setupProxy(app)

      const jsonMw = app.use.mock.calls.find((call) => call[0] === '/__dev' && typeof call[1] === 'function')?.[1]
      const webVitalsHandler = app.use.mock.calls.find(
        (call) => call[0] === '/__dev/web-vitals' && typeof call[1] === 'function',
      )?.[1]
      expect(typeof jsonMw).toBe('function')
      expect(typeof webVitalsHandler).toBe('function')

      const mini = express()
      mini.use('/__dev', jsonMw)
      mini.use('/__dev/web-vitals', webVitalsHandler)
      server = http.createServer(mini)
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : NaN
      expect(Number.isFinite(port)).toBe(true)

      const request = (method, body) =>
        new Promise((resolve, reject) => {
          const opts = {
            hostname: '127.0.0.1',
            port,
            path: '/__dev/web-vitals',
            method,
            headers: method === 'POST' ? { 'content-type': 'application/json' } : {},
          }
          const req = http.request(opts, (res) => {
            const chunks = []
            res.on('data', (c) => chunks.push(c))
            res.on('end', () => {
              const raw = Buffer.concat(chunks).toString('utf8')
              if (res.statusCode !== 200 && res.statusCode !== 204) {
                reject(new Error(`unexpected status ${res.statusCode}: ${raw}`))
                return
              }
              if (res.statusCode === 204 || raw.trim() === '') {
                resolve(null)
                return
              }
              try {
                resolve(JSON.parse(raw))
              } catch (e) {
                reject(e)
              }
            })
          })
          req.on('error', reject)
          if (method === 'POST') {
            req.write(JSON.stringify(body))
          }
          req.end()
        })

      await request('POST', { metric: 'largest_contentful_paint_ms', delta: 100 })
      await request('POST', { metric: 'largest_contentful_paint_ms', delta: 200 })
      await request('POST', { metric: 'largest_contentful_paint_ms', delta: 300 })
      await request('POST', { metric: 'largest_contentful_paint_ms', delta: 400 })
      await request('POST', { metric: 'largest_contentful_paint_ms', delta: 500 })
      await request('POST', { metric: 'first_input_delay_ms', delta: 100 })
      await request('POST', { metric: 'first_input_delay_ms', delta: 200 })
      await request('POST', { metric: 'first_input_delay_ms', delta: 300 })
      await request('POST', { metric: 'first_input_delay_ms', delta: 400 })
      await request('POST', { metric: 'ignored_row', foo: 'bar' })

      const payload = await request('GET')

      expect(payload).toBeTruthy()
      expect(payload.count).toBe(10)
      expect(payload.summary.byMetric['largest_contentful_paint_ms']).toEqual({
        count: 5,
        p50: 300,
        p75: 400,
        max: 500,
      })
      // strict nearest-rank for even-sized sample: ceil(0.75 * 4) = 3 => 300 (not interpolated 325)
      expect(payload.summary.byMetric.first_input_delay_ms).toEqual({
        count: 4,
        p50: 200,
        p75: 300,
        max: 400,
      })
      expect(payload.summary.byMetric.ignored_row).toBeUndefined()
    } finally {
      if (server) {
        await new Promise((resolve) => server.close(resolve))
      }
      nock.cleanAll()
      nock.disableNetConnect()
    }
  })

  it('should register fewer routes when SETUP_PROXY_SKIP_SSR_META is set', () => {
    process.env.SETUP_PROXY_SKIP_SSR_META = '1'
    const { setupProxy } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    /** 未设 REACT_APP_DEV_RPC_STUB_URL 时共 14 条 `app.use`（含 /__dev JSON、/web、/web/raw.githubusercontent.com、/wc-relay、/__dev/wc-relay-telemetry、/__dev/web-vitals）；SETUP_PROXY_SKIP_SSR_META 跳过 /explore/pools、/explore/tokens（2 条）→ 12。 */
    expect(app.use.mock.calls.length).toBe(12)
  })

  it('should leave graphqlWsUpgrade null until setupProxy(app) runs', () => {
    const { setupProxy } = loadSetupProxyWithMockProxy()
    expect(setupProxy.graphqlWsUpgrade).toBeNull()
  })

  it('should set graphqlWsUpgrade to the GraphQL proxy upgrade and forward (req, socket, head)', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const gql = proxies.find(
      (p) =>
        typeof p.opts.pathRewrite === 'function' && p.opts.pathRewrite('/anything') === '/v1/graphql',
    )
    expect(gql).toBeDefined()
    expect(gql.opts.ws).toBe(true)
    expect(typeof setupProxy.graphqlWsUpgrade).toBe('function')
    expect(setupProxy.graphqlWsUpgrade).toBe(gql.upgradeMock)

    const req = { url: '/v1/graphql' }
    const socket = {}
    const head = Buffer.alloc(0)
    setupProxy.graphqlWsUpgrade(req, socket, head)
    expect(gql.upgradeMock).toHaveBeenCalledTimes(1)
    expect(gql.upgradeMock).toHaveBeenCalledWith(req, socket, head)
  })

})
