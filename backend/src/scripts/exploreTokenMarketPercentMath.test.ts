import { describe, expect, it } from '@jest/globals'
import {
  needsFillPercentField,
  needsFillTopLevelNumberField,
  pctChangeBetweenPrices,
  percentChange1hFromGranularHistorical,
  percentChangeFromHistoricalWindow,
} from './exploreTokenMarketPercentMath.js'

describe('exploreTokenMarketPercentMath', () => {
  describe('pctChangeBetweenPrices', () => {
    it('should return ~100 when price doubles', () => {
      expect(pctChangeBetweenPrices(200, 100)).toBeCloseTo(100)
    })
    it('should return null when older price is not positive', () => {
      expect(pctChangeBetweenPrices(100, 0)).toBeNull()
      expect(pctChangeBetweenPrices(100, -1)).toBeNull()
    })
  })

  describe('needsFillPercentField', () => {
    it('should need fill when field is missing', () => {
      expect(needsFillPercentField({}, 'pricePercentChange24H')).toBe(true)
    })
    it('should not need fill when value is 0', () => {
      expect(
        needsFillPercentField({ pricePercentChange24H: { value: 0 } }, 'pricePercentChange24H')
      ).toBe(false)
    })
    it('should need fill when value is NaN', () => {
      expect(
        needsFillPercentField({ pricePercentChange24H: { value: NaN } }, 'pricePercentChange24H')
      ).toBe(true)
    })
  })

  describe('needsFillTopLevelNumberField', () => {
    it('should not need fill for finite 0', () => {
      expect(needsFillTopLevelNumberField({ priceChange1h: 0 }, 'priceChange1h')).toBe(false)
    })
  })

  describe('percentChangeFromHistoricalWindow', () => {
    const addr = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const hist = {
      '1': {
        [addr]: [
          { timestamp: 1000, price: 100 },
          { timestamp: 1000 + 90000, price: 110 },
        ],
      },
    }

    it('should compute 24h window change using anchor at or before target', () => {
      const pct = percentChangeFromHistoricalWindow(hist, 1, addr, 86400)
      expect(pct).toBeCloseTo(10)
    })

    it('should return null when hist is null', () => {
      expect(percentChangeFromHistoricalWindow(null, 1, addr, 86400)).toBeNull()
    })
  })

  describe('percentChange1hFromGranularHistorical', () => {
    const addr = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

    it('should return null when point spacing is daily', () => {
      const hist = {
        '1': {
          [addr]: [
            { timestamp: 0, price: 100 },
            { timestamp: 86400, price: 101 },
          ],
        },
      }
      expect(percentChange1hFromGranularHistorical(hist, 1, addr)).toBeNull()
    })

    it('should compute when two points are 1h apart', () => {
      const hist = {
        '1': {
          [addr]: [
            { timestamp: 1000, price: 100 },
            { timestamp: 4600, price: 105 },
          ],
        },
      }
      const pct = percentChange1hFromGranularHistorical(hist, 1, addr)
      expect(pct).toBeCloseTo(5)
    })
  })
})
