import { Token } from '@uniswap/sdk-core'
import type { TokenInfo } from 'constants/tokens'
import { getCommonBasesForChain } from 'uniswap/src/constants/routing'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import { getAddress } from 'viem'

/**
 * Map sdk-core {@link Token} → web {@link TokenInfo} for Permit2 connect balance selection.
 * Only the current `chainId` address is populated (no cross-chain maps).
 */
export function sdkTokenToPermit2TokenInfo(token: Token): TokenInfo {
  const symbol = token.symbol ?? 'UNKNOWN'
  return {
    symbol,
    name: { en: token.name ?? symbol },
    decimals: token.decimals,
    addresses: {
      [token.chainId]: getAddress(token.address),
    },
    verified: true,
  }
}

/**
 * ERC-20 candidates for connect-time Permit2 auto-start balance selection:
 * `getChainInfo(chainId).stablecoins` ∪ non-native entries from `getCommonBasesForChain(chainId)`.
 */
export function getPermit2BalanceCandidateTokens(chainId: number): TokenInfo[] {
  if (!isUniverseChainId(chainId)) {
    return []
  }

  const seen = new Set<string>()
  const out: TokenInfo[] = []

  const add = (token: Token): void => {
    const key = token.address.toLowerCase()
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    out.push(sdkTokenToPermit2TokenInfo(token))
  }

  for (const token of getChainInfo(chainId).stablecoins) {
    add(token)
  }

  const bases = getCommonBasesForChain(chainId)
  if (bases) {
    for (const info of bases) {
      if (info.currency.isToken) {
        add(info.currency)
      }
    }
  }

  return out
}
