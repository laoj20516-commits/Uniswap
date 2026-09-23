import { useDelegationService } from 'state/wallets/useDelegationService'
import { useSmartWalletDelegationActions } from 'uniswap/src/features/smartWallet/delegation/hooks/useSmartWalletDelegationActions'

/** Web: EIP-7702 enable / revoke via connected wagmi wallet (type-0x4 + authorization list). */
export function useWebSmartWalletDelegationActions() {
  const delegationService = useDelegationService()
  return useSmartWalletDelegationActions(delegationService)
}
