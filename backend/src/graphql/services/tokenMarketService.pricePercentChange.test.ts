/**
 * getTokenPricePercentChange uses official interface TokenPrice gateway when local history is stale.
 *
 * Run: yarn workspace backend test --testPathPattern="pricePercentChange"
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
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
  getLocalHistoricalPrice: jest.fn(),
  getLocalTokenForLookup: jest.fn(),
  getPoolIdToAddressMap: jest.fn(() => ({} as Record<string, string>)),
}))

jest.mock('./upstreamTokenPriceGateway.js', () => ({
  __esModule: true,
  fetchPriceHistoryPointsFromUpstreamGateway: jest.fn(),
  officialInterfaceTokenPriceAddress: jest.fn((_: Chain, addr: string) => addr.toLowerCase()),
}))

import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import { clearCache } from '../utils/graphQLcache.js'
import * as localData from './localDataService.js'
import {
  buildPricePercentChangeFromLocalSnapshot,
  getTokenPricePercentChange,
} from './tokenMarketService.js'
import * as upstream from './upstreamTokenPriceGateway.js'

const getLocalHistoricalPrice = localData.getLocalHistoricalPrice as jest.MockedFunction<
  typeof localData.getLocalHistoricalPrice
>
const fetchUpstream = upstream.fetchPriceHistoryPointsFromUpstreamGateway as jest.MockedFunction<
  typeof upstream.fetchPriceHistoryPointsFromUpstreamGateway
>

const UNI = '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984'

function mockLocalTokenWithSpotPrice(
  priceValue: number,
  overrides?: Partial<LocalTokenDataSource>,
): LocalTokenDataSource {
  return {
    id: `1:${UNI}`,
    chainId: 1,
    chain: Chain.Ethereum,
    address: UNI,
    decimals: 18,
    symbol: 'UNI',
    market: {
      price: {
        id: `1:${UNI}:price`,
        value: priceValue,
        currency: CurrencyEnum.Usd,
      },
    },
    ...overrides,
  }
}

beforeEach(() => {
  clearCache()
  getLocalHistoricalPrice.mockReset()
  fetchUpstream.mockReset()
  process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED = 'true'
  process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL =
    'https://graphql.interface.gateway.uniswap.org/v1/graphql'
})

describe('getTokenPricePercentChange official TokenPrice gateway', () => {
  it('should calculate from upstream ohlc when local historicalPrice.json is stale', async () => {
    const now = Math.floor(Date.now() / 1000)
    getLocalHistoricalPrice.mockReturnValue([
      { timestamp: now - 86400 * 400, price: 10, currency: CurrencyEnum.Usd },
      { timestamp: now - 86400 * 399, price: 11, currency: CurrencyEnum.Usd },
    ] as any)

    const dayAgo = now - 43200
    fetchUpstream.mockResolvedValue([
      { timestamp: dayAgo, price: 3.2 },
      { timestamp: now, price: 3.134 },
    ])

    const localToken = mockLocalTokenWithSpotPrice(3.134)

    const result = await getTokenPricePercentChange(
      Chain.Ethereum,
      UNI,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { localToken },
    )

    expect(fetchUpstream).toHaveBeenCalled()
    expect(result?.value).toBeDefined()
    expect(result!.value).toBeLessThan(0)
    expect(result!.value).toBeGreaterThan(-5)
  })

  it('should use root priceChange24h before upstream when local history is stale', async () => {
    const now = Math.floor(Date.now() / 1000)
    getLocalHistoricalPrice.mockReturnValue([
      { timestamp: now - 86400 * 400, price: 10, currency: CurrencyEnum.Usd },
      { timestamp: now - 86400 * 399, price: 11, currency: CurrencyEnum.Usd },
    ] as any)

    const localToken = mockLocalTokenWithSpotPrice(100, { priceChange24h: -1.5 })

    const result = await getTokenPricePercentChange(
      Chain.Ethereum,
      UNI,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { localToken },
    )

    expect(fetchUpstream).not.toHaveBeenCalled()
    expect(result?.value).toBeCloseTo(-1.5, 5)
  })

  it('should use materialized pricePercentChange24H without calling upstream when local history is stale', async () => {
    const now = Math.floor(Date.now() / 1000)
    getLocalHistoricalPrice.mockReturnValue([
      { timestamp: now - 86400 * 400, price: 10, currency: CurrencyEnum.Usd },
      { timestamp: now - 86400 * 399, price: 11, currency: CurrencyEnum.Usd },
    ] as any)

    const localToken = mockLocalTokenWithSpotPrice(3.134, {
      market: {
        price: {
          id: `1:${UNI}:price`,
          value: 3.134,
          currency: CurrencyEnum.Usd,
        },
        pricePercentChange24H: {
          id: `1:${UNI}:ppc24h`,
          value: 2.25,
          currency: CurrencyEnum.Usd,
        },
      },
    })

    const result = await getTokenPricePercentChange(
      Chain.Ethereum,
      UNI,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { localToken },
    )

    expect(fetchUpstream).not.toHaveBeenCalled()
    expect(result?.value).toBeCloseTo(2.25, 5)
  })

  it('should return null when upstream fails and no materialized percent snapshot exists', async () => {
    const now = Math.floor(Date.now() / 1000)
    getLocalHistoricalPrice.mockReturnValue([
      { timestamp: now - 86400 * 400, price: 10, currency: CurrencyEnum.Usd },
      { timestamp: now - 86400 * 399, price: 11, currency: CurrencyEnum.Usd },
    ] as any)

    fetchUpstream.mockRejectedValue(new Error('timeout'))

    const localToken = mockLocalTokenWithSpotPrice(100)

    const result = await getTokenPricePercentChange(
      Chain.Ethereum,
      UNI,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { localToken },
    )

    expect(fetchUpstream).toHaveBeenCalled()
    expect(result).toBeNull()
  })

  it('should skip leading zero upstream prices when calculating percent change', async () => {
    const now = Math.floor(Date.now() / 1000)
    getLocalHistoricalPrice.mockReturnValue([] as any)

    const dayAgo = now - 43200
    fetchUpstream.mockResolvedValue([
      { timestamp: dayAgo, price: 0 },
      { timestamp: dayAgo + 3600, price: 0.42 },
      { timestamp: now, price: 0.45 },
    ])

    const localToken = mockLocalTokenWithSpotPrice(0.45)

    const result = await getTokenPricePercentChange(
      Chain.Ethereum,
      UNI,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      { localToken },
    )

    expect(fetchUpstream).toHaveBeenCalled()
    expect(result?.value).toBeDefined()
    expect(result!.value).toBeGreaterThan(0)
    expect(result!.value).toBeLessThan(20)
  })
})

describe('buildPricePercentChangeFromLocalSnapshot', () => {
  it('should prefer materialized pricePercentChange24H over root priceChange24h', () => {
    const localToken = mockLocalTokenWithSpotPrice(3.134, {
      priceChange24h: -1.5,
      market: {
        price: {
          id: `1:${UNI}:price`,
          value: 3.134,
          currency: CurrencyEnum.Usd,
        },
        pricePercentChange24H: {
          id: `1:${UNI}:ppc24h`,
          value: 2.25,
          currency: CurrencyEnum.Usd,
        },
      },
    })

    const result = buildPricePercentChangeFromLocalSnapshot(
      localToken,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      Chain.Ethereum,
      UNI,
    )

    expect(result?.value).toBeCloseTo(2.25, 5)
  })

  it('should fall back to root priceChange24h when materialized field is absent', () => {
    const localToken = mockLocalTokenWithSpotPrice(100, { priceChange24h: -1.5 })

    const result = buildPricePercentChangeFromLocalSnapshot(
      localToken,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      Chain.Ethereum,
      UNI,
    )

    expect(result?.value).toBeCloseTo(-1.5, 5)
  })

  it('should return null when no local percent snapshot exists', () => {
    const localToken = mockLocalTokenWithSpotPrice(100)

    const result = buildPricePercentChangeFromLocalSnapshot(
      localToken,
      HistoryDurationEnum.Day,
      CurrencyEnum.Usd,
      Chain.Ethereum,
      UNI,
    )

    expect(result).toBeNull()
  })
})
