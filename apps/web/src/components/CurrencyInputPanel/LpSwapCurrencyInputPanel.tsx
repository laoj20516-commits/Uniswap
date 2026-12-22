import type { Pair } from '@laotl5342/v2-sdk'
import SwapCurrencyInputPanel from 'components/CurrencyInputPanel/SwapCurrencyInputPanel'
import { buildLpPairSwapCurrencyInputPanelProps } from 'components/CurrencyInputPanel/utils'
import type { ComponentProps } from 'react'

type LpSwapCurrencyInputPanelProps = Parameters<typeof buildLpPairSwapCurrencyInputPanelProps>[1] & {
  pair: Pair
}

/**
 * V2 LP amount row (Migrate, remove/add liquidity). Always uses `buildLpPairSwapCurrencyInputPanelProps`
 * so balance/Max and selector test ids follow `liquidityToken`.
 */
export default function LpSwapCurrencyInputPanel({ pair, ...overrides }: LpSwapCurrencyInputPanelProps) {
  const props: ComponentProps<typeof SwapCurrencyInputPanel> =
    buildLpPairSwapCurrencyInputPanelProps(pair, overrides)
  return <SwapCurrencyInputPanel {...props} />
}
