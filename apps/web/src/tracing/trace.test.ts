import { trace } from 'tracing/trace'
import {
  buildE2eTraceSnapshot,
  clearE2eTraceCollector,
  recordE2eIssue,
  recordE2eTraceSpan,
  registerE2eTraceCollectorOnWindow,
} from 'tracing/e2eTraceCollector'

describe('trace / safePerformanceMeasure', () => {
  const nonHttpCtx = { name: 'unit', op: 'quote' as const }

  it('should resolve the callback when performance.measure throws', async () => {
    const perf = globalThis.performance
    const orig = perf.measure
    try {
      Object.defineProperty(perf, 'measure', {
        configurable: true,
        writable: true,
        value: () => {
          throw new Error('measure not supported')
        },
      })
      await expect(trace(nonHttpCtx, async () => 7)).resolves.toBe(7)
    } finally {
      Object.defineProperty(perf, 'measure', {
        configurable: true,
        writable: true,
        value: orig,
      })
    }
  })

  it('should resolve when performance.measure is not a function', async () => {
    const perf = globalThis.performance
    const orig = perf.measure
    try {
      Object.defineProperty(perf, 'measure', {
        value: undefined,
        configurable: true,
        writable: true,
      })
      await expect(trace(nonHttpCtx, async () => 3)).resolves.toBe(3)
    } finally {
      Object.defineProperty(perf, 'measure', {
        value: orig,
        configurable: true,
        writable: true,
      })
    }
  })

  it('should not call performance.measure for http.* ops', async () => {
    const perf = globalThis.performance
    const fn = jest.fn()
    const orig = perf.measure
    try {
      Object.defineProperty(perf, 'measure', {
        configurable: true,
        writable: true,
        value: fn,
      })
      await trace(
        { name: 'h', op: 'http.client', tags: { host: 'example.com' } },
        async () => null,
      )
      expect(fn).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(perf, 'measure', {
        configurable: true,
        writable: true,
        value: orig,
      })
    }
  })
})

describe('traceCollector ring buffer', () => {
  beforeEach(() => {
    clearE2eTraceCollector()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/swap', href: 'http://localhost:3000/swap' },
    })
  })

  afterEach(() => {
    delete window.__playwrightReadE2eTraces__
    delete window.__playwrightClearE2eTraces__
  })

  it('should register read/clear hooks on window', () => {
    const cleanup = registerE2eTraceCollectorOnWindow()
    expect(typeof window.__playwrightReadE2eTraces__).toBe('function')
    expect(typeof window.__playwrightClearE2eTraces__).toBe('function')
    const snapshot = window.__playwrightReadE2eTraces__?.()
    expect(snapshot?.path).toBe('/swap')
    cleanup()
    expect(window.__playwrightReadE2eTraces__).toBeUndefined()
  })

  it('should no-op record helpers under Jest (collector disabled)', () => {
    recordE2eTraceSpan({ name: 'Quote', op: 'quote' }, 12)
    recordE2eIssue({ severity: 'error', code: 'TEST', message: 'boom' })
    const snapshot = buildE2eTraceSnapshot()
    expect(snapshot.summary.spanCount).toBe(0)
    expect(snapshot.summary.issueCount).toBe(0)
  })

  it('should re-wrap POST Request without duplex streaming-body TypeError (RTK fetchBaseQuery)', async () => {
    const received: RequestInfo[] = []
    const savedFetch = window.fetch.bind(window)
    window.fetch = (async (input: RequestInfo | URL, _init?: RequestInit) => {
      received.push(input as RequestInfo)
      return new Response('{"ok":true}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch

    const cleanup = registerE2eTraceCollectorOnWindow()
    try {
      // Mimic RTK fetchBaseQuery: fetch(new Request(url, { method, body: string }))
      const request = new Request('http://localhost:3000/api/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: 'limit_market_price', configs: [{ routingType: 'LIMIT_ORDER' }] }),
      })
      await expect(window.fetch(request)).resolves.toBeInstanceOf(Response)
      expect(received).toHaveLength(1)
      expect(received[0]).toBeInstanceOf(Request)
      expect((received[0] as Request).url).toContain('/api/quote')
      expect((received[0] as Request).headers.get('x-request-id')).toBeTruthy()
    } finally {
      cleanup()
      window.fetch = savedFetch
    }
  })
})
