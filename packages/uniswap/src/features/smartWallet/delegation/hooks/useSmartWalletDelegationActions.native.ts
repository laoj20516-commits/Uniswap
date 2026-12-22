import type { DelegationService } from 'uniswap/src/features/smartWallet/delegation/delegation'
import type { SmartWalletDelegationActions } from 'uniswap/src/features/smartWallet/delegation/hooks/smartWalletDelegationActionsTypes'
import { PlatformSplitStubError } from 'utilities/src/errors'

/** Native apps use `useWalletSmartWalletDelegationActions` from the wallet package. */
export function useSmartWalletDelegationActions(
  _delegationService: DelegationService,
): SmartWalletDelegationActions {
  throw new PlatformSplitStubError('useSmartWalletDelegationActions')
}
