import './bridgeService.test.shared.js'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import {
  clearBridgeTransactionCache,
  getBridgeQuoteWithFallback,
  getBridgeTransactionRequest,
} from './bridgeService.js'
import { resolveSpokePoolAddress } from '../routes/tradingApi/contracts/bridgeContractEncoding.js'

const mockAxiosGet = jest.fn()

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: (...args: unknown[]) => mockAxiosGet(...args),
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

jest.mock('./quoteService.blockchain.js', () => ({
  getTokenInfo: jest.fn(async (_token: string, chainId: number) => ({
    decimals: chainId === 1 ? 18 : 6,
    symbol: chainId === 1 ? 'ETH' : 'USDC',
    name: 'mock',
  })),
}))

jest.mock('../utils/bridgeInfo.js', () => ({
  getBridgedTokenAddress: jest.fn(async () => null),
}))

/** Avoid pulling graphql/client → config/graphql startup logs; keep native→wrapped behavior. */
jest.mock('../graphql/utils/currencyResolver.js', () => {
  const {
    NATIVE_ADDRESS_FOR_TRADING_API,
    getWrappedNativeAddressByChain,
    getChainFromChainId,
  } = jest.requireActual('../constants/chainAddresses.js') as typeof import('../constants/chainAddresses.js')

  return {
    currencyFromChainIdAndAddress: jest.fn((chainId: number, address: string) => {
      if (address.toLowerCase() !== NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
        return null
      }
      const chain = getChainFromChainId(chainId)
      if (!chain) {
        return null
      }
      const wrappedAddress = getWrappedNativeAddressByChain(chain)
      return wrappedAddress ? { wrapped: { address: wrappedAddress } } : null
    }),
    isNativeCurrency: jest.fn(
      (currency: unknown) =>
        currency != null && typeof currency === 'object' && 'wrapped' in (currency as object),
    ),
    isToken: jest.fn(() => false),
  }
})

const SPOKE_POOL = resolveSpokePoolAddress(1)!
const DEPOSITOR = '0x0000000000000000000000000000000000000002'
const WETH_MAINNET = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const USDC_ARB = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'

type AcrossApprovalData = {
  expectedOutputAmount: string
  expectedFillTime: number
  fees: { total: { amount: string } }
  swapTx: {
    to: string
    data: string
    value: string
    chainId: number
    gas: string
  }
}

function acrossApprovalResponse(
  overrides?: Partial<Omit<AcrossApprovalData, 'swapTx'>> & {
    swapTx?: Partial<AcrossApprovalData['swapTx']>
  },
): { status: number; data: AcrossApprovalData } {
  const baseSwapTx: AcrossApprovalData['swapTx'] = {
    to: SPOKE_POOL,
    data: '0xdeadbeef',
    value: '1000000000000000000',
    chainId: 1,
    gas: '250000',
  }
  return {
    status: 200,
    data: {
      expectedOutputAmount: '990000000',
      expectedFillTime: 3,
      fees: { total: { amount: '10000000' } },
      ...overrides,
      swapTx: { ...baseSwapTx, ...overrides?.swapTx },
    },
  }
}

type AcrossApprovalAxiosResponse = ReturnType<typeof acrossApprovalResponse>

type AcrossAxiosGetConfig = {
  params?: {
    inputToken?: string
    integratorId?: string
    originChainId?: number
    destinationChainId?: number
    [key: string]: unknown
  }
  headers?: Record<string, string>
}

type MockAxiosGet = jest.MockedFunction<
  (url: string, config?: AcrossAxiosGetConfig) => Promise<AcrossApprovalAxiosResponse>
>

const typedMockAxiosGet = mockAxiosGet as MockAxiosGet

