/* eslint-env node */
const fs = require('fs')
const os = require('os')
const path = require('path')
const {
  resolveAppsWebPublicWebDir,
  resolveConnectRpcV2Target,
  resolveDevBrowserOrigin,
  resolveForwardedBrowserOrigin,
  shouldSkipSsrMeta,
  shouldProxyExploreSsrMetaSuffixPathname,
  normalizeGraphqlHttpMountPath,
  resolveDevGraphqlHttpMountPath,
  sanitizeWcRelayProxyRequestUrl,
  reduceWcRelayProxyWsErrorLog,
  resolveWcRelayProxyWsErrorLogOptionsFromEnv,
  resolveGithubRawProxyLocalBypassPathname,
  resolveWebStaticProxyLocalBypassPathname,
  normalizeGithubRawRequestPathname,
  normalizeWebStaticRequestPathname,
  shouldFetchGithubRawUpstreamInDev,
  resolveDevProxyRequestBodyLogFields,
  resolveDevProxyGraphqlOperationLogFields,
  resolveDevProxyLogModeFromEnv,
  resolveDevProxyConnectRpcRpcLabel,
  formatDevProxyHttpRequestLogLine,
  buildDevProxyStartupLogLines,
  createDevE2eReadyHandler,
  createDevE2eTraceIngestHandler,
  buildE2eTraceIngestSummary,
  isPlaywrightE2eEnv,
  DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS,
  resolveUnprocessedPublicUrlAssetPath,
  isNodeDevelopmentEnv,
  isNodeProductionEnv,
} = require('./setupProxy.utils')

const {
  buildE2eTraceSlackMeta,
  findE2eTraceSnapshotForFailure,
  formatE2eTraceSummaryForSlack,
  loadE2eTraceSnapshotsFromRunDir,
} = require('./playwright/utils/e2eTraceRunDiaryContext')

