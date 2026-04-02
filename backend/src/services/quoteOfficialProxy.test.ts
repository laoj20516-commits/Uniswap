/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toContain: (expected: any) => void
}
declare const jest: { fn: (impl?: (...args: any[]) => any) => any; mock: (path: string, factory: () => any) => void }

jest.mock('../utils/logger.js', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
  },
}))

jest.mock('./unifiedRoutingQuoteMode.js', () => ({
  getOfficialUnifiedRoutingQuoteUrl: () => 'https://official.example/quote',
  getUnifiedRoutingQuoteProxyTimeoutMs: () => 1000,
}))

import { proxyOfficialUnifiedRoutingQuote } from './quoteOfficialProxy.js'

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
