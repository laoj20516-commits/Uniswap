/**
 * Classic GET /api/quote 异步校验：与 routing-api E2E（同符号+同地址）对齐。
 */
import { describe, expect, it, jest, beforeEach } from '@jest/globals'
import { validateRoutingApiClassicGetQuoteAsync } from './routingApiClassicQuoteValidation.js'
import * as quoteDataService from '../services/quoteDataService.js'

jest.mock('../services/quoteDataService.js', () => ({
  getTokenInfoForQuote: jest.fn(),
  resolveQuoteTokenRef: jest.fn(),
}))

const mockGetTokenInfo = jest.mocked(quoteDataService.getTokenInfoForQuote)
const mockResolveRef = jest.mocked(quoteDataService.resolveQuoteTokenRef)

describe('validateRoutingApiClassicGetQuoteAsync', () => {
  beforeEach(() => {
    mockGetTokenInfo.mockReset()
    mockResolveRef.mockReset()
  })

  it('returns TOKEN_IN_OUT_SAME when tokenIn symbol resolves to same address as tokenOut', async () => {
    mockGetTokenInfo.mockResolvedValue({ decimals: 6, symbol: 'USDT', name: 'Tether USD' })
    const usdt = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
    mockResolveRef
      .mockResolvedValueOnce({ type: 'erc20', address: usdt })
      .mockResolvedValueOnce({ type: 'erc20', address: usdt })

    const err = await validateRoutingApiClassicGetQuoteAsync('USDT', usdt, 1)

    expect(err).toEqual({
      status: 400,
      body: { errorCode: 'TOKEN_IN_OUT_SAME', detail: 'tokenIn and tokenOut must be different' },
    })
  })
})
