import { TransactionSettingsContextProvider } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { TransactionSettingKey } from 'uniswap/src/features/transactions/components/settings/slice'
import { SwapFlow, type SwapFlowProps } from 'uniswap/src/features/transactions/swap/SwapFlow'
import { OneClickSwap } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/OneClickSwap/OneClickSwap'
import { TradeRoutingPreference } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/TradeRoutingPreference/TradeRoutingPreference'
import { Slippage } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/Slippage/Slippage'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { SwapDependenciesContextProvider } from 'uniswap/src/features/transactions/swap/contexts/SwapDependenciesContextProvider'
import { SwapFormContextProvider } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { useSwapCallback } from 'wallet/src/features/transactions/swap/hooks/useSwapCallback'
import { useWrapCallback } from 'wallet/src/features/transactions/swap/hooks/useWrapCallback'
import { SwapProtection } from 'wallet/src/features/transactions/swap/settings/SwapProtection'
import { useMemo } from 'react'
import type { TransactionSettingConfig } from 'uniswap/src/features/transactions/components/settings/types'

type WalletSwapFlowProps = Omit<SwapFlowProps, 'settings' | 'swapCallback' | 'wrapCallback'> & {
  onSubmitSwap?: () => Promise<void>
}

const BASE_SETTINGS: TransactionSettingConfig[] = [Slippage, SwapProtection, TradeRoutingPreference]

function useWalletSwapSettings(): TransactionSettingConfig[] {
  const batchSwapEnabled = useFeatureFlag(FeatureFlags.BatchedSwaps)
  return useMemo(() => {
    if (!batchSwapEnabled) {
      return BASE_SETTINGS
    }
    return [...BASE_SETTINGS, OneClickSwap]
  }, [batchSwapEnabled])
}

export function WalletSwapFlow({ onSubmitSwap, ...props }: WalletSwapFlowProps): JSX.Element {
  const settings = useWalletSwapSettings()
  const swapCallback = useSwapCallback()
  const wrapCallback = useWrapCallback()

  return (
    <TransactionSettingsContextProvider settingKey={TransactionSettingKey.Swap}>
      <SwapFormContextProvider
        prefilledState={props.prefilledState}
        hideSettings={props.hideHeader}
        hideFooter={props.hideFooter}
      >
        {/* Same usage as apps/web: pass swapCallback directly. Type assertion needed in wallet because TS can resolve uniswap from both packages/ and node_modules, producing two type identities. */}
        <SwapDependenciesContextProvider
          swapCallback={swapCallback as React.ComponentProps<typeof SwapDependenciesContextProvider>['swapCallback']}
          wrapCallback={wrapCallback}
        >
          <SwapFlow {...props} settings={settings} onSubmitSwap={onSubmitSwap} />
        </SwapDependenciesContextProvider>
      </SwapFormContextProvider>
    </TransactionSettingsContextProvider>
  )
}