describe('bridgeService quote→swap closed loop', () => {
  const envSnapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    envSnapshot.NODE_ENV = process.env.NODE_ENV
    envSnapshot.BRIDGE_SERVICE_ENABLED = process.env.BRIDGE_SERVICE_ENABLED
    envSnapshot.BRIDGE_USE_PLACEHOLDER_FALLBACK = process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK
    envSnapshot.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY = process.env.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY
    envSnapshot.ACROSS_ENABLED = process.env.ACROSS_ENABLED
    envSnapshot.ACROSS_API_KEY = process.env.ACROSS_API_KEY
    envSnapshot.ACROSS_INTEGRATOR_ID = process.env.ACROSS_INTEGRATOR_ID
    envSnapshot.SOCKET_ENABLED = process.env.SOCKET_ENABLED
    envSnapshot.LIFI_ENABLED = process.env.LIFI_ENABLED
    envSnapshot.STARGATE_ENABLED = process.env.STARGATE_ENABLED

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
    process.env.STARGATE_ENABLED = 'false'

    clearBridgeTransactionCache()
    typedMockAxiosGet.mockReset()
    typedMockAxiosGet.mockResolvedValue(acrossApprovalResponse())
  })

  afterEach(() => {
    clearBridgeTransactionCache()
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('should fetch Across quote with swapTx and reuse it for swap without a second HTTP call', async () => {
    const quote = await getBridgeQuoteWithFallback(
      '0x0000000000000000000000000000000000000000',
      1,
      USDC_ARB,
      42161,
      '1000000000000000000',
      DEPOSITOR,
    )

    expect(quote.provider).toBe('across')
    expect(quote.outputAmount).toBe('990000000')
    expect(quote.transaction?.to).toBe(SPOKE_POOL)
    expect(typedMockAxiosGet).toHaveBeenCalledTimes(1)
    const [, nativeToUsdcConfig] = typedMockAxiosGet.mock.calls[0] ?? []
    expect(nativeToUsdcConfig?.params?.inputToken).toBe('0x0000000000000000000000000000000000000000')

    const tx = await getBridgeTransactionRequest(
      '0x0000000000000000000000000000000000000000',
      1,
      USDC_ARB,
      42161,
      '1000000000000000000',
      DEPOSITOR,
    )

    expect(tx).toBeDefined()
    expect(tx?.to).toBe(SPOKE_POOL)
    expect(tx?.data).toBe('0xdeadbeef')
    expect(tx?.from).toBe(DEPOSITOR)
    expect(typedMockAxiosGet).toHaveBeenCalledTimes(1)
  })

  it('should keep explicit ERC-20 addresses in Across request params', async () => {
    await getBridgeQuoteWithFallback(WETH_MAINNET, 1, USDC_ARB, 42161, '1000000000000000000', DEPOSITOR)

    expect(typedMockAxiosGet).toHaveBeenCalled()
    const [url, config] = typedMockAxiosGet.mock.calls[0] ?? []
    expect(String(url)).toContain('/swap/approval')
    expect(String(config?.params?.inputToken).toLowerCase()).toBe(WETH_MAINNET.toLowerCase())
    expect(config?.params?.originChainId).toBe(1)
    expect(config?.params?.destinationChainId).toBe(42161)
    expect(config?.params?.integratorId).toBe('test-across-integrator-id')
    expect(config?.headers?.['Content-Type']).toBeUndefined()
    expect(config?.headers?.Authorization).toBe('Bearer test-across-api-key')
  })

  it('should send 0x0000 native placeholders for ETH to ETH cross-chain Across quotes', async () => {
    await getBridgeQuoteWithFallback(
      '0x0000000000000000000000000000000000000000',
      1,
      '0x0000000000000000000000000000000000000000',
      42161,
      '5000000000000000000',
      DEPOSITOR,
    )

    const [, config] = typedMockAxiosGet.mock.calls[0] ?? []
    expect(config?.params?.inputToken).toBe('0x0000000000000000000000000000000000000000')
    expect(config?.params?.outputToken).toBe('0x0000000000000000000000000000000000000000')
    expect(config?.params?.originChainId).toBe(1)
    expect(config?.params?.destinationChainId).toBe(42161)
  })

  it('should accept Across swapTx targeting origin-chain SpokePool on Arbitrum', async () => {
    const arbSpokePool = resolveSpokePoolAddress(42161)!
    typedMockAxiosGet.mockResolvedValueOnce(
      acrossApprovalResponse({
        expectedOutputAmount: '500000',
        swapTx: {
          to: arbSpokePool,
          data: '0xdeadbeef',
          value: '0',
          chainId: 42161,
          gas: '250000',
        },
      }),
    )

    const quote = await getBridgeQuoteWithFallback(
      USDC_ARB,
      42161,
      '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      1,
      '1000000',
      DEPOSITOR,
    )

    expect(quote.provider).toBe('across')
    expect(quote.transaction?.to).toBe(arbSpokePool)
    expect(quote.transaction?.chainId).toBe(42161)
  })

  it('should drop swapTx when Across returns an unknown contract target', async () => {
    typedMockAxiosGet.mockResolvedValueOnce(
      acrossApprovalResponse({
        swapTx: {
          to: '0x000000000000000000000000000000000000dead',
          data: '0xdeadbeef',
          value: '0',
          chainId: 1,
          gas: '250000',
        },
      }),
    )

    const quote = await getBridgeQuoteWithFallback(
      WETH_MAINNET,
      1,
      USDC_ARB,
      42161,
      '1000000000000000000',
      DEPOSITOR,
    )

    expect(quote.provider).toBe('across')
    expect(quote.outputAmount).toBe('990000000')
    expect(quote.transaction).toBeUndefined()

    const tx = await getBridgeTransactionRequest(
      WETH_MAINNET,
      1,
      USDC_ARB,
      42161,
      '1000000000000000000',
      DEPOSITOR,
    )
    expect(tx).toBeNull()
  })
})
