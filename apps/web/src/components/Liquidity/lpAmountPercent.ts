import type { Currency, CurrencyAmount, Token } from '@uniswap/sdk-core'
import {
  clampLiquidityShare,
  liquidityShareExactFromPercent,
  percentFromLiquidityShare,
} from '@laotl5342/v2-sdk'
import tryParseCurrencyAmount from 'lib/utils/tryParseCurrencyAmount'

/** Map LP token amount → withdraw/migrate percent (1–100), via v2-sdk quotient math. */
export function lpAmountToPercent(
  liquidityAmount: CurrencyAmount<Currency>,
  totalLiquidity: CurrencyAmount<Currency>,
): number {
  if (!totalLiquidity.currency.isToken || !liquidityAmount.currency.isToken) {
    return 100
  }
  return percentFromLiquidityShare(
    liquidityAmount as CurrencyAmount<Token>,
    totalLiquidity as CurrencyAmount<Token>,
  )
}

/** Percent (1–100) → display exact string for `LpSwapCurrencyInputPanel` value. */
export function percentToLpAmountExact(
  percent: string,
  totalLiquidity: CurrencyAmount<Currency>,
): string {
  if (!totalLiquidity.currency.isToken) {
    return ''
  }
  const pct = Number(percent)
  if (!percent || Number.isNaN(pct) || pct <= 0) {
    return ''
  }
  return liquidityShareExactFromPercent(totalLiquidity as CurrencyAmount<Token>, pct)
}

/** Parse user input and clamp; empty → full balance (migrate default). */
export function resolveLiquidityAmountFromInput<T extends Currency>(
  input: string,
  totalLiquidity: CurrencyAmount<T>,
): CurrencyAmount<T> {
  if (!totalLiquidity.currency.isToken) {
    return totalLiquidity
  }
  const tokenTotal = totalLiquidity as CurrencyAmount<Token>
  const parsed = tryParseCurrencyAmount(input, tokenTotal.currency)
  if (!parsed || parsed.equalTo(0)) {
    return totalLiquidity
  }
  if (!parsed.currency.isToken) {
    return totalLiquidity
  }
  return clampLiquidityShare(
    parsed as CurrencyAmount<Token>,
    tokenTotal,
  ) as CurrencyAmount<T>
}
