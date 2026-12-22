import { useSelector } from 'react-redux'
import { isUniswapDelegationImplementation } from 'uniswap/src/features/smartWallet/delegation/isUniswapDelegationImplementation'
import { selectDelegateImplementationAddressForChain } from 'uniswap/src/features/smartWallet/delegation/slice'
import type { DelegationRootState } from 'uniswap/src/features/smartWallet/delegation/types'

export function useIsSmartWalletDelegatedOnChain(chainId: number | undefined): boolean {
  return useSelector((state: DelegationRootState) => {
    if (chainId == null) {
      return false
    }
    const delegateImplementationAddress = selectDelegateImplementationAddressForChain(
      state,
      chainId,
    )
    return isUniswapDelegationImplementation(delegateImplementationAddress)
  })
}
