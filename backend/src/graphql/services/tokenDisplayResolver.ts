import type { Maybe } from '../../constants/chainAddresses.js'
import { getChainFromChainId } from '../../constants/chainAddresses.js'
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
  if (!symbolValue && nameValue) return { symbol: nameValue, name: nameValue }
  if (symbolValue && !nameValue) return { symbol: symbolValue, name: symbolValue }
  return { symbol: symbolValue, name: nameValue }
}
