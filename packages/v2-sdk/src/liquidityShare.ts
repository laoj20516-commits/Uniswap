import { CurrencyAmount, Token } from '@laotl5342/sdk-core'
import JSBI from 'jsbi'
import { invariant } from './utils/invariant.js'

/** V3Migrator / remove-LP UI: percent numerator, denominator 100 (uint8 percentageToMigrate). */
const PERCENT_DENOMINATOR = JSBI.BigInt(100)

function assertSameLiquidityToken(
  amount: CurrencyAmount<Token>,
  total: CurrencyAmount<Token>,
): void {
  invariant(amount.currency.equals(total.currency), 'LIQUIDITY')
  invariant(total.currency.isToken, 'TOKEN')
}

/**
 * LP share from a whole-number percent (1–100), using raw quotient math like `Pair.getLiquidityValue`.
 * Rounds down (same as on-chain migrate / remove).
 */
export function liquidityShareFromPercent(
  totalLiquidity: CurrencyAmount<Token>,
  percent: number,
): CurrencyAmount<Token> {
  assertSameLiquidityToken(totalLiquidity, totalLiquidity)
  const pct = Math.floor(percent)
  if (pct >= 100 || totalLiquidity.equalTo(0)) {
    return totalLiquidity
  }
  if (pct <= 0) {
    return CurrencyAmount.fromRawAmount(totalLiquidity.currency, JSBI.BigInt(0))
  }
  const raw = JSBI.divide(
    JSBI.multiply(totalLiquidity.quotient, JSBI.BigInt(pct)),
    PERCENT_DENOMINATOR,
  )
  return CurrencyAmount.fromRawAmount(totalLiquidity.currency, raw)
}

/**
 * Inverse of {@link liquidityShareFromPercent}: maps an LP amount to migrator percent (1–100).
 */
export function percentFromLiquidityShare(
  liquidityAmount: CurrencyAmount<Token>,
  totalLiquidity: CurrencyAmount<Token>,
): number {
  assertSameLiquidityToken(liquidityAmount, totalLiquidity)
  if (totalLiquidity.equalTo(0)) {
    return 100
  }
  if (liquidityAmount.equalTo(totalLiquidity)) {
    return 100
  }
  const pct = JSBI.divide(
    JSBI.multiply(liquidityAmount.quotient, PERCENT_DENOMINATOR),
    totalLiquidity.quotient,
  )
  const n = Number(pct.toString())
  return Math.min(100, Math.max(1, n || 1))
}

/** Human-readable exact string for inputs (respects LP token decimals). */
export function liquidityShareExactFromPercent(
  totalLiquidity: CurrencyAmount<Token>,
  percent: number,
): string {
  return liquidityShareFromPercent(totalLiquidity, percent).toExact()
}

/** Clamp a parsed LP amount to `[0, totalLiquidity]` (quotient-safe). */
export function clampLiquidityShare(
  liquidityAmount: CurrencyAmount<Token>,
  totalLiquidity: CurrencyAmount<Token>,
): CurrencyAmount<Token> {
  assertSameLiquidityToken(liquidityAmount, totalLiquidity)
  if (liquidityAmount.equalTo(0)) {
    return totalLiquidity
  }
  if (liquidityAmount.greaterThan(totalLiquidity)) {
    return totalLiquidity
  }
  return liquidityAmount
}
