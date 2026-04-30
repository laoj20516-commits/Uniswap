/**
 * Token List → Backend Adapter
 *
 * 将 packages/token-lists 的 TokenInfo（chainId + address + name + symbol + decimals）
 * 转换为 backend 使用的 TokenInfo（id + symbol + name + decimals；id 表示地址，单链上下文中即 address.toLowerCase()）。
 *
 * 约定：
 * - backend TokenInfo.id：单链池子/报价场景下 id = address.toLowerCase()；需要跨链区分时可用 idFormat: 'chainId:address'。
 * - 查找 Map 的 key：`${chainId}_${address.toLowerCase()}`，与 tokenInfoFromRpcLoader / getTokenInfo 等一致。
 */

import type { TokenInfo as TokenListTokenInfo } from '@laotl5342/token-lists'
import type { TokenInfo as BackendTokenInfo } from './quoteService.types.js'

const UNKNOWN_SYMBOL = 'UNKNOWN'
const UNKNOWN_NAME = 'Unknown Token'

export type TokenListToBackendIdFormat = 'address' | 'chainId:address'

export interface TokenListToBackendOptions {
  /** id 格式：'address' = 仅小写地址（默认，适用于单链池子）；'chainId:address' = 带链前缀 */
  idFormat?: TokenListToBackendIdFormat
}

/**
 * 单条 token-lists TokenInfo → backend TokenInfo。
 * id 默认 = address.toLowerCase()；可选 chainId:address 格式。
 */
export function tokenListTokenToBackendTokenInfo(
  token: TokenListTokenInfo,
  options: TokenListToBackendOptions = {}
): BackendTokenInfo {
  const address = (token.address ?? '').trim()
  const chainId = typeof token.chainId === 'number' ? token.chainId : parseInt(String(token.chainId ?? 0), 10)
  const id =
    options.idFormat === 'chainId:address'
      ? `${chainId}:${address.toLowerCase()}`
      : address.toLowerCase()

  return {
    id,
    symbol: (token.symbol ?? UNKNOWN_SYMBOL).trim() || UNKNOWN_SYMBOL,
    name: (token.name ?? UNKNOWN_NAME).trim() || UNKNOWN_NAME,
    decimals: typeof token.decimals === 'number' ? token.decimals : 18,
  }
}

/** 查找 Map 的 key：与 tokenInfoFromRpcLoader / getTokenInfo 等一致 */
export function toLookupKey(chainId: number, address: string): string {
  return `${chainId}_${(address ?? '').toLowerCase()}`
}

/**
 * 将 token-lists 的 tokens 转为「按 (chainId, address) 查找」的 Map。
 * Map key = toLookupKey(chainId, address)，value = backend TokenInfo（id = address.toLowerCase()，适合池子 token0/token1）。
 */
export function buildTokenListLookupMap(
  tokens: TokenListTokenInfo[],
  options: TokenListToBackendOptions = {}
): Map<string, BackendTokenInfo> {
  const map = new Map<string, BackendTokenInfo>()
  for (const t of tokens) {
    const chainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? 0), 10)
    const address = (t.address ?? '').trim()
    if (!address) {continue}
    const key = toLookupKey(chainId, address)
    map.set(key, tokenListTokenToBackendTokenInfo(t, options))
  }
  return map
}

/**
 * 从 Map 中按 (chainId, address) 查 backend TokenInfo。
 */
export function getBackendTokenInfoFromMap(
  chainId: number,
  address: string,
  map: Map<string, BackendTokenInfo>
): BackendTokenInfo | null {
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {return null}
  return map.get(toLookupKey(chainId, address)) ?? null
}

/**
 * 将 token-lists 的 tokens 转成 backend TokenInfo 数组（不建 Map，用于批量灌数据）。
 */
export function tokenListToBackendTokenInfoList(
  tokens: TokenListTokenInfo[],
  options: TokenListToBackendOptions = {}
): BackendTokenInfo[] {
  return tokens.map((t) => tokenListTokenToBackendTokenInfo(t, options))
}