describe('setupProxy.utils', () => {
  describe('isNodeDevelopmentEnv', () => {
    const originalNodeEnv = process.env.NODE_ENV

    afterEach(() => {
      process.env.NODE_ENV = originalNodeEnv
    })

    it('should return true only when NODE_ENV is development', () => {
      process.env.NODE_ENV = 'development'
      expect(isNodeDevelopmentEnv()).toBe(true)
      expect(isNodeProductionEnv()).toBe(false)
      process.env.NODE_ENV = 'production'
      expect(isNodeDevelopmentEnv()).toBe(false)
      expect(isNodeProductionEnv()).toBe(true)
      process.env.NODE_ENV = 'test'
      expect(isNodeDevelopmentEnv()).toBe(false)
      expect(isNodeProductionEnv()).toBe(false)
    })
  })

  describe('resolveAppsWebPublicWebDir', () => {
    it('should resolve to apps/web/public/web with known static mirror files', () => {
      const dir = resolveAppsWebPublicWebDir()
      expect(fs.existsSync(dir)).toBe(true)
      expect(fs.statSync(dir).isDirectory()).toBe(true)
      expect(fs.existsSync(path.join(dir, 'chain_logo_uris.json'))).toBe(true)
      expect(fs.statSync(path.join(dir, 'token-logos')).isDirectory()).toBe(true)
    })

    it('should not use apps/web/src/public/web (wrong nested path under src)', () => {
      const wrong = path.join(__dirname, 'public', 'web')
      expect(resolveAppsWebPublicWebDir()).not.toBe(path.normalize(wrong))
      expect(fs.existsSync(wrong)).toBe(false)
    })
  })

  describe('shouldProxyExploreSsrMetaSuffixPathname', () => {
    it('should return false when only chain slug is present (SPA list under mount)', () => {
      expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum')).toBe(false)
      expect(shouldProxyExploreSsrMetaSuffixPathname('/arbitrum')).toBe(false)
      expect(shouldProxyExploreSsrMetaSuffixPathname('')).toBe(false)
      expect(shouldProxyExploreSsrMetaSuffixPathname('/')).toBe(false)
    })

    it('should return true when chain and address are present (SSR meta)', () => {
      expect(
        shouldProxyExploreSsrMetaSuffixPathname(
          '/ethereum/0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
        ),
      ).toBe(true)
      expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum/NATIVE')).toBe(true)
    })

    it('should strip query string before counting segments', () => {
      expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum/0xabc?x=1')).toBe(true)
      expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum?x=1')).toBe(false)
    })
  })

  describe('resolveConnectRpcV2Target', () => {
    it('should use 127.0.0.1:4000 when base is empty or missing scheme', () => {
      expect(resolveConnectRpcV2Target('')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target(undefined)).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('/api')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('localhost:4000')).toBe('http://127.0.0.1:4000')
    })

    it('should normalize localhost to 127.0.0.1 in absolute URLs', () => {
      expect(resolveConnectRpcV2Target('http://localhost:4000/')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('https://localhost:4000')).toBe('https://127.0.0.1:4000')
    })

    it('should trim trailing slash for http(s) URLs', () => {
      expect(resolveConnectRpcV2Target('http://127.0.0.1:4000/')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('https://api.example.com')).toBe('https://api.example.com')
      expect(resolveConnectRpcV2Target('https://api.example.com/')).toBe('https://api.example.com')
    })

    it('should accept uppercase scheme and normalize localhost host', () => {
      expect(resolveConnectRpcV2Target('HTTP://LOCALHOST:4000')).toBe('HTTP://127.0.0.1:4000')
    })
  })

  describe('resolveDevBrowserOrigin', () => {
    const orig = {
      REACT_APP_DOMAIN: process.env.REACT_APP_DOMAIN,
      DOMAIN: process.env.DOMAIN,
      REACT_APP_BACKEND_BASE_URL: process.env.REACT_APP_BACKEND_BASE_URL,
    }
    beforeEach(() => {
      delete process.env.REACT_APP_DOMAIN
      delete process.env.DOMAIN
      delete process.env.REACT_APP_BACKEND_BASE_URL
    })
    afterEach(() => {
      for (const k of ['REACT_APP_DOMAIN', 'DOMAIN', 'REACT_APP_BACKEND_BASE_URL']) {
        if (orig[k] === undefined) delete process.env[k]
        else process.env[k] = orig[k]
      }
    })

    it('should prefer REACT_APP_DOMAIN when set', () => {
      process.env.REACT_APP_DOMAIN = 'http://localhost:3099'
      expect(resolveDevBrowserOrigin(3000, '')).toBe('http://localhost:3099')
    })

    it('should use localhost when backend resolves to loopback and domain unset (WebAuthn rpId)', () => {
      expect(resolveDevBrowserOrigin(3000, '')).toBe('http://localhost:3000')
    })

    it('should normalize 127.0.0.1 REACT_APP_DOMAIN to localhost for a single browser origin', () => {
      process.env.REACT_APP_DOMAIN = 'http://127.0.0.1:3000'
      expect(resolveDevBrowserOrigin(3000, '')).toBe('http://localhost:3000')
    })

    it('should use localhost when backend is non-loopback and domain unset', () => {
      expect(resolveDevBrowserOrigin(3000, 'https://api.example.com')).toBe('http://localhost:3000')
    })
  })

  describe('resolveForwardedBrowserOrigin', () => {
    const fallback = 'http://localhost:3000'

    it('should forward the browser origin when page is served through Tailscale Funnel', () => {
      expect(resolveForwardedBrowserOrigin('https://syncnode.tail99c1b6.ts.net:10000', fallback)).toBe(
        'https://syncnode.tail99c1b6.ts.net:10000',
      )
    })

    it('should forward the localhost origin unchanged', () => {
      expect(resolveForwardedBrowserOrigin('http://localhost:3000', fallback)).toBe('http://localhost:3000')
    })

    it('should fall back when Origin is missing, empty, malformed, or non-web', () => {
      expect(resolveForwardedBrowserOrigin(undefined, fallback)).toBe(fallback)
      expect(resolveForwardedBrowserOrigin('', fallback)).toBe(fallback)
      expect(resolveForwardedBrowserOrigin('not a url', fallback)).toBe(fallback)
      expect(resolveForwardedBrowserOrigin('chrome-extension://abc', fallback)).toBe(fallback)
      expect(resolveForwardedBrowserOrigin(['https://a.example', 'https://b.example'], fallback)).toBe(fallback)
    })
  })

  describe('normalizeGraphqlHttpMountPath', () => {
    it('should default empty or slash-only', () => {
      expect(normalizeGraphqlHttpMountPath(undefined)).toBe('/v1/graphql')
      expect(normalizeGraphqlHttpMountPath('')).toBe('/v1/graphql')
      expect(normalizeGraphqlHttpMountPath('/')).toBe('/v1/graphql')
    })

    it('should add leading slash and trim trailing', () => {
      expect(normalizeGraphqlHttpMountPath('v1/graphql')).toBe('/v1/graphql')
      expect(normalizeGraphqlHttpMountPath('/v1/graphql/')).toBe('/v1/graphql')
    })
  })

  describe('resolveDevGraphqlHttpMountPath', () => {
    const origReact = process.env.REACT_APP_BACKEND_GRAPHQL_PATH
    const origBack = process.env.BACKEND_GRAPHQL_PATH
    afterEach(() => {
      if (origReact === undefined) delete process.env.REACT_APP_BACKEND_GRAPHQL_PATH
      else process.env.REACT_APP_BACKEND_GRAPHQL_PATH = origReact
      if (origBack === undefined) delete process.env.BACKEND_GRAPHQL_PATH
      else process.env.BACKEND_GRAPHQL_PATH = origBack
    })

    it('should prefer REACT_APP_BACKEND_GRAPHQL_PATH', () => {
      process.env.REACT_APP_BACKEND_GRAPHQL_PATH = '/a'
      process.env.BACKEND_GRAPHQL_PATH = '/b'
      expect(resolveDevGraphqlHttpMountPath()).toBe('/a')
    })
  })

  describe('shouldSkipSsrMeta', () => {
    it('should return true only for 1 and true', () => {
      expect(shouldSkipSsrMeta('1')).toBe(true)
      expect(shouldSkipSsrMeta('true')).toBe(true)
    })

    it('should return false for unset or other values', () => {
      expect(shouldSkipSsrMeta(undefined)).toBe(false)
      expect(shouldSkipSsrMeta('')).toBe(false)
      expect(shouldSkipSsrMeta('0')).toBe(false)
      expect(shouldSkipSsrMeta('yes')).toBe(false)
    })
  })

  describe('resolveWcRelayProxyWsErrorLogOptionsFromEnv', () => {
    it('should use defaults when env keys are unset', () => {
      expect(resolveWcRelayProxyWsErrorLogOptionsFromEnv({})).toEqual({
        windowMs: 10000,
        maxImmediateLogsPerWindow: 3,
      })
    })

    it('should parse valid SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS and SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL', () => {
      expect(
        resolveWcRelayProxyWsErrorLogOptionsFromEnv({
          SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS: '20000',
          SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL: '5',
        }),
      ).toEqual({ windowMs: 20000, maxImmediateLogsPerWindow: 5 })
    })

    it('should clamp window ms and max detail to supported ranges', () => {
      expect(
        resolveWcRelayProxyWsErrorLogOptionsFromEnv({
          SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS: '100',
          SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL: '999',
        }),
      ).toEqual({ windowMs: 500, maxImmediateLogsPerWindow: 50 })
    })

    it('should fall back to defaults on invalid values', () => {
      expect(
        resolveWcRelayProxyWsErrorLogOptionsFromEnv({
          SETUP_PROXY_WC_RELAY_LOG_WINDOW_MS: 'not-a-number',
          SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL: '',
        }),
      ).toEqual({ windowMs: 10000, maxImmediateLogsPerWindow: 3 })
    })

    it('should allow max detail 0 (all errors suppressed until summary)', () => {
      expect(
        resolveWcRelayProxyWsErrorLogOptionsFromEnv({
          SETUP_PROXY_WC_RELAY_LOG_MAX_DETAIL: '0',
        }),
      ).toEqual({ windowMs: 10000, maxImmediateLogsPerWindow: 0 })
    })
  })

  describe('sanitizeWcRelayProxyRequestUrl', () => {
    it('should redact query string on wc-relay style URLs', () => {
      expect(sanitizeWcRelayProxyRequestUrl('/wc-relay?auth=secret')).toBe('/wc-relay?[redacted]')
    })

    it('should return empty for non-strings', () => {
      expect(sanitizeWcRelayProxyRequestUrl(undefined)).toBe('')
      expect(sanitizeWcRelayProxyRequestUrl(/** @type {any} */ (null))).toBe('')
    })
  })

  describe('reduceWcRelayProxyWsErrorLog', () => {
    const opts = { windowMs: 10000, maxImmediateLogsPerWindow: 3 }

    it('should log the first errors in a window as detail lines', () => {
      /** @type {null | Record<string, unknown>} */
      let state = null
      const e1 = reduceWcRelayProxyWsErrorLog(state, { code: 'A', message: 'm1' }, '/wc-relay?x=1', 0, opts)
      expect(e1.consoleCalls).toHaveLength(1)
      expect(e1.consoleCalls[0].msg).toContain('/wc-relay ws proxy error')
      expect(e1.consoleCalls[0].meta).toEqual({ code: 'A', message: 'm1', url: '/wc-relay?[redacted]' })
      state = e1.nextState

      const e2 = reduceWcRelayProxyWsErrorLog(state, { code: 'B', message: 'm2' }, '/wc-relay?x=2', 1, opts)
      expect(e2.consoleCalls).toHaveLength(1)
      state = e2.nextState

      const e3 = reduceWcRelayProxyWsErrorLog(state, { code: 'C', message: 'm3' }, '/wc-relay', 2, opts)
      expect(e3.consoleCalls).toHaveLength(1)
      state = e3.nextState

      expect(state.immediateLogged).toBe(3)
      expect(state.suppressed).toBe(0)
    })

    it('should suppress further errors until the window rolls', () => {
      /** @type {null | Record<string, unknown>} */
      let state = null
      for (let i = 0; i < 3; i += 1) {
        state = reduceWcRelayProxyWsErrorLog(state, { code: 'E', message: 'e' }, '/wc-relay', i, opts).nextState
      }
      const suppressed = reduceWcRelayProxyWsErrorLog(state, { code: 'E', message: 'e' }, '/wc-relay', 100, opts)
      expect(suppressed.consoleCalls).toHaveLength(0)
      expect(suppressed.nextState.suppressed).toBe(1)
    })

    it('should emit summary and hint after window rollover when errors were suppressed', () => {
      /** @type {null | Record<string, unknown>} */
      let state = null
      for (let i = 0; i < 3; i += 1) {
        state = reduceWcRelayProxyWsErrorLog(state, { code: 'E', message: 'e' }, '/wc-relay', 0, opts).nextState
      }
      state = reduceWcRelayProxyWsErrorLog(state, { code: 'ECONNRESET', message: 'read ECONNRESET' }, '/wc-relay', 1, opts)
        .nextState
      expect(state.suppressed).toBe(1)

      const rolled = reduceWcRelayProxyWsErrorLog(
        state,
        { code: 'ECONNRESET', message: 'read ECONNRESET' },
        '/wc-relay',
        10001,
        opts,
      )
      expect(rolled.consoleCalls.length).toBeGreaterThanOrEqual(3)
      expect(rolled.consoleCalls[0].msg).toContain('throttled summary')
      expect(rolled.consoleCalls[0].meta).toMatchObject({
        suppressedInWindow: 1,
        windowMs: 10000,
      })
      expect(rolled.consoleCalls[1].msg).toContain('backoff')
      expect(rolled.consoleCalls[2].msg).toContain('/wc-relay ws proxy error')
      expect(rolled.nextState.immediateLogged).toBe(1)
      expect(rolled.nextState.windowStart).toBe(10001)
    })

    it('should not emit summary when the previous window had no suppressed errors', () => {
      /** @type {null | Record<string, unknown>} */
      let state = null
      for (let i = 0; i < 3; i += 1) {
        state = reduceWcRelayProxyWsErrorLog(state, { code: 'E', message: 'e' }, '/wc-relay', 0, opts).nextState
      }
      const rolled = reduceWcRelayProxyWsErrorLog(state, { code: 'E', message: 'e' }, '/wc-relay', 10001, opts)
      expect(rolled.consoleCalls).toHaveLength(1)
      expect(rolled.consoleCalls[0].msg).toContain('/wc-relay ws proxy error')
      expect(rolled.nextState.immediateLogged).toBe(1)
    })
  })

  describe('resolveGithubRawProxyLocalBypassPathname', () => {
    it('should return pathname when mirror file exists under public/web/raw.githubusercontent.com', () => {
      const root = resolveAppsWebPublicWebDir()
      const rel = 'Uniswap/assets/master/web/token-logos/test-bypass.png'
      const abs = path.join(root, 'raw.githubusercontent.com', rel)
      const existed = fs.existsSync(abs)
      if (!existed) {
        fs.mkdirSync(path.dirname(abs), { recursive: true })
        fs.writeFileSync(abs, 'x')
      }
      try {
        expect(
          resolveGithubRawProxyLocalBypassPathname(
            `/web/raw.githubusercontent.com/${rel}`,
            root,
          ),
        ).toBe(`/web/raw.githubusercontent.com/${rel}`)
      } finally {
        if (!existed) {
          fs.unlinkSync(abs)
        }
      }
    })

    it('should return false when mirror file is missing', () => {
      expect(
        resolveGithubRawProxyLocalBypassPathname(
          '/web/raw.githubusercontent.com/Uniswap/assets/master/does-not-exist-xyz/logo.png',
          resolveAppsWebPublicWebDir(),
        ),
      ).toBe(false)
    })

    it('should return false for path traversal', () => {
      expect(
        resolveGithubRawProxyLocalBypassPathname(
          '/web/raw.githubusercontent.com/foo/../bar/logo.png',
          resolveAppsWebPublicWebDir(),
        ),
      ).toBe(false)
    })

    it('should accept mount-stripped req.url from http-proxy-middleware', () => {
      const root = resolveAppsWebPublicWebDir()
      const rel = 'Uniswap/assets/master/web/token-logos/test-bypass-mount.png'
      const abs = path.join(root, 'raw.githubusercontent.com', rel)
      const existed = fs.existsSync(abs)
      if (!existed) {
        fs.mkdirSync(path.dirname(abs), { recursive: true })
        fs.writeFileSync(abs, 'x')
      }
      try {
        expect(
          resolveGithubRawProxyLocalBypassPathname(`/${rel}`, root),
        ).toBe(`/web/raw.githubusercontent.com/${rel}`)
      } finally {
        if (!existed) {
          fs.unlinkSync(abs)
        }
      }
    })
  })

  describe('normalizeWebStaticRequestPathname', () => {
    it('should return null for empty /web mount paths', () => {
      expect(normalizeWebStaticRequestPathname('/web')).toBeNull()
      expect(normalizeWebStaticRequestPathname('/web/')).toBeNull()
    })

    it('should reject paths outside the /web mirror namespace', () => {
      expect(normalizeWebStaticRequestPathname('/other/static.png')).toBeNull()
    })

    it('should accept mount-stripped mirror host paths', () => {
      expect(normalizeWebStaticRequestPathname('/token-icons.s3.amazonaws.com/eth.png')).toBe(
        '/web/token-icons.s3.amazonaws.com/eth.png',
      )
    })

    it('should accept mount-stripped token-logos paths', () => {
      expect(normalizeWebStaticRequestPathname('/token-logos/1_0xabc.png')).toBe(
        '/web/token-logos/1_0xabc.png',
      )
    })
  })

  describe('resolveWebStaticProxyLocalBypassPathname', () => {
    it('should return pathname when mirror file exists', () => {
      const root = resolveAppsWebPublicWebDir()
      expect(resolveWebStaticProxyLocalBypassPathname('/web/chain_logo_uris.json', root)).toBe(
        '/web/chain_logo_uris.json',
      )
    })

    it('should return false when mirror file is missing', () => {
      expect(
        resolveWebStaticProxyLocalBypassPathname('/web/token-logos/does-not-exist-xyz.bin', resolveAppsWebPublicWebDir()),
      ).toBe(false)
    })

    it('should return false for path traversal without touching disk when normalized path is invalid', () => {
      const existsSpy = jest.spyOn(fs, 'existsSync')
      expect(resolveWebStaticProxyLocalBypassPathname('/web/foo/../bar/secret', resolveAppsWebPublicWebDir())).toBe(
        false,
      )
      expect(existsSpy).not.toHaveBeenCalled()
      existsSpy.mockRestore()
    })

    it('should accept mount-stripped req.url from http-proxy-middleware', () => {
      const root = resolveAppsWebPublicWebDir()
      const rel = 'token-icons.s3.amazonaws.com/eth.png'
      expect(fs.existsSync(path.join(root, rel))).toBe(true)
      expect(resolveWebStaticProxyLocalBypassPathname(`/${rel}`, root)).toBe(`/web/${rel}`)
    })
  })

  describe('normalizeGithubRawRequestPathname', () => {
    it('should normalize mount-stripped Uniswap asset paths', () => {
      expect(
        normalizeGithubRawRequestPathname(
          '/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
        ),
      ).toBe(
        '/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
      )
    })
  })

  describe('shouldFetchGithubRawUpstreamInDev', () => {
    it('should default to false unless REACT_APP_FETCH_GITHUB_RAW=1', () => {
      expect(shouldFetchGithubRawUpstreamInDev({})).toBe(false)
      expect(shouldFetchGithubRawUpstreamInDev({ REACT_APP_FETCH_GITHUB_RAW: '1' })).toBe(true)
    })
  })

  describe('resolveDevProxyRequestBodyLogFields', () => {
    it('should infer request body from content-length (streamed proxy, not req.body)', () => {
      expect(
        resolveDevProxyRequestBodyLogFields({
          method: 'POST',
          headers: { 'content-type': 'application/json', 'content-length': '1173' },
        }),
      ).toEqual({
        bodyForwarding: 'stream',
        requestBodyBytes: 1173,
        hasRequestBody: true,
      })
    })

    it('should return hasRequestBody false for GET without body headers', () => {
      expect(
        resolveDevProxyRequestBodyLogFields({
          method: 'GET',
          headers: {},
        }),
      ).toEqual({
        bodyForwarding: 'stream',
        requestBodyBytes: null,
        hasRequestBody: false,
      })
    })

    it('should treat chunked POST as hasRequestBody true when content-length is absent', () => {
      expect(
        resolveDevProxyRequestBodyLogFields({
          method: 'POST',
          headers: { 'transfer-encoding': 'chunked' },
        }),
      ).toEqual({
        bodyForwarding: 'stream',
        requestBodyBytes: null,
        hasRequestBody: true,
      })
    })
  })

  describe('resolveDevProxyGraphqlOperationLogFields', () => {
    it('should surface Datadog GraphQL operation headers when present', () => {
      expect(
        resolveDevProxyGraphqlOperationLogFields({
          headers: {
            '_dd-custom-header-graph-ql-operation-name': 'PortfolioBalances',
            '_dd-custom-header-graph-ql-operation-type': 'query',
          },
        }),
      ).toEqual({
        graphqlOperation: 'PortfolioBalances',
        graphqlOperationType: 'query',
      })
    })

    it('should return empty object when headers are missing', () => {
      expect(resolveDevProxyGraphqlOperationLogFields({ headers: {} })).toEqual({})
    })
  })

  describe('resolveDevProxyLogModeFromEnv', () => {
    it('should default to compact in Playwright E2E and verbose otherwise', () => {
      expect(resolveDevProxyLogModeFromEnv({ PLAYWRIGHT_E2E: '1' })).toBe('compact')
      expect(resolveDevProxyLogModeFromEnv({ REACT_APP_PLAYWRIGHT_E2E: '1' })).toBe('compact')
      expect(resolveDevProxyLogModeFromEnv({})).toBe('verbose')
    })

    it('should honor SETUP_PROXY_LOG overrides', () => {
      expect(resolveDevProxyLogModeFromEnv({ SETUP_PROXY_LOG: 'off' })).toBe('off')
      expect(resolveDevProxyLogModeFromEnv({ SETUP_PROXY_LOG: 'verbose' })).toBe('verbose')
      expect(resolveDevProxyLogModeFromEnv({ SETUP_PROXY_LOG: 'compact', PLAYWRIGHT_E2E: '1' })).toBe('compact')
    })
  })

  describe('isPlaywrightE2eEnv', () => {
    it('should detect Playwright E2E env flags', () => {
      expect(isPlaywrightE2eEnv({ PLAYWRIGHT_E2E: '1' })).toBe(true)
      expect(isPlaywrightE2eEnv({ REACT_APP_PLAYWRIGHT_E2E: '1' })).toBe(true)
      expect(isPlaywrightE2eEnv({})).toBe(false)
    })
  })

  describe('DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS', () => {
    it('should stay at 3s so Playwright probe attempt budgets can size against 3× chain', () => {
      expect(DEV_E2E_READY_UPSTREAM_FETCH_TIMEOUT_MS).toBe(3000)
    })
  })

  describe('resolveUnprocessedPublicUrlAssetPath', () => {
    it('should rewrite deep routes with literal %PUBLIC_URL% to public asset paths', () => {
      expect(
        resolveUnprocessedPublicUrlAssetPath(
          '/explore/tokens/ethereum/%PUBLIC_URL%/legacy-path-redirect.js',
        ),
      ).toBe('/legacy-path-redirect.js')
      expect(
        resolveUnprocessedPublicUrlAssetPath('/explore/tokens/ethereum/%PUBLIC_URL%/fonts/Basel.woff2'),
      ).toBe('/fonts/Basel.woff2')
    })

    it('should rewrite browser-encoded %25PUBLIC_URL%25 deep routes', () => {
      expect(
        resolveUnprocessedPublicUrlAssetPath(
          '/explore/tokens/ethereum/%25PUBLIC_URL%25/legacy-path-redirect.js',
        ),
      ).toBe('/legacy-path-redirect.js')
    })

    it('should return null when marker is absent', () => {
      expect(resolveUnprocessedPublicUrlAssetPath('/swap')).toBeNull()
    })
  })

  describe('createDevE2eReadyHandler', () => {
    const backendOrigin = 'http://127.0.0.1:4000'
    const devBrowserOrigin = 'http://localhost:3000'
    const readyInput = { backendOrigin, devBrowserOrigin }
    const processedWebpackShellHtml =
      '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/static/js/bundle.js"></script></body></html>'

    it('should return 503 when not in Playwright E2E env', async () => {
      const prev = process.env.PLAYWRIGHT_E2E
      delete process.env.PLAYWRIGHT_E2E
      delete process.env.REACT_APP_PLAYWRIGHT_E2E
      const handler = createDevE2eReadyHandler(readyInput, jest.fn())
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      expect(res.json).toHaveBeenCalledWith({ ok: false, status: 'not_playwright_e2e' })
      if (prev !== undefined) {
        process.env.PLAYWRIGHT_E2E = prev
      }
    })

    it('should return 200 when backend health, webpack entry, deep TDP, and Anvil ready are ok', async () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const fetchImpl = jest
        .fn()
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true, text: async () => processedWebpackShellHtml })
        .mockResolvedValueOnce({ ok: true, text: async () => processedWebpackShellHtml })
        .mockResolvedValueOnce({ ok: true, text: async () => JSON.stringify({ ok: true }) })
      const handler = createDevE2eReadyHandler(readyInput, fetchImpl)
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(fetchImpl).toHaveBeenNthCalledWith(1, `${backendOrigin}/health`, expect.any(Object))
      expect(fetchImpl).toHaveBeenNthCalledWith(2, `${backendOrigin}/health/explore`, expect.any(Object))
      expect(fetchImpl).toHaveBeenNthCalledWith(3, `${devBrowserOrigin}/`, expect.any(Object))
      expect(fetchImpl).toHaveBeenNthCalledWith(
        4,
        `${devBrowserOrigin}/explore/tokens/ethereum/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984`,
        expect.any(Object),
      )
      expect(fetchImpl).toHaveBeenNthCalledWith(5, 'http://127.0.0.1:18545/ready', expect.any(Object))
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          ok: true,
          backend: backendOrigin,
          devBrowserOrigin,
          stages: expect.objectContaining({
            backend: 'ready',
            explore: 'ready',
            frontend: 'ready',
            anvil: 'ready',
          }),
        }),
      )
    })

    it('should return 503 when Anvil fork-state conformance fails', async () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const fetchImpl = jest
        .fn()
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true, text: async () => processedWebpackShellHtml })
        .mockResolvedValueOnce({ ok: true, text: async () => processedWebpackShellHtml })
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          text: async () =>
            JSON.stringify({
              ok: false,
              forkStateConformance: { ok: false, reason: 'historical_state_unavailable_getCode' },
            }),
        })
      const handler = createDevE2eReadyHandler(readyInput, fetchImpl)
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          ok: false,
          status: 'anvil_fork_state_not_ready',
        }),
      )
    })

    it('should return 503 when webpack entry still contains %PUBLIC_URL%', async () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const fetchImpl = jest
        .fn()
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true, text: async () => '%PUBLIC_URL%/legacy-path-redirect.js' })
      const handler = createDevE2eReadyHandler(readyInput, fetchImpl)
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      expect(res.json).toHaveBeenCalledWith({
        ok: false,
        status: 'webpack_not_ready',
        backend: backendOrigin,
        devBrowserOrigin,
        stages: expect.objectContaining({ frontend: 'webpack_not_ready' }),
      })
    })

    it('should return 503 when deep TDP route still contains %PUBLIC_URL%', async () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const fetchImpl = jest
        .fn()
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true, text: async () => processedWebpackShellHtml })
        .mockResolvedValueOnce({
          ok: true,
          text: async () => '%PUBLIC_URL%/legacy-path-redirect.js',
        })
      const handler = createDevE2eReadyHandler(readyInput, fetchImpl)
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      expect(res.json).toHaveBeenCalledWith({
        ok: false,
        status: 'webpack_deep_route_not_ready',
        backend: backendOrigin,
        devBrowserOrigin,
        deepRouteProbe:
          '/explore/tokens/ethereum/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
        stages: expect.objectContaining({ frontend: 'webpack_deep_route_not_ready' }),
      })
    })

    it('should return 503 when backend health is not ok', async () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const fetchImpl = jest.fn().mockResolvedValue({ ok: false, status: 503 })
      const handler = createDevE2eReadyHandler(readyInput, fetchImpl)
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      expect(res.json).toHaveBeenCalledWith({
        ok: false,
        status: 'backend_not_ready',
        backend: backendOrigin,
        healthStatus: 503,
        stages: expect.objectContaining({ backend: 'not_ready' }),
      })
    })

    it('should return 503 when backend health fetch fails', async () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const fetchImpl = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'))
      const handler = createDevE2eReadyHandler(readyInput, fetchImpl)
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      await handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      expect(res.json).toHaveBeenCalledWith({
        ok: false,
        status: 'backend_unreachable',
        backend: backendOrigin,
        message: 'ECONNREFUSED',
        stages: expect.objectContaining({ backend: 'pending' }),
      })
    })
  })

  describe('createDevE2eTraceIngestHandler', () => {
    it('should return 503 on GET when not in Playwright E2E env', () => {
      const prev = process.env.PLAYWRIGHT_E2E
      delete process.env.PLAYWRIGHT_E2E
      delete process.env.REACT_APP_PLAYWRIGHT_E2E
      const handler = createDevE2eTraceIngestHandler({ limit: 10 })
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      handler({ method: 'GET' }, res)
      expect(res.status).toHaveBeenCalledWith(503)
      if (prev !== undefined) {
        process.env.PLAYWRIGHT_E2E = prev
      }
    })

    it('should ingest spans and issues then summarize on GET', () => {
      process.env.PLAYWRIGHT_E2E = '1'
      const handler = createDevE2eTraceIngestHandler({ limit: 10 })
      const postRes = { status: jest.fn().mockReturnThis(), end: jest.fn() }
      handler(
        {
          method: 'POST',
          body: {
            type: 'batch',
            spans: [{ name: 'Quote', op: 'quote', durationMs: 50 }],
            issues: [{ severity: 'error', code: 'NO_ROUTE', message: 'no quotes' }],
          },
        },
        postRes,
      )
      expect(postRes.status).toHaveBeenCalledWith(204)

      const getRes = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      handler({ method: 'GET' }, getRes)
      expect(getRes.status).toHaveBeenCalledWith(200)
      const payload = getRes.json.mock.calls[0][0]
      expect(payload.ok).toBe(true)
      expect(payload.spans).toHaveLength(1)
      expect(payload.issues).toHaveLength(1)
      expect(payload.summary.issueCount).toBe(1)
      expect(buildE2eTraceIngestSummary(payload.spans, payload.issues).slowestSpans[0].durationMs).toBe(50)
    })
  })

  describe('traceRunDiaryContext for Slack', () => {
    it('should format trace summary for Slack', () => {
      const text = formatE2eTraceSummaryForSlack({
        summary: {
          spanCount: 3,
          issueCount: 1,
          recentIssues: [{ code: 'NO_ROUTE', message: 'no quotes' }],
          slowestSpans: [{ op: 'quote.server', durationMs: 1200 }],
        },
      })
      expect(text).toContain('issues: 1')
      expect(text).toContain('NO_ROUTE')
    })

    it('should build meta from run diary traces dir', () => {
      const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-'))
      const tracesDir = path.join(runDir, 'traces')
      fs.mkdirSync(tracesDir)
      fs.writeFileSync(
        path.join(tracesDir, 'sample.json'),
        JSON.stringify({ summary: { spanCount: 0, issueCount: 0, recentIssues: [], slowestSpans: [] } }),
      )
      const meta = buildE2eTraceSlackMeta(runDir)
      expect(meta.some((m) => m.key === 'E2E trace snapshots')).toBe(true)
      fs.rmSync(runDir, { recursive: true, force: true })
    })

    it('should match failure to snapshot file name', () => {
      const snapshots = loadE2eTraceSnapshotsFromRunDir(
        (() => {
          const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-'))
          const tracesDir = path.join(runDir, 'traces')
          fs.mkdirSync(tracesDir)
          fs.writeFileSync(
            path.join(tracesDir, 'App.smoketest.spec-statsig.json'),
            JSON.stringify({ summary: { issueCount: 0, spanCount: 1, recentIssues: [], slowestSpans: [] } }),
          )
          return runDir
        })(),
      )
      const matched = findE2eTraceSnapshotForFailure(
        { suite: 'App smoke', test: 'statsig initialize payload' },
        snapshots,
      )
      expect(matched?.fileName).toContain('smoketest')
    })
  })

  describe('formatDevProxyHttpRequestLogLine', () => {
    it('should format GraphQL compact access log with operation name', () => {
      const line = formatDevProxyHttpRequestLogLine({
        routeLabel: '/v1/graphql',
        graphqlHttpPath: '/v1/graphql',
        req: {
          method: 'POST',
          originalUrl: '/v1/graphql',
          headers: {
            'content-length': '1173',
            '_dd-custom-header-graph-ql-operation-name': 'PortfolioBalances',
            '_dd-custom-header-graph-ql-operation-type': 'query',
          },
        },
        targetUrl: 'http://127.0.0.1:4000/v1/graphql',
      })
      expect(line).toBe(
        '[setupProxy] GraphQL POST /v1/graphql → http://127.0.0.1:4000/v1/graphql | body=1173B stream | PortfolioBalances query',
      )
    })

    it('should format ConnectRPC compact access log with RPC method', () => {
      const line = formatDevProxyHttpRequestLogLine({
        routeLabel: '/v2',
        req: {
          method: 'POST',
          originalUrl: '/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/ListAuthenticators',
          headers: { 'content-length': '523' },
        },
        targetUrl:
          'http://127.0.0.1:4000/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/ListAuthenticators',
      })
      expect(line).toBe(
        '[setupProxy] ConnectRPC POST ListAuthenticators → http://127.0.0.1:4000/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/ListAuthenticators | body=523B stream',
      )
    })

    it('should prefix /api mount-stripped paths in API logs', () => {
      const line = formatDevProxyHttpRequestLogLine({
        routeLabel: '/api',
        req: { method: 'GET', url: '/image-proxy?url=x' },
        targetUrl: 'http://127.0.0.1:4000/api/image-proxy',
      })
      expect(line).toBe(
        '[setupProxy] API GET /api/image-proxy → http://127.0.0.1:4000/api/image-proxy | no body',
      )
    })
  })

  describe('resolveDevProxyConnectRpcRpcLabel', () => {
    it('should extract RPC method from ConnectRPC path', () => {
      expect(
        resolveDevProxyConnectRpcRpcLabel(
          '/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/RegisterNewAuthenticator',
        ),
      ).toBe('RegisterNewAuthenticator')
    })
  })

  describe('buildDevProxyStartupLogLines', () => {
    it('should emit short lines in compact mode', () => {
      const lines = buildDevProxyStartupLogLines({
        mode: 'compact',
        backendOrigin: 'http://127.0.0.1:4000',
        graphqlHttpPath: '/v1/graphql',
        devBrowserOrigin: 'http://127.0.0.1:3000',
      })
      expect(lines[0]).toContain('mode=compact')
      expect(lines[1]).toContain('body streamed')
    })
  })
})
