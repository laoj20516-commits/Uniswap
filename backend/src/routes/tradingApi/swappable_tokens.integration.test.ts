// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严，本文件以集成 mock 为主
/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { validateGetSwappableTokensResponse } from '../../utils/validateTradingApiResponse.js'
import type { GetSwappableTokensResponse } from '../../types/tradingApi.js'
import { SafetyLevel } from '../../types/tradingApi.js'

jest.setTimeout(30_000)

jest.mock('./services/swappableTokensService.js', () => ({
  getSwappableTokensService: jest.fn(),
}))

import * as swappableTokensService from './services/swappableTokensService.js'
import tradingApiRouter from './index.js'

const mockGetSwappableTokensService = swappableTokensService.getSwappableTokensService as jest.MockedFunction<
  typeof swappableTokensService.getSwappableTokensService
>

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

const NATIVE = '0x0000000000000000000000000000000000000000'
const project = {
  logo: { url: 'https://example.com/logo.png' },
  safetyLevel: SafetyLevel.VERIFIED,
  isSpam: false,
}

function token(
  chainId: number,
  address: string,
  symbol: string,
  name: string
): GetSwappableTokensResponse['tokens'][number] {
  return {
    address,
    chainId,
    name,
    symbol,
    decimals: 18,
    project,
  }
}

describe('GET /v1/swappable_tokens integration', () => {
  let app: Express

  beforeEach(() => {
    mockGetSwappableTokensService.mockReset()
    app = createTestApp()
  })

  it('returns 200 with requestId and tokens matching GetSwappableTokensResponse schema', async () => {
    const response: GetSwappableTokensResponse = {
      requestId: 'req-test-1',
      tokens: [
        token(1, NATIVE, 'ETH', 'Ethereum'),
        token(1, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'USDC', 'USD Coin'),
        token(137, NATIVE, 'MATIC', 'Polygon'),
        token(137, '0x2791bca1f2de4661ed88a30c99a7a9449aa84174', 'USDC', 'USD Coin'),
      ],
    }
    mockGetSwappableTokensService.mockResolvedValue(response)

    const res = await request(app)
      .get('/api/trading/v1/swappable_tokens')
      .query({ tokenIn: NATIVE, tokenInChainId: 1 })
      .expect(200)

    const body = res.body as GetSwappableTokensResponse
    expect(body).toHaveProperty('requestId')
    expect(body).toHaveProperty('tokens')
    expect(Array.isArray(body.tokens)).toBe(true)
    expect(body.tokens.length).toBeGreaterThanOrEqual(1)
    expect(body.tokens[0]).toHaveProperty('chainId')
    expect(body.tokens[0]).toHaveProperty('address')
    expect(body.tokens[0]).toHaveProperty('name')
    expect(body.tokens[0]).toHaveProperty('symbol')
    expect(body.tokens[0]).toHaveProperty('decimals')
    expect(body.tokens[0]).toHaveProperty('project')

    expect(() => validateGetSwappableTokensResponse(body)).not.toThrow()
  })

  it('maps token-not-found errors to 404 ResourceNotFound', async () => {
    const missingToken = '0x1111111111111111111111111111111111111111'
    mockGetSwappableTokensService.mockRejectedValue(new Error(`Token not found on-chain: ${missingToken}`))

    const res = await request(app)
      .get('/api/trading/v1/swappable_tokens')
      .query({ tokenIn: missingToken, tokenInChainId: 1 })
      .expect(404)

    expect(res.body).toEqual({
      errorCode: 'ResourceNotFound',
      detail: `Token not found on-chain: ${missingToken}`,
    })
  })

  it('maps invalid tokenInChainId errors to 400 RequestValidationError', async () => {
    mockGetSwappableTokensService.mockRejectedValue(
      new Error('Invalid tokenInChainId: 999999 (chain not found)')
    )

    const res = await request(app)
      .get('/api/trading/v1/swappable_tokens')
      .query({ tokenIn: NATIVE, tokenInChainId: 1 })
      .expect(400)

    expect(res.body).toEqual({
      errorCode: 'RequestValidationError',
      detail: 'Invalid tokenInChainId: 999999 (chain not found)',
    })
  })
})
