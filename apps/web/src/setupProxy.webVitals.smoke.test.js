/* eslint-env node */
/**
 * Web vitals dev middleware: real HTTP to a temporary server on 127.0.0.1 (no jsdom, no setupTests, no nock).
 * Must live in `*.smoke.test.js`: default web Jest loads `setupTests.core` → `nock.disableNetConnect()` every
 * `beforeEach`, which blocks real outbound TCP to an ephemeral port even after `nock.enableNetConnect(...)`.
 *
 * Jest project: `jest.config.node-http-smoke.cjs` (chained after `craco test` in `package.json` `test`).
 * @see `setupProxy.statsigProxy.smoke.test.js` for the same pattern.
 */
const express = require('express')
const http = require('http')

describe('setupProxy web vitals smoke', () => {
  const ENV_KEYS = [
    'REACT_APP_BACKEND_BASE_URL',
    'BACKEND_BASE_URL',
    'SETUP_PROXY_SKIP_SSR_META',
    'REACT_APP_DEV_RPC_STUB_URL',
  ]
  /** @type {Record<string, string | undefined>} */
  let envSnapshot = {}
  /** @type {import('http').Server | null} */
  let server = null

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

  afterEach(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve))
      server = null
    }
    for (const key of ENV_KEYS) {
      if (envSnapshot[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = envSnapshot[key]
      }
    }
    jest.restoreAllMocks()
  })

  it('should aggregate web vitals samples by metric on GET', async () => {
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
  })
})
