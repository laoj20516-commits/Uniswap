import { Trade } from '@uniswap/router-sdk'
import { CurrencyAmount, Percent, TradeType } from '@uniswap/sdk-core'
import { Pair, Route as V2Route } from '@laotl5342/v2-sdk'
import { Route as V3Route } from '@laotl5342/v3-sdk'
import JSBI from 'jsbi'
import {
  TEST_POOL_12,
  TEST_POOL_13,
  TEST_TOKEN_1,
  TEST_TOKEN_2,
  TEST_TOKEN_3,
  toCurrencyAmount,
} from 'test-utils/constants'
import { computeRealizedLPFeeAmount, warningSeverity } from 'utils/prices'

const pair12 = new Pair(
  CurrencyAmount.fromRawAmount(TEST_TOKEN_1, JSBI.BigInt(10000)),
  CurrencyAmount.fromRawAmount(TEST_TOKEN_2, JSBI.BigInt(20000)),
)
const pair23 = new Pair(
  CurrencyAmount.fromRawAmount(TEST_TOKEN_2, JSBI.BigInt(20000)),
  CurrencyAmount.fromRawAmount(TEST_TOKEN_3, JSBI.BigInt(30000)),
)

describe('prices', () => {
  describe('#computeRealizedLPFeeAmount', () => {
    it('returns undefined for undefined', () => {
      expect(computeRealizedLPFeeAmount(undefined)).toEqual(undefined)
    })

    it('correct realized lp fee for single hop on v2', () => {
      // v2
      expect(
        computeRealizedLPFeeAmount(
          new Trade({
            v2Routes: [
              {
                routev2: new V2Route([pair12], TEST_TOKEN_1, TEST_TOKEN_2),
                inputAmount: toCurrencyAmount(TEST_TOKEN_1, 1000),
                outputAmount: toCurrencyAmount(TEST_TOKEN_2, 1000),
              },
            ],
            v3Routes: [],
            tradeType: TradeType.EXACT_INPUT,
          }),
        ),
      ).toEqual(toCurrencyAmount(TEST_TOKEN_1, 3)) // 3% realized fee
    })

    it('correct realized lp fee for single hop on v3', () => {
      // v3
      expect(
        computeRealizedLPFeeAmount(
          new Trade({
            v3Routes: [
              {
                routev3: new V3Route([TEST_POOL_12], TEST_TOKEN_1, TEST_TOKEN_2),
                inputAmount: toCurrencyAmount(TEST_TOKEN_1, 1000),
                outputAmount: toCurrencyAmount(TEST_TOKEN_2, 1000),
              },
            ],
            v2Routes: [],
            tradeType: TradeType.EXACT_INPUT,
          }),
        ),
      ).toEqual(toCurrencyAmount(TEST_TOKEN_1, 10)) // 3% realized fee
    })

    it('correct realized lp fee for double hop', () => {
      expect(
        computeRealizedLPFeeAmount(
          new Trade({
            v2Routes: [
              {
                routev2: new V2Route([pair12, pair23], TEST_TOKEN_1, TEST_TOKEN_3),
                inputAmount: toCurrencyAmount(TEST_TOKEN_1, 1000),
                outputAmount: toCurrencyAmount(TEST_TOKEN_3, 1000),
              },
            ],
            v3Routes: [],
            tradeType: TradeType.EXACT_INPUT,
          }),
        ),
      ).toEqual(toCurrencyAmount(TEST_TOKEN_1, 5))
    })

    it('correct realized lp fee for multi route v2+v3', () => {
      expect(
        computeRealizedLPFeeAmount(
          new Trade({
            v2Routes: [
              {
                routev2: new V2Route([pair12, pair23], TEST_TOKEN_1, TEST_TOKEN_3),
                inputAmount: toCurrencyAmount(TEST_TOKEN_1, 1000),
                outputAmount: toCurrencyAmount(TEST_TOKEN_3, 1000),
              },
            ],
            v3Routes: [
              {
                routev3: new V3Route([TEST_POOL_13], TEST_TOKEN_1, TEST_TOKEN_3),
                inputAmount: toCurrencyAmount(TEST_TOKEN_1, 1000),
                outputAmount: toCurrencyAmount(TEST_TOKEN_3, 1000),
              },
            ],
            tradeType: TradeType.EXACT_INPUT,
          }),
        ),
      ).toEqual(toCurrencyAmount(TEST_TOKEN_1, 8))
    })
  })

  describe('#warningSeverity', () => {
    describe('priceImpact (default): positive = unfavorable, negative = no warning', () => {
      it('returns 0 for undefined', () => {
        expect(warningSeverity(undefined)).toEqual(0)
      })
      it('returns 0 for negative (favorable)', () => {
        expect(warningSeverity(new Percent(-1))).toEqual(0)
      })
      it('returns 0 for zero', () => {
        expect(warningSeverity(new Percent(0))).toEqual(0)
      })
      it('returns 0 for 0.5%', () => {
        expect(warningSeverity(new Percent(5, 1000))).toEqual(0)
      })
      it('returns 2 for 5%', () => {
        expect(warningSeverity(new Percent(5, 100))).toEqual(2)
      })
      it('returns 4 for 50%', () => {
        expect(warningSeverity(new Percent(5, 10))).toEqual(4)
      })
    })

    describe('usdValueChange: negative = loss (unfavorable), positive = gain (no warning)', () => {
      it('returns 0 for undefined', () => {
        expect(warningSeverity(undefined, 'usdValueChange')).toEqual(0)
      })
      it('returns 0 for positive (gain)', () => {
        expect(warningSeverity(new Percent(5, 100), 'usdValueChange')).toEqual(0)
      })
      it('returns 0 for zero', () => {
        expect(warningSeverity(new Percent(0), 'usdValueChange')).toEqual(0)
      })
      it('returns 2 for -5% (5% loss)', () => {
        expect(warningSeverity(new Percent(-5, 100), 'usdValueChange')).toEqual(2)
      })
      it('returns 4 for -50% (50% loss)', () => {
        expect(warningSeverity(new Percent(-5, 10), 'usdValueChange')).toEqual(4)
      })
      it('returns 0 for -0.5% (small loss, below lowest tier)', () => {
        expect(warningSeverity(new Percent(-5, 1000), 'usdValueChange')).toEqual(0)
      })
    })
  })
})
