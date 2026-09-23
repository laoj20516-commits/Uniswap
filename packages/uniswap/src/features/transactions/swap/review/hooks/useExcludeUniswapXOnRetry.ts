import { useTransactionSettingsContext } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { excludeUniswapXFromSelectedProtocols } from 'uniswap/src/features/transactions/swap/review/swapRetry'
import { useEvent } from 'utilities/src/react/hooks'

/** Session-only: drop UniswapX from routing prefs after a backend rejection on sign (WEB-7668). */
export function useExcludeUniswapXOnRetry(): () => void {
  const { updateTransactionSettings, selectedProtocols } = useTransactionSettingsContext()

  return useEvent(() => {
    updateTransactionSettings({
      selectedProtocols: excludeUniswapXFromSelectedProtocols(selectedProtocols),
    })
  })
}
