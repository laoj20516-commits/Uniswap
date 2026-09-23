import { useCallback } from 'react'
import { useSwapCallback } from 'state/sagas/transactions/swapSaga'
import { useWrapCallback } from 'state/sagas/transactions/wrapSaga'
import { useSmartWalletSwapSubmittedCallback } from 'components/smartWallet/SmartWalletSwapEffects'
import {
  CreateSwapExecutionCallbacks,
  SwapExecutionCallbacks,
} from 'uniswap/src/features/transactions/swap/types/swapExecutionCallbacks'

export function useCreateSwapExecutionCallbacks(): CreateSwapExecutionCallbacks {
  const swapCallback = useSwapCallback()
  const wrapCallback = useWrapCallback()
  const onSwapSubmitted = useSmartWalletSwapSubmittedCallback()

  return useCallback((): SwapExecutionCallbacks => {
    return {
      swapCallback: (args) => {
        const { onSuccess } = args
        swapCallback({
          ...args,
          onSuccess: () => {
            onSuccess()
            onSwapSubmitted()
          },
        })
      },
      wrapCallback,
    }
  }, [swapCallback, wrapCallback, onSwapSubmitted])
}
