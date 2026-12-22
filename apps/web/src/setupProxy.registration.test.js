/* eslint-env node */
const fs = require('fs')
const path = require('path')
const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS = require(path.join(
  __dirname,
  '../../../packages/utilities/src/time/connect-rpc-long-timeout-ms.json',
)).milliseconds
const { GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS } = require('./setupProxy.utils')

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
    expect(gql.opts.timeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)
    expect(gql.opts.proxyTimeout).toBe(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS)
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

  describe('/web static proxy bypass callback', () => {
    const { resolveAppsWebPublicWebDir } = require('./setupProxy.utils')

    function findWebStaticBypassProxy(proxies) {
      return proxies.find(
        (p) =>
          p.opts &&
          typeof p.opts.bypass === 'function' &&
          typeof p.opts.pathRewrite === 'function' &&
          p.opts.pathRewrite('/chain_logo_uris.json') === '/web/chain_logo_uris.json',
      )
    }

    it('should return pathname for WDS when mirror file exists and isFile is true', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      expect(web).toBeDefined()
      /** @type {(req: { url?: string }) => string | false} */
      const bypass = web.opts.bypass
      const root = resolveAppsWebPublicWebDir()
      const expectedAbs = path.join(root, 'chain_logo_uris.json')

      jest.spyOn(fs, 'existsSync').mockImplementation((abs) => abs === expectedAbs)
      jest.spyOn(fs, 'statSync').mockImplementation((abs) => {
        if (abs === expectedAbs) {
          return { isFile: () => true }
        }
        return { isFile: () => false }
      })

      expect(bypass({ url: '/web/chain_logo_uris.json' })).toBe('/web/chain_logo_uris.json')
      expect(bypass({ url: '/web/chain_logo_uris.json?cacheBust=1' })).toBe('/web/chain_logo_uris.json')
    })

    it('should return false when file is missing', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass

      jest.spyOn(fs, 'existsSync').mockReturnValue(false)

      expect(bypass({ url: '/web/token-logos/does-not-exist-xyz.bin' })).toBe(false)
    })

    it('should bypass with mount-stripped req.url when mirror file exists', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass
      const root = resolveAppsWebPublicWebDir()
      const rel = 'token-icons.s3.amazonaws.com/eth.png'
      const expectedAbs = path.join(root, rel)

      jest.spyOn(fs, 'existsSync').mockImplementation((abs) => abs === expectedAbs)
      jest.spyOn(fs, 'statSync').mockImplementation((abs) => {
        if (abs === expectedAbs) {
          return { isFile: () => true }
        }
        return { isFile: () => false }
      })

      expect(bypass({ url: `/${rel}` })).toBe(`/web/${rel}`)
    })

    it('should return false when path exists but is not a file', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass
      const root = resolveAppsWebPublicWebDir()
      const dirAbs = path.join(root, 'token-logos')

      jest.spyOn(fs, 'existsSync').mockImplementation((abs) => abs === dirAbs)
      jest.spyOn(fs, 'statSync').mockImplementation((abs) => {
        if (abs === dirAbs) {
          return { isFile: () => false }
        }
        return { isFile: () => false }
      })

      expect(bypass({ url: '/web/token-logos' })).toBe(false)
    })

    it('should return false for path traversal in rel segment', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass

      jest.spyOn(fs, 'existsSync').mockReturnValue(true)

      expect(bypass({ url: '/web/foo/../bar/secret' })).toBe(false)
      expect(fs.existsSync).not.toHaveBeenCalled()
    })

    it('should return false when rel is empty', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass

      jest.spyOn(fs, 'existsSync').mockReturnValue(true)

      expect(bypass({ url: '/web/' })).toBe(false)
      expect(bypass({ url: '/web' })).toBe(false)
      expect(fs.existsSync).not.toHaveBeenCalled()
    })

    it('should return false when url does not start with /web/', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass

      jest.spyOn(fs, 'existsSync').mockReturnValue(true)

      expect(bypass({ url: '/other/static.png' })).toBe(false)
      expect(fs.existsSync).not.toHaveBeenCalled()
    })

    it('should return false when statSync throws after existsSync is true', () => {
      const { setupProxy, proxies } = loadSetupProxyWithMockProxy()
      setupProxy({ use: jest.fn() })
      const web = findWebStaticBypassProxy(proxies)
      const bypass = web.opts.bypass

      jest.spyOn(fs, 'existsSync').mockReturnValue(true)
      jest.spyOn(fs, 'statSync').mockImplementation(() => {
        throw new Error('stat failed')
      })

      expect(bypass({ url: '/web/any.png' })).toBe(false)
    })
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
    expect(raw.opts.timeout).toBe(GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS)
    expect(raw.opts.proxyTimeout).toBe(GITHUB_RAW_ASSET_PROXY_TIMEOUT_MS)
    expect(typeof raw.opts.onError).toBe('function')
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

  it('should register Playwright e2e-ready probe before SPA fallback', () => {
    const { setupProxy } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    const e2eReadyRoute = app.use.mock.calls.find(
      (call) => call[0] === '/__dev/e2e-ready' && typeof call[1] === 'function',
    )
    expect(e2eReadyRoute).toBeDefined()
  })

  // Real TCP to 127.0.0.1 + aggregation assertions: `setupProxy.webVitals.smoke.test.js` (node-http-smoke Jest project).

  it('should register fewer routes when SETUP_PROXY_SKIP_SSR_META is set', () => {
    process.env.SETUP_PROXY_SKIP_SSR_META = '1'
    const { setupProxy } = loadSetupProxyWithMockProxy()
    const app = { use: jest.fn() }
    setupProxy(app)

    /** 未设 REACT_APP_DEV_RPC_STUB_URL 时共 19 条 `app.use`（含 /__dev JSON、/%PUBLIC_URL% rewrite、/__dev/e2e-ready、…）；SETUP_PROXY_SKIP_SSR_META 跳过 2 条 explore SSR → 17。 */
    expect(app.use.mock.calls.length).toBe(17)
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
