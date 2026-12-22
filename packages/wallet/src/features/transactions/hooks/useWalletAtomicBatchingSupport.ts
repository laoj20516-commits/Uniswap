import { useAtomValue } from 'jotai'
import { useSelector } from 'react-redux'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { oneClickSwapOverrideDisabledAtom } from 'uniswap/src/features/transactions/components/settings/oneClickSwapOverrideAtom'
import { selectTransactionSettings } from 'uniswap/src/features/transactions/components/settings/selectors'
import { TransactionSettingKey } from 'uniswap/src/features/transactions/components/settings/slice'
import { useEvent } from 'utilities/src/react/hooks'

export const WALLET_ATOMIC_BATCHING_CHAIN_IDS: UniverseChainId[] = [
  UniverseChainId.Mainnet,
  UniverseChainId.ArbitrumOne,
  UniverseChainId.Base,
  UniverseChainId.Optimism,
  UniverseChainId.Polygon,
]

/** Shared batched-swap gating for wallet swap UI and EIP-7702 mismatch detection. */
export function useWalletAtomicBatchingSupport(): {
  getCanBatchTransactions: (chainId?: UniverseChainId) => boolean
  getIsAtomicBatchingSupported: (input: { chainId: number }) => Promise<boolean>
} {
  const isBatchedSwapsFlagEnabled = useFeatureFlag(FeatureFlags.BatchedSwaps)
  const swapSettings = useSelector(selectTransactionSettings(TransactionSettingKey.Swap))
  const oneClickSwapOverrideDisabled = useAtomValue(oneClickSwapOverrideDisabledAtom)
  const isOneClickSwapEnabled =
    (swapSettings.oneClickSwapEnabled ?? true) && !oneClickSwapOverrideDisabled

  const getCanBatchTransactions = useEvent((chainId?: UniverseChainId) => {
    return Boolean(
      isBatchedSwapsFlagEnabled &&
        isOneClickSwapEnabled &&
        chainId &&
        WALLET_ATOMIC_BATCHING_CHAIN_IDS.includes(chainId),
    )
  })

  const getIsAtomicBatchingSupported = useEvent(async (input: { chainId: number }) => {
    return getCanBatchTransactions(input.chainId as UniverseChainId)
  })

  return { getCanBatchTransactions, getIsAtomicBatchingSupported }
}
