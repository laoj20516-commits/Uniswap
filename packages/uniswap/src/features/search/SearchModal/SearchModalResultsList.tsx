import { memo, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { isWeb } from 'ui/src'
import { useCurrencyInfosToTokenOptions } from 'uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions'
import { NoResultsFound } from 'uniswap/src/components/lists/NoResultsFound'
import {
  OnchainItemSection,
  OnchainItemSectionName,
} from 'uniswap/src/components/lists/OnchainItemList/types'
import { useNftSearchResultsToNftCollectionOptions } from 'uniswap/src/components/lists/items/nfts/useNftSearchResultsToNftCollectionOptions'
import { SearchModalOption } from 'uniswap/src/components/lists/items/types'
import { useOnchainItemListSection } from 'uniswap/src/components/lists/utils'
import { useCollectionSearchQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { isPoolsFixtureMissingError } from 'uniswap/src/data/rest/restFixtureBranch'
import { GqlResult } from 'uniswap/src/data/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useSearchTokensRest } from 'uniswap/src/features/dataApi/searchTokensRest'
import {
  SearchModalList,
  SearchModalListProps,
} from 'uniswap/src/features/search/SearchModal/SearchModalList'
import { NUMBER_OF_RESULTS_SHORT } from 'uniswap/src/features/search/SearchModal/constants'
import { useTrendingPoolOptions } from 'uniswap/src/features/search/SearchModal/hooks/useTrendingPoolOptions'
import { useWalletSearchResults } from 'uniswap/src/features/search/SearchModal/hooks/useWalletSearchResults'
import { SearchTab } from 'uniswap/src/features/search/SearchModal/types'
import noop from 'utilities/src/react/noop'

export function useSectionsForSearchResults(
  chainFilter: UniverseChainId | null,
  searchFilter: string | null,
  activeTab: SearchTab,
): GqlResult<OnchainItemSection<SearchModalOption>[]> {
  const {
    data: searchResultCurrencies,
    error: searchTokensError,
    refetch: refetchSearchTokens,
    loading: searchTokensLoading,
  } = useSearchTokensRest({
    searchQuery: searchFilter,
    chainFilter,
    skip: !searchFilter || (activeTab !== SearchTab.Tokens && activeTab !== SearchTab.All),
  })

  const tokenSearchResults = useCurrencyInfosToTokenOptions({
    currencyInfos: searchResultCurrencies,
  })
  const tokenSearchResultsSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.Tokens,
    options: tokenSearchResults,
  })

  const numberOfPoolResults = activeTab === SearchTab.Pools ? 15 : 4
  // RN never renders pool rows from this hook (`options: isWeb ? … : []`); skip ExploreStats to avoid useless traffic + races.
  const poolExploreStatsEnabled =
    isWeb && (activeTab === SearchTab.All || activeTab === SearchTab.Pools)
  const {
    data: poolSearchOptions,
    loading: poolSearchLoading,
    error: poolSearchError,
    refetch: refetchPoolSearch,
  } = useTrendingPoolOptions({
    chainFilter,
    searchFilter: searchFilter ?? undefined,
    limit: numberOfPoolResults,
    enabled: poolExploreStatsEnabled,
  })
  const poolSearchResultsSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.Pools,
    options: isWeb ? poolSearchOptions : [],
  })

  const skipWalletSearchQuery =
    isWeb || (activeTab !== SearchTab.Wallets && activeTab !== SearchTab.All)
  const { wallets: walletSearchOptions, loading: walletSearchResultsLoading } =
    useWalletSearchResults(
      skipWalletSearchQuery ? '' : searchFilter ?? '', // skip wallet search queries on web
      chainFilter,
    )
  const walletSearchResultsSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.Wallets,
    options: walletSearchOptions,
  })

  const skipNftSearchQuery =
    isWeb || (activeTab !== SearchTab.NFTCollections && activeTab !== SearchTab.All)
  const {
    data: nftSearchResultsData,
    loading: searchNftResultsLoading,
    error: searchNftResultsError,
    refetch: refetchSearchNftResults,
  } = useCollectionSearchQuery({
    variables: { query: searchFilter ?? '' },
    skip: skipNftSearchQuery,
  })
  const nftCollectionOptions = useNftSearchResultsToNftCollectionOptions(
    nftSearchResultsData,
    chainFilter,
  )
  const nftCollectionSearchResultsSection = useOnchainItemListSection({
    sectionKey: OnchainItemSectionName.NFTCollections,
    options:
      activeTab === SearchTab.All
        ? nftCollectionOptions.slice(0, NUMBER_OF_RESULTS_SHORT)
        : nftCollectionOptions,
  })

  const refetchAll = useCallback(async () => {
    await refetchSearchTokens?.()
    await refetchSearchNftResults?.()
  }, [refetchSearchNftResults, refetchSearchTokens])

   
  return useMemo((): GqlResult<OnchainItemSection<SearchModalOption>[]> => {
    let sections: OnchainItemSection<SearchModalOption>[] = []
    switch (activeTab) {
      case SearchTab.All:
        if (isWeb) {
          sections = [...(tokenSearchResultsSection ?? []), ...(poolSearchResultsSection ?? [])]
        } else {
          sections = [
            ...(tokenSearchResultsSection ?? []),
            ...(walletSearchResultsSection ?? []),
            ...(nftCollectionSearchResultsSection ?? []),
          ]
        }
        return {
          data: sections,
          loading: isWeb
            ? searchTokensLoading || poolSearchLoading
            : searchTokensLoading || walletSearchResultsLoading || searchNftResultsLoading,
          error: (!tokenSearchResults && searchTokensError) || poolSearchError || undefined,
          refetch: async (): Promise<void> => {
            await refetchAll()
            await refetchPoolSearch?.()
          },
        }
      case SearchTab.Tokens:
        return {
          data: tokenSearchResultsSection ?? [],
          loading: searchTokensLoading,
          error: (!tokenSearchResults && searchTokensError) || undefined,
          refetch: refetchSearchTokens,
        }
      case SearchTab.Pools:
        return {
          data: poolSearchResultsSection ?? [],
          loading: poolSearchLoading,
          error: poolSearchError,
          refetch: refetchPoolSearch,
        }
      case SearchTab.Wallets:
        return {
          data: walletSearchResultsSection ?? [],
          loading: walletSearchResultsLoading,
          refetch: noop,
        }
      default:
      case SearchTab.NFTCollections:
        return {
          data: nftCollectionSearchResultsSection ?? [],
          loading: searchNftResultsLoading,
          error: searchNftResultsError || undefined,
          refetch: refetchSearchNftResults,
        }
    }
  }, [
    activeTab,
    nftCollectionSearchResultsSection,
    poolSearchResultsSection,
    refetchAll,
    refetchPoolSearch,
    refetchSearchNftResults,
    refetchSearchTokens,
    poolSearchError,
    poolSearchLoading,
    searchNftResultsError,
    searchNftResultsLoading,
    searchTokensError,
    searchTokensLoading,
    tokenSearchResults,
    tokenSearchResultsSection,
    walletSearchResultsLoading,
    walletSearchResultsSection,
  ])
}

