import type { Address, Hash } from 'viem'

export type SmartWalletDelegationActions = {
  isEnabled: boolean
  enableDelegation: (input: { chainId: number }) => Promise<Hash>
  revokeDelegation: (input: { chainId: number }) => Promise<Hash>
  /**
   * Reconcile Redux from Trading API `check_delegation` (backend eth_getCode).
   * When `waitForTxHash` is set, wait for that type-4 receipt, then poll until the
   * API reports the expected delegated/cleared state for `chainId` (or attempts exhaust).
   * `expectDelegated` distinguishes enable (true) vs revoke (false) so a premature
   * `clear` update does not exit the enable path before Anvil/backend observes code.
   */
  refreshDelegation: (input: {
    address: Address
    chainId: number
    waitForTxHash?: Hash
    expectDelegated?: boolean
  }) => Promise<void>
}
