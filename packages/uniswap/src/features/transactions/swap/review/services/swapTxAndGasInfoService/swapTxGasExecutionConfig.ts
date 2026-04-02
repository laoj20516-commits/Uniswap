import type { SwapTxGasExecutionConfig } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxGasExecutionConfig.types'

/**
 * Pure helper for tests and non-React code paths that need a stable config object.
 */
export function createSwapTxGasExecutionConfig(
  input: SwapTxGasExecutionConfig,
): SwapTxGasExecutionConfig {
  return { ...input }
}
