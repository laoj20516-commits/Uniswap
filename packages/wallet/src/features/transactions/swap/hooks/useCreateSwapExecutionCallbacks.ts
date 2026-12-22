import { useCallback, useRef } from 'react'
import {
  CreateSwapExecutionCallbacks,
  SwapExecutionCallbacks,
} from 'uniswap/src/features/transactions/swap/types/swapExecutionCallbacks'
import { useSwapCallback } from 'wallet/src/features/transactions/swap/hooks/useSwapCallback'
import { useWrapCallback } from 'wallet/src/features/transactions/swap/hooks/useWrapCallback'

export function useCreateSwapExecutionCallbacks(): CreateSwapExecutionCallbacks {
  const swapCallback = useSwapCallback()
  const wrapCallback = useWrapCallback()

  const swapCallbackRef = useRef(swapCallback)
  swapCallbackRef.current = swapCallback
  const wrapCallbackRef = useRef(wrapCallback)
  wrapCallbackRef.current = wrapCallback

  return useCallback(
    (): SwapExecutionCallbacks => ({
      swapCallback: swapCallbackRef.current,
      wrapCallback: wrapCallbackRef.current,
    }),
    [],
  )
}
