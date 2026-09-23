import { useAccount } from 'hooks/useAccount'
import useSelectChain from 'hooks/useSelectChain'
import { useEffect, useRef } from 'react'
import { useMultichainContext } from 'state/multichain/useMultichainContext'
import { useUrlContext } from 'uniswap/src/contexts/UrlContext'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getParsedChainId } from 'utils/chainParams'

/**
 * When the swap URL includes `?chain=…`, prompt the connected wallet to switch once per URL chain value.
 * Does not react to in-app multichain token-selector chain filters (those do not change the URL).
 */
export function useSyncWalletChainFromSwapUrl(): void {
  const account = useAccount()
  const selectChain = useSelectChain()
  const { isMultichainContext } = useMultichainContext()
  const { useParsedQueryString } = useUrlContext()
  const parsedQs = useParsedQueryString()
  const urlChainId = getParsedChainId(parsedQs)
  const lastSyncedUrlChainIdRef = useRef<UniverseChainId | null>(null)
  const syncInFlightRef = useRef<UniverseChainId | null>(null)

  useEffect(() => {
    if (!isMultichainContext || !account.isConnected || urlChainId == null) {
      return
    }

    if (lastSyncedUrlChainIdRef.current === urlChainId) {
      return
    }

    if (account.chainId === urlChainId) {
      lastSyncedUrlChainIdRef.current = urlChainId
      return
    }

    if (syncInFlightRef.current === urlChainId) {
      return
    }

    syncInFlightRef.current = urlChainId
    void selectChain(urlChainId).then((success) => {
      syncInFlightRef.current = null
      if (success) {
        lastSyncedUrlChainIdRef.current = urlChainId
      }
    })
  }, [account.chainId, account.isConnected, isMultichainContext, selectChain, urlChainId])
}
