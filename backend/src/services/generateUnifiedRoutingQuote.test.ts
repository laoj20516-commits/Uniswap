// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严
/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import type { QuoteRequest, URAQuoteResponse } from './quoteService.types.js'

jest.mock('../utils/logger.js', () => ({
  getLogger: () => ({
    warn: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  }),
}))

jest.mock('./unifiedRoutingQuoteMode.js', () => ({
  getUnifiedRoutingQuoteProvider: jest.fn(),
}))

jest.mock('./officialQuoteParity.js', () => ({
  getUnifiedRoutingQuoteFallbackProvider: jest.fn(),
}))

jest.mock('./quoteAlphaRouter/generateQuoteAlphaRouter.js', () => ({
  generateQuoteAlphaRouter: jest.fn(),
}))

jest.mock('./quoteService.js', () => ({
  generateQuote: jest.fn(),
}))

import * as officialParity from './officialQuoteParity.js'
import * as alphaRouter from './quoteAlphaRouter/generateQuoteAlphaRouter.js'
import * as quoteService from './quoteService.js'
import * as unifiedMode from './unifiedRoutingQuoteMode.js'
import {
  generateUnifiedRoutingQuote,
  generateUnifiedRoutingQuoteAfterOfficialFallback,
  generateUnifiedRoutingQuoteWithProvider,
} from './generateUnifiedRoutingQuote.js'

const mockGetUnifiedRoutingQuoteProvider = unifiedMode.getUnifiedRoutingQuoteProvider as jest.MockedFunction<
  typeof unifiedMode.getUnifiedRoutingQuoteProvider
>
const mockGetUnifiedRoutingQuoteFallbackProvider = officialParity.getUnifiedRoutingQuoteFallbackProvider as jest.MockedFunction<
  typeof officialParity.getUnifiedRoutingQuoteFallbackProvider
>
const mockGenerateQuoteAlphaRouter = alphaRouter.generateQuoteAlphaRouter as jest.MockedFunction<
  typeof alphaRouter.generateQuoteAlphaRouter
>
const mockGenerateQuote = quoteService.generateQuote as jest.MockedFunction<typeof quoteService.generateQuote>

const SAMPLE_REQUEST: QuoteRequest = {
  tokenIn: '0x0000000000000000000000000000000000000000',
  tokenInChainId: 1,
  tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  tokenOutChainId: 1,
  amount: '1000000000000000000',
  type: 'EXACT_INPUT',
  configs: [
    {
      routingType: 'CLASSIC',
      protocols: [],
      recipient: '0x0000000000000000000000000000000000000002',
      enableFeeOnTransferFeeFetching: false,
    },
  ],
}

const OPTIONS = { universalRouterVersion: '2.0' as const }

function makeUraResponse(routing: URAQuoteResponse['routing'] = 'CLASSIC'): URAQuoteResponse {
  return {
    routing,
    quote: {
      requestId: 'req-test',
      quoteId: 'quote-test',
      blockNumber: '1',
      amount: SAMPLE_REQUEST.amount,
      amountDecimals: '18',
      quote: '2000000000',
      quoteDecimals: '6',
      quoteGasAdjusted: '1990000000',
      quoteGasAdjustedDecimals: '6',
      gasUseEstimate: '150000',
      gasUseEstimateUSD: '5',
      gasPriceWei: '30000000000',
      gasUseEstimateQuote: '4500000',
      gasUseEstimateQuoteDecimals: '6',
      // Non-empty executable route so local fallback does not re-escalate to AlphaRouter.
      methodParameters: {
        calldata: '0xabcd',
        value: '0',
        to: '0x68b3465833fb72A7100000000000000000000000',
      },
      route: [
        [
          {
            type: 'v3-pool',
            address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
            tokenIn: { address: 'ETH', chainId: 1, symbol: 'ETH', decimals: '18' },
            tokenOut: {
              address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
              chainId: 1,
              symbol: 'USDC',
              decimals: '6',
            },
            fee: '500',
            liquidity: '1',
            sqrtRatioX96: '1',
            tickCurrent: '1',
            amountIn: '1',
            amountOut: '1',
          },
        ],
      ],
      routeString: 'ETH -> USDC',
    },
    allQuotes: [],
  }
}

