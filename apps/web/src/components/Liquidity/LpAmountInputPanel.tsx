import LpSwapCurrencyInputPanel from 'components/CurrencyInputPanel/LpSwapCurrencyInputPanel'
import type { ComponentProps } from 'react'
import { InterfaceSectionName } from 'uniswap/src/features/telemetry/events'
import { CurrencyField } from 'uniswap/src/types/currency'

type LpAmountInputPanelProps = ComponentProps<typeof LpSwapCurrencyInputPanel>

/**
 * Production LP amount row for Migrate / V2 remove liquidity (and other V2 LP share inputs).
 * Always routes through `LpSwapCurrencyInputPanel` → `buildLpPairSwapCurrencyInputPanelProps`.
 */
export function LpAmountInputPanel({
  pair,
  sectionId = InterfaceSectionName.CURRENCY_INPUT_PANEL,
  id = 'lp-currency-input',
  currencyField = CurrencyField.INPUT,
  showMaxButton = true,
  ...rest
}: LpAmountInputPanelProps) {
  return (
    <LpSwapCurrencyInputPanel
      pair={pair}
      sectionId={sectionId}
      id={id}
      currencyField={currencyField}
      showMaxButton={showMaxButton}
      {...rest}
    />
  )
}
