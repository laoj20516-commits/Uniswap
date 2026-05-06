/* eslint-env node */
const fs = require('fs')
const path = require('path')
const {
  resolveAppsWebPublicWebDir,
  resolveConnectRpcV2Target,
  resolveDevBrowserOrigin,
  shouldSkipSsrMeta,
  shouldProxyExploreSsrMetaSuffixPathname,
  normalizeGraphqlHttpMountPath,
  resolveDevGraphqlHttpMountPath,
  sanitizeWcRelayProxyRequestUrl,
  reduceWcRelayProxyWsErrorLog,
  resolveWcRelayProxyWsErrorLogOptionsFromEnv,
} = require('./setupProxy.utils')

describe('setupProxy.utils', () => {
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

    it('should use 127.0.0.1 when backend resolves to loopback and domain unset', () => {
      expect(resolveDevBrowserOrigin(3000, '')).toBe('http://127.0.0.1:3000')
    })

    it('should use localhost when backend is non-loopback and domain unset', () => {
      expect(resolveDevBrowserOrigin(3000, 'https://api.example.com')).toBe('http://localhost:3000')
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
})
