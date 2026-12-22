import { TransactionSettingsContextProvider } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { TransactionSettingKey } from 'uniswap/src/features/transactions/components/settings/slice'
import { SwapFlow, type SwapFlowProps } from 'uniswap/src/features/transactions/swap/SwapFlow'
import { SwapDependenciesContextProvider } from 'uniswap/src/features/transactions/swap/contexts/SwapDependenciesContextProvider'
import { SwapFormContextProvider } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { useCreateSwapExecutionCallbacks } from 'wallet/src/features/transactions/swap/hooks/useCreateSwapExecutionCallbacks'
import { useSwapCallback } from 'wallet/src/features/transactions/swap/hooks/useSwapCallback'
import { useWrapCallback } from 'wallet/src/features/transactions/swap/hooks/useWrapCallback'
import { useWalletSwapSettings } from 'wallet/src/features/transactions/swap/useWalletSwapSettings'

type WalletSwapFlowProps = Omit<SwapFlowProps, 'settings' | 'swapCallback' | 'wrapCallback'> & {
  onSubmitSwap?: () => Promise<void>
}

export function WalletSwapFlow({ onSubmitSwap, ...props }: WalletSwapFlowProps): JSX.Element {
  const settings = useWalletSwapSettings()
  const swapCallback = useSwapCallback()
  const wrapCallback = useWrapCallback()
  const createSwapExecutionCallbacks = useCreateSwapExecutionCallbacks()

  return (
    <TransactionSettingsContextProvider settingKey={TransactionSettingKey.Swap}>
      <SwapFormContextProvider
        prefilledState={props.prefilledState}
        hideSettings={props.hideHeader}
        hideFooter={props.hideFooter}
      >
        {/* Same usage as apps/web: pass swapCallback directly. Type assertion needed in wallet because TS can resolve uniswap from both packages/ and node_modules, producing two type identities. */}
        <SwapDependenciesContextProvider
          swapCallback={
            swapCallback as React.ComponentProps<
              typeof SwapDependenciesContextProvider
            >['swapCallback']
          }
          wrapCallback={wrapCallback}
        >
          <SwapFlow
            {...props}
            settings={settings}
            createSwapExecutionCallbacks={createSwapExecutionCallbacks}
            onSubmitSwap={onSubmitSwap}
          />
        </SwapDependenciesContextProvider>
      </SwapFormContextProvider>
    </TransactionSettingsContextProvider>
  )
}
