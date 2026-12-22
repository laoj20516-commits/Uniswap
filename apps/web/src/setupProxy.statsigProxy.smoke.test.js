/* eslint-env node */
/**
 * Statsig dev-proxy smoke: real HTTP to a temporary backend on 127.0.0.1 (no jsdom, no setupTests, no nock).
 * Jest project: `jest.config.node-http-smoke.cjs` (see file header there).
 */
const express = require('express')
const request = require('supertest')

const ENV_KEYS = ['REACT_APP_BACKEND_BASE_URL', 'BACKEND_BASE_URL']

describe('setupProxy statsig proxy smoke', () => {
  /** @type {Record<string, string | undefined>} */
  let envSnapshot = {}
  /** @type {import('http').Server | null} */
  let backendServer = null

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
    if (backendServer) {
      await new Promise((resolve) => backendServer.close(resolve))
      backendServer = null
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

  it('should proxy /v1/statsig-proxy/health to backend successfully', async () => {
    const backendApp = express()
    backendApp.get('/v1/statsig-proxy/health', (_req, res) => {
      res.status(200).json({ status: 'ok', source: 'backend-smoke' })
    })
    backendServer = backendApp.listen(0, '127.0.0.1')
    await new Promise((resolve) => backendServer.once('listening', resolve))
    const backendPort = backendServer.address().port

    process.env.REACT_APP_BACKEND_BASE_URL = `http://127.0.0.1:${backendPort}`

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const setupProxy = require('./setupProxy')
    const webApp = express()
    setupProxy(webApp)

    const res = await request(webApp).get('/v1/statsig-proxy/health').expect(200)
    expect(res.body).toEqual({ status: 'ok', source: 'backend-smoke' })
  })

  it('should return 502 when backend statsig proxy target is unreachable', async () => {
    process.env.REACT_APP_BACKEND_BASE_URL = 'http://127.0.0.1:65531'

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const setupProxy = require('./setupProxy')
    const webApp = express()
    setupProxy(webApp)

    const res = await request(webApp).get('/v1/statsig-proxy/health')
    expect([502, 504]).toContain(res.status)
    if (res.status === 502) {
      /* eslint-disable jest/no-conditional-expect -- 502 response includes error body; 504 does not */
      expect(res.body).toEqual(
        expect.objectContaining({
          error: 'Statsig proxy: backend unreachable',
        }),
      )
      /* eslint-enable jest/no-conditional-expect */
    }
  })
})
