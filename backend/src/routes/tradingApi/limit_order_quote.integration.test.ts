// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严，本文件以集成 mock 为主
/**
 * Integration tests for POST /v1/limit_order_quote.
 * Asserts 200 response with encodedOrder non-empty and orderInfo.reactor non-zero.
 * Uses real generateEncodedOrder (via @laotl5342/ethers-lib-utils) and real nonce/encoding.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import type { ClassicQuoteData, LimitOrderQuoteData } from '../../services/quoteService.types.js'
import type { LimitOrderQuoteResponse } from '../../types/tradingApi.js'

let tradingApiRouter: typeof import('./index.js').default
let mockGenerateQuote: jest.Mock
let mockGetTokenInfo: jest.Mock
let mockGenerateLimitOrderQuote: jest.Mock
let mockGetChainAddresses: jest.Mock

beforeAll(async () => {
  mockGenerateQuote = jest.fn()
  mockGetTokenInfo = jest.fn()
  mockGenerateLimitOrderQuote = jest.fn()
  mockGetChainAddresses = jest.fn()

  const blockchainActual = await import('../../services/quoteService.blockchain.js')
  const orderUtilsActual = await import('../../services/quoteService.orderUtils.js')
  const addressesActual = await import('../../services/quoteService.addresses.js')

  await jest.unstable_mockModule('../../services/quoteService.js', () => ({
    generateQuote: mockGenerateQuote,
  }))

  await jest.unstable_mockModule('../../services/quoteService.blockchain.js', () => ({
    __esModule: true,
    ...blockchainActual,
    getTokenInfo: mockGetTokenInfo,
  }))

  await jest.unstable_mockModule('../../services/quoteService.orderUtils.js', () => ({
    __esModule: true,
    ...orderUtilsActual,
    generateLimitOrderQuote: mockGenerateLimitOrderQuote,
  }))

  await jest.unstable_mockModule('../../services/quoteService.addresses.js', () => ({
    __esModule: true,
    ...addressesActual,
    getChainAddresses: mockGetChainAddresses,
  }))

  ;({ default: tradingApiRouter } = await import('./index.js'))
})

const MOCK_REACTOR = '0x6000da47483062A0D734Ba3dc7576Ce6A0B645C4'
const MOCK_PERMIT2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3'
const SWAPPER = '0x0000000000000000000000000000000000000002'
// Mainnet (chainId 1)
const TOKEN_IN = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const TOKEN_OUT = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
// Arbitrum One (chainId 42161)
const TOKEN_IN_ARB = '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1'
const TOKEN_OUT_ARB = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'
const MOCK_REACTOR_ARB = '0x0000000000000000000000000000000000000003'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describe('POST /v1/limit_order_quote integration', () => {
  let app: Express

  beforeEach(() => {
    app = createTestApp()
    mockGenerateQuote.mockReset()
    mockGetTokenInfo.mockReset()
    mockGenerateLimitOrderQuote.mockReset()
    mockGetChainAddresses.mockReset()

    const classicQuote: ClassicQuoteData = {
      requestId: 'req-classic-1',
      blockNumber: '18000000',
      amount: '1000000000000000000',
      amountDecimals: '1',
      quote: '2000000000',
      quoteDecimals: '2000',
      quoteGasAdjusted: '1990000000',
      quoteGasAdjustedDecimals: '1990',
      route: [[]],
      routeString: 'WETH/USDC',
    }
    mockGenerateQuote.mockResolvedValue({ routing: 'CLASSIC', quote: classicQuote })

    mockGetTokenInfo.mockImplementation((token: string) =>
      Promise.resolve({ decimals: token === TOKEN_OUT || token === TOKEN_OUT_ARB ? 6 : 18 })
    )

    const limitOrderQuote: LimitOrderQuoteData = {
      requestId: 'req-limit-1',
      quoteId: 'quote-limit-1',
      chainId: 1,
      swapper: SWAPPER,
      input: {
        token: TOKEN_IN,
        amount: '1000000000000000000',
        decimals: '18',
      },
      output: {
        token: TOKEN_OUT,
        amount: '2000000000',
        decimals: '6',
      },
      tradeType: 'EXACT_INPUT',
      limitPrice: '2000',
    }
    mockGenerateLimitOrderQuote.mockResolvedValue(limitOrderQuote)

    mockGetChainAddresses.mockResolvedValue({
      reactor: MOCK_REACTOR,
      permit2Address: MOCK_PERMIT2,
    })
  })

  it('returns 200 with encodedOrder non-empty and orderInfo.reactor non-zero', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })
      .expect(200)

    const body = res.body as LimitOrderQuoteResponse

    expect(body).toHaveProperty('requestId')
    expect(body).toHaveProperty('routing')
    expect(body.routing).toBe('LIMIT_ORDER')
    expect(body).toHaveProperty('quote')
    expect(body.quote).toHaveProperty('encodedOrder')
    expect(body.quote).toHaveProperty('orderInfo')

    expect(body.quote.encodedOrder).toBeDefined()
    expect(typeof body.quote.encodedOrder).toBe('string')
    expect(body.quote.encodedOrder.length).toBeGreaterThan(0)
    expect(body.quote.encodedOrder).toMatch(/^0x[a-fA-F0-9]+$/)

    expect(body.quote.orderInfo.reactor).toBeDefined()
    expect(typeof body.quote.orderInfo.reactor).toBe('string')
    expect(body.quote.orderInfo.reactor).not.toEqual('0x0000000000000000000000000000000000000000')
    expect(body.quote.orderInfo.reactor).toBe(MOCK_REACTOR)
  })

  it('returns 400 when required fields are missing', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
      })

    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('returns 400 when amount is "0"', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '0',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
    expect(res.body.detail).toBeDefined()
    expect(String(res.body.detail)).toMatch(/positive integer string|amount/i)
  })

  it('returns 400 when amount is not a non-negative integer string', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1.5',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('returns 400 when tokenIn is not a valid address', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: 'not-an-address',
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('returns 500 when classic quote is not CLASSIC routing', async () => {
    mockGenerateQuote.mockResolvedValueOnce({
      routing: 'DUTCH_V2',
      quote: { orderInfo: {} },
    })

    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(500)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('QuoteGenerationError')
    expect(String(res.body.detail)).toMatch(/classic quote/i)
  })

  it('returns 500 when generateLimitOrderQuote throws', async () => {
    mockGenerateLimitOrderQuote.mockRejectedValueOnce(new Error('Limit order unsupported for chain'))

    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(500)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('QuoteGenerationError')
    expect(res.body.detail).toMatch(/Limit order unsupported for chain/)
  })

  it('returns 500 when limit order quote has missing input or output', async () => {
    mockGenerateLimitOrderQuote.mockResolvedValueOnce({
      requestId: 'req-missing',
      chainId: 1,
      swapper: SWAPPER,
      input: undefined,
      output: undefined,
      tradeType: 'EXACT_INPUT',
      limitPrice: '2000',
    })

    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(500)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('QuoteGenerationError')
    expect(String(res.body.detail)).toMatch(/missing input or output/i)
  })

  it('returns 500 when getChainAddresses rejects', async () => {
    mockGetChainAddresses.mockRejectedValueOnce(new Error('Unsupported chain 999'))

    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })

    expect(res.status).toBe(500)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('QuoteGenerationError')
    expect(res.body.detail).toMatch(/Unsupported chain 999/)
  })

  it('returns 200 for different chain (Arbitrum) with correct reactor and encodedOrder', async () => {
    mockGetChainAddresses.mockResolvedValueOnce({
      reactor: MOCK_REACTOR_ARB,
      permit2Address: MOCK_PERMIT2,
    })
    mockGenerateLimitOrderQuote.mockResolvedValueOnce({
      requestId: 'req-arb-1',
      quoteId: 'quote-arb-1',
      chainId: 42161,
      swapper: SWAPPER,
      input: {
        token: TOKEN_IN_ARB,
        amount: '1000000000000000000',
        decimals: '18',
      },
      output: {
        token: TOKEN_OUT_ARB,
        amount: '2000000000',
        decimals: '6',
      },
      tradeType: 'EXACT_INPUT',
      limitPrice: '2000',
    })

    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN_ARB,
        tokenOut: TOKEN_OUT_ARB,
        tokenInChainId: 42161,
        tokenOutChainId: 42161,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
      })
      .expect(200)

    const body = res.body as LimitOrderQuoteResponse
    expect(body.routing).toBe('LIMIT_ORDER')
    expect(body.quote.encodedOrder).toBeDefined()
    expect(body.quote.encodedOrder.length).toBeGreaterThan(0)
    expect(body.quote.encodedOrder).toMatch(/^0x[a-fA-F0-9]+$/)
    expect(body.quote.orderInfo.reactor).toBe(MOCK_REACTOR_ARB)
    expect(body.quote.orderInfo.chainId).toBe(42161)
    expect(body.quote.orderInfo.input.token).toBe(TOKEN_IN_ARB)
    expect(body.quote.orderInfo.outputs[0].token).toBe(TOKEN_OUT_ARB)
  })

  it('returns 200 for EXACT_OUTPUT type with encodedOrder and reactor', async () => {
    mockGenerateLimitOrderQuote.mockResolvedValueOnce({
      requestId: 'req-exact-out',
      quoteId: 'quote-exact-out',
      chainId: 1,
      swapper: SWAPPER,
      input: {
        token: TOKEN_IN,
        amount: '500000000000000000',
        decimals: '18',
      },
      output: {
        token: TOKEN_OUT,
        amount: '1000000000',
        decimals: '6',
      },
      tradeType: 'EXACT_OUTPUT',
      limitPrice: '2000',
    })

    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000',
        type: 'EXACT_OUTPUT',
        swapper: SWAPPER,
      })
      .expect(200)

    const body = res.body as LimitOrderQuoteResponse
    expect(body.routing).toBe('LIMIT_ORDER')
    expect(body.quote.encodedOrder).toBeDefined()
    expect(body.quote.encodedOrder.length).toBeGreaterThan(0)
    expect(body.quote.orderInfo.reactor).toBe(MOCK_REACTOR)
  })

  it('returns 200 and uses request orderDeadline when valid (future unix seconds)', async () => {
    const oneHourFromNow = Math.floor(Date.now() / 1000) + 3600
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
        orderDeadline: oneHourFromNow,
      })
      .expect(200)

    const body = res.body as LimitOrderQuoteResponse
    expect(body.routing).toBe('LIMIT_ORDER')
    expect(body.quote.orderInfo).toHaveProperty('deadline')
    expect(body.quote.orderInfo.deadline).toBe(oneHourFromNow)
  })

  it('returns 400 when orderDeadline is in the past', async () => {
    const pastDeadline = 1
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
        orderDeadline: pastDeadline,
      })

    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
    expect(res.body.detail).toBeDefined()
    expect(String(res.body.detail)).toMatch(/deadline|future/i)
  })

  it('returns 400 when orderDeadline exceeds max allowed (e.g. 4 days from now)', async () => {
    const fourDaysFromNow = Math.floor(Date.now() / 1000) + 4 * 86400
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({
        tokenIn: TOKEN_IN,
        tokenOut: TOKEN_OUT,
        tokenInChainId: 1,
        tokenOutChainId: 1,
        amount: '1000000000000000000',
        type: 'EXACT_INPUT',
        swapper: SWAPPER,
        orderDeadline: fourDaysFromNow,
      })

    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
    expect(res.body.detail).toBeDefined()
    expect(String(res.body.detail)).toMatch(/deadline|exceed|days/i)
  })
})
