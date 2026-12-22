/**
 * MATIC/POL USD 闭环：真实 localDataService + currencyService + graphQLcache + cacheWarmup，无 jest.mock。
 * 与生产 warmup / convert / getRateToUsd 路径一致。
 *
 * Run: yarn test --runTestsByPath src/graphql/services/currencyService.maticPrice.test.ts
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { Currency } from '../../types/graphql.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { warmupExchangeRateCache } from '../utils/cacheWarmup.js'
import { clearCache, getCached } from '../utils/graphQLcache.js'
import { clearCurrencyCache, convertCurrency, getBundle, getRateToUsd } from './currencyService.js'

describe('currencyService MATIC/POL (real modules, no mocks)', () => {
  beforeEach(() => {
    clearCache()
    clearCurrencyCache()
  })

  afterEach(() => {
    clearCache()
    clearCurrencyCache()
  })

  it('should resolve MATIC/USD via getRateToUsd and convertCurrency using local pool data', async () => {
    const ethUsd = await getRateToUsd(Currency.Eth)
    expect(ethUsd).not.toBeNull()
    expect(ethUsd!).toBeGreaterThan(1)

    expect((await getBundle())?.ethPriceUSD).toBeDefined()

    const maticUsd = await getRateToUsd(Currency.Matic)
    expect(maticUsd).not.toBeNull()
    expect(maticUsd!).toBeGreaterThan(0.001)
    expect(maticUsd!).toBeLessThan(10)

    const usdToMatic = await convertCurrency({ currency: Currency.Usd, value: 1 }, Currency.Matic)
    expect(usdToMatic).not.toBeNull()
    expect(usdToMatic!.value).toBeGreaterThan(0)
    expect(usdToMatic!.currency).toBe(Currency.Matic)

    const maticToUsd = await convertCurrency({ currency: Currency.Matic, value: 1 }, Currency.Usd)
    expect(maticToUsd).not.toBeNull()
    expect(maticToUsd!.value).toBeGreaterThan(0.001)
    expect(maticToUsd!.value).toBeLessThan(10)
    expect(maticToUsd!.currency).toBe(Currency.Usd)
  })

  it('should warm USD/MATIC exchange-rate cache without failure (production warmup path)', async () => {
    await warmupExchangeRateCache()

    const usdToMaticKey = CacheKeys.exchangeRate({
      fromCurrency: Currency.Usd,
      toCurrency: Currency.Matic,
    })
    const maticToUsdKey = CacheKeys.exchangeRate({
      fromCurrency: Currency.Matic,
      toCurrency: Currency.Usd,
    })

    const usdToMaticRate = getCached<number>(usdToMaticKey)
    const maticToUsdRate = getCached<number>(maticToUsdKey)

    expect(usdToMaticRate).not.toBeNull()
    expect(maticToUsdRate).not.toBeNull()
    expect(usdToMaticRate!).toBeGreaterThan(0)
    expect(maticToUsdRate!).toBeGreaterThan(0.001)
    expect(maticToUsdRate!).toBeLessThan(10)
  })
})
