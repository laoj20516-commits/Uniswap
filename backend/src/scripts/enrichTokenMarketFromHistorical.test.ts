import { describe, expect, it } from '@jest/globals'
import { Chain } from '../types/chain.js'
import { Currency } from '../types/graphql.js'
import type { HistoricalPriceDataPointStructure, LocalTokenDataSource } from '../types/dataSource.types.js'
import { enrichTokenMarketFromHistoricalPrice } from './enrichTokenMarketFromHistorical.js'

describe('enrichTokenMarketFromHistoricalPrice', () => {
  const addr = '0xcccccccccccccccccccccccccccccccccccccccc'

  it('should set price, 52w high/low, and 24h percent from series', () => {
    const token: LocalTokenDataSource = {
      id: `1:${addr}`,
      chainId: 1,
      chain: Chain.Ethereum,
      address: addr,
      decimals: 18,
      name: 'T',
      symbol: 'T',
      market: {},
    }
    const now = 2_000_000
    const historicalPrice: Record<string, Record<string, HistoricalPriceDataPointStructure[]>> = {
      '1': {
        [addr]: [
          { timestamp: now - 86400 * 2, price: 80, currency: Currency.Usd },
          { timestamp: now - 86400, price: 100, currency: Currency.Usd },
          { timestamp: now, price: 110, currency: Currency.Usd },
        ],
      },
    }

    const n = enrichTokenMarketFromHistoricalPrice([token], historicalPrice)
    expect(n).toBe(1)
    expect(token.market?.price?.value).toBe(110)
    expect(token.market?.priceHigh52W?.value).toBe(110)
    expect(token.market?.priceLow52W?.value).toBe(80)
    expect(token.market?.pricePercentChange24H?.value).toBeCloseTo(10)
    expect(token.market?.pricePercentChange?.value).toBeCloseTo(10)
  })

  it('should set 1h percent and priceChange1h when last interval ≤2h', () => {
    const token: LocalTokenDataSource = {
      id: `1:${addr}`,
      chainId: 1,
      chain: Chain.Ethereum,
      address: addr,
      decimals: 18,
      name: 'T',
      symbol: 'T',
      market: {},
    }
    const t0 = 3_000_000
    const historicalPrice: Record<string, Record<string, HistoricalPriceDataPointStructure[]>> = {
      '1': {
        [addr]: [
          { timestamp: t0, price: 100, currency: Currency.Usd },
          { timestamp: t0 + 3600, price: 104, currency: Currency.Usd },
        ],
      },
    }

    enrichTokenMarketFromHistoricalPrice([token], historicalPrice)
    expect(token.market?.pricePercentChange1Hour?.value).toBeCloseTo(4)
    expect(token.priceChange1h).toBeCloseTo(4)
  })

  it('should not overwrite existing pricePercentChange24H', () => {
    const token: LocalTokenDataSource = {
      id: `1:${addr}`,
      chainId: 1,
      chain: Chain.Ethereum,
      address: addr,
      decimals: 18,
      name: 'T',
      symbol: 'T',
      market: {
        pricePercentChange24H: {
          id: 'x',
          value: 1.5,
          currency: Currency.Usd,
          __typename: 'Amount',
        },
      },
    }
    const historicalPrice: Record<string, Record<string, HistoricalPriceDataPointStructure[]>> = {
      '1': {
        [addr]: [
          { timestamp: 100, price: 100, currency: Currency.Usd },
          { timestamp: 100 + 86400, price: 200, currency: Currency.Usd },
        ],
      },
    }

    enrichTokenMarketFromHistoricalPrice([token], historicalPrice)
    expect(token.market?.pricePercentChange24H?.value).toBe(1.5)
  })
})
