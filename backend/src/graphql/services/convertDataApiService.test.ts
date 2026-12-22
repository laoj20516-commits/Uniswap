/**
 * convertDataApiService 单元测试
 * Data API 语义：仅 derivedETH + bundle.ethPriceUSD，不查池、不走 Router。
 *
 * Run: node scripts/run-jest.mjs --runTestsByPath src/graphql/services/convertDataApiService.test.ts
 */

import { describe, expect, it } from '@jest/globals'
import { Currency } from '../../types/graphql.js'
import { convertUsingDerivedETHAndBundle } from './convertDataApiService.js'

describe('convertDataApiService', () => {
  describe('convertUsingDerivedETHAndBundle', () => {
    it('should return toCurrency with value 0 when fromAmount.value is 0 (no bundle call)', async () => {
      const result = await convertUsingDerivedETHAndBundle({
        fromAmount: { currency: Currency.Eth, value: 0 },
        toCurrency: Currency.Usd,
      })
      expect(result).toBeDefined()
      expect(result).toEqual({ currency: Currency.Usd, value: 0 })
    })

    it('should return toCurrency with value 0 when fromAmount.value is 0 and toCurrency is ETH', async () => {
      const result = await convertUsingDerivedETHAndBundle({
        fromAmount: { currency: Currency.Usd, value: 0 },
        toCurrency: Currency.Eth,
      })
      expect(result).toBeDefined()
      expect(result).toEqual({ currency: Currency.Eth, value: 0 })
    })
  })
})
