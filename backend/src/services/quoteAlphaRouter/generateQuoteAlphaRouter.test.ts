/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toContain: (expected: any) => void
  rejects: { toThrow: (msg?: string) => Promise<void> }
}
declare const jest: { fn: (impl?: (...args: any[]) => any) => any; mock: (path: string, factory: () => any) => void }

const mockRoute = jest.fn()
const mockGenerateQuote = jest.fn()
const mockGenerateLimitOrderQuote = jest.fn()

jest.mock('@uniswap/smart-order-router', () => ({
  AlphaRouter: class {
    route = (...args: any[]) => mockRoute(...args)
  },
}))

jest.mock('@uniswap/smart-order-router/build/main/routers/alpha-router/config.js', () => ({
  DEFAULT_ROUTING_CONFIG_BY_CHAIN: () => ({}),
}))

jest.mock('@laotl5342/sdk-core', () => ({
  ChainId: {},
  CurrencyAmount: {
    fromRawAmount: (_currency: unknown, amount: unknown) => ({ amount }),
  },
  TradeType: {
    EXACT_INPUT: 'EXACT_INPUT',
    EXACT_OUTPUT: 'EXACT_OUTPUT',
  },
}))

jest.mock('@laotl5342/router-sdk', () => ({
  Protocol: { V2: 'V2', V3: 'V3', MIXED: 'MIXED' },
}))

jest.mock('../../constants/chainAddresses.js', () => ({
  getChainFromChainId: (_chainId: number) => 'ETHEREUM',
  UNCONNECTED_ADDRESS: '0xAAAA44272dc658575Ba38f43C438447dDED45358',
}))

jest.mock('../../graphql/utils/currencyResolver.js', () => ({
  currencyFromChainAndAddress: (_chain: unknown, address: string) => ({
    wrapped: { decimals: 18, address },
  }),
}))

jest.mock('../../utils/rpc.js', () => ({
  getRpcProviderByChainId: () => ({}),
}))

jest.mock('../../utils/logger.js', () => ({
  logger: { info: jest.fn(), warn: jest.fn() },
}))

jest.mock('../quoteService.js', () => ({
  generateQuote: (...args: any[]) => mockGenerateQuote(...args),
  sanitizeRouteTokenDecimals: (x: unknown) => x,
  computeClassicMarketPrice: () => ({ pricePerBaseUnitRaw: '1' }),
}))

jest.mock('../quoteService.calculations.js', () => ({
  computeMidPriceFormatted: () => '1',
}))

jest.mock('../quoteService.portion.js', () => ({
  computeClassicPortionFields: () => ({}),
}))

jest.mock('../quoteService.orderUtils.js', () => ({
  generateQuoteId: () => 'qid',
  generateLimitOrderQuote: (...args: any[]) => mockGenerateLimitOrderQuote(...args),
}))

jest.mock('../hash-helpers.js', () => ({
  generateRequestId: () => 'rid',
}))

jest.mock('./sorSwapRouteToUraRoute.js', () => ({
  sorSwapRouteToUraRoute: () => ({ route: [], routeString: 'r' }),
}))

import { generateQuoteAlphaRouter } from './generateQuoteAlphaRouter.js'

