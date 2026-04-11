/**
 * Local synthetic priceHistory must not use non-positive spot prices (aligns with fetchPriceFromLocalData).
 *
 * Run: yarn workspace backend test --testPathPattern="priceHistoryLocalFallback"
 */

import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import {
  Chain,
  Currency as CurrencyEnum,
  HistoryDuration as HistoryDurationEnum,
} from '../../types/graphql.js'

let getLocalHistoricalPrice: jest.Mock
let getLocalTokenForLookup: jest.Mock
let getTokenPriceHistory: (typeof import('./tokenMarketService.js'))['getTokenPriceHistory']

beforeAll(async () => {
  getLocalHistoricalPrice = jest.fn(() => [])
  getLocalTokenForLookup = jest.fn()

  const loggerStub = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
  }
  await jest.unstable_mockModule('../../utils/logger.js', () => ({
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
  }))

  const localDataServiceFactory = () => ({
    __esModule: true,
    getLocalHistoricalPrice,
    getLocalTokenForLookup,
    // cleanup.ts 静态导入 getPoolIdToAddressMap；精简 mock 须保留该导出否则 link 失败
    getPoolIdToAddressMap: jest.fn(() => ({} as Record<string, string>)),
  })
  // tokenMarketService / cleanup 等通过 ./ 或 ../services/ 两种 specifier 引用同一模块，Jest 需分别注册 mock
  await jest.unstable_mockModule('./localDataService.js', localDataServiceFactory)
  await jest.unstable_mockModule('../services/localDataService.js', localDataServiceFactory)

  ;({ getTokenPriceHistory } = await import('./tokenMarketService.js'))
})

beforeEach(() => {
  getLocalHistoricalPrice.mockImplementation(() => [])
  getLocalTokenForLookup.mockReset()
})

describe('getTokenPriceHistory local synthetic fallback', () => {
  it('should return empty when local market.price.value is 0', async () => {
    getLocalTokenForLookup.mockReturnValue({
      market: { price: { value: 0 } },
    })
    const out = await getTokenPriceHistory(
      Chain.Ethereum,
      '0x8b1484d57abbe239bb280661377363b03c89caea',
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
    )
    expect(out).toEqual([])
  })

  it('should return empty when local market.price.value is negative', async () => {
    getLocalTokenForLookup.mockReturnValue({
      market: { price: { value: -1 } },
    })
    const out = await getTokenPriceHistory(
      Chain.Ethereum,
      '0x0000000000000000000000000000000000000001',
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
    )
    expect(out).toEqual([])
  })

  it('should synthesize points when local price is positive and historicalPrice.json has no rows', async () => {
    getLocalTokenForLookup.mockReturnValue({
      market: { price: { value: 1.23 } },
    })
    const out = await getTokenPriceHistory(
      Chain.Ethereum,
      '0x0000000000000000000000000000000000000002',
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
    )
    expect(out.length).toBeGreaterThanOrEqual(2)
    expect(out.every((p) => p.value === 1.23)).toBe(true)
  })
})
