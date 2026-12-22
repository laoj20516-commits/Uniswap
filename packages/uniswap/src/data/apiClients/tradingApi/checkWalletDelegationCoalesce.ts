import type {
  WalletCheckDelegationRequestBody,
  WalletCheckDelegationResponseBody,
} from 'uniswap/src/data/tradingApi/__generated__'
import { stableTradingApiParamsKey } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'

const inflightCheckWalletDelegation = new Map<
  string,
  Promise<WalletCheckDelegationResponseBody>
>()

/**
 * Stable in-flight coalesce key for identical wallet×chain fan-out.
 * Connect mounts both delegation Redux sync and mismatch bulk check — same params must share one HTTP call.
 */
export function buildCheckWalletDelegationInflightKey(
  params: WalletCheckDelegationRequestBody,
): string {
  const walletAddresses = [...(params.walletAddresses ?? [])]
    .map((address) => address.toLowerCase())
    .sort()
  const chainIds = [...(params.chainIds ?? [])].map((chainId) => String(chainId)).sort()
  return stableTradingApiParamsKey({ walletAddresses, chainIds })
}

/**
 * Coalesce concurrent `check_delegation` requests with identical normalized params.
 * Clears the in-flight entry when the shared promise settles (success or failure).
 */
export function coalesceInflightCheckWalletDelegation(
  params: WalletCheckDelegationRequestBody,
  execute: () => Promise<WalletCheckDelegationResponseBody>,
): Promise<WalletCheckDelegationResponseBody> {
  const key = buildCheckWalletDelegationInflightKey(params)
  const existing = inflightCheckWalletDelegation.get(key)
  if (existing) {
    return existing
  }

  const run = execute().finally(() => {
    if (inflightCheckWalletDelegation.get(key) === run) {
      inflightCheckWalletDelegation.delete(key)
    }
  })
  inflightCheckWalletDelegation.set(key, run)
  return run
}

/** Test-only: reset module coalesce state between Jest cases. */
export function resetCheckWalletDelegationInflightForTests(): void {
  inflightCheckWalletDelegation.clear()
}
