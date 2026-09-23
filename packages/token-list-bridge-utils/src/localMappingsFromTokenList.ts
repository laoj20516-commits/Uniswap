import type { TokenList } from '@laotl5342/token-lists'
import type { MappedTokenData } from './constants/types.js'
import { ChainId } from './constants/chainId.js'

export function getBridgeInfoForChain(
  token: {
    chainId: number
    address: string
    decimals?: number
    extensions?: unknown
  },
  chainId: number
): { tokenAddress: string } | undefined {
  const ext = token.extensions as Record<string, unknown> | undefined
  const bridgeInfo = ext?.bridgeInfo as
    | Record<string, { tokenAddress?: string }>
    | undefined
  if (!bridgeInfo || typeof bridgeInfo !== 'object') return undefined
  const entry = bridgeInfo[String(chainId)]
  return entry?.tokenAddress ? { tokenAddress: entry.tokenAddress } : undefined
}

export function buildMappingsFromTokenList(
  tokenList: TokenList,
  chainId: number
): MappedTokenData {
  const out: MappedTokenData = {}
  for (const token of tokenList.tokens) {
    if (token.chainId !== ChainId.MAINNET) continue
    const bridge = getBridgeInfoForChain(token, chainId)
    if (!bridge?.tokenAddress) continue
    const l1Key = token.address.toLowerCase()
    out[l1Key] = {
      childToken: bridge.tokenAddress,
      decimals: token.decimals ?? 18,
    }
  }
  return out
}

export function sortMappingsKeys(data: MappedTokenData): MappedTokenData {
  const keys = Object.keys(data).sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  )
  const out: MappedTokenData = {}
  for (const k of keys) {
    out[k] = data[k]
  }
  return out
}
