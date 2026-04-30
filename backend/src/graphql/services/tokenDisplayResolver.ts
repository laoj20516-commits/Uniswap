/**
 * Token 展示字段（symbol/name）：GraphQL 缓存 + `getLocalTokenForLookup`，属列表合并元数据路径。
 *
 * @see {@link ./localDataService.ts} 列表类源 = 元数据为主；行情见 tokenMarketService + historical*.json
 */
import type { Maybe } from '../../constants/chainAddresses.js'
import {
  getChainFromChainId,
  getNativeCurrencyByChain,
  getWrappedNativeAddressByChainIdSync,
} from '../../constants/chainAddresses.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getCached, hasCached } from '../utils/graphQLcache.js'
import { getLocalTokenForLookup } from './localDataService.js'

export interface TokenDisplayInfo {
  symbol: string
  name: string
}

export function resolveTokenDisplayInfo(
  tokenId: string,
  symbol: Maybe<string>,
  name: Maybe<string>,
  chainId: number
): TokenDisplayInfo {
  const chain = getChainFromChainId(chainId)
  let isNativeToken = false

  if (chain) {
    try {
      const currency = currencyFromChainAndAddress(chain, tokenId)
      isNativeToken = currency !== null && isNativeCurrency(currency)
      const addressForGraphQLCache =
        isNativeToken
          ? ''
          : AddressValidator.normalizeToken(chain, tokenId) ||
            AddressValidator.normalizeNative(chain, tokenId) ||
            tokenId
      const graphQLCacheKey = CacheKeys.token({ chain, address: addressForGraphQLCache })

      if (hasCached(graphQLCacheKey)) {
        const cachedToken = getCached<Record<string, unknown>>(graphQLCacheKey)
        if (cachedToken) {
          const cachedSymbol = (cachedToken.symbol as string)?.trim() || ''
          const cachedName = (cachedToken.name as string)?.trim() || ''
          if (cachedSymbol || cachedName) {
            return {
              symbol: cachedSymbol || cachedName || symbol?.trim() || '',
              name: cachedName || cachedSymbol || name?.trim() || '',
            }
          }
        }
      }
    } catch {
      // ignore cache/currency resolution failures and continue to local fallback
    }

    const addressPart = typeof tokenId === 'string' && tokenId.includes(':') ? tokenId.split(':')[1] : tokenId
    const localToken = getLocalTokenForLookup(chain, isNativeToken ? undefined : addressPart)
    if (localToken) {
      const localSymbol = localToken.symbol?.trim() || ''
      const localName = localToken.name?.trim() || ''
      if (localSymbol || localName) {
        return {
          symbol: localSymbol || localName || symbol?.trim() || '',
          name: localName || localSymbol || name?.trim() || '',
        }
      }
    }
  }

  const symbolValue = symbol?.trim() || ''
  const nameValue = name?.trim() || ''
  if (!symbolValue && !nameValue) {
    const addressSuffix = tokenId.slice(-6).toUpperCase()
    return { symbol: addressSuffix, name: `Token ${addressSuffix}` }
  }
  if (!symbolValue && nameValue) {return { symbol: nameValue, name: nameValue }}
  if (symbolValue && !nameValue) {return { symbol: symbolValue, name: symbolValue }}
  return { symbol: symbolValue, name: nameValue }
}

function tokenIdMatchesWrappedNative(addressPart: string, wrappedAddress: string): boolean {
  const w = wrappedAddress.trim()
  const t = addressPart.trim()
  if (!w || !t) {return false}
  if (w.startsWith('0x') && t.startsWith('0x')) {
    return t.toLowerCase() === w.toLowerCase()
  }
  return t === w
}

/**
 * API 层：池子/报价返回中的 token 若为该链的 wrapped native（如主网 WETH），统一用原生占位地址与原生 symbol/name（与 chainInfo / NATIVE_CURRENCY_BY_CHAIN_ID 一致，主网 name 为 Ethereum）。
 * 与链上 canonical token 地址（池内仍为 WETH 合约）解耦，仅影响对外 JSON/GraphQL 展示。
 */
export function applyApiNativeDisplayForWrappedNative(
  chainId: number,
  tokenId: string,
  resolvedDisplay: TokenDisplayInfo,
): { id: string; symbol: string; name: string } {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    return {
      id: tokenId,
      symbol: resolvedDisplay.symbol,
      name: resolvedDisplay.name,
    }
  }

  const wrappedRaw = getWrappedNativeAddressByChainIdSync(chainId)
  const addressPart =
    typeof tokenId === 'string' && tokenId.includes(':') ? tokenId.split(':').pop()!.trim() : tokenId.trim()

  if (!tokenIdMatchesWrappedNative(addressPart, wrappedRaw)) {
    return {
      id: tokenId,
      symbol: resolvedDisplay.symbol,
      name: resolvedDisplay.name,
    }
  }

  const native = getNativeCurrencyByChain(chain)
  if (!native) {
    return {
      id: tokenId,
      symbol: resolvedDisplay.symbol,
      name: resolvedDisplay.name,
    }
  }

  return {
    id: native.address,
    symbol: native.symbol,
    name: native.name,
  }
}
