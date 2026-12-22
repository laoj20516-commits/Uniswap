import './bridgeService.test.shared.js'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { AxiosRequestConfig } from 'axios'
import { getBridgeQuote } from './bridgeService.js'

type AcrossSwapApprovalParams = {
  tradeType: string
  amount: string
  inputToken: string
  outputToken: string
  originChainId: number
  destinationChainId: number
  depositor: string
  recipient: string
  slippage: string
  integratorId?: string
}

type AcrossSwapApprovalResponse = {
  status: number
  data: {
    expectedOutputAmount: string
    expectedFillTime: number
    swapTx: {
      to: string
      data: string
      value: string
      chainId: number
    }
  }
}

const mockAxiosGet = jest.fn<
  (url: string, config?: AxiosRequestConfig<AcrossSwapApprovalParams>) => Promise<AcrossSwapApprovalResponse>
>()

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: (url: string, config?: AxiosRequestConfig<AcrossSwapApprovalParams>) => mockAxiosGet(url, config),
  },
  AxiosError: class MockAxiosError extends Error {
    response?: { status?: number; data?: unknown }
    constructor(message?: string) {
      super(message)
      this.name = 'AxiosError'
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

describe('bridgeService Across native resolution', () => {
  const envSnapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const key of [
      'NODE_ENV',
      'BRIDGE_SERVICE_ENABLED',
      'BRIDGE_USE_PLACEHOLDER_FALLBACK',
      'BRIDGE_ENABLE_LOCAL_DATA_PRIORITY',
      'ACROSS_ENABLED',
      'ACROSS_API_KEY',
      'ACROSS_INTEGRATOR_ID',
      'SOCKET_ENABLED',
      'LIFI_ENABLED',
    ] as const) {
      envSnapshot[key] = process.env[key]
    }

    process.env.BACKEND_CLI_QUIET_STARTUP = '1'
    process.env.NODE_ENV = 'test'
    process.env.BRIDGE_SERVICE_ENABLED = 'true'
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'false'
    process.env.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY = 'false'
    process.env.ACROSS_ENABLED = 'true'
    process.env.ACROSS_API_KEY = 'test-across-api-key'
    process.env.ACROSS_INTEGRATOR_ID = 'test-across-integrator-id'
    process.env.SOCKET_ENABLED = 'false'
    process.env.LIFI_ENABLED = 'false'

    mockAxiosGet.mockReset()
    mockAxiosGet.mockResolvedValue({
      status: 200,
      data: {
        expectedOutputAmount: '6900000000000000000',
        expectedFillTime: 3,
        swapTx: {
          to: '0x4D9079Bb4165aeb4084c496a38805fDd0901A1Dc',
          data: '0x01',
          value: '7000000000000000000',
          chainId: 1,
        },
      },
    })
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

  it('should keep NATIVE_ADDRESS_FOR_TRADING_API in Across params (not WETH from bridgeInfo)', async () => {
    const quote = await getBridgeQuote(
      '0x0000000000000000000000000000000000000000',
      1,
      '0x0000000000000000000000000000000000000000',
      42161,
      '7000000000000000000',
    )

    expect(quote).not.toBeNull()
    expect(quote?.provider).toBe('across')
    expect(mockAxiosGet).toHaveBeenCalled()
    const firstCall = mockAxiosGet.mock.calls[0]
    expect(firstCall).toBeDefined()
    const config = firstCall?.[1]
    expect(config?.params?.inputToken).toBe('0x0000000000000000000000000000000000000000')
    expect(config?.params?.outputToken).toBe('0x0000000000000000000000000000000000000000')
  })
})
