import { useDispatch } from 'react-redux'
import {
  NFTCollectionOption,
  OnchainItemListOptionType,
  PoolOption,
  SearchModalOption,
} from 'uniswap/src/components/lists/items/types'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { NFTCollectionSearchResult, PoolSearchResult, SearchResultType, TokenSearchResult } from 'uniswap/src/features/search/SearchResult'
import { addToSearchHistory } from 'uniswap/src/features/search/searchHistorySlice'
import { walletOptionToStoredSearchResult } from 'uniswap/src/features/search/walletSearchHistoryAdapter'
import { Address } from 'viem'

/** WEB-6283: Persist only type + identifier so dynamic data can be re-fetched at use site. */

export function useAddToSearchHistory(): {
  registerSearchItem: (item: SearchModalOption) => void
  registerSearchTokenCurrencyInfo: (currencyInfo: CurrencyInfo) => void
} {
  const dispatch = useDispatch()

  const registerSearchItem = (item: SearchModalOption): void => {
    switch (item.type) {
      case OnchainItemListOptionType.Pool:
        dispatch(addToSearchHistory({ searchResult: poolOptionToStoredSearchResult(item) }))
        break
      case OnchainItemListOptionType.Token:
        dispatch(addToSearchHistory({ searchResult: currencyInfoToTokenSearchResult(item.currencyInfo) }))
        break
      case OnchainItemListOptionType.WalletByAddress:
      case OnchainItemListOptionType.Unitag:
      case OnchainItemListOptionType.ENSAddress:
        dispatch(addToSearchHistory({ searchResult: walletOptionToStoredSearchResult(item) }))
        break
      case OnchainItemListOptionType.NFTCollection:
        dispatch(addToSearchHistory({ searchResult: nftOptionToStoredSearchResult(item) }))
        break
    }
  }

  const registerSearchTokenCurrencyInfo = (currencyInfo: CurrencyInfo): void => {
    dispatch(addToSearchHistory({ searchResult: currencyInfoToTokenSearchResult(currencyInfo) }))
  }

  return { registerSearchItem, registerSearchTokenCurrencyInfo }
}

/** WEB-6283: Minimal pool identity; token infos are re-fetched in usePoolSearchResultsToPoolOptions. */
function poolOptionToStoredSearchResult(item: PoolOption): PoolSearchResult {
  const { chainId, poolId, token0CurrencyInfo, token1CurrencyInfo, protocolVersion, feeTier } = item
  return {
    type: SearchResultType.Pool,
    chainId,
    poolId,
    token0CurrencyId: token0CurrencyInfo.currencyId,
    token1CurrencyId: token1CurrencyInfo.currencyId,
    protocolVersion,
    feeTier,
  }
}

/** WEB-6283: Persist only type + chainId + address; name/imageUrl/isVerified re-fetched at use site. */
function nftOptionToStoredSearchResult(item: NFTCollectionOption): NFTCollectionSearchResult {
  return {
    type: SearchResultType.NFTCollection,
    chainId: item.chainId,
    address: item.address,
  }
}

/** WEB-5131: Only persist chainId & address; currencyInfo is refetched at read time */
function currencyInfoToTokenSearchResult(currencyInfo: CurrencyInfo): TokenSearchResult {
  const address = currencyInfo.currency.isToken
    ? currencyInfo.currency.address
    : getNativeAddress(currencyInfo.currency.chainId)

  return {
    type: SearchResultType.Token,
    chainId: currencyInfo.currency.chainId,
    address: (address ?? null) as Address | null,
  }
}
