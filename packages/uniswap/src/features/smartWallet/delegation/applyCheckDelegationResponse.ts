import type { Dispatch } from 'redux'
import { checkWalletDelegation } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import type { WalletCheckDelegationResponseBody } from 'uniswap/src/data/tradingApi/__generated__'
import type { ChainId } from 'uniswap/src/data/tradingApi/__generated__/models/ChainId'
import {
  clearDelegateImplementationForChain,
  updateDelegateImplementationState,
} from 'uniswap/src/features/smartWallet/delegation/slice'

export type DelegationStateUpdate =
  | { chainId: string; delegateImplementationAddress: string }
  | { chainId: string; clear: true }

/**
 * Maps Trading API `check_delegation` output into Redux `delegation.delegations` updates.
 * Chains omitted from the API response (e.g. backend RPC unavailable) produce no update.
 * Only explicit `isWalletDelegatedToUniswap: false` clears a chain; malformed `true` is ignored.
 */
export function buildDelegationUpdatesFromCheckApi(
  response: WalletCheckDelegationResponseBody,
  walletAddress: string,
): DelegationStateUpdate[] {
  const updates: DelegationStateUpdate[] = []
  const normalizedWallet = walletAddress.toLowerCase()
  const walletMap = response.delegationDetails ?? {}
  const chainMap =
    Object.entries(walletMap).find(([key]) => key.toLowerCase() === normalizedWallet)?.[1] ??
    undefined

  if (!chainMap) {
    return updates
  }

  for (const [chainId, details] of Object.entries(chainMap)) {
    if (details?.isWalletDelegatedToUniswap === true) {
      // Prefer on-chain current address; do not fall back to latestDelegationAddress (always set).
      const impl = details.currentDelegationAddress
      if (impl && isValidDelegateImplementationAddress(impl)) {
        updates.push({ chainId, delegateImplementationAddress: impl })
      }
      continue
    }
    if (details?.isWalletDelegatedToUniswap === false) {
      updates.push({ chainId, clear: true })
    }
  }

  return updates
}

function isValidDelegateImplementationAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address)
}

/** Fetches backend `check_delegation` (server-side eth_getCode) and maps to Redux updates. */
export async function fetchDelegationStateUpdates(
  walletAddress: Address,
  chainIds: ChainId[],
): Promise<DelegationStateUpdate[]> {
  const response = await checkWalletDelegation({
    walletAddresses: [walletAddress],
    chainIds,
  })
  return buildDelegationUpdatesFromCheckApi(response, walletAddress)
}

export function applyDelegationUpdates(dispatch: Dispatch, updates: DelegationStateUpdate[]): void {
  for (const update of updates) {
    if ('clear' in update) {
      dispatch(clearDelegateImplementationForChain({ chainId: update.chainId }))
    } else {
      dispatch(
        updateDelegateImplementationState({
          chainId: update.chainId,
          delegateImplementationAddress: update.delegateImplementationAddress,
        }),
      )
    }
  }
}
