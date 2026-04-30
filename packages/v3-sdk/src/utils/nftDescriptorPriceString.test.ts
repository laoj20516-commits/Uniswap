import JSBI from 'jsbi'
import { FeeAmount, TICK_SPACINGS } from '../constants'
import { encodeSqrtRatioX96 } from './encodeSqrtRatioX96'
import { fixedPointToDecimalStringLikeNftDescriptor, tickToDecimalStringLikeNftDescriptor } from './nftDescriptorPriceString'

/** Mirrors `packages/v3-periphery/test/shared/ticks.ts` (aligned pool tick bounds). */
const getMinTick = (tickSpacing: number) => Math.ceil(-887272 / tickSpacing) * tickSpacing
const getMaxTick = (tickSpacing: number) => Math.floor(887272 / tickSpacing) * tickSpacing

describe('nftDescriptorPriceString (parity with periphery NFTDescriptor)', () => {
  describe('#fixedPointToDecimalStringLikeNftDescriptor', () => {
    it('matches periphery fixedPointToDecimalString vectors', () => {
      const cases: Array<{ ratio: JSBI; base: number; quote: number; out: string }> = [
        {
          ratio: encodeSqrtRatioX96(JSBI.BigInt('33849' + '0'.repeat(34)), JSBI.BigInt(1)),
          base: 18,
          quote: 18,
          out: '338490000000000000000000000000000000000',
        },
        {
          ratio: encodeSqrtRatioX96(JSBI.BigInt('25811' + '0'.repeat(11)), JSBI.BigInt(1)),
          base: 18,
          quote: 18,
          out: '2581100000000000',
        },
        {
          ratio: encodeSqrtRatioX96(JSBI.BigInt('17662' + '0'.repeat(5)), JSBI.BigInt(1)),
          base: 18,
          quote: 18,
          out: '1766200000',
        },
        {
          ratio: encodeSqrtRatioX96(42026, 1),
          base: 18,
          quote: 18,
          out: '42026',
        },
        {
          ratio: encodeSqrtRatioX96(12087, 10),
          base: 18,
          quote: 18,
          out: '1208.7',
        },
        {
          ratio: encodeSqrtRatioX96(12087, 100),
          base: 18,
          quote: 18,
          out: '120.87',
        },
        {
          ratio: encodeSqrtRatioX96(12087, 1000),
          base: 18,
          quote: 18,
          out: '12.087',
        },
        {
          ratio: encodeSqrtRatioX96(12345, 10000),
          base: 18,
          quote: 18,
          out: '1.2345',
        },
        {
          ratio: encodeSqrtRatioX96(1, 1),
          base: 18,
          quote: 18,
          out: '1.0000',
        },
        {
          ratio: encodeSqrtRatioX96(12345, 100000),
          base: 18,
          quote: 18,
          out: '0.12345',
        },
        {
          ratio: encodeSqrtRatioX96(38741, JSBI.BigInt('100000000000000000000')),
          base: 18,
          quote: 18,
          out: '0.00000000000000038741',
        },
        {
          ratio: encodeSqrtRatioX96(88498, JSBI.BigInt('100000000000000000000000000000000000')),
          base: 18,
          quote: 18,
          out: '0.00000000000000000000000000000088498',
        },
        {
          ratio: encodeSqrtRatioX96(39000, JSBI.BigInt('10000000000000000000000000000000000000000000')),
          base: 18,
          quote: 18,
          out: '0.0000000000000000000000000000000000000029387',
        },
        {
          ratio: encodeSqrtRatioX96(1, 1),
          base: 18,
          quote: 16,
          out: '100.00',
        },
        {
          ratio: encodeSqrtRatioX96(10, 1),
          base: 18,
          quote: 17,
          out: '100.00',
        },
        {
          ratio: encodeSqrtRatioX96(1, 1),
          base: 24,
          quote: 5,
          out: '1.0000',
        },
        {
          ratio: encodeSqrtRatioX96(1, 1),
          base: 10,
          quote: 18,
          out: '0.000000010000',
        },
        {
          ratio: encodeSqrtRatioX96(1, 1),
          base: 7,
          quote: 18,
          out: '0.000000000010000',
        },
        {
          ratio: encodeSqrtRatioX96(88498, JSBI.BigInt('100000000000000000000000000000000000')),
          base: 10,
          quote: 20,
          out: '0.0000000000000000000000000000000000000000459',
        },
      ]

      for (const { ratio, base, quote, out } of cases) {
        expect(fixedPointToDecimalStringLikeNftDescriptor(ratio, base, quote)).toBe(out)
      }
    })
  })

  describe('#tickToDecimalStringLikeNftDescriptor', () => {
    it('matches periphery tickToDecimalString vectors', () => {
      const tickSpacing = TICK_SPACINGS[FeeAmount.LOW]
      const minTick = getMinTick(tickSpacing)
      const maxTick = getMaxTick(tickSpacing)
      expect(tickToDecimalStringLikeNftDescriptor(minTick, tickSpacing, 18, 18, false)).toBe('MIN')
      expect(tickToDecimalStringLikeNftDescriptor(maxTick, tickSpacing, 18, 18, false)).toBe('MAX')
      expect(tickToDecimalStringLikeNftDescriptor(1, tickSpacing, 18, 18, false)).toBe('1.0001')

      const otherMinHigh = getMinTick(TICK_SPACINGS[FeeAmount.HIGH])
      expect(tickToDecimalStringLikeNftDescriptor(otherMinHigh, tickSpacing, 18, 18, false)).toBe(
        '0.0000000000000000000000000000000000000029387'
      )

      const ts60 = TICK_SPACINGS[FeeAmount.MEDIUM]
      const min60 = getMinTick(ts60)
      const max60 = getMaxTick(ts60)
      expect(tickToDecimalStringLikeNftDescriptor(min60, ts60, 18, 18, false)).toBe('MIN')
      expect(tickToDecimalStringLikeNftDescriptor(max60, ts60, 18, 18, false)).toBe('MAX')
      expect(tickToDecimalStringLikeNftDescriptor(-1, ts60, 18, 18, false)).toBe('0.99990')

      expect(
        tickToDecimalStringLikeNftDescriptor(getMinTick(TICK_SPACINGS[FeeAmount.HIGH]), ts60, 18, 18, false)
      ).toBe('0.0000000000000000000000000000000000000029387')

      const ts200 = TICK_SPACINGS[FeeAmount.HIGH]
      const min200 = getMinTick(ts200)
      const max200 = getMaxTick(ts200)
      expect(tickToDecimalStringLikeNftDescriptor(min200, ts200, 18, 18, false)).toBe('MIN')
      expect(tickToDecimalStringLikeNftDescriptor(max200, ts200, 18, 18, false)).toBe('MAX')
      expect(tickToDecimalStringLikeNftDescriptor(0, ts200, 18, 18, false)).toBe('1.0000')

      const otherMinMed2 = getMinTick(TICK_SPACINGS[FeeAmount.MEDIUM])
      expect(tickToDecimalStringLikeNftDescriptor(otherMinMed2, ts200, 18, 18, false)).toBe(
        '0.0000000000000000000000000000000000000029387'
      )

      expect(tickToDecimalStringLikeNftDescriptor(10, ts200, 18, 18, false)).toBe('1.0010')
      expect(tickToDecimalStringLikeNftDescriptor(10, ts200, 18, 18, true)).toBe('0.99900')

      expect(tickToDecimalStringLikeNftDescriptor(487272, ts200, 18, 18, false)).toBe('1448400000000000000000')
      expect(tickToDecimalStringLikeNftDescriptor(487272, ts200, 18, 18, true)).toBe(
        '0.00000000000000000000069041'
      )

      expect(tickToDecimalStringLikeNftDescriptor(-387272, ts200, 18, 18, false)).toBe('0.000000000000000015200')
      expect(tickToDecimalStringLikeNftDescriptor(-387272, ts200, 18, 18, true)).toBe('65791000000000000')

      expect(tickToDecimalStringLikeNftDescriptor(1000, ts200, 18, 18, true)).toBe('0.90484')
      expect(tickToDecimalStringLikeNftDescriptor(1000, ts200, 18, 10, true)).toBe('90484000')
      expect(tickToDecimalStringLikeNftDescriptor(1000, ts200, 10, 18, true)).toBe('0.0000000090484')

      const lowestTick = getMinTick(ts200)
      const highestTick = getMaxTick(ts200)
      expect(tickToDecimalStringLikeNftDescriptor(lowestTick, ts200, 18, 18, true)).toBe('MAX')
      expect(tickToDecimalStringLikeNftDescriptor(highestTick, ts200, 18, 18, true)).toBe('MIN')
    })
  })
})
