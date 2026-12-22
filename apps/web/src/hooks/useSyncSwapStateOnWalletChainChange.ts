import { useAccount } from 'hooks/useAccount'
import { resolveSwapStateAfterWalletChainChange } from 'hooks/syncSwapStateAfterWalletChainChange'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMultichainContext } from 'state/multichain/useMultichainContext'
import { useIsSupportedChainIdCallback } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { usePrevious } from 'utilities/src/react/hooks'

/**
 * When the connected wallet switches chain externally (MetaMask popup, etc.), align swap form
 * state and URL with the new chain — same side effects as NavBar {@link ChainSelector} without
 * calling `wallet_switchEthereumChain` again.
 *
 * Bridge swaps preserve form tokens and only sync URL `chain`. Same-chain swaps reset when tokens
 * are not valid on the new wallet chain.
 *
 * Must run under {@link SwapFormContextProvider} and {@link MultichainContextProvider}.
 */
export function useSyncSwapStateOnWalletChainChange(): void {
  const account = useAccount()
  const prevWalletChainId = usePrevious(account.chainId)
  const { input, output, updateSwapForm } = useSwapFormContext()
  const { isMultichainContext, setSelectedChainId } = useMultichainContext()
  const isSupportedChain = useIsSupportedChainIdCallback()
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    if (!isMultichainContext || !account.isConnected) {
      return
    }

    const newChainId = account.chainId
    if (newChainId == null || !isSupportedChain(newChainId)) {
      return
    }

    if (prevWalletChainId == null || prevWalletChainId === newChainId) {
      return
    }

    setSelectedChainId(newChainId)

    const resolution = resolveSwapStateAfterWalletChainChange({
      newChainId,
      input,
      output,
      searchParams,
    })

    if (resolution.kind === 'sync-url-only') {
      setSearchParams(resolution.nextParams, { replace: true })
      return
    }

    updateSwapForm(resolution.formUpdate)
    setSearchParams(resolution.nextParams, { replace: true })
  }, [
    account.chainId,
    account.isConnected,
    input,
    isMultichainContext,
    isSupportedChain,
    output,
    prevWalletChainId,
    searchParams,
    setSearchParams,
    setSelectedChainId,
    updateSwapForm,
  ])
}
