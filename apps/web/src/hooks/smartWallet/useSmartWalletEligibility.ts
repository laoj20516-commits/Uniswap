import { useAccount } from 'hooks/useAccount'
import { useWebEip7702WalletSupport } from 'hooks/smartWallet/useWebEip7702WalletSupport'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useIsSmartWalletDelegatedOnChain } from 'uniswap/src/features/smartWallet/delegation/hooks/useIsSmartWalletDelegatedOnChain'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { isAddress } from 'utilities/src/addresses'
import type { Address } from 'viem'

export function useSmartWalletEligibility(chainId: number | undefined): {
  smartWalletEnabled: boolean
  walletAddress?: Address
  isDelegated: boolean
  supportsEip7702Signing: boolean
  unsupportedReason?: string
  canShowEnableUi: boolean
} {
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const account = useAccount()
  const walletAddress: Address | undefined = account.address ? isAddress(account.address) || undefined : undefined
  const isDelegated = useIsSmartWalletDelegatedOnChain(chainId)
  const { supportsEip7702Signing, unsupportedReason } = useWebEip7702WalletSupport(chainId)

  const chainSupported = chainId != null && isEip7702SupportedChainId(chainId)
  const canShowEnableUi =
    smartWalletEnabled &&
    Boolean(walletAddress) &&
    chainSupported &&
    !isDelegated &&
    supportsEip7702Signing

  return {
    smartWalletEnabled,
    walletAddress,
    isDelegated,
    supportsEip7702Signing,
    unsupportedReason,
    canShowEnableUi,
  }
}
