import './bridgeService.test.shared.js'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { AxiosRequestConfig } from 'axios'
import { AxiosError } from 'axios'
import { getBridgeQuoteWithFallback, clearBridgeTransactionCache } from './bridgeService.js'
import { BridgeQuoteUnavailableError } from '../constants/bridgeQuote.js'

const mockAxiosGet = jest.fn<
  (url: string, config?: AxiosRequestConfig) => Promise<{ status: number; data: unknown }>
>()

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: (url: string, config?: AxiosRequestConfig) => mockAxiosGet(url, config),
  },
  AxiosError: class MockAxiosError extends Error {
    code?: string
    response?: { status?: number; data?: unknown }
    constructor(message?: string, code?: string) {
      super(message)
      this.name = 'AxiosError'
      this.code = code
    }
  },
}))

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

jest.mock('../utils/bridgeInfo.js', () => ({
  __esModule: true,
  getBridgedTokenAddress: jest.fn(async () => null),
}))

jest.mock('./quoteService.blockchain.js', () => ({
  getTokenInfo: jest.fn(async (_token: string, chainId: number) => ({
    decimals: 18,
    symbol: 'ETH',
    name: 'Ether',
    chainId,
  })),
}))

describe('bridgeService HTTP resilience', () => {
  const envSnapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const key of [
      'BRIDGE_SERVICE_ENABLED',
      'BRIDGE_USE_PLACEHOLDER_FALLBACK',
      'BRIDGE_ENABLE_LOCAL_DATA_PRIORITY',
      'BRIDGE_QUOTE_OVERALL_TIMEOUT_MS',
      'ACROSS_ENABLED',
      'ACROSS_TIMEOUT',
      'SOCKET_ENABLED',
      'LIFI_ENABLED',
      'BRIDGE_HTTP_RETRY_COUNT',
    ] as const) {
      envSnapshot[key] = process.env[key]
    }
    process.env.BACKEND_CLI_QUIET_STARTUP = '1'
    process.env.BRIDGE_SERVICE_ENABLED = 'true'
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'false'
    process.env.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY = 'false'
    process.env.ACROSS_ENABLED = 'true'
    process.env.SOCKET_ENABLED = 'false'
    process.env.LIFI_ENABLED = 'false'
    process.env.BRIDGE_HTTP_RETRY_COUNT = '2'
    mockAxiosGet.mockReset()
    clearBridgeTransactionCache()
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('should retry Across on transient ECONNRESET and succeed on second attempt', async () => {
    mockAxiosGet
      .mockRejectedValueOnce(new AxiosError('socket hang up', 'ECONNRESET'))
      .mockResolvedValueOnce({
        status: 200,
        data: {
          expectedOutputAmount: '5990000000000000000',
          expectedFillTime: 25,
          swapTx: {
            to: '0x10D8b8DaA26d307489803e10477De69C0492B610',
            data: '0x01',
            value: '1000000000000000000',
            chainId: 1,
          },
        },
      })

    const quote = await getBridgeQuoteWithFallback(
      '0x0000000000000000000000000000000000000000',
      1,
      '0x0000000000000000000000000000000000000000',
      480,
      '6000000000000000000',
    )

    expect(quote.provider).toBe('across')
    expect(mockAxiosGet).toHaveBeenCalledTimes(2)
  })

  it('should throw BridgeQuoteUnavailable when overall provider budget is exceeded (Trading API deadline)', async () => {
    // Budget floor is 1000ms (see getBridgeQuoteOverallBudgetMs); hang longer than that.
    process.env.BRIDGE_QUOTE_OVERALL_TIMEOUT_MS = '1000'
    process.env.ACROSS_TIMEOUT = '8000'
    mockAxiosGet.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve({
              status: 200,
              data: {
                expectedOutputAmount: '1',
                expectedFillTime: 25,
              },
            })
          }, 2500)
        }),
    )

    const started = Date.now()
    await expect(
      getBridgeQuoteWithFallback(
        '0x0000000000000000000000000000000000000000',
        1,
        '0x0000000000000000000000000000000000000000',
        10,
        '1000000000000000000',
      ),
    ).rejects.toBeInstanceOf(BridgeQuoteUnavailableError)
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('should coalesce parallel Across fetches for the same quote key into one HTTP call', async () => {
    process.env.BRIDGE_QUOTE_OVERALL_TIMEOUT_MS = '6000'
    process.env.ACROSS_TIMEOUT = '5000'
    let resolveAxios!: (value: { status: number; data: unknown }) => void
    mockAxiosGet.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAxios = resolve
        }),
    )

    const args = [
      '0x0000000000000000000000000000000000000000',
      1,
      '0x0000000000000000000000000000000000000000',
      130,
      '1000000000000000000',
    ] as const

    const p1 = getBridgeQuoteWithFallback(...args)
    const p2 = getBridgeQuoteWithFallback(...args)

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(mockAxiosGet).toHaveBeenCalledTimes(1)

    resolveAxios({
      status: 200,
      data: {
        expectedOutputAmount: '990000000000000000',
        expectedFillTime: 25,
        swapTx: {
          to: '0x10D8b8DaA26d307489803e10477De69C0492B610',
          data: '0x01',
          value: '1000000000000000000',
          chainId: 1,
        },
      },
    })

    const [q1, q2] = await Promise.all([p1, p2])
    expect(q1.provider).toBe('across')
    expect(q2.provider).toBe('across')
    expect(q1.outputAmount).toBe(q2.outputAmount)
    expect(mockAxiosGet).toHaveBeenCalledTimes(1)
  })
})
