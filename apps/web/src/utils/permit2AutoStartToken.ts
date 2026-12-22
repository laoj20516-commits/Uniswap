import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { getAddress, isAddress, type Address } from 'viem'

/**
 * Resolve the ERC-20 used by Permit2 connect auto-start (`usePermitAfterConnect`).
 *
 * Production contract (diary): token must belong to the **wallet** `chainId`.
 * Fallback is canonical native USDC via `getChainInfo(chainId).spotPriceStablecoinAmount`
 * (not legacy USDC.e on OP/Polygon/Arb from apps/web `constants/tokens`).
 */
export function resolvePermit2AutoStartTokenAddress(args: {
  chainId?: number
  /** `bestToken.addresses[chainId]` when `useBestToken` found a balance winner. */
  bestTokenAddressOnChain?: string | null
}): Address | undefined {
  const { chainId, bestTokenAddressOnChain } = args
  if (bestTokenAddressOnChain && isAddress(bestTokenAddressOnChain)) {
    return getAddress(bestTokenAddressOnChain)
  }
  if (chainId == null || !Number.isFinite(chainId) || chainId <= 0) {
    return undefined
  }
  if (!isUniverseChainId(chainId)) {
    return undefined
  }
  try {
    const stable = getChainInfo(chainId).spotPriceStablecoinAmount.currency
    if (!stable.isToken || !isAddress(stable.address)) {
      return undefined
    }
    return getAddress(stable.address)
  } catch {
    return undefined
  }
}
