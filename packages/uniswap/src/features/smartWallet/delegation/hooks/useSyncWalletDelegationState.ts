import { useSyncWalletDelegationForAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSyncWalletDelegationForAddress'
import { useAccount } from 'wagmi'

/**
 * Wagmi web: sync `delegation.delegations` on connect / address change.
 */
export function useSyncWalletDelegationState(): void {
  const { address } = useAccount()
  useSyncWalletDelegationForAddress(address as Address | undefined)
}
