import type { Pair } from '@laotl5342/v2-sdk'
import { LpAmountInputPanel } from 'components/Liquidity/LpAmountInputPanel'
import type { ReactNode } from 'react'
import { InterfaceSectionName } from 'uniswap/src/features/telemetry/events'
import { CurrencyField } from 'uniswap/src/types/currency'

export type LpAmountInputFormProps = {
  pair: Pair
  value: string
  onUserInput: (value: string) => void
  onMax?: () => void
  label: ReactNode
  sectionId?: string
  id?: string
  currencyField?: CurrencyField
  showMaxButton?: boolean
  fiatValue?: { data?: number; isLoading: boolean }
  loading?: boolean
  disabled?: boolean
  hideBalance?: boolean
}

/**
 * Standard LP **share** amount row (Migrate, partial LP burn). Not for dual-token add-liquidity.
 */
export function LpAmountInputForm({
  pair,
  value,
  onUserInput,
  onMax,
  label,
  sectionId = InterfaceSectionName.CURRENCY_INPUT_PANEL,
  id = 'lp-currency-input',
  currencyField = CurrencyField.INPUT,
  showMaxButton = true,
  fiatValue,
  loading,
  disabled,
  hideBalance,
}: LpAmountInputFormProps) {
  return (
    <LpAmountInputPanel
      pair={pair}
      sectionId={sectionId}
      id={id}
      currencyField={currencyField}
      label={label}
      value={value}
      onUserInput={onUserInput}
      onMax={onMax}
      showMaxButton={showMaxButton}
      fiatValue={fiatValue}
      loading={loading}
      disabled={disabled}
      hideBalance={hideBalance}
    />
  )
}
