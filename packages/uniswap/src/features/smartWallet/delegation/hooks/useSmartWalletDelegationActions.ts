import type { DelegationService } from 'uniswap/src/features/smartWallet/delegation/delegation'
import type { SmartWalletDelegationActions } from 'uniswap/src/features/smartWallet/delegation/hooks/smartWalletDelegationActionsTypes'
import { PlatformSplitStubError } from 'utilities/src/errors'

export function useSmartWalletDelegationActions(
  _delegationService: DelegationService,
): SmartWalletDelegationActions {
  throw new PlatformSplitStubError('useSmartWalletDelegationActions')
}

export type { SmartWalletDelegationActions } from 'uniswap/src/features/smartWallet/delegation/hooks/smartWalletDelegationActionsTypes'
