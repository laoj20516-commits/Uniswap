import { Trade } from '@uniswap/router-sdk'
import { Currency, CurrencyAmount, Fraction, Percent, TradeType } from '@uniswap/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import { FeeAmount } from '@laotl5342/v3-sdk'
import type { ClassicTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import {
  ALLOWED_PRICE_IMPACT_HIGH,
  ALLOWED_PRICE_IMPACT_LOW,
  ALLOWED_PRICE_IMPACT_MEDIUM,
  BIPS_BASE,
  BLOCKED_PRICE_IMPACT_NON_EXPERT,
  ONE_HUNDRED_PERCENT,
  ZERO_PERCENT,
} from 'constants/misc'
import { DefaultTheme } from 'lib/styled-components'
import type { PriceChartData } from 'components/Charts/PriceChart'

const THIRTY_BIPS_FEE = new Percent(30, BIPS_BASE)
const INPUT_FRACTION_AFTER_FEE = ONE_HUNDRED_PERCENT.subtract(THIRTY_BIPS_FEE)

/**
 * 生产侧 `ClassicTrade` 继承自 `@uniswap/router-sdk` 的 `Trade`，但 TS 在跨包/多解析实例时会把二者判为
 * 「私有字段 _outputAmount 声明不同」而不兼容。此处按运行时形状统一收窄为 router-sdk `Trade` 再算 LP 费。
 */
type TradeForRealizedLpFee =
  | Trade<Currency, Currency, TradeType>
  | ClassicTrade<Currency, Currency, TradeType>

function asRouterSdkTrade(trade: TradeForRealizedLpFee): Trade<Currency, Currency, TradeType> {
  return trade as Trade<Currency, Currency, TradeType>
}

export function computeRealizedPriceImpact(trade: TradeForRealizedLpFee): Percent {
  const realizedLpFeePercent = computeRealizedLPFeePercent(asRouterSdkTrade(trade))
  return trade.priceImpact.subtract(realizedLpFeePercent)
}

// computes realized lp fee as a percent
function computeRealizedLPFeePercent(trade: Trade<Currency, Currency, TradeType>): Percent {
  let percent: Percent

  // Since routes are either all v2 or all v3 right now, calculate separately
  if (trade.swaps[0].route.pools instanceof Pair) {
    // for each hop in our trade, take away the x*y=k price impact from 0.3% fees
    // e.g. for 3 tokens/2 hops: 1 - ((1 - .03) * (1-.03))
    percent = ONE_HUNDRED_PERCENT.subtract(
      trade.swaps.reduce<Percent>(
        (currentFee: Percent): Percent => currentFee.multiply(INPUT_FRACTION_AFTER_FEE),
        ONE_HUNDRED_PERCENT,
      ),
    )
  } else {
    percent = ZERO_PERCENT
    for (const swap of trade.swaps) {
      const { numerator, denominator } = swap.inputAmount.divide(trade.inputAmount)
      const overallPercent = new Percent(numerator, denominator)

      const routeRealizedLPFeePercent = overallPercent.multiply(
        ONE_HUNDRED_PERCENT.subtract(
          swap.route.pools.reduce<Percent>((currentFee: Percent, pool): Percent => {
            const fee =
              pool instanceof Pair
                ? // not currently possible given protocol check above, but not fatal
                  FeeAmount.MEDIUM
                : pool.fee
            return currentFee.multiply(ONE_HUNDRED_PERCENT.subtract(new Fraction(fee, 1_000_000)))
          }, ONE_HUNDRED_PERCENT),
        ),
      )

      percent = percent.add(routeRealizedLPFeePercent)
    }
  }

  return new Percent(percent.numerator, percent.denominator)
}

// computes price breakdown for the trade
export function computeRealizedLPFeeAmount(
  trade?: TradeForRealizedLpFee | null,
): CurrencyAmount<Currency> | undefined {
  if (trade) {
    const realizedLPFee = computeRealizedLPFeePercent(asRouterSdkTrade(trade))

    // the amount of the input that accrues to LPs
    return CurrencyAmount.fromRawAmount(
      trade.inputAmount.currency,
      trade.inputAmount.multiply(realizedLPFee).quotient,
    )
  }

  return undefined
}

const IMPACT_TIERS = [
  BLOCKED_PRICE_IMPACT_NON_EXPERT,
  ALLOWED_PRICE_IMPACT_HIGH,
  ALLOWED_PRICE_IMPACT_MEDIUM,
  ALLOWED_PRICE_IMPACT_LOW,
]

export type WarningSeverity = 0 | 1 | 2 | 3 | 4

/**
 * Kind of impact for severity calculation.
 * - priceImpact: swap slippage; positive = unfavorable (loss), negative = favorable → no warning (0).
 * - usdValueChange: USD value delta; negative = loss (unfavorable), positive = gain (favorable) → no warning (0).
 */
export type ImpactKind = 'priceImpact' | 'usdValueChange'

/**
 * Returns warning severity 0–4 for UI (colors, blocking).
 * - priceImpact (default): positive % = unfavorable (e.g. slippage loss); negative → 0.
 * - usdValueChange: negative % = loss (unfavorable); positive = gain → 0. Caller should pass loss as negative.
 */
export function warningSeverity(
  impact: Percent | undefined,
  kind: ImpactKind = 'priceImpact',
): WarningSeverity {
  if (!impact) {
    return 0
  }
  if (kind === 'usdValueChange') {
    // Negative = loss → severity from magnitude; positive = gain → no warning
    if (impact.greaterThan(0)) {
      return 0
    }
    impact = impact.multiply(-1)
  } else {
    // priceImpact: positive = unfavorable; negative = favorable → no warning
    if (impact.lessThan(0)) {
      return 0
    }
  }
  let severity: WarningSeverity = IMPACT_TIERS.length as WarningSeverity
  for (const tier of IMPACT_TIERS) {
    if (tier.lessThan(impact)) {
      return severity
    }
    severity--
  }
  return 0
}

function getPriceImpactWarning(priceImpact: Percent): 'warning' | 'error' | undefined {
  if (priceImpact.greaterThan(ALLOWED_PRICE_IMPACT_HIGH)) {
    return 'error'
  }
  if (priceImpact.greaterThan(ALLOWED_PRICE_IMPACT_MEDIUM)) {
    return 'warning'
  }
  return undefined
}

export function getPriceImpactColor(priceImpact: Percent): keyof DefaultTheme | undefined {
  switch (getPriceImpactWarning(priceImpact)) {
    case 'error':
      return 'critical'
    case 'warning':
      return 'deprecated_accentWarning'
    default:
      return undefined
  }
}

/**
 * Removes outliers from price data using the Interquartile Range (IQR) method.
 * Used by features/Liquidity pool price charts (upstream parity).
 */
export function removeOutliers(entries: PriceChartData[]): PriceChartData[] {
  if (entries.length < 4) {
    return entries
  }

  const values = entries.map((entry) => entry.value).sort((a, b) => a - b)

  const q1Index = Math.floor(values.length * 0.25)
  const q3Index = Math.floor(values.length * 0.75)
  const q1 = values[q1Index]
  const q3 = values[q3Index]

  const iqr = q3 - q1
  const lowerBound = q1 - 1.5 * iqr
  const upperBound = q3 + 1.5 * iqr

  return entries.filter((entry) => {
    const value = entry.value
    return value >= lowerBound && value <= upperBound
  })
}
