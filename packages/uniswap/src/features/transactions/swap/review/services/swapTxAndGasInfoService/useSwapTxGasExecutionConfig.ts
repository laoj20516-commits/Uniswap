import { useMemo } from 'react'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useActiveGasStrategy, useShadowGasStrategies } from 'uniswap/src/features/gas/hooks'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { useV4SwapEnabled } from 'uniswap/src/features/transactions/swap/hooks/useV4SwapEnabled'
import { createSwapTxGasExecutionConfig } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxGasExecutionConfig'
import type { SwapTxGasExecutionConfig } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxGasExecutionConfig.types'

/**
 * Resolves swap execution config (gas strategies, v4 flag, batching) for a given chain.
 * Use this when you have `derivedSwapInfo` (or `chainId`) but are not under `SwapFormContext`.
 */
export function useSwapTxGasExecutionConfigForChain(
  chainId: UniverseChainId,
): SwapTxGasExecutionConfig {
  const activeGasStrategy = useActiveGasStrategy(chainId, 'general')
  const shadowGasStrategies = useShadowGasStrategies(chainId, 'general')
  const v4SwapEnabled = useV4SwapEnabled(chainId)
  const { getCanBatchTransactions } = useUniswapContext()

  return useMemo(
    () =>
      createSwapTxGasExecutionConfig({
        v4SwapEnabled,
        activeGasStrategy,
        shadowGasStrategies,
        getCanBatchTransactions,
      }),
    [v4SwapEnabled, activeGasStrategy, shadowGasStrategies, getCanBatchTransactions],
  )
}

/**
 * Resolves swap execution config (gas strategies, v4 flag, batching) for the current swap chain.
 */
export function useSwapTxGasExecutionConfig(): SwapTxGasExecutionConfig {
  const { chainId } = useSwapFormContext().derivedSwapInfo
  return useSwapTxGasExecutionConfigForChain(chainId)
}
