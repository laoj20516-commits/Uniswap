import type { SwapCallback } from 'uniswap/src/features/transactions/swap/types/swapCallback'
import type { WrapCallback } from 'uniswap/src/features/transactions/swap/types/wrapCallback'

export type SwapExecutionCallbacks = {
  swapCallback: SwapCallback
  wrapCallback: WrapCallback
}

/** Platform hook returns this factory; invoked when building ExecuteSwapService so callbacks stay current. */
export type CreateSwapExecutionCallbacks = () => SwapExecutionCallbacks
