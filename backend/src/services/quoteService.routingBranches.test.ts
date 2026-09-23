/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../utils/logger.js', () => {
  const loggerStub = {
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
    error: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
  }
  return {
    __esModule: true,
    default: loggerStub,
    logger: loggerStub,
    getLogger: () => loggerStub,
    rawLogger: loggerStub,
    logInfo: jest.fn(),
    logWarn: jest.fn(),
    logError: jest.fn(),
    logDebug: jest.fn(),
    logHttp: jest.fn(),
    logVerbose: jest.fn(),
    logDebugWithDevWarnAndStderr: jest.fn(),
    closeWinstonTransports: jest.fn(),
    requestLogger: jest.fn((_req: any, _res: any, next: any) => next?.()),
    startupLogger: jest.fn(),
    shutdownLogger: jest.fn(),
    performanceLogger: jest.fn(),
    auditLogger: jest.fn(),
    securityLogger: jest.fn(),
    businessLogger: jest.fn(),
  }
})

import { getLogger } from '../utils/logger.js'
import { generateQuote } from './quoteService.js'

const mockWarn = jest.mocked(getLogger().warn)
const mockInfo = jest.mocked(getLogger().info)

describe('quoteService routing branch behavior', () => {
  const oldForce = process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER

  beforeEach(() => {
    mockWarn.mockReset()
    mockInfo.mockReset()
    delete process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER
  })

  afterEach(() => {
    if (oldForce == null) {delete process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER}
    else {process.env.QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER = oldForce}
  })

  it('falls back unsupported routingType to CLASSIC on same-chain', async () => {
    try {
      await generateQuote({
        tokenIn: '0x1111111111111111111111111111111111111111',
        tokenInChainId: 999999,
        tokenOut: '0x2222222222222222222222222222222222222222',
        tokenOutChainId: 999999,
        amount: '1',
        type: 'EXACT_INPUT',
        configs: [{ routingType: 'UNSUPPORTED_ROUTING' as any }],
      } as any)
    } catch {
      // Unsupported chain fails after routing alignment; warn must still fire.
    }

    expect(mockWarn).toHaveBeenCalledWith(
      'quoteService',
      'generateQuote',
      'Unsupported routing type, falling back to CLASSIC',
      expect.objectContaining({
        requestedType: 'UNSUPPORTED_ROUTING',
        fallbackRoutingType: 'CLASSIC',
      }),
    )
  })

  // Cross-chain CLASSIC→BRIDGE + WRAP/UNWRAP response.routing closed loop:
  // resolveCrossChainQuoteRouting.test.ts (uraQuoteResponseRouting / alignInvalidWrapUnwrapToClassic).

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
