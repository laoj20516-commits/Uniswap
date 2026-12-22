/**
 * getTokenPriceUSDForQuote upstream TokenSpotPrice fallback when local derivedETH is missing.
 *
 * Run: yarn workspace backend test --testPathPattern="getTokenPriceUSDForQuote.upstream"
 */

import { describe, expect, it, jest } from '@jest/globals'

jest.mock('../utils/logger.js', () => {
  const logStub = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  return { __esModule: true, default: logStub, getLogger: () => logStub }
})

jest.mock('../graphql/services/currencyService.js', () => ({
  getPriceInUsdFromChainAndAddress: jest.fn(async () => null),
  getBundle: jest.fn(async () => ({ ethPriceUSD: '3000' })),
}))

jest.mock('./quoteDataService.js', () => ({
  resolveQuoteTokenRef: jest.fn(async () => ({
    type: 'erc20',
    address: '0x4fa7c69a7b69f8bc48233024d546bc299d6b03bf',
  })),
}))

jest.mock('../graphql/services/convertDataApiService.js', () => ({
  resolveDerivedETH: jest.fn(async () => 0),
}))

jest.mock('../graphql/services/upstreamTokenSpotPriceGateway.js', () => ({
  __esModule: true,
  fetchUsdSpotPriceFromUpstreamGateway: async () => 0.88,
}))

import { getTokenPriceUSDForQuote } from './quoteService.blockchain.js'

describe('getTokenPriceUSDForQuote upstream fallback', () => {
  it('should use official TokenSpotPrice when local USD and derivedETH are missing', async () => {
    const price = await getTokenPriceUSDForQuote(
      56,
      '0x4fa7c69a7b69f8bc48233024d546bc299d6b03bf',
    )

    expect(price).toBe(0.88)
  })
})
