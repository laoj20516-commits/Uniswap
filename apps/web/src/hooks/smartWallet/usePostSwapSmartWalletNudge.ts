import { useAccount } from 'hooks/useAccount'
import { useSmartWalletEligibility } from 'hooks/smartWallet/useSmartWalletEligibility'
import { useWebEip7702WalletSupport } from 'hooks/smartWallet/useWebEip7702WalletSupport'
import { useWebSmartWalletDelegationActions } from 'hooks/smartWallet/useWebSmartWalletDelegationActions'
import { useEffect } from 'react'
import { useSmartWalletEnableFlow } from 'uniswap/src/features/smartWallet/delegation/hooks/useSmartWalletEnableFlow'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { useEvent } from 'utilities/src/react/hooks'
import { isAddress } from 'utilities/src/addresses'
import { useBooleanState } from 'utilities/src/react/useBooleanState'
import type { Address } from 'viem'

/**
 * Post-swap smart wallet nudge (web).
 *
 * Open conditions align with wallet `usePostSwapSmartWalletNudge`: smart-wallet gate on,
 * connected wallet, EIP-7702 chain, not already delegated. Do **not** require
 * `supportsEip7702Signing` at submit time — wallet_getCapabilities can briefly be pending
 * after a swap and would otherwise swallow the production nudge.
 */
export function usePostSwapSmartWalletNudge(): {
  isOpen: boolean
  isPending: boolean
  errorMessage?: string
  onSwapSubmitted: () => void
  close: () => void
  handleEnable: () => Promise<void>
} {
  const account = useAccount()
  const chainId = account.chainId
  const walletAddress: Address | undefined = account.address ? isAddress(account.address) || undefined : undefined
  const { smartWalletEnabled, isDelegated } = useSmartWalletEligibility(chainId)
  const { supportsEip7702Signing, isCheckingSupport } = useWebEip7702WalletSupport(chainId)
  const { value: isOpen, setTrue: open, setFalse: close } = useBooleanState(false)

  const delegationActions = useWebSmartWalletDelegationActions()
  const { enableOnChain, isPending, errorMessage } = useSmartWalletEnableFlow(delegationActions, {
    walletAddress,
    chainId,
  })

  const shouldOfferNudge =
    smartWalletEnabled &&
    Boolean(walletAddress) &&
    chainId != null &&
    isEip7702SupportedChainId(chainId) &&
    !isDelegated

  const onSwapSubmitted = useEvent(() => {
    if (!shouldOfferNudge) {
      return
    }
    open()
  })

  // If support probe settles unsupported while the nudge is open, dismiss (Enable would fail).
  useEffect(() => {
    if (!isOpen) {
      return
    }
    if (!shouldOfferNudge) {
      close()
      return
    }
    if (!isCheckingSupport && !supportsEip7702Signing) {
      close()
    }
  }, [close, isCheckingSupport, isOpen, shouldOfferNudge, supportsEip7702Signing])

  const handleEnable = useEvent(async () => {
    try {
      await enableOnChain()
      close()
    } catch {
      // errorMessage set by useSmartWalletEnableFlow
    }
  })

  return { isOpen, isPending, errorMessage, onSwapSubmitted, close, handleEnable }
}
