import { useEffect } from 'react'
import { useDispatch } from 'react-redux'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  applyDelegationUpdates,
  fetchDelegationStateUpdates,
} from 'uniswap/src/features/smartWallet/delegation/applyCheckDelegationResponse'
import { resetDelegationState } from 'uniswap/src/features/smartWallet/delegation/slice'
import { EIP7702_TRADING_API_CHAIN_IDS } from 'uniswap/src/features/smartWallet/eip7702/tradingApiChainIds'

/**
 * Platform-agnostic: sync delegation Redux state when `walletAddress` changes.
 * Uses Trading API `check_delegation` (backend eth_getCode) as the single source of truth.
 * In-flight requests are cancelled (ignored) on address change / unmount so stale responses
 * cannot overwrite the active wallet session.
 */
export function useSyncWalletDelegationForAddress(walletAddress: Address | undefined): void {
  const dispatch = useDispatch()
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)

  useEffect((): (() => void) | undefined => {
    if (!walletAddress) {
      dispatch(resetDelegationState())
      return undefined
    }
    if (!smartWalletEnabled) {
      return undefined
    }

    let cancelled = false
    const address = walletAddress
    fetchDelegationStateUpdates(address, EIP7702_TRADING_API_CHAIN_IDS)
      .then((updates) => {
        if (!cancelled) {
          applyDelegationUpdates(dispatch, updates)
        }
      })
      .catch(() => undefined)

    return (): void => {
      cancelled = true
    }
  }, [walletAddress, smartWalletEnabled, dispatch])
}
