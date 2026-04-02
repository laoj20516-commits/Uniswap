/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
declare const expect: ((value: any) => {
  toContain: (expected: any) => void
  toHaveBeenCalled: () => void
  toHaveBeenCalledWith: (...args: any[]) => void
}) & { any: (type: any) => any }
declare const jest: {
  fn: (impl?: (...args: any[]) => any) => any
  mock: (path: string, factory: () => any) => void
}

const mockWarn = jest.fn()
const mockInfo = jest.fn()

jest.mock('../utils/logger.js', () => ({
  __esModule: true,
  default: {
    warn: (...args: any[]) => mockWarn(...args),
    info: (...args: any[]) => mockInfo(...args),
    debug: jest.fn(),
    error: jest.fn(),
  },
  logger: {
    warn: (...args: any[]) => mockWarn(...args),
    info: (...args: any[]) => mockInfo(...args),
    debug: jest.fn(),
    error: jest.fn(),
  },
}))

import { generateQuote } from './quoteService.js'

describe('quoteService routing branch behavior', () => {
  const oldForce = process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER

  beforeEach(() => {
    mockWarn.mockReset()
    mockInfo.mockReset()
    delete process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER
  })

  afterEach(() => {
    if (oldForce == null) delete process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER
    else process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER = oldForce
  })

  it('falls back unsupported routingType to CLASSIC path (warn log emitted)', async () => {
    try {
      await generateQuote({
        tokenIn: '0x1111111111111111111111111111111111111111',
        tokenInChainId: 1,
        tokenOut: '0x2222222222222222222222222222222222222222',
        tokenOutChainId: 10,
        amount: '1',
        type: 'EXACT_INPUT',
        configs: [{ routingType: 'UNSUPPORTED_ROUTING' as any }],
      } as any)
    } catch (e) {
      expect(String(e)).toContain('Cross-chain swaps are only supported for BRIDGE routing')
    }

    expect(mockWarn).toHaveBeenCalled()
    expect(mockWarn).toHaveBeenCalledWith(
      'quoteService',
      'generateQuote',
      'Unsupported routing type, falling back to CLASSIC',
      expect.any(Object),
    )
  })

  it('aligns limit_market_price to LIMIT_ORDER when configs include LIMIT_ORDER', async () => {
    try {
      await generateQuote({
        tokenIn: '0x1111111111111111111111111111111111111111',
        tokenInChainId: 999999,
        tokenOut: '0x2222222222222222222222222222222222222222',
        tokenOutChainId: 999999,
        amount: '1',
        type: 'EXACT_INPUT',
        intent: 'limit_market_price',
        configs: [{ routingType: 'CLASSIC' }, { routingType: 'LIMIT_ORDER' }],
      } as any)
    } catch {
      // Alignment log is emitted before downstream unsupported-chain failures.
    }

    expect(mockInfo).toHaveBeenCalled()
    expect(mockInfo).toHaveBeenCalledWith(
      'quoteService',
      'generateQuote',
      'limit_market_price intent: aligning to LIMIT_ORDER branch (config contains LIMIT_ORDER)',
      expect.any(Object),
    )
  })

  it('forces LIMIT_ORDER when limit_market_price and QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER=1', async () => {
    process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER = '1'

    try {
      await generateQuote({
        tokenIn: '0x1111111111111111111111111111111111111111',
        tokenInChainId: 999999,
        tokenOut: '0x2222222222222222222222222222222222222222',
        tokenOutChainId: 999999,
        amount: '1',
        type: 'EXACT_INPUT',
        intent: 'limit_market_price',
        configs: [{ routingType: 'CLASSIC' }],
      } as any)
    } catch {
      // Force-branch log is emitted before downstream failures.
    }

    expect(mockInfo).toHaveBeenCalledWith(
      'quoteService',
      'generateQuote',
      'limit_market_price intent: forcing LIMIT_ORDER (QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER)',
      expect.any(Object),
    )
  })
})
