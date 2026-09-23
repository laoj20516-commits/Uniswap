import { useEnabledChainsWithConnector } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useIsSmartWalletDelegatedOnChain } from 'uniswap/src/features/smartWallet/delegation/hooks/useIsSmartWalletDelegatedOnChain'
import { useSmartWalletEnableFlow } from 'uniswap/src/features/smartWallet/delegation/hooks/useSmartWalletEnableFlow'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { useEvent } from 'utilities/src/react/hooks'
import { useBooleanState } from 'utilities/src/react/useBooleanState'
import type { Address } from 'viem'
import { useWalletDelegationService } from 'wallet/src/features/smartWallet/useWalletDelegationService'
import { useWalletSmartWalletDelegationActions } from 'wallet/src/features/smartWallet/useWalletSmartWalletDelegationActions'
import { useActiveAccountAddress } from 'wallet/src/features/wallet/hooks'

export function usePostSwapSmartWalletNudge(): {
  isOpen: boolean
  isPending: boolean
  onSwapSubmitted: () => void
  close: () => void
  handleEnable: () => Promise<void>
} {
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const activeAccountAddress = useActiveAccountAddress()
  const walletAddress = activeAccountAddress as Address | undefined
  const { defaultChainId } = useEnabledChainsWithConnector()
  const isDelegated = useIsSmartWalletDelegatedOnChain(defaultChainId)
  const { value: isOpen, setTrue: open, setFalse: close } = useBooleanState(false)

  const delegationService = useWalletDelegationService()
  const delegationActions = useWalletSmartWalletDelegationActions(delegationService)
  const { enableOnChain, isPending } = useSmartWalletEnableFlow(delegationActions, {
    walletAddress,
    chainId: defaultChainId,
  })

  const onSwapSubmitted = useEvent(() => {
    if (
      !smartWalletEnabled ||
      !walletAddress ||
      defaultChainId == null ||
      !isEip7702SupportedChainId(defaultChainId) ||
      isDelegated
    ) {
      return
    }
    open()
  })

  const handleEnable = useEvent(async () => {
    try {
      await enableOnChain()
      close()
    } catch {
      // useSmartWalletEnableFlow sets errorMessage; keep nudge open
    }
  })

  return { isOpen, isPending, onSwapSubmitted, close, handleEnable }
}
