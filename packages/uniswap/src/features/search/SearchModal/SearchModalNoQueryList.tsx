import { ApolloError } from '@apollo/client/errors'
import { memo, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import { Flex, Text, TouchableArea, isWeb } from 'ui/src'
import { useCurrencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { useTrendingTokensCurrencyInfos } from 'uniswap/src/components/TokenSelector/hooks/useTrendingTokensCurrencyInfos'
import {
  OnchainItemSection,
  OnchainItemSectionName,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import { useNftSearchResultsToNftCollectionOptions } from 'uniswap/src/components/lists/items/nfts/useNftSearchResultsToNftCollectionOptions'
import { SearchModalOption } from 'uniswap/src/components/lists/items/types'
import { useFavoriteWalletOptions } from 'uniswap/src/components/lists/items/wallets/useFavoriteWalletOptions'
import { useOnchainItemListSection } from 'uniswap/src/components/lists/utils'
import { useSearchPopularNftCollectionsQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { isPoolsFixtureMissingError } from 'uniswap/src/data/rest/restFixtureBranch'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  SearchModalList,
  SearchModalListProps,
} from 'uniswap/src/features/search/SearchModal/SearchModalList'
import {
  NUMBER_OF_RESULTS_LONG,
  NUMBER_OF_RESULTS_MEDIUM,
  NUMBER_OF_RESULTS_SHORT,
} from 'uniswap/src/features/search/SearchModal/constants'
import { useRecentlySearchedOptions } from 'uniswap/src/features/search/SearchModal/hooks/useRecentlySearchedOptions'
import { useTrendingPoolOptions } from 'uniswap/src/features/search/SearchModal/hooks/useTrendingPoolOptions'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'

import { clearSearchHistory } from 'uniswap/src/features/search/searchHistorySlice'
import { isMobileApp } from 'utilities/src/platform'
import noop from 'utilities/src/react/noop'

type NoQuerySectionRows = OnchainItemSection<SearchModalOption>[] | undefined

type NoQueryGqlRefetch = NonNullable<GqlResult<OnchainItemSection<SearchModalOption>[]>['refetch']>

type NoQuerySearchGqlInput = {
  activeTab: SearchTab
  isWeb: boolean
  recentSearchSection: NoQuerySectionRows
  trendingTokenSection: NoQuerySectionRows
  trendingPoolsSection: NoQuerySectionRows
  favoriteWalletsSection: NoQuerySectionRows
  popularNftSection: NoQuerySectionRows
  loadingTokens: boolean
  loadingTrendingPools: boolean
  loadingPopularNfts: boolean
  tokensError: ApolloError | Error | undefined
  trendingPoolsError: ApolloError | Error | undefined
  popularNftsError: ApolloError | Error | undefined
  refetchTokens: NoQueryGqlRefetch | undefined
  refetchTrendingPools: NoQueryGqlRefetch | undefined
}

function gqlNoQuerySearchAllTabWeb(
  i: NoQuerySearchGqlInput,
): GqlResult<OnchainItemSection<SearchModalOption>[]> {
  const sections = [
    ...(i.recentSearchSection ?? []),
    ...(i.trendingTokenSection ?? []),
    ...(i.trendingPoolsSection ?? []),
  ]
  return {
    data: sections,
    loading: i.loadingTokens || i.loadingTrendingPools,
    error: i.tokensError || i.trendingPoolsError,
    refetch: async (): Promise<void> => {
      await i.refetchTokens?.()
      await i.refetchTrendingPools?.()
    },
  }
}

function gqlNoQuerySearchAllTabNative(
  i: NoQuerySearchGqlInput,
): GqlResult<OnchainItemSection<SearchModalOption>[]> {
  const sections = [
    ...(i.recentSearchSection ?? []),
    ...(i.trendingTokenSection ?? []),
    ...(i.popularNftSection ?? []),
  ]
  return {
    data: sections,
    loading: i.loadingTokens,
    error: i.tokensError,
    refetch: i.refetchTokens ?? noop,
  }
}

function gqlNoQuerySearchSectionsResult(
  i: NoQuerySearchGqlInput,
): GqlResult<OnchainItemSection<SearchModalOption>[]> {
  switch (i.activeTab) {
    case SearchTab.Tokens:
      return {
        data: [...(i.recentSearchSection ?? []), ...(i.trendingTokenSection ?? [])],
        loading: i.loadingTokens,
        error: i.tokensError,
        refetch: i.refetchTokens ?? noop,
      }
    case SearchTab.Pools:
      return {
        data: [...(i.recentSearchSection ?? []), ...(i.trendingPoolsSection ?? [])],
        loading: i.loadingTrendingPools,
        error: i.trendingPoolsError,
        refetch: i.refetchTrendingPools ?? noop,
      }
    case SearchTab.Wallets:
      return {
        data: [...(i.recentSearchSection ?? []), ...(i.favoriteWalletsSection ?? [])],
        loading: false,
        error: undefined,
        refetch: noop,
      }
    case SearchTab.NFTCollections:
      return {
        data: [...(i.recentSearchSection ?? []), ...(i.popularNftSection ?? [])],
        loading: i.loadingPopularNfts,
        error: i.popularNftsError,
        refetch: noop,
      }
    case SearchTab.All:
    default:
      return i.isWeb ? gqlNoQuerySearchAllTabWeb(i) : gqlNoQuerySearchAllTabNative(i)
  }
}

function ClearButton({ onPress }: { onPress: () => void }): JSX.Element {
  const { t } = useTranslation()
  return (
    <Flex height="100%" justifyContent="center" alignItems="center">
      <TouchableArea onPress={onPress}>
        <Text color="$neutral2" variant="buttonLabel3">
          {t('common.clear')}
        </Text>
      </TouchableArea>
    </Flex>
  )
}

function useSectionsForNoQuerySearch({
  chainFilter,
  activeTab,
}: {
  chainFilter: UniverseChainId | null
  activeTab: SearchTab
}): GqlResult<OnchainItemSection<SearchModalOption>[]> {
  const dispatch = useDispatch()

  const recentlySearchedOptions: SearchModalOption[] = useRecentlySearchedOptions({
    chainFilter,
    activeTab,
    numberOfRecentSearchResults: NUMBER_OF_RESULTS_SHORT,
  })
  const onPressClearSearchHistory = useCallback((): void => {
    dispatch(clearSearchHistory())
  }, [dispatch])
  const recentSearchSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.RecentSearches,
    options: recentlySearchedOptions,
    endElement: <ClearButton onPress={onPressClearSearchHistory} />,
  })

  const numberOfTrendingTokens =
    activeTab === SearchTab.All
      ? isMobileApp
        ? NUMBER_OF_RESULTS_MEDIUM
        : NUMBER_OF_RESULTS_SHORT
      : NUMBER_OF_RESULTS_LONG
  const skipTrendingTokensQuery = activeTab !== SearchTab.Tokens && activeTab !== SearchTab.All
  const {
    data: tokens,
    error: tokensError,
    refetch: refetchTokens,
    loading: loadingTokens,
  } = useTrendingTokensCurrencyInfos(chainFilter, skipTrendingTokensQuery)
  const trendingTokenOptions = useCurrencyInfosToTokenOptions({ currencyInfos: tokens })
  const trendingTokenSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.TrendingTokens,
    options: trendingTokenOptions?.slice(0, numberOfTrendingTokens),
  })

  // Load popular NFTs by top trading volume
  const skipPopularNftsQuery =
    isWeb || (activeTab !== SearchTab.NFTCollections && activeTab !== SearchTab.All)
  const {
    data: popularNfts,
    loading: loadingPopularNfts,
    error: popularNftsError,
  } = useSearchPopularNftCollectionsQuery({ skip: skipPopularNftsQuery })
  const popularNftOptions = useNftSearchResultsToNftCollectionOptions(popularNfts, chainFilter)
  const popularNftSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.PopularNFTCollections,
    options: popularNftOptions,
  })

  const favoriteWalletsOptions = useFavoriteWalletOptions({ skip: activeTab !== SearchTab.Wallets })
  const favoriteWalletsSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.FavoriteWallets,
    options: favoriteWalletsOptions,
  })

  const numberOfTrendingPools =
    activeTab === SearchTab.Pools ? NUMBER_OF_RESULTS_LONG : NUMBER_OF_RESULTS_SHORT
  // Trending pools appear only on Pools (all platforms) and on web "All"; other tabs never read this data.
  const trendingPoolsExploreStatsEnabled =
    activeTab === SearchTab.Pools || (isWeb && activeTab === SearchTab.All)
  const {
    data: trendingPoolOptions,
    loading: loadingTrendingPools,
    error: trendingPoolsError,
    refetch: refetchTrendingPools,
  } = useTrendingPoolOptions({
    chainFilter,
    searchFilter: null,
    limit: numberOfTrendingPools,
    enabled: trendingPoolsExploreStatsEnabled,
  })
  const trendingPoolsSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.TrendingPools,
    options: trendingPoolOptions,
  })

  return useMemo(
    (): GqlResult<OnchainItemSection<SearchModalOption>[]> =>
      gqlNoQuerySearchSectionsResult({
        activeTab,
        isWeb,
        recentSearchSection,
        trendingTokenSection,
        trendingPoolsSection,
        favoriteWalletsSection,
        popularNftSection,
        loadingTokens,
        loadingTrendingPools,
        loadingPopularNfts,
        tokensError: tokensError as ApolloError | Error | undefined,
        trendingPoolsError: trendingPoolsError as ApolloError | Error | undefined,
        popularNftsError: popularNftsError as ApolloError | Error | undefined,
        refetchTokens: refetchTokens as NoQueryGqlRefetch | undefined,
        refetchTrendingPools: refetchTrendingPools as NoQueryGqlRefetch | undefined,
      }),
    [
      activeTab,
      favoriteWalletsSection,
      loadingPopularNfts,
      loadingTokens,
      popularNftSection,
      popularNftsError,
      recentSearchSection,
      refetchTokens,
      refetchTrendingPools,
      tokensError,
      trendingPoolsError,
      trendingPoolsSection,
      loadingTrendingPools,
      trendingTokenSection,
    ],
  )
}

interface SearchModalNoQueryListProps {
  chainFilter: UniverseChainId | null
  activeTab: SearchTab
  onSelect?: SearchModalListProps['onSelect']
}

export const SearchModalNoQueryList = memo(function _SearchModalNoQueryList({
  chainFilter,
  activeTab,
  onSelect,
}: SearchModalNoQueryListProps): JSX.Element {
  const { t } = useTranslation()

  const {
    data: sections,
    loading,
    error,
    refetch,
  } = useSectionsForNoQuerySearch({ chainFilter, activeTab })
  const errorText = isPoolsFixtureMissingError(error)
    ? t('token.selector.search.error.poolsFixtureMissing')
    : t('token.selector.search.error')

  const listLoading = Boolean(loading && !sections?.length)

  return (
    <SearchModalList
      errorText={errorText}
      hasError={Boolean(error)}
      loading={listLoading}
      refetch={refetch}
      sections={sections}
      searchFilters={{
        searchChainFilter: chainFilter,
        searchTabFilter: activeTab,
      }}
      onSelect={onSelect}
    />
  )
})
