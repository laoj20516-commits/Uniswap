import type { TransactionSettingConfig } from 'uniswap/src/features/transactions/components/settings/types'
import { oneClickSwapOverrideDisabledAtom } from 'uniswap/src/features/transactions/components/settings/oneClickSwapOverrideAtom'
import { useTransactionSettingsContext } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { useSetAtom } from 'jotai'
import { useEvent } from 'utilities/src/react/hooks'
import { Switch } from 'ui/src'

/** Hook to set the override flag that disables one-click after a failed submit (Swap only). Uses jotai atom (WEB-7763). */
export function useSetOverrideOneClickSwapFlag(): () => void {
  const setOverrideDisabled = useSetAtom(oneClickSwapOverrideDisabledAtom)
  return useEvent(() => {
    setOverrideDisabled(true)
  })
}

export function useResetOverrideOneClickSwapFlag(): () => void {
  const setOverrideDisabled = useSetAtom(oneClickSwapOverrideDisabledAtom)
  return useEvent(() => {
    setOverrideDisabled(false)
  })
}

/** Shared One-Click Swap setting config (Redux-backed). Used on web and native when BatchedSwaps is enabled. */
export const OneClickSwap: TransactionSettingConfig = {
  renderTitle: (t) => t('swap.settings.oneClickSwap.title'),
  renderTooltip: (t) => t('swap.settings.oneClickSwap.tooltip'),
  Control() {
    const { oneClickSwapEnabled, oneClickSwapOverrideDisabled, updateTransactionSettings } =
      useTransactionSettingsContext()
    const resetOverride = useResetOverrideOneClickSwapFlag()
    const enabled = (oneClickSwapEnabled ?? true) && !(oneClickSwapOverrideDisabled ?? false)

    const onCheckedChange = useEvent((value: boolean) => {
      updateTransactionSettings({ oneClickSwapEnabled: value })
      if (value) {
        resetOverride()
      }
    })

    return (
      <Switch
        checked={enabled}
        variant="branded"
        onCheckedChange={onCheckedChange}
      />
    )
  },
}