describe('generateUnifiedRoutingQuote', () => {
  beforeEach(() => {
    mockGetUnifiedRoutingQuoteProvider.mockReset()
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReset()
    mockGenerateQuoteAlphaRouter.mockReset()
    mockGenerateQuote.mockReset()
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReturnValue('alpha-router')
    mockGenerateQuote.mockResolvedValue(makeUraResponse('CLASSIC'))
    mockGenerateQuoteAlphaRouter.mockResolvedValue(makeUraResponse('CLASSIC'))
  })

  it('delegates to AfterOfficialFallback when provider is proxy-official', async () => {
    mockGetUnifiedRoutingQuoteProvider.mockReturnValue('proxy-official')
    const sorResponse = makeUraResponse('CLASSIC')
    sorResponse.quote.quoteId = 'from-sor'
    mockGenerateQuoteAlphaRouter.mockResolvedValueOnce(sorResponse)

    const result = await generateUnifiedRoutingQuote(SAMPLE_REQUEST, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledWith(SAMPLE_REQUEST, OPTIONS)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
    expect(result.quote.quoteId).toBe('from-sor')
  })

  it('uses alpha-router path when provider is alpha-router', async () => {
    mockGetUnifiedRoutingQuoteProvider.mockReturnValue('alpha-router')
    const sorResponse = makeUraResponse('CLASSIC')
    sorResponse.quote.quoteId = 'alpha-only'
    mockGenerateQuoteAlphaRouter.mockResolvedValueOnce(sorResponse)

    const result = await generateUnifiedRoutingQuote(SAMPLE_REQUEST, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledWith(SAMPLE_REQUEST, OPTIONS)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
    expect(result.quote.quoteId).toBe('alpha-only')
  })

  it('uses local generateQuote when provider is local and route is present', async () => {
    mockGetUnifiedRoutingQuoteProvider.mockReturnValue('local')
    const localResponse = makeUraResponse('CLASSIC')
    localResponse.quote.quoteId = 'local-only'
    localResponse.quote.route = [
      [
        {
          type: 'v3-pool',
          address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
          tokenIn: { address: 'ETH', chainId: 1, symbol: 'ETH', decimals: '18' },
          tokenOut: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chainId: 1, symbol: 'USDC', decimals: '6' },
          fee: '500',
          liquidity: '1',
          sqrtRatioX96: '1',
          tickCurrent: '1',
          amountIn: '1',
          amountOut: '1',
        },
      ],
    ]
    mockGenerateQuote.mockResolvedValueOnce(localResponse)

    const result = await generateUnifiedRoutingQuote(SAMPLE_REQUEST, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).not.toHaveBeenCalled()
    expect(mockGenerateQuote).toHaveBeenCalledWith(SAMPLE_REQUEST, {
      universalRouterVersion: OPTIONS.universalRouterVersion,
      deadlineAt: undefined,
    })
    expect(result.quote.quoteId).toBe('local-only')
  })

  it('should synthesize USD spot via local generateQuote without AlphaRouter', async () => {
    mockGetUnifiedRoutingQuoteProvider.mockReturnValue('alpha-router')
    const usdRequest: QuoteRequest = { ...SAMPLE_REQUEST, isUSDQuote: true }
    const usdResponse = makeUraResponse('CLASSIC')
    usdResponse.quote.quoteId = 'usd-spot'
    usdResponse.quote.route = []
    mockGenerateQuote.mockResolvedValueOnce(usdResponse)

    const result = await generateUnifiedRoutingQuote(usdRequest, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).not.toHaveBeenCalled()
    expect(mockGenerateQuote).toHaveBeenCalledWith(usdRequest, {
      universalRouterVersion: OPTIONS.universalRouterVersion,
      deadlineAt: undefined,
    })
    expect(result.quote.quoteId).toBe('usd-spot')
  })

  it('escalates empty local classic to AlphaRouter when V4/MIXED protocols are enabled', async () => {
    mockGetUnifiedRoutingQuoteProvider.mockReturnValue('local')
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE

    const emptyLocal = makeUraResponse('CLASSIC')
    emptyLocal.quote.quoteId = 'local-empty'
    emptyLocal.quote.quote = '0'
    emptyLocal.quote.route = []
    mockGenerateQuote.mockResolvedValueOnce(emptyLocal)

    const sorResponse = makeUraResponse('CLASSIC')
    sorResponse.quote.quoteId = 'sor-escalated'
    sorResponse.quote.route = [
      [
        {
          type: 'v4-pool',
          address: '0xpool',
          tokenIn: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chainId: 1, symbol: 'USDC', decimals: '6' },
          tokenOut: { address: '0x98a878b1cd98131b271883b390f68d2c90674665', chainId: 1, symbol: 'apxUSD', decimals: '18' },
          fee: '100',
          tickSpacing: '1',
          hooks: '0x0000000000000000000000000000000000000000',
          liquidity: '1',
          sqrtRatioX96: '1',
          tickCurrent: '1',
          amountIn: '1',
          amountOut: '1',
        },
      ],
    ]
    mockGenerateQuoteAlphaRouter.mockResolvedValueOnce(sorResponse)

    const v4Request: QuoteRequest = {
      ...SAMPLE_REQUEST,
      tokenOut: '0x98a878b1cd98131b271883b390f68d2c90674665',
      configs: [
        {
          routingType: 'CLASSIC',
          protocols: ['V2', 'V3', 'V4', 'MIXED'],
          recipient: '0x0000000000000000000000000000000000000002',
          enableFeeOnTransferFeeFetching: false,
        },
      ],
    }

    const result = await generateUnifiedRoutingQuote(v4Request, OPTIONS)

    expect(mockGenerateQuote).toHaveBeenCalledWith(v4Request, {
      universalRouterVersion: OPTIONS.universalRouterVersion,
      deadlineAt: undefined,
    })
    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledWith(
      v4Request,
      expect.objectContaining({
        ...OPTIONS,
        skipLocalFallback: true,
        routeTimeoutMs: expect.any(Number),
      }),
    )
    expect(result.quote.quoteId).toBe('sor-escalated')
  })

  it('should return LIMIT_ORDER without rejecting as missing classic calldata', async () => {
    mockGetUnifiedRoutingQuoteProvider.mockReturnValue('local')
    const limitRequest: QuoteRequest = {
      ...SAMPLE_REQUEST,
      configs: [
        {
          routingType: 'LIMIT_ORDER',
          protocols: ['V2', 'V3', 'V4'],
          recipient: '0x0000000000000000000000000000000000000002',
          enableFeeOnTransferFeeFetching: false,
        },
      ],
    }
    const limitResponse = {
      routing: 'LIMIT_ORDER' as const,
      quote: {
        requestId: 'req-limit',
        quoteId: 'limit-ok',
        encodedOrder: '0xorder',
        orderInfo: {},
        filler: '0x0000000000000000000000000000000000000001',
        startTimeBufferSecs: 0,
        auctionStartMs: 0,
        deadlineBufferSecs: 0,
        slipageTolerance: '0.5',
      },
      allQuotes: [],
    } as unknown as URAQuoteResponse
    mockGenerateQuote.mockResolvedValueOnce(limitResponse)

    const result = await generateUnifiedRoutingQuote(limitRequest, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).not.toHaveBeenCalled()
    expect(result.routing).toBe('LIMIT_ORDER')
    expect((result.quote as { quoteId?: string }).quoteId).toBe('limit-ok')
  })
})

