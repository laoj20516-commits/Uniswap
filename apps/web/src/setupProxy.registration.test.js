/* eslint-env node */
const path = require('path')

const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS = require(path.join(
  __dirname,
  '../../../packages/utilities/src/time/connect-rpc-long-timeout-ms.json',
)).milliseconds

describe('setupProxy registration', () => {
  const ENV_KEYS = ['REACT_APP_BACKEND_BASE_URL', 'BACKEND_BASE_URL', 'SETUP_PROXY_SKIP_SSR_META']
  /** @type {Record<string, string | undefined>} */
  let envSnapshot = {}

  function loadSetupProxyWithMockProxy() {
    const proxies = []
    jest.doMock('http-proxy-middleware', () => ({
      createProxyMiddleware: jest.fn((opts) => {
        proxies.push(opts)
        return function noopProxy(_req, _res, next) {
          if (typeof next === 'function') next()
        }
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
      (o) => typeof o.pathRewrite === 'function' && o.pathRewrite('/suffix') === '/v2/suffix',
    )
    expect(v2).toBeDefined()
    expect(v2.target).toBe('http://127.0.0.1:4000')
    expect(v2.timeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)
    expect(v2.proxyTimeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)

    const api = proxies.find(
      (o) => typeof o.pathRewrite === 'function' && o.pathRewrite('/rpc') === '/api/rpc',
    )
    expect(api).toBeDefined()
    expect(api.target).toBe('http://127.0.0.1:4000')
    expect(api.timeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)
  })

  it('should use REACT_APP_BACKEND_BASE_URL when it is an absolute URL', () => {
    process.env.REACT_APP_BACKEND_BASE_URL = 'https://my-backend.test/'
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    expect(proxies.every((o) => o.target === 'https://my-backend.test')).toBe(true)
  })

  it('should rewrite GraphQL path to /v1/graphql', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const gql = proxies.find(
      (o) => typeof o.pathRewrite === 'function' && o.pathRewrite('/anything') === '/v1/graphql',
    )
    expect(gql).toBeDefined()
  })

  it('should rewrite statsig and trading paths as in dev server', () => {
    const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
    setupProxy({ use: jest.fn() })

    const statsig = proxies.find(
      (o) => typeof o.pathRewrite === 'function' && o.pathRewrite('/x') === '/v1/statsig-proxy/x',
    )
    expect(statsig).toBeDefined()

    const trading = proxies.find(
      (o) => typeof o.pathRewrite === 'function' && o.pathRewrite('/v1/quote') === '/api/trading/v1/quote',
    )
    expect(trading).toBeDefined()
  })

  it('should register fewer routes when SETUP_PROXY_SKIP_SSR_META is set', () => {
    process.env.SETUP_PROXY_SKIP_SSR_META = '1'
    const { setupProxy } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    /** Full setup registers 10 `app.use` proxies; skip removes explore×2, /tokens, /positions (4). */
    expect(app.use.mock.calls.length).toBe(6)
  })
})
