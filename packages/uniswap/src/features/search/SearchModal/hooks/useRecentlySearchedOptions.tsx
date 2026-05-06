import { useMemo } from 'react'
import { useSelector } from 'react-redux'
import { Address } from 'viem'
import { MAX_RECENT_SEARCH_RESULTS } from 'uniswap/src/components/TokenSelector/constants'
import { useCurrencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { useNFTCollectionsByAddresses } from 'uniswap/src/components/lists/items/nfts/useNFTCollectionByAddress'
import { usePoolSearchResultsToPoolOptions } from 'uniswap/src/components/lists/items/pools/usePoolSearchResultsToPoolOptions'
import {
  NFTCollectionOption,
  OnchainItemListOptionType,
  PoolOption,
  SearchModalOption,
  TokenOption,
  WalletOption,
} from 'uniswap/src/components/lists/items/types'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { useENSNames } from 'uniswap/src/features/ens/api'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import {
  StoredSearchResult,
  SearchResultType,
  StoredWalletSearchResult,
  isEtherscanSearchResult,
  isNFTCollectionSearchResult,
  isPoolSearchResult,
  isTokenSearchResult,
  isWalletSearchResult,
} from 'uniswap/src/features/search/SearchResult'
import { selectSearchHistory } from 'uniswap/src/features/search/selectSearchHistory'
import { walletSearchResultsToWalletOptions } from 'uniswap/src/features/search/walletSearchHistoryAdapter'
import { useCurrencyInfos } from 'uniswap/src/features/tokens/useCurrencyInfo'
import { useUnitagsAddressesQuery } from 'uniswap/src/data/apiClients/unitagsApi/useUnitagsAddressQuery'
import { buildCurrencyId, buildNativeCurrencyId, currencyId } from 'uniswap/src/utils/currencyId'
import { isMobileApp } from 'utilities/src/platform'

function walletOptionMapKey(type: SearchResultType, address: string): string {
  switch (type) {
    case SearchResultType.ENSAddress:
      return `${OnchainItemListOptionType.ENSAddress}:${address}`
    case SearchResultType.Unitag:
      return `${OnchainItemListOptionType.Unitag}:${address}`
    case SearchResultType.WalletByAddress:
      return `${OnchainItemListOptionType.WalletByAddress}:${address}`
    default:
      return ''
  }
}

type HydratedWalletViewModel = {
  stored: StoredWalletSearchResult
  ensName?: string | null
  unitag?: string | null
}

type HydratedRecentOptionMap = {
  tokenByCurrencyId: Record<string, TokenOption>
  poolByChainPoolKey: Record<string, PoolOption>
  walletByTypeAddressKey: Record<string, WalletOption>
  nftByChainAddressKey: Record<string, NFTCollectionOption>
}

export function useRecentlySearchedOptions({
  chainFilter,
  activeTab,
  numberOfRecentSearchResults = MAX_RECENT_SEARCH_RESULTS,
}: {
  chainFilter: UniverseChainId | null
  activeTab: SearchTab
  numberOfRecentSearchResults: number
}): SearchModalOption[] {
  const recentHistory = useSelector(selectSearchHistory)
    .filter((searchResult) => {
      switch (activeTab) {
        case SearchTab.Tokens:
          return isTokenSearchResult(searchResult)
        case SearchTab.Pools:
          return isPoolSearchResult(searchResult)
        case SearchTab.Wallets:
          return isWalletSearchResult(searchResult)
        case SearchTab.NFTCollections:
          return isNFTCollectionSearchResult(searchResult)
        default:
        case SearchTab.All:
          return isMobileApp
            ? isTokenSearchResult(searchResult) ||
                isWalletSearchResult(searchResult) ||
                isNFTCollectionSearchResult(searchResult)
            : isTokenSearchResult(searchResult) || isPoolSearchResult(searchResult)
      }
    })
    .filter((searchResult) => {
      return (
        isWalletSearchResult(searchResult) ||
        isEtherscanSearchResult(searchResult) ||
        (chainFilter ? searchResult.chainId === chainFilter : true)
      )
    })
    .slice(0, numberOfRecentSearchResults)

  // Fetch updated currencyInfos for each recent token search result
  // Token info may change since last stored in redux (protectionInfo/feeData/logoUrl/etc), so we should refetch currencyInfos from saved chain+address. See WEB-6283
  const currencyIds = recentHistory.filter(isTokenSearchResult).map((searchResult) => {
    const id = searchResult.address
      ? buildCurrencyId(searchResult.chainId, searchResult.address)
      : buildNativeCurrencyId(searchResult.chainId)
    return id
  })
  const tokenCurrencyInfos = useCurrencyInfos(currencyIds)
  const tokenOptions = useCurrencyInfosToTokenOptions({
    currencyInfos: tokenCurrencyInfos.filter((info): info is CurrencyInfo => info !== undefined),
  })

  // Get pool options
  const poolOptions = usePoolSearchResultsToPoolOptions(recentHistory.filter(isPoolSearchResult))

  // WEB-6283: Hydrate wallet results (type + address) with ENS name and unitag at read time.
  const walletSearchResults = useMemo(
    () => recentHistory.filter((r): r is StoredWalletSearchResult => isWalletSearchResult(r)),
    [recentHistory],
  )
  const walletAddresses = useMemo(() => walletSearchResults.map((r) => r.address as Address), [walletSearchResults])
  const { data: ensNamesByAddress } = useENSNames(walletAddresses)
  const { data: unitagsResponse } = useUnitagsAddressesQuery({
    params: walletAddresses.length > 0 ? { addresses: walletAddresses } : undefined,
  })
  const hydratedWalletViewModels = useMemo((): HydratedWalletViewModel[] => {
    const ensMap = (ensNamesByAddress as Record<string, string | null | undefined> | undefined) ?? {}
    const unitagMap = unitagsResponse?.usernames ?? {}
    return walletSearchResults.map((stored) => {
      const key = stored.address.toLowerCase()
      return {
        stored,
        ensName: ensMap[key] ?? null,
        unitag: unitagMap[key]?.username ?? null,
      }
    })
  }, [walletSearchResults, ensNamesByAddress, unitagsResponse?.usernames])
  const walletOptions: WalletOption[] = useMemo(
    () =>
      walletSearchResultsToWalletOptions(
        hydratedWalletViewModels.map((vm) => vm.stored),
        ensNamesByAddress as Record<string, string | null | undefined> | undefined,
        unitagsResponse?.usernames,
      ),
    [hydratedWalletViewModels, ensNamesByAddress, unitagsResponse?.usernames],
  )

  // WEB-6283: Hydrate minimal NFT results (type, chainId, address) with useNFTCollectionsByAddresses.
  const nftSearchResults = useMemo(
    () =>
      recentHistory.filter(isNFTCollectionSearchResult).map((r) => ({
        chainId: r.chainId,
        address: r.address,
      })),
    [recentHistory],
  )
  const { options: nftOptions } = useNFTCollectionsByAddresses(nftSearchResults)

  return useMemo(() => {
    /** If we only have 1 asset type, we can return the Options directly */
    if (recentHistory.every(isTokenSearchResult)) {
      return tokenOptions ?? []
    } else if (recentHistory.every(isPoolSearchResult)) {
      return poolOptions
    } else if (recentHistory.every(isWalletSearchResult)) {
      return walletOptions
    } else if (recentHistory.every(isNFTCollectionSearchResult)) {
      return nftOptions
    }

    /** Otherwise need to re-order our optionItems to match the original recentHistory order: */
    const optionMap: HydratedRecentOptionMap = {
      tokenByCurrencyId: {},
      poolByChainPoolKey: {},
      walletByTypeAddressKey: {},
      nftByChainAddressKey: {},
    }
    tokenOptions?.forEach((option) => {
      optionMap.tokenByCurrencyId[currencyId(option.currencyInfo.currency).toLowerCase()] = option
    })
    poolOptions.forEach((option) => {
      optionMap.poolByChainPoolKey[`${option.chainId}-${option.poolId.toLowerCase()}`] = option
    })
    walletOptions.forEach((option) => {
      optionMap.walletByTypeAddressKey[`${option.type}:${option.address.toLowerCase()}`] = option
    })
    nftOptions.forEach((option) => {
      optionMap.nftByChainAddressKey[`${option.chainId}:${option.address.toLowerCase()}`] = option
    })

    const data: SearchModalOption[] = []
    recentHistory.forEach((asset: StoredSearchResult) => {
      if (isTokenSearchResult(asset)) {
        const option =
          optionMap.tokenByCurrencyId[
            buildCurrencyId(asset.chainId, asset.address ?? getNativeAddress(asset.chainId)).toLowerCase()
          ]
        option && data.push(option)
      } else if (isPoolSearchResult(asset)) {
        const option = optionMap.poolByChainPoolKey[`${asset.chainId}-${asset.poolId.toLowerCase()}`]
        option && data.push(option)
      } else if (isWalletSearchResult(asset)) {
        const option = optionMap.walletByTypeAddressKey[walletOptionMapKey(asset.type, asset.address.toLowerCase())]
        option && data.push(option)
      } else if (isNFTCollectionSearchResult(asset)) {
        const option = optionMap.nftByChainAddressKey[`${asset.chainId}:${asset.address.toLowerCase()}`]
        option && data.push(option)
      }
    })

    return data
  }, [recentHistory, tokenOptions, poolOptions, walletOptions, nftOptions])
}
