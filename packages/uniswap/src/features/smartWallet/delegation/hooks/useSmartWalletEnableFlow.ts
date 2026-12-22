import { useState } from 'react'
import type { SmartWalletDelegationActions } from 'uniswap/src/features/smartWallet/delegation/hooks/smartWalletDelegationActionsTypes'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { useEvent } from 'utilities/src/react/hooks'
import type { Address, Hash } from 'viem'

type SmartWalletEnableFlowInput = {
  walletAddress: Address | undefined
  chainId: number | undefined
}

export function useSmartWalletEnableFlow(
  actions: SmartWalletDelegationActions,
  input: SmartWalletEnableFlowInput,
): {
  isPending: boolean
  errorMessage: string | undefined
  enableOnChain: () => Promise<Hash>
  revokeOnChain: () => Promise<Hash>
  clearError: () => void
} {
  const [isPending, setIsPending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | undefined>()

  const enableOnChain = useEvent(async (): Promise<Hash> => {
    const { walletAddress, chainId } = input
    if (!actions.isEnabled) {
      throw new Error('Smart wallet feature is disabled')
    }
    if (!walletAddress) {
      throw new Error('Wallet is not connected')
    }
    if (chainId == null || !isEip7702SupportedChainId(chainId)) {
      throw new Error('Smart wallet is not supported on this network')
    }
    setIsPending(true)
    setErrorMessage(undefined)
    try {
      const hash = await actions.enableDelegation({ chainId })
      await actions.refreshDelegation({
        address: walletAddress,
        chainId,
        waitForTxHash: hash,
        expectDelegated: true,
      })
      return hash
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to enable smart wallet'
      setErrorMessage(message)
      throw error
    } finally {
      setIsPending(false)
    }
  })

  const revokeOnChain = useEvent(async (): Promise<Hash> => {
    const { walletAddress, chainId } = input
    if (!actions.isEnabled) {
      throw new Error('Smart wallet feature is disabled')
    }
    if (!walletAddress) {
      throw new Error('Wallet is not connected')
    }
    if (chainId == null || !isEip7702SupportedChainId(chainId)) {
      throw new Error('Smart wallet is not supported on this network')
    }
    setIsPending(true)
    setErrorMessage(undefined)
    try {
      const hash = await actions.revokeDelegation({ chainId })
      await actions.refreshDelegation({
        address: walletAddress,
        chainId,
        waitForTxHash: hash,
        expectDelegated: false,
      })
      return hash
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to disable smart wallet'
      setErrorMessage(message)
      throw error
    } finally {
      setIsPending(false)
    }
  })

  const clearError = useEvent(() => {
    setErrorMessage(undefined)
  })

  return { isPending, errorMessage, enableOnChain, revokeOnChain, clearError }
}