interface SearchModalResultsListProps {
  chainFilter: UniverseChainId | null
  searchFilter: string
  debouncedSearchFilter: string | null
  debouncedParsedSearchFilter: string | null
  activeTab: SearchTab
  onSelect?: SearchModalListProps['onSelect']
}

function _SearchModalResultsList({
  chainFilter,
  searchFilter,
  debouncedSearchFilter,
  debouncedParsedSearchFilter,
  activeTab,
  onSelect,
}: SearchModalResultsListProps): JSX.Element {
  const { t } = useTranslation()

  const {
    data: sections,
    loading,
    error,
    refetch,
  } = useSectionsForSearchResults(
    chainFilter,
    debouncedParsedSearchFilter ?? debouncedSearchFilter,
    activeTab,
  )

  const userIsTyping = Boolean(searchFilter && debouncedSearchFilter !== searchFilter)

  // While input is ahead of debounce, clear sections so SelectorBaseList shows the unified
  // loading skeleton (empty sections + loading) instead of stale debounced rows.
  const displaySections = useMemo((): OnchainItemSection<SearchModalOption>[] | undefined => {
    if (userIsTyping) {
      return []
    }
    return sections
  }, [userIsTyping, sections])

  const emptyElement = useMemo(
    () =>
      debouncedSearchFilter ? <NoResultsFound searchFilter={debouncedSearchFilter} /> : undefined,
    [debouncedSearchFilter],
  )
  const errorText = isPoolsFixtureMissingError(error)
    ? t('token.selector.search.error.poolsFixtureMissing')
    : t('token.selector.search.error')

  const listLoading = userIsTyping || Boolean(loading && !displaySections?.length)

  return (
    <SearchModalList
      emptyElement={emptyElement}
      errorText={errorText}
      hasError={Boolean(error) && !userIsTyping}
      loading={listLoading}
      refetch={userIsTyping ? noop : refetch}
      sections={displaySections}
      searchFilters={{
        query: debouncedParsedSearchFilter ?? debouncedSearchFilter ?? undefined,
        searchChainFilter: chainFilter,
        searchTabFilter: activeTab,
      }}
      onSelect={onSelect}
    />
  )
}

export const SearchModalResultsList = memo(_SearchModalResultsList)
