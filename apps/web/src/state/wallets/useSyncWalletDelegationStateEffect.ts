import { useSyncWalletDelegationState } from 'uniswap/src/features/smartWallet/delegation/hooks/useSyncWalletDelegationState'

/**
 * On wallet connect: backend `check_delegation` → Redux `delegation.delegations`.
 */
export function useSyncWalletDelegationStateEffect(): void {
  useSyncWalletDelegationState()
}
