import { useSelector } from 'react-redux'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { selectDelegateImplementationAddressForChain } from 'uniswap/src/features/smartWallet/delegation/slice'
import type { DelegationRootState } from 'uniswap/src/features/smartWallet/delegation/types'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'

/**
 * Active swap chain's delegate implementation address (EIP-7702 / smart wallet),
 * from Redux `delegation.delegations`.
 * Requires `SwapFormProvider` and a store with `delegation` reducer (web wallet).
 */
export function useSwapDelegationAddress(): string | undefined {
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const chainId = useSwapFormContext().derivedSwapInfo.chainId

  const delegateImplementationAddress = useSelector((state: DelegationRootState) =>
    selectDelegateImplementationAddressForChain(state, chainId),
  )

  if (!smartWalletEnabled) {
    return undefined
  }

  return delegateImplementationAddress
}
