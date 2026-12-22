/**
 * SOR 寻路 + resolveCurrencyForAlphaRouter 闭环：exotic token decimals 与 methodParameters 回填。
 * AlphaRouter / RPC 走 mock；currency 解析与 generateQuoteAlphaRouter 生产路径一致。
 */
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { isToken } from '@laotl5342/sdk-core'

const UNKNOWN_ERC20 = '0x1111111111111111111111111111111111111111'
const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

const getTokenInfoMock = jest.fn<(token: string, chainId: number) => Promise<{ decimals: number; symbol: string; name: string }>>()

jest.mock('@uniswap/smart-order-router', () => {
  const actual = jest.requireActual('@uniswap/smart-order-router') as Record<string, unknown>
  const mockRoute = jest.fn()
  return {
    ...actual,
    AlphaRouter: class AlphaRouter {
      route(...args: any[]) {
        return mockRoute(...args)
      }
    },
    __testMockAlphaRoute: mockRoute,
  }
})

jest.mock('@uniswap/smart-order-router/build/main/routers/alpha-router/config.js', () => ({
  DEFAULT_ROUTING_CONFIG_BY_CHAIN: () => ({}),
}))

jest.mock('../../utils/rpc.js', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createAlphaRouterRpcModuleMock } = require('../../test/helpers/createAlphaRouterRpcModuleMock.js') as {
    createAlphaRouterRpcModuleMock: () => Record<string, unknown>
  }
  return createAlphaRouterRpcModuleMock()
})

