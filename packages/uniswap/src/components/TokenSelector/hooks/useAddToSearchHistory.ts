import { useDispatch } from 'react-redux'
import {
  NFTCollectionOption,
  OnchainItemListOptionType,
  PoolOption,
  SearchModalOption,
} from 'uniswap/src/components/lists/items/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { addToSearchHistory } from 'uniswap/src/features/search/searchHistorySlice'
import {
  currencyInfoToTokenSearchResult,
  nftOptionToStoredSearchResult,
  poolOptionToStoredSearchResult,
} from 'uniswap/src/features/search/searchModalHistoryConverters'
import { walletOptionToStoredSearchResult } from 'uniswap/src/features/search/walletSearchHistoryAdapter'

/**
 * WEB-6283: Register search picks as minimal `SearchResult`s only (type + stable ids).
 * Redux `addToSearchHistory` also normalizes; display data is hydrated when rendering recent searches.
 */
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
