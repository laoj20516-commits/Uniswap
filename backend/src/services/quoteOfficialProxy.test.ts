/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

let proxyOfficialUnifiedRoutingQuote: typeof import('./quoteOfficialProxy.js').proxyOfficialUnifiedRoutingQuote

beforeAll(async () => {
  const logStub = {
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
  }
  await jest.unstable_mockModule('../utils/logger.js', () => ({
    __esModule: true,
    default: logStub,
    logger: logStub,
    getLogger: () => logStub,
    rawLogger: logStub,
    logInfo: jest.fn(),
    logWarn: jest.fn(),
    logError: jest.fn(),
    logDebug: jest.fn(),
    logHttp: jest.fn(),
    logVerbose: jest.fn(),
  }))

  await jest.unstable_mockModule('./unifiedRoutingQuoteMode.js', () => ({
    getOfficialUnifiedRoutingQuoteUrl: () => 'https://official.example/quote',
    getUnifiedRoutingQuoteProxyTimeoutMs: () => 1000,
  }))

  ;({ proxyOfficialUnifiedRoutingQuote } = await import('./quoteOfficialProxy.js'))
})

describe('quoteOfficialProxy', () => {
  beforeEach(() => {
    ;(globalThis as any).fetch = undefined
  })

  it('forwards request and parses upstream json', async () => {
    ;(globalThis as any).fetch = jest.fn(async () => ({
      status: 200,
      text: async () => JSON.stringify({ ok: true }),
    }))

    const out = await proxyOfficialUnifiedRoutingQuote({
      body: { a: 1 },
      universalRouterVersionHeader: '2.0',
      requestSourceHeader: 'test-source',
      clientForward: {
        origin: 'https://app.uniswap.org',
        referer: 'https://app.uniswap.org/',
      },
    })

    expect(out.status).toBe(200)
    expect(out.body).toEqual({ ok: true })
  })

  it('returns invalid-json error payload when upstream body is not json', async () => {
    ;(globalThis as any).fetch = jest.fn(async () => ({
      status: 502,
      text: async () => '<html>bad gateway</html>',
    }))

    const out = await proxyOfficialUnifiedRoutingQuote({ body: { q: 1 } })
    const body = out.body as { errorCode?: string; detail?: string }
    expect(out.status).toBe(502)
    expect(body.errorCode).toBe('UpstreamInvalidJson')
    expect(body.detail).toContain('bad gateway')
  })

  it('returns 502 UpstreamProxyError when fetch throws', async () => {
    ;(globalThis as any).fetch = jest.fn(async () => {
      throw new Error('network down')
    })

    const out = await proxyOfficialUnifiedRoutingQuote({ body: { q: 1 } })
    const body = out.body as { errorCode?: string; detail?: string }
    expect(out.status).toBe(502)
    expect(body.errorCode).toBe('UpstreamProxyError')
    expect(body.detail).toContain('network down')
  })
})