jest.mock('../../utils/logger.js', () => {
  const logStub = {
    info: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    error: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
  }
  return {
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

jest.mock('../quoteService.js', () => ({
  generateQuote: jest.fn(),
  sanitizeRouteTokenDecimals: (x: unknown) => x,
  computeClassicMarketPrice: () => ({ pricePerBaseUnitRaw: '1' }),
}))

jest.mock('../quoteService.blockchain.js', () => ({
  getTokenInfo: (token: string, chainId: number) => getTokenInfoMock(token, chainId),
}))

jest.mock('../quoteService.calculations.js', () => ({
  computeMidPriceFormatted: () => '1',
}))

jest.mock('../quoteService.portion.js', () => {
  const actual = jest.requireActual('../quoteService.portion.js') as Record<string, unknown>
  return {
    ...actual,
    computeClassicPortionFields: () => ({}),
  }
})

jest.mock('../hash-helpers.js', () => ({
  generateRequestId: () => 'rid-exotic',
}))

jest.mock('../quoteService.orderUtils.js', () => ({
  generateQuoteId: () => 'qid-exotic',
  generateLimitOrderQuote: jest.fn(),
}))

jest.mock('./sorSwapRouteToUraRoute.js', () => ({
  sorSwapRouteToUraRoute: () => ({
    route: [
      [
        {
          type: 'v3-pool',
          address: '0xpool',
          tokenIn: { address: UNKNOWN_ERC20, chainId: 1, decimals: 9, symbol: 'EXOTIC' },
          tokenOut: { address: WETH_MAINNET, chainId: 1, decimals: 18, symbol: 'WETH' },
        },
      ],
    ],
    routeString: 'v3',
  }),
}))

const mockGetSwapRouteFromClassicQuote = jest.fn()
const mockMapSwapRouteToClassicQuoteFields = jest.fn()

jest.mock('../alphaRouterQuoteService.js', () => ({
  getSwapRouteFromClassicQuote: (...args: any[]) => mockGetSwapRouteFromClassicQuote(...args),
  mapSwapRouteToClassicQuoteFields: (...args: any[]) => mockMapSwapRouteToClassicQuoteFields(...args),
}))

jest.mock('../swapRouterEncodeService.js', () => ({
  encodeSwapRouter02FromClassicQuote: jest.fn().mockResolvedValue(null),
  ensureClassicQuoteMethodParametersTo: jest.fn((quote: { methodParameters?: unknown }) => {
    if (quote.methodParameters && typeof quote.methodParameters === 'object') {
      const mp = quote.methodParameters as { to?: string; calldata?: string; value?: string }
      if (!mp.to?.trim()) {
        mp.to = '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45'
      }
    }
  }),
}))

import {
  generateQuoteAlphaRouter,
  teardownAlphaRouter,
} from './generateQuoteAlphaRouter.js'

const mockRoute = jest.mocked(
  jest.requireMock('@uniswap/smart-order-router') as { __testMockAlphaRoute: jest.Mock },
).__testMockAlphaRoute

function sorSuccessPayload(quoteOut: string) {
  return {
    quote: { quotient: { toString: () => quoteOut } },
    quoteGasAdjusted: { quotient: { toString: () => quoteOut } },
    trade: { priceImpact: { toFixed: () => '0.01' } },
    estimatedGasUsed: { toString: () => '210000' },
    estimatedGasUsedQuoteToken: { quotient: { toString: () => '5000' } },
    estimatedGasUsedUSD: { toExact: () => '2.5' },
    gasPriceWei: { toString: () => '30000000000' },
    blockNumber: { toString: () => '12345678' },
    route: [],
    hitsCachedRoute: false,
  }
}

describe('generateQuoteAlphaRouter resolveCurrency integration', () => {
  beforeEach(async () => {
    mockRoute.mockReset()
    getTokenInfoMock.mockReset()
    mockGetSwapRouteFromClassicQuote.mockReset()
    mockMapSwapRouteToClassicQuoteFields.mockReset()
    await teardownAlphaRouter()
    getTokenInfoMock.mockResolvedValue({ decimals: 9, symbol: 'EXOTIC', name: 'Exotic Nine' })
    mockGetSwapRouteFromClassicQuote.mockResolvedValue({
      methodParameters: { calldata: '0xabc', value: '0', to: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45' },
    })
    mockMapSwapRouteToClassicQuoteFields.mockReturnValue({
      blockNumber: '12345678',
      gasPriceWei: '30000000000',
      gasUseEstimate: '210000',
      quoteGasAdjusted: '2000000000',
      gasUseEstimateQuote: '5000',
      gasUseEstimateQuoteDecimals: '18',
      methodParameters: { calldata: '0xabc', value: '0', to: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45' },
    })
  })

  afterEach(async () => {
    await teardownAlphaRouter()
  })

  it('should apply exotic token decimals from getTokenInfo when building SOR CurrencyAmount', async () => {
    mockRoute.mockResolvedValue(sorSuccessPayload('2000000000'))

    const req = {
      tokenIn: UNKNOWN_ERC20,
      tokenInChainId: 1,
      tokenOut: WETH_MAINNET,
      tokenOutChainId: 1,
      amount: '1000000000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'CLASSIC' }],
      intent: 'swap',
    } as any

    const out = await generateQuoteAlphaRouter(req)
    expect(out.routing).toBe('CLASSIC')
    expect(getTokenInfoMock).toHaveBeenCalledWith(
      expect.stringMatching(/^0x1111111111111111111111111111111111111111$/i),
      1,
    )

    const classic = out.quote as { amountDecimals?: string; quoteDecimals?: string }
    expect(classic.amountDecimals).toBe('9')
    expect(classic.quoteDecimals).toBe('18')

    const amountArg = mockRoute.mock.calls[0]?.[0]
    expect(amountArg).toBeDefined()
    expect(amountArg.currency).toBeDefined()
    expect(isToken(amountArg.currency)).toBe(true)
    if (isToken(amountArg.currency)) {
      expect(amountArg.currency.decimals).toBe(9)
      expect(amountArg.currency.symbol).toBe('EXOTIC')
    }
  })

  it('should enrich SOR classic quote with methodParameters via alphaRouterQuoteService', async () => {
    mockRoute.mockResolvedValue(sorSuccessPayload('2000000000'))

    const req = {
      tokenIn: UNKNOWN_ERC20,
      tokenInChainId: 1,
      tokenOut: WETH_MAINNET,
      tokenOutChainId: 1,
      amount: '1000000000',
      type: 'EXACT_INPUT',
      configs: [{ routingType: 'CLASSIC' }],
      intent: 'swap',
    } as any

    const out = await generateQuoteAlphaRouter(req)
    const classic = out.quote as {
      methodParameters?: { calldata?: string; to?: string }
      gasUseEstimate?: string
    }

    expect(mockGetSwapRouteFromClassicQuote).toHaveBeenCalled()
    expect(classic.methodParameters?.calldata).toBe('0xabc')
    expect(classic.methodParameters?.to).toBe('0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45')
    expect(classic.gasUseEstimate).toBe('210000')
  })
})
