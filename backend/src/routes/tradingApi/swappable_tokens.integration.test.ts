/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toBeDefined: () => void
  toEqual: (expected: any) => void
  toHaveProperty: (prop: string) => void
  toContain: (item: any) => void
  toHaveLength: (n: number) => void
  toBeGreaterThanOrEqual: (n: number) => void
  not: { toThrow: () => void }
}
declare const jest: { fn: () => any; mock: (moduleName: string, factory: () => any) => void; Mock: new (...args: any[]) => any }
declare const beforeEach: (fn: () => void | Promise<void>) => void

jest.mock('./services/swappableTokensService.js', () => ({
  getSwappableTokensService: jest.fn(),
}))

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { validateGetSwappableTokensResponse } from '../../utils/validateTradingApiResponse.js'
import type { GetSwappableTokensResponse } from '../../types/tradingApi.js'
import { SafetyLevel } from '../../types/tradingApi.js'
import { getSwappableTokensService } from './services/swappableTokensService.js'
import tradingApiRouter from './index.js'

const mockGetSwappableTokensService = getSwappableTokensService as jest.Mock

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
})
