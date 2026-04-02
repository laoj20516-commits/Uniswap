import { useSelector } from 'react-redux'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { selectDelegationAddressForChain } from 'uniswap/src/features/smartWallet/delegation/slice'
import type { DelegatedState } from 'uniswap/src/features/smartWallet/delegation/types'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'

/**
 * Active swap chain’s delegated address (7702 / smart wallet), from Redux `delegation.delegations`.
 * Requires `SwapFormProvider` and a store with `delegation` reducer (web wallet).
 */
export function useSwapDelegationAddress(): string | undefined {
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const chainId = useSwapFormContext().derivedSwapInfo.chainId

  const delegatedAddress = useSelector((state: { delegation: DelegatedState }) =>
    selectDelegationAddressForChain(state, chainId),
  )

  if (!smartWalletEnabled) {
    return undefined
  }

  return delegatedAddress
}
