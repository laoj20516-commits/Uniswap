import './bridgeService.test.shared.js'
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { BigNumber } from '@ethersproject/bignumber'
import { getBridgeQuoteWithFallback } from './bridgeService.js'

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
    requestLogger: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
    startupLogger: jest.fn(),
    shutdownLogger: jest.fn(),
    performanceLogger: jest.fn(),
    auditLogger: jest.fn(),
    securityLogger: jest.fn(),
    businessLogger: jest.fn(),
  }
})

jest.mock('./quoteService.blockchain.js', () => ({
  getTokenInfo: jest.fn(async (_token: string, chainId: number) => ({
    decimals: chainId === 1 ? 18 : 6,
    symbol: chainId === 1 ? 'ETH' : 'USDC',
    name: 'mock',
  })),
}))

describe('getBridgeQuoteWithFallback placeholder default', () => {
  const prevEnabled = process.env.BRIDGE_SERVICE_ENABLED
  const prevPlaceholder = process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK
  const prevNodeEnv = process.env.NODE_ENV
  const prevAcross = process.env.ACROSS_ENABLED

  beforeEach(() => {
    process.env.BACKEND_CLI_QUIET_STARTUP = '1'
    process.env.NODE_ENV = 'test'
    process.env.BRIDGE_SERVICE_ENABLED = 'false'
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'true'
    process.env.ACROSS_ENABLED = 'false'
  })

  afterEach(() => {
    if (prevEnabled == null) {
      delete process.env.BRIDGE_SERVICE_ENABLED
    } else {
      process.env.BRIDGE_SERVICE_ENABLED = prevEnabled
    }
    if (prevPlaceholder == null) {
      delete process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK
    } else {
      process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = prevPlaceholder
    }
    if (prevNodeEnv == null) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = prevNodeEnv
    }
    if (prevAcross == null) {
      delete process.env.ACROSS_ENABLED
    } else {
      process.env.ACROSS_ENABLED = prevAcross
    }
  })

  it('should use placeholder fallback when bridge service is disabled and placeholder fallback is enabled', async () => {
    const result = await getBridgeQuoteWithFallback(
      '0x0000000000000000000000000000000000000000',
      1,
      '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      42161,
      '1000000000000000000',
    )
    expect(result.provider).toBe('placeholder')
    expect(BigNumber.from(result.outputAmount).gt(0)).toBe(true)
  })

  it('should throw when placeholder fallback is explicitly disabled', async () => {
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'false'
    await expect(
      getBridgeQuoteWithFallback(
        '0x0000000000000000000000000000000000000000',
        1,
        '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        42161,
        '1000000000000000000',
      ),
    ).rejects.toThrow('placeholder fallback is disabled')
  })
})
