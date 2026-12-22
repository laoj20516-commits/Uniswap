/**
 * Classic GET /api/quote：query 解析、Routing API 形状 JSON、handler 与 generateUnifiedClassicQuote 衔接。
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { Request, Response } from 'express'
import type { ClassicQuoteData, URAQuoteResponse } from '../services/quoteService.types.js'

jest.mock('../services/unifiedClassicQuote.js', () => ({
  generateUnifiedClassicQuote: jest.fn(),
}))

jest.mock('./rpcProxy.js', () => ({
  normalizeChainIdFromRequest: jest.fn((raw: unknown) => {
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : 1
  }),
}))

jest.mock('../utils/logger.js', () => ({
  getLogger: () => ({
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
  }),
}))

import { generateUnifiedClassicQuote } from '../services/unifiedClassicQuote.js'
import {
  classicToRoutingApiQuoteJson,
  handleRoutingApiClassicGetQuote,
  parseClassicProtocolsParam,
} from './routingApiClassicGetQuote.js'

const mockGenerateUnifiedClassicQuote = jest.mocked(generateUnifiedClassicQuote)

function minimalClassic(overrides: Partial<ClassicQuoteData> = {}): ClassicQuoteData {
  return {
    blockNumber: '19000000',
    amount: '1000000',
    amountDecimals: '6',
    quote: '999000',
    quoteDecimals: '6',
    quoteGasAdjusted: '998000',
    quoteGasAdjustedDecimals: '6',
    quoteGasAndPortionAdjusted: '998000',
    quoteGasAndPortionAdjustedDecimals: '6',
    route: [],
    routeString: '',
    gasUseEstimate: '210000',
    gasPriceWei: '1000000000',
    gasUseEstimateQuote: '1000',
    gasUseEstimateQuoteDecimals: '6',
    ...overrides,
  }
}

describe('parseClassicProtocolsParam', () => {
  it('should default to V2 V3 MIXED when empty', () => {
    expect(parseClassicProtocolsParam('')).toEqual(['V2', 'V3', 'MIXED'])
    expect(parseClassicProtocolsParam(undefined)).toEqual(['V2', 'V3', 'MIXED'])
  })

  it('should parse comma-separated protocols and ignore unknown', () => {
    expect(parseClassicProtocolsParam('v2,v4,mixed,unknown')).toEqual(['V2', 'V4', 'MIXED'])
  })

  it('should join array query into string and parse', () => {
    expect(parseClassicProtocolsParam(['v3', 'v2'])).toEqual(['V3', 'V2'])
  })

  it('should default when all tokens invalid', () => {
    expect(parseClassicProtocolsParam('foo,bar')).toEqual(['V2', 'V3', 'MIXED'])
  })
})

describe('classicToRoutingApiQuoteJson', () => {
  it('should map amountDecimals/quote*Decimals to human exact strings like Routing API Lambda', () => {
    const json = classicToRoutingApiQuoteJson(minimalClassic())
    expect(json.amount).toBe('1000000')
    expect(json.amountDecimals).toBe('1.0')
    expect(json.quoteDecimals).toBe('0.999')
    expect(json.quoteGasAdjustedDecimals).toBe('0.998')
    expect(json.gasUseEstimateQuoteDecimals).toBe('0.001')
  })

  it('should omit methodParameters when calldata/value missing', () => {
    const json = classicToRoutingApiQuoteJson(minimalClassic({ methodParameters: undefined }))
    expect(json.methodParameters).toBeUndefined()
  })

  it('should include methodParameters with to filled from SwapRouter02 when absent', () => {
    const classic = minimalClassic({
      chainId: 1,
      methodParameters: { calldata: '0xabc', value: '0' },
    })
    const json = classicToRoutingApiQuoteJson(classic)
    expect(json.methodParameters).toBeDefined()
    const mp = json.methodParameters as { calldata: string; value: string; to: string }
    expect(mp.calldata).toBe('0xabc')
    expect(mp.value).toBe('0')
    expect(mp.to).toMatch(/^0x[a-fA-F0-9]{40}$/)
  })

  it('should prefer v4 router address for to when methodParameters lacks to', () => {
    const v4 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const classic = minimalClassic({
      methodParameters: { calldata: '0x01', value: '0' },
      v4Router: { calldata: '0x', value: '0', routerAddress: v4 },
    })
    const json = classicToRoutingApiQuoteJson(classic)
    expect((json.methodParameters as { to: string }).to).toBe(v4)
  })

  it('should pass through pre-set gasUseEstimateGasToken fields', () => {
    const json = classicToRoutingApiQuoteJson(
      minimalClassic({
        gasUseEstimateGasToken: '500000000000000000',
        gasUseEstimateGasTokenDecimals: '18',
      }),
    )
    expect(json.gasUseEstimateGasToken).toBe('500000000000000000')
    expect(json.gasUseEstimateGasTokenDecimals).toBe('0.5')
  })

  it('should derive gas token fields from gasUseEstimate and gasPriceWei when not pre-set', () => {
    const json = classicToRoutingApiQuoteJson(
      minimalClassic({
        gasUseEstimate: '2',
        gasPriceWei: '3',
        gasUseEstimateGasToken: undefined,
        gasUseEstimateGasTokenDecimals: undefined,
      }),
    )
    expect(json.gasUseEstimateGasToken).toBe('6')
    expect(json.gasUseEstimateGasTokenDecimals).toBe('0.000000000000000006')
  })
})

describe('handleRoutingApiClassicGetQuote', () => {
  let req: Partial<Request>
  let res: { status: jest.Mock; json: jest.Mock }

  beforeEach(() => {
    mockGenerateUnifiedClassicQuote.mockReset()
    req = {
      query: {},
      get: jest.fn().mockReturnValue(undefined) as unknown as import('express').Request['get'],
    }
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    }
  })

  it('should return 400 when required query params missing (Routing API Joi parity)', async () => {
    req.query = { tokenInAddress: '0x1', tokenOutAddress: '0x2' }
    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)
    expect(res.status).toHaveBeenCalledWith(400)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        errorCode: 'VALIDATION_ERROR',
        detail: '"tokenInChainId" is required',
      }),
    )
  })

  it('should return 502 when generateUnifiedClassicQuote does not return CLASSIC', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1000000',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactIn',
    }
    mockGenerateUnifiedClassicQuote.mockResolvedValueOnce({
      routing: 'DUTCH_LIMIT',
      quote: {},
      allQuotes: [],
    } as unknown as URAQuoteResponse)

    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)
    expect(res.status).toHaveBeenCalledWith(502)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ errorCode: 'NO_CLASSIC_QUOTE' }))
  })

  it('should return 200 with routing-api shaped body', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1000000',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactIn',
      protocols: 'v3,v2',
      slippageTolerance: '50',
      deadline: '360',
    }
    const classic = minimalClassic({
      quoteId: 'q-1',
      methodParameters: { calldata: '0xaa', value: '0', to: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45' },
    })
    mockGenerateUnifiedClassicQuote.mockResolvedValueOnce({
      routing: 'CLASSIC',
      quote: classic,
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    })

    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)

    expect(mockGenerateUnifiedClassicQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenIn: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        type: 'EXACT_INPUT',
        configs: [{ routingType: 'CLASSIC', protocols: ['V3', 'V2'] }],
      }),
      expect.objectContaining({ universalRouterVersion: '2.0' }),
    )
    expect(res.status).toHaveBeenCalledWith(200)
    const body = res.json.mock.calls[0][0] as Record<string, unknown>
    expect(body.quoteId).toBe('q-1')
    expect(body.methodParameters).toBeDefined()
    expect(body.hitsCachedRoutes).toBe(true)
  })

  it('should set hitsCachedRoutes false when only one protocol is requested (matches routing-api E2E)', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1000000',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactIn',
      protocols: 'v2',
      slippageTolerance: '50',
      deadline: '360',
    }
    mockGenerateUnifiedClassicQuote.mockResolvedValueOnce({
      routing: 'CLASSIC',
      quote: minimalClassic(),
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    })

    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)

    expect(res.status).toHaveBeenCalledWith(200)
    const body = res.json.mock.calls[0][0] as Record<string, unknown>
    expect(body.hitsCachedRoutes).toBe(false)
  })

  it('should omit methodParameters but still set hitsCachedRoutes when slippage/deadline absent (quote-only)', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1000000',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactIn',
      protocols: 'v3,v2',
    }
    const classic = minimalClassic({
      quoteId: 'q-2',
      methodParameters: { calldata: '0xaa', value: '0', to: '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45' },
    })
    mockGenerateUnifiedClassicQuote.mockResolvedValueOnce({
      routing: 'CLASSIC',
      quote: classic,
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    })

    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)

    expect(res.status).toHaveBeenCalledWith(200)
    const body = res.json.mock.calls[0][0] as Record<string, unknown>
    expect(body.methodParameters).toBeUndefined()
    expect(body.hitsCachedRoutes).toBe(true)
  })

  it('should pass gasPriceWei query string to generateUnifiedClassicQuote for E2E parity', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1000000',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactIn',
      protocols: 'v3,v2',
      gasPriceWei: '60000000000',
    }
    mockGenerateUnifiedClassicQuote.mockResolvedValueOnce({
      routing: 'CLASSIC',
      quote: minimalClassic(),
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    })

    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)

    expect(mockGenerateUnifiedClassicQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        gasPriceWei: '60000000000',
      }),
      expect.anything(),
    )
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('should map exactOut type to EXACT_OUTPUT', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactOut',
    }
    mockGenerateUnifiedClassicQuote.mockResolvedValueOnce({
      routing: 'CLASSIC',
      quote: minimalClassic(),
      classicRouteEndpointsUseWrappedNative: true,
      allQuotes: [],
    })
    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)
    expect(mockGenerateUnifiedClassicQuote).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'EXACT_OUTPUT' }),
      expect.anything(),
    )
  })

  it('should return 500 when generateUnifiedClassicQuote throws', async () => {
    req.query = {
      tokenInAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokenOutAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
      amount: '1',
      tokenInChainId: '1',
      tokenOutChainId: '1',
      type: 'exactIn',
    }
    mockGenerateUnifiedClassicQuote.mockRejectedValueOnce(new Error('boom'))
    await handleRoutingApiClassicGetQuote(req as Request, res as unknown as Response)
    expect(res.status).toHaveBeenCalledWith(500)
  })
})
