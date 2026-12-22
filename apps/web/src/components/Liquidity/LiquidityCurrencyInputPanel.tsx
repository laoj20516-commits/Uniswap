import SwapCurrencyInputPanel from 'components/CurrencyInputPanel/SwapCurrencyInputPanel'
import {
  LiquidityDepositInputForm,
  type LiquidityDepositInputFormProps,
} from 'components/Liquidity/LiquidityDepositInputForm'
import type { LiquidityInputMode } from 'components/Liquidity/liquidityInputTypes'
import {
  V2LpAmountInputSection,
  type V2LpAmountInputSectionProps,
} from 'components/Liquidity/V2LpAmountInputSection'
import type { ComponentProps } from 'react'

type LimitSwapProps = {
  mode: Extract<LiquidityInputMode, 'limit-swap'>
} & ComponentProps<typeof SwapCurrencyInputPanel>

type LpShareProps = {
  mode: Extract<LiquidityInputMode, 'lp-share'>
} & V2LpAmountInputSectionProps

type DualTokenDepositProps = {
  mode: Extract<LiquidityInputMode, 'dual-token-deposit'>
} & LiquidityDepositInputFormProps

export type LiquidityCurrencyInputPanelProps = LimitSwapProps | LpShareProps | DualTokenDepositProps

/**
 * Routes amount UI by context:
 * - `limit-swap` → `SwapCurrencyInputPanel` (Limit tab only)
 * - `lp-share` → `V2LpAmountInputSection` + `LpAmountInputForm` (Migrate)
 * - `dual-token-deposit` → `LiquidityDepositInputForm` → `DepositInputForm` (create / increase LP)
 */
export function LiquidityCurrencyInputPanel(props: LiquidityCurrencyInputPanelProps) {
  if (props.mode === 'limit-swap') {
    const { mode: _mode, ...swapProps } = props
    return <SwapCurrencyInputPanel {...swapProps} />
  }

  if (props.mode === 'lp-share') {
    const { mode: _mode, ...lpProps } = props
    return <V2LpAmountInputSection {...lpProps} />
  }

  const { mode: _mode, ...depositProps } = props
  return <LiquidityDepositInputForm {...depositProps} />
}
