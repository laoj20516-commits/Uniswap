/**
 * Local synthetic priceHistory must not use non-positive spot prices (aligns with fetchPriceFromLocalData).
 *
 * Run: yarn workspace backend test --testPathPattern="priceHistoryLocalFallback"
 */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import {
  Chain,
  Currency as CurrencyEnum,
  HistoryDuration as HistoryDurationEnum,
} from '../../types/graphql.js'

jest.mock('../../utils/logger.js', () => {
  const logStub = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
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
  }
})

jest.mock('./localDataService.js', () => ({
  __esModule: true,
  getLocalHistoricalPrice: jest.fn(() => []),
  getLocalTokenForLookup: jest.fn(),
  getPoolIdToAddressMap: jest.fn(() => ({} as Record<string, string>)),
}))

import * as localData from './localDataService.js'
import { getTokenPriceHistory } from './tokenMarketService.js'

const getLocalHistoricalPrice = localData.getLocalHistoricalPrice as jest.MockedFunction<
  typeof localData.getLocalHistoricalPrice
>
const getLocalTokenForLookup = localData.getLocalTokenForLookup as jest.MockedFunction<
  typeof localData.getLocalTokenForLookup
>

const savedEnv: Record<string, string | undefined> = {}

beforeEach(() => {
  savedEnv.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED =
    process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED
  process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED = 'false'
  getLocalHistoricalPrice.mockImplementation(() => [])
  getLocalTokenForLookup.mockReset()
})

afterEach(() => {
  if (savedEnv.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === undefined) {
    delete process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED
  } else {
    process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED =
      savedEnv.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED
  }
})

describe('getTokenPriceHistory local synthetic fallback', () => {
  it('should return empty when local market.price.value is 0', async () => {
    getLocalTokenForLookup.mockReturnValue({
      market: { price: { value: 0 } },
    } as any)
    const out = await getTokenPriceHistory(
      Chain.Ethereum,
      '0x8b1484d57abbe239bb280661377363b03c89caea',
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { allowGraphQLFallback: false },
    )
    expect(out).toEqual([])
  })

  it('should return empty when local market.price.value is negative', async () => {
    getLocalTokenForLookup.mockReturnValue({
      market: { price: { value: -1 } },
    } as any)
    const out = await getTokenPriceHistory(
      Chain.Ethereum,
      '0x0000000000000000000000000000000000000001',
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { allowGraphQLFallback: false },
    )
    expect(out).toEqual([])
  })

  it('should synthesize points when local price is positive and historicalPrice.json has no rows', async () => {
    getLocalTokenForLookup.mockReturnValue({
      market: { price: { value: 1.23 } },
    } as any)
    const out = await getTokenPriceHistory(
      Chain.Ethereum,
      '0x0000000000000000000000000000000000000002',
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { allowGraphQLFallback: false },
    )
    expect(out.length).toBeGreaterThanOrEqual(3)
    expect(out.every((p) => p.value === 1.23)).toBe(true)
  })
})
