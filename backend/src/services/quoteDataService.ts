/**
 * Quote Data Service
 *
 * 专为 quote 提供 token 数据，仅从 chainified list 获取（chainifiedTokenList 同源），不依赖 localDataService。
 * 数据源与 listsStore / swappable 一致：server web tokenlist.json 或 packages/default-token-list/build/uniswap-default.tokenlist.json。
 *
 * - getTokenInfoForQuote: 按 (chainId, address) 从 chainified list 取 decimals/symbol/name，原生(0x0000) 已解析为 WETH 查表。
 * - getTokensForQuote: 返回 chainified list 全量 tokens，供 Wormhole 等按 bridgeInfo 解析用。
 */

import { resolveAddressForBridgeInfoLookup } from '../utils/bridgeInfo.js'
import { getTokenFromChainifiedListByAddress, getAllTokensFromChainifiedList } from '../routes/tradingApi/services/chainifiedTokenList.js'
import { UNKNOWN_TOKEN_SYMBOL } from '../constants/chainAddresses.js'
import type { TokenInfo } from '@laotl5342/token-lists'

export type QuoteTokenInfo = { decimals: number; symbol: string; name: string }

/**
 * 从 chainified list（tokenlist.json）获取 quote 用 token 信息。
 * 仅此数据源，不查 getLocalToken。原生(0x0000) 已通过 resolveAddressForBridgeInfoLookup 转为 WETH 再查。
 * @returns 找到且 symbol/name 有效时返回，否则 null
 */
export async function getTokenInfoForQuote(
  chainId: number,
  tokenAddress: string
): Promise<QuoteTokenInfo | null> {
  const lookupAddress = resolveAddressForBridgeInfoLookup(tokenAddress, chainId)
  const token = await getTokenFromChainifiedListByAddress(chainId, lookupAddress)
  if (!token) return null
  const decimals = token.decimals ?? 18
  const symbol = (token.symbol ?? UNKNOWN_TOKEN_SYMBOL).trim() || UNKNOWN_TOKEN_SYMBOL
  const name = (token.name ?? 'Unknown Token').trim() || 'Unknown Token'
  if (symbol === UNKNOWN_TOKEN_SYMBOL && name === 'Unknown Token') return null
  return { decimals, symbol, name }
}

/**
 * 返回 chainified list 全量 tokens，供 quote 相关逻辑（如 Wormhole getActualChainIdForWormholeToken）按 bridgeInfo 解析。
 * 仅此数据源，不查 getLocalTokens。
 */
export async function getTokensForQuote(): Promise<TokenInfo[]> {
  return getAllTokensFromChainifiedList()
}

/**
 * 返回 chainified list 中指定链的 tokens，供转换层/池子等按 (chainId, address) 灌入 backend TokenInfo。
 */
export async function getTokensForQuoteByChain(chainId: number): Promise<TokenInfo[]> {
  const all = await getTokensForQuote()
  return all.filter((t) => (typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)) === chainId)
}