describe('generateUnifiedRoutingQuoteAfterOfficialFallback', () => {
  beforeEach(() => {
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReset()
    mockGenerateQuoteAlphaRouter.mockReset()
    mockGenerateQuote.mockReset()
    mockGenerateQuote.mockResolvedValue(makeUraResponse('CLASSIC'))
    mockGenerateQuoteAlphaRouter.mockResolvedValue(makeUraResponse('CLASSIC'))
  })

  it('returns alpha-router quote when fallback provider is alpha-router and SOR succeeds', async () => {
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReturnValue('alpha-router')
    const sorResponse = makeUraResponse('CLASSIC')
    sorResponse.quote.quoteId = 'sor-success'
    mockGenerateQuoteAlphaRouter.mockResolvedValueOnce(sorResponse)

    const result = await generateUnifiedRoutingQuoteAfterOfficialFallback(SAMPLE_REQUEST, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledWith(SAMPLE_REQUEST, OPTIONS)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
    expect(result.quote.quoteId).toBe('sor-success')
  })

  it('falls back to local generateQuote when alpha-router throws', async () => {
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReturnValue('alpha-router')
    mockGenerateQuoteAlphaRouter.mockRejectedValueOnce(new Error('SOR unavailable'))
    const localResponse = makeUraResponse('CLASSIC')
    localResponse.quote.quoteId = 'local-fallback'
    mockGenerateQuote.mockResolvedValueOnce(localResponse)

    const result = await generateUnifiedRoutingQuoteAfterOfficialFallback(SAMPLE_REQUEST, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledTimes(1)
    expect(mockGenerateQuote).toHaveBeenCalledWith(SAMPLE_REQUEST, { universalRouterVersion: OPTIONS.universalRouterVersion, deadlineAt: undefined })
    expect(result.quote.quoteId).toBe('local-fallback')
  })

  it('skips alpha-router when fallback provider is local', async () => {
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReturnValue('local')
    const localResponse = makeUraResponse('CLASSIC')
    localResponse.quote.quoteId = 'direct-local'
    mockGenerateQuote.mockResolvedValueOnce(localResponse)

    const result = await generateUnifiedRoutingQuoteAfterOfficialFallback(SAMPLE_REQUEST, OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).not.toHaveBeenCalled()
    expect(mockGenerateQuote).toHaveBeenCalledWith(SAMPLE_REQUEST, { universalRouterVersion: OPTIONS.universalRouterVersion, deadlineAt: undefined })
    expect(result.quote.quoteId).toBe('direct-local')
  })
})

describe('generateUnifiedRoutingQuoteWithProvider', () => {
  beforeEach(() => {
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReset()
    mockGenerateQuoteAlphaRouter.mockReset()
    mockGenerateQuote.mockReset()
    mockGetUnifiedRoutingQuoteFallbackProvider.mockReturnValue('alpha-router')
    mockGenerateQuote.mockResolvedValue(makeUraResponse('CLASSIC'))
    mockGenerateQuoteAlphaRouter.mockResolvedValue(makeUraResponse('CLASSIC'))
  })

  it('returns alpha-router quote when provider is alpha-router and SOR succeeds', async () => {
    const sorResponse = makeUraResponse('CLASSIC')
    sorResponse.quote.quoteId = 'with-provider-sor'
    mockGenerateQuoteAlphaRouter.mockResolvedValueOnce(sorResponse)

    const result = await generateUnifiedRoutingQuoteWithProvider(SAMPLE_REQUEST, 'alpha-router', OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledWith(SAMPLE_REQUEST, OPTIONS)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
    expect(result.quote.quoteId).toBe('with-provider-sor')
  })

  it('falls back to local generateQuote when alpha-router throws', async () => {
    mockGenerateQuoteAlphaRouter.mockRejectedValueOnce(new Error('alpha-router timeout'))
    const localResponse = makeUraResponse('CLASSIC')
    localResponse.quote.quoteId = 'with-provider-local'
    mockGenerateQuote.mockResolvedValueOnce(localResponse)

    const result = await generateUnifiedRoutingQuoteWithProvider(SAMPLE_REQUEST, 'alpha-router', OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledTimes(1)
    expect(mockGenerateQuote).toHaveBeenCalledWith(SAMPLE_REQUEST, { universalRouterVersion: OPTIONS.universalRouterVersion, deadlineAt: undefined })
    expect(result.quote.quoteId).toBe('with-provider-local')
  })

  it('should propagate BridgeQuoteUnavailable without re-running local bridge (Trading API deadline)', async () => {
    const { BridgeQuoteUnavailableError } = await import('../constants/bridgeQuote.js')
    const crossChain: QuoteRequest = {
      ...SAMPLE_REQUEST,
      tokenOutChainId: 10,
    }
    mockGenerateQuoteAlphaRouter.mockRejectedValueOnce(new BridgeQuoteUnavailableError())

    await expect(
      generateUnifiedRoutingQuoteWithProvider(crossChain, 'alpha-router', OPTIONS),
    ).rejects.toBeInstanceOf(BridgeQuoteUnavailableError)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
  })

  it('should propagate V4-only SOR failure without empty local classic fallback', async () => {
    const v4Only: QuoteRequest = {
      ...SAMPLE_REQUEST,
      configs: [
        {
          routingType: 'CLASSIC',
          protocols: ['V4'],
          recipient: '0x0000000000000000000000000000000000000002',
          enableFeeOnTransferFeeFetching: false,
        },
      ],
    }
    mockGenerateQuoteAlphaRouter.mockRejectedValueOnce(new Error('AlphaRouter: route timeout after 35000ms'))

    await expect(
      generateUnifiedRoutingQuoteWithProvider(v4Only, 'alpha-router', OPTIONS),
    ).rejects.toThrow(/timeout/)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
  })

  it('uses local generateQuote when provider is local and route is present', async () => {
    const localResponse = makeUraResponse('CLASSIC')
    localResponse.quote.quoteId = 'with-provider-direct'
    localResponse.quote.route = [
      [
        {
          type: 'v3-pool',
          address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
          tokenIn: { address: 'ETH', chainId: 1, symbol: 'ETH', decimals: '18' },
          tokenOut: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chainId: 1, symbol: 'USDC', decimals: '6' },
          fee: '500',
          liquidity: '1',
          sqrtRatioX96: '1',
          tickCurrent: '1',
          amountIn: '1',
          amountOut: '1',
        },
      ],
    ]
    mockGenerateQuote.mockResolvedValueOnce(localResponse)

    const result = await generateUnifiedRoutingQuoteWithProvider(SAMPLE_REQUEST, 'local', OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).not.toHaveBeenCalled()
    expect(mockGenerateQuote).toHaveBeenCalledWith(SAMPLE_REQUEST, { universalRouterVersion: OPTIONS.universalRouterVersion, deadlineAt: undefined })
    expect(result.quote.quoteId).toBe('with-provider-direct')
  })

  it('delegates to AfterOfficialFallback when provider is proxy-official', async () => {
    const sorResponse = makeUraResponse('CLASSIC')
    sorResponse.quote.quoteId = 'proxy-official-chain'
    mockGenerateQuoteAlphaRouter.mockResolvedValueOnce(sorResponse)

    const result = await generateUnifiedRoutingQuoteWithProvider(SAMPLE_REQUEST, 'proxy-official', OPTIONS)

    expect(mockGenerateQuoteAlphaRouter).toHaveBeenCalledWith(SAMPLE_REQUEST, OPTIONS)
    expect(mockGenerateQuote).not.toHaveBeenCalled()
    expect(result.quote.quoteId).toBe('proxy-official-chain')
  })

  it('forwards options to downstream quote generators', async () => {
    const localResponse = makeUraResponse('CLASSIC')
    localResponse.quote.route = [
      [
        {
          type: 'v3-pool',
          address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
          tokenIn: { address: 'ETH', chainId: 1, symbol: 'ETH', decimals: '18' },
          tokenOut: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', chainId: 1, symbol: 'USDC', decimals: '6' },
          fee: '500',
          liquidity: '1',
          sqrtRatioX96: '1',
          tickCurrent: '1',
          amountIn: '1',
          amountOut: '1',
        },
      ],
    ]
    mockGenerateQuote.mockResolvedValueOnce(localResponse)
    await generateUnifiedRoutingQuoteWithProvider(SAMPLE_REQUEST, 'local', OPTIONS)

    expect(mockGenerateQuote).toHaveBeenCalledWith(SAMPLE_REQUEST, { universalRouterVersion: OPTIONS.universalRouterVersion, deadlineAt: undefined })
  })
})
