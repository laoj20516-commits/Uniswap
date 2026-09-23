/**
 * Quote Data Service
 *
 * 专为 quote 提供 token 数据，仅从 chainified list 获取（chainifiedTokenList 同源），不依赖 localDataService。
 * 数据源与 listsStore / swappable 一致：server web tokenlist.json 或 packages/default-token-list/build/uniswap-default.tokenlist.json。
 *
 * - getTokenInfoForQuote: 按 (chainId, address 或符号如 USDT/ETH) 解析；地址走 chainified list；符号与同链列表匹配（与 Routing API / CurrencyLookup 一致）；原生占位与 validation.isNativeTokenAddress 一致。
 * - getTokensForQuote: 返回 chainified list 全量 tokens，供 quote 相关逻辑按 bridgeInfo 等扩展字段解析。
 */

import { getAddress } from '@ethersproject/address'
import { resolveAddressForBridgeInfoLookup } from '../utils/bridgeInfo.js'
import {
  getTokenFromChainifiedListByAddress,
  getAllTokensFromChainifiedList,
  getTokensFromTokenListForChain,
} from '../routes/tradingApi/services/chainifiedTokenList.js'
import { UNKNOWN_TOKEN_SYMBOL, getChainFromChainId } from '../constants/chainAddresses.js'
import type { TokenInfo } from '@laotl5342/token-lists'
import { isNativeTokenAddress } from '../graphql/utils/validation.js'
import { getNativeCurrencyDescriptor } from '../graphql/utils/currencyResolver.js'

export type QuoteTokenInfo = { decimals: number; symbol: string; name: string }

function tokenInfoToQuote(token: TokenInfo): QuoteTokenInfo | null {
  // Tokenlist / chainified list must carry explicit decimals (Uniswap TokenInfo contract).
  // Do not invent 18 — that poisons quote math for 6/8-dec assets.
  if (token.decimals == null || !Number.isFinite(Number(token.decimals))) {
    return null
  }
  const decimals = Number(token.decimals)
  const symbol = (token.symbol ?? UNKNOWN_TOKEN_SYMBOL).trim() || UNKNOWN_TOKEN_SYMBOL
  const name = (token.name ?? 'Unknown Token').trim() || 'Unknown Token'
  if (symbol === UNKNOWN_TOKEN_SYMBOL && name === 'Unknown Token') {return null}
  return { decimals, symbol, name }
}

const EVM_ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/

/** 与 getTokenInfoForQuote 同源：原生 / 0x 地址 / 符号 → 供 USD 价格与 getLocalToken 查找用的合约地址 */
export type ResolveQuoteTokenRefResult =
  | { type: 'native' }
  | { type: 'erc20'; address: string }
  | { type: 'not_found' }

/**
 * 将 quote 请求中的 token 引用（原生占位、40 位 hex、或符号如 USDC）解析为 ERC-20 合约地址或标记为原生。
 * 与 getTokenInfoForQuote 规则一致，避免把符号字符串当作地址传给 getPriceInUsdFromChainAndAddress / getLocalToken。
 */
export async function resolveQuoteTokenRef(chainId: number, tokenRef: string): Promise<ResolveQuoteTokenRefResult> {
  const trimmed = (tokenRef ?? '').trim()
  if (!trimmed) {
    return { type: 'not_found' }
  }

  const chain = getChainFromChainId(chainId)
  if (chain && isNativeTokenAddress(trimmed, chain)) {
    return { type: 'native' }
  }

  if (EVM_ADDRESS_RE.test(trimmed)) {
    const lookupAddress = resolveAddressForBridgeInfoLookup(trimmed, chainId)
    const token = await getTokenFromChainifiedListByAddress(chainId, lookupAddress)
    if (token) {
      const raw = String(token.address ?? '')
      try {
        return { type: 'erc20', address: getAddress(raw) }
      } catch {
        return raw ? { type: 'erc20', address: raw } : { type: 'not_found' }
      }
    }
    // 未在默认 list 中的合约地址仍参与报价/价格查询（与 currencyFromChainIdAndAddress 行为一致）
    try {
      return { type: 'erc20', address: getAddress(trimmed) }
    } catch {
      return { type: 'erc20', address: trimmed.toLowerCase() }
    }
  }

  const chainTokens = await getTokensFromTokenListForChain(chainId)
  const want = trimmed.toUpperCase()
  const matches = chainTokens.filter((t) => (t.symbol ?? '').trim().toUpperCase() === want)
  if (matches.length === 0) {
    return { type: 'not_found' }
  }
  matches.sort((a, b) => String(a.address).toLowerCase().localeCompare(String(b.address).toLowerCase()))
  const raw = String(matches[0]!.address ?? '')
  try {
    return { type: 'erc20', address: getAddress(raw) }
  } catch {
    return raw ? { type: 'erc20', address: raw } : { type: 'not_found' }
  }
}

/**
 * 从 chainified list（tokenlist.json）获取 quote 用 token 信息。
 * 仅此数据源，不查 getLocalToken。支持：原生占位与符号（ETH 等）、0x 地址（含 0x000… 经 bridge 解析为 WETH 查表）、ERC20 符号（USDC/USDT 等）。
 * @returns 找到且 symbol/name 有效时返回，否则 null
 */
export async function getTokenInfoForQuote(
  chainId: number,
  tokenAddress: string
): Promise<QuoteTokenInfo | null> {
  const trimmed = (tokenAddress ?? '').trim()
  if (!trimmed) {return null}

  const chain = getChainFromChainId(chainId)
  if (chain && isNativeTokenAddress(trimmed, chain)) {
    const desc = getNativeCurrencyDescriptor(chainId)
    if (desc) {
      return { decimals: desc.decimals, symbol: desc.symbol, name: desc.name }
    }
    return null
  }

  if (EVM_ADDRESS_RE.test(trimmed)) {
    const lookupAddress = resolveAddressForBridgeInfoLookup(trimmed, chainId)
    const token = await getTokenFromChainifiedListByAddress(chainId, lookupAddress)
    if (!token) {return null}
    return tokenInfoToQuote(token)
  }

  const chainTokens = await getTokensFromTokenListForChain(chainId)
  const want = trimmed.toUpperCase()
  const matches = chainTokens.filter((t) => (t.symbol ?? '').trim().toUpperCase() === want)
  if (matches.length === 0) {return null}
  matches.sort((a, b) => String(a.address).toLowerCase().localeCompare(String(b.address).toLowerCase()))
  return tokenInfoToQuote(matches[0]!)
}

/**
 * 返回 chainified list 全量 tokens，供 quote 相关逻辑按 bridgeInfo 等扩展字段解析。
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
