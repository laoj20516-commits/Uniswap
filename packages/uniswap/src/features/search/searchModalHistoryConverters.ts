/**
 * WEB-6283 / WEB-5131: Map search modal list options → minimal `SearchResult` shapes for Redux.
 * Dynamic fields (token currencyInfo, pool display, NFT metadata, wallet ENS/unitag) hydrate at read time
 * via `useRecentlySearchedOptions`, `usePoolSearchResultsToPoolOptions`, etc.
 */
import type { NFTCollectionOption, PoolOption } from 'uniswap/src/components/lists/items/types'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import type {
  NFTCollectionSearchResult,
  PoolSearchResultStored,
  TokenSearchResult,
} from 'uniswap/src/features/search/SearchResult'
import { SearchResultType } from 'uniswap/src/features/search/SearchResult'

/** Minimal pool identity; token infos are re-fetched in `usePoolSearchResultsToPoolOptions`. */
export function poolOptionToStoredSearchResult(item: PoolOption): PoolSearchResultStored {
  const {
    chainId,
    poolId,
    token0CurrencyInfo,
    token1CurrencyInfo,
    protocolVersion,
    feeTier,
    hookAddress,
  } = item
  return {
    type: SearchResultType.Pool,
    chainId,
    poolId,
    token0CurrencyId: token0CurrencyInfo.currencyId,
    token1CurrencyId: token1CurrencyInfo.currencyId,
    protocolVersion,
    feeTier,
    ...(hookAddress !== undefined && hookAddress !== ''
      ? { hookAddress: hookAddress as Address }
      : {}),
  }
}

/** Persist only type + chainId + address; name/imageUrl/isVerified re-fetched at use site. */
export function nftOptionToStoredSearchResult(
  item: NFTCollectionOption,
): NFTCollectionSearchResult {
  return {
    type: SearchResultType.NFTCollection,
    chainId: item.chainId,
    address: item.address,
  }
}

/** Only persist chainId + address; full `currencyInfo` is refetched at read time (WEB-5131 / WEB-6283). */
export function currencyInfoToTokenSearchResult(currencyInfo: CurrencyInfo): TokenSearchResult {
  const address = currencyInfo.currency.isToken
    ? currencyInfo.currency.address
    : getNativeAddress(currencyInfo.currency.chainId)

  return {
    type: SearchResultType.Token,
    chainId: currencyInfo.currency.chainId,
    address: (address ?? null) as Address | null,
  }
}