describe('generateQuoteAlphaRouter', () => {
  beforeEach(() => {
    mockRoute.mockReset()
    mockGenerateQuote.mockReset()
    mockGenerateLimitOrderQuote.mockReset()
  })

  it('delegates to local generateQuote when routing type is non-CLASSIC', async () => {
    mockGenerateQuote.mockResolvedValue({ routing: 'LIMIT_ORDER', quote: {}, allQuotes: [] })

    const req = {
      tokenIn: '0x1',
      tokenInChainId: 1,
      tokenOut: '0x2',
      tokenOutChainId: 1,
      amount: '1',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'LIMIT_ORDER' }],
      intent: 'swap',
    } as any

    const out = await generateQuoteAlphaRouter(req)
    expect(out.routing).toBe('LIMIT_ORDER')
  })

  it('falls back to local generateQuote when limit_market_price SOR fails', async () => {
    mockRoute.mockRejectedValue(new Error('sor failed'))
    mockGenerateQuote.mockResolvedValue({ routing: 'CLASSIC', quote: { source: 'local' }, allQuotes: [] })

    const req = {
      tokenIn: '0x1',
      tokenInChainId: 1,
      tokenOut: '0x2',
      tokenOutChainId: 1,
      amount: '1000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'LIMIT_ORDER' }],
      intent: 'limit_market_price',
    } as any

    const out = await generateQuoteAlphaRouter(req)
    expect(out).toEqual({ routing: 'CLASSIC', quote: { source: 'local' }, allQuotes: [] })
  })

  it('returns LIMIT_ORDER with nested CLASSIC when limit_market_price SOR succeeds', async () => {
    const quoteOutWei = '2000000000000000000' // 2e18 out per 1e18 in @ 18/18 → limitPrice integer 2
    mockRoute.mockResolvedValue({
      quote: { quotient: { toString: () => quoteOutWei } },
      quoteGasAdjusted: { quotient: { toString: () => '1999000000000000000' } },
      trade: { priceImpact: { toFixed: () => '0.01' } },
      estimatedGasUsed: { toString: () => '210000' },
      estimatedGasUsedQuoteToken: { quotient: { toString: () => '5000' } },
      estimatedGasUsedUSD: { toExact: () => '2.5' },
      gasPriceWei: { toString: () => '30000000000' },
      blockNumber: { toString: () => '123' },
      route: [],
    })
    mockGenerateLimitOrderQuote.mockResolvedValue({
      quoteId: 'lo-qid',
      requestId: 'rid',
      chainId: 1,
      limitPrice: '2',
      tradeType: 'EXACT_INPUT',
    })

    const req = {
      tokenIn: '0x1',
      tokenInChainId: 1,
      tokenOut: '0x2',
      tokenOutChainId: 1,
      amount: '1000000000000000000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'LIMIT_ORDER' }],
      intent: 'limit_market_price',
    } as any

    const out = await generateQuoteAlphaRouter(req)
    expect(out.routing).toBe('LIMIT_ORDER')
    expect(out.classicRouteEndpointsUseWrappedNative).toBe(true)
    const top = out.quote as { quoteId?: string; limitPrice?: string }
    expect(top.quoteId).toBe('lo-qid')
    expect(top.limitPrice).toBe('2')
    expect(out.allQuotes.length).toBe(1)
    expect(out.allQuotes[0].routing).toBe('CLASSIC')
    const nested = out.allQuotes[0].quote as { quote?: string; amount?: string }
    expect(nested.quote).toBe(quoteOutWei)
    expect(nested.amount).toBe(req.amount)
    expect(mockGenerateLimitOrderQuote.mock.calls.length).toBe(1)
    const loCall = mockGenerateLimitOrderQuote.mock.calls[0]
    expect(loCall[0]).toBe(req)
    expect(loCall[3]).toBe('2')
    expect(loCall[4]).toEqual({ syncAmountsWithClassic: true })
  })

  it('throws when classic SOR has no route', async () => {
    mockRoute.mockResolvedValue(null)
    const req = {
      tokenIn: '0x1',
      tokenInChainId: 1,
      tokenOut: '0x2',
      tokenOutChainId: 1,
      amount: '1000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'CLASSIC' }],
      intent: 'swap',
    } as any

    await expect(generateQuoteAlphaRouter(req)).rejects.toThrow('AlphaRouter: no route')
  })

  it('uses V3-only protocols by default for stablecoin pair', async () => {
    mockRoute.mockResolvedValue({
      quote: { quotient: { toString: () => '2' } },
      quoteGasAdjusted: { quotient: { toString: () => '1' } },
      trade: { priceImpact: { toFixed: () => '0.1' } },
      estimatedGasUsed: { toString: () => '1' },
      estimatedGasUsedQuoteToken: { quotient: { toString: () => '1' } },
      estimatedGasUsedUSD: { toExact: () => '1' },
      gasPriceWei: { toString: () => '1' },
      blockNumber: { toString: () => '1' },
      route: [],
    })
    const req = {
      tokenIn: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
      tokenInChainId: 1,
      tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      tokenOutChainId: 1,
      amount: '1000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'CLASSIC' }],
      intent: 'swap',
    } as any

    await generateQuoteAlphaRouter(req)
    const lastCall = mockRoute.mock.calls[mockRoute.mock.calls.length - 1]
    expect(lastCall[4].protocols).toEqual(['V3'])
  })

  it('falls back to local generateQuote when SOR times out', async () => {
    const previousTimeout = process.env.ALPHA_ROUTER_TIMEOUT_MS
    process.env.ALPHA_ROUTER_TIMEOUT_MS = '5'
    try {
      mockRoute.mockImplementation(
        () =>
          new Promise((_resolve) => {
            setTimeout(() => {
              // intentionally unresolved within timeout window
            }, 50)
          }),
      )
      mockGenerateQuote.mockResolvedValue({ routing: 'CLASSIC', quote: { source: 'local-timeout-fallback' }, allQuotes: [] })
      const req = {
        tokenIn: '0x1',
        tokenInChainId: 1,
        tokenOut: '0x2',
        tokenOutChainId: 1,
        amount: '1000',
        type: 'EXACT_INPUT',
        configs: [{ routingType: 'CLASSIC' }],
        intent: 'swap',
      } as any

      const out = await generateQuoteAlphaRouter(req)
      expect(out).toEqual({ routing: 'CLASSIC', quote: { source: 'local-timeout-fallback' }, allQuotes: [] })
    } finally {
      if (previousTimeout == null) delete process.env.ALPHA_ROUTER_TIMEOUT_MS
      else process.env.ALPHA_ROUTER_TIMEOUT_MS = previousTimeout
    }
  })
})
