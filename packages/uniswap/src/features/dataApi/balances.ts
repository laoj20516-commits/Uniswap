/* eslint-disable max-lines */
import {
  ApolloClient,
  ApolloQueryResult,
  NetworkStatus,
  OperationVariables,
  QueryHookOptions,
  Reference,
  useApolloClient,
  WatchQueryFetchPolicy,
} from '@apollo/client'
import isEqual from 'lodash/isEqual'
import { useCallback, useMemo } from 'react'
import { PollingInterval } from 'uniswap/src/constants/misc'
import {
  Chain,
  ContractInput,
  IAmount,
  PortfolioBalancesDocument,
  PortfolioBalancesQuery,
  PortfolioBalancesQueryVariables,
  PortfolioValueModifier,
  // eslint-disable-next-line @typescript-eslint/no-restricted-imports
  usePortfolioBalancesQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { GqlResult, SpamCode } from 'uniswap/src/data/types'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import {
  buildCurrency,
  buildCurrencyInfo,
  currencyIdToContractInput,
  getCurrencySafetyInfo,
  sortByName,
  usePersistedError,
} from 'uniswap/src/features/dataApi/utils'
import {
  useHideSmallBalancesSetting,
  useHideSpamTokensSetting,
} from 'uniswap/src/features/settings/hooks'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { useCurrencyIdToVisibility } from 'uniswap/src/features/transactions/selectors'
import { CurrencyId } from 'uniswap/src/types/currency'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { usePlatformBasedFetchPolicy } from 'uniswap/src/utils/usePlatformBasedFetchPolicy'
import { getLogger } from 'utilities/src/logger/logger'

export type SortedPortfolioBalances = {
  balances: PortfolioBalance[]
  hiddenBalances: PortfolioBalance[]
}

/** Runtime contract of {@link useSortedPortfolioBalances}: `data` is always present (empty arrays while loading). */
export type UseSortedPortfolioBalancesResult = {
  data: SortedPortfolioBalances
  loading: boolean
  networkStatus: NetworkStatus
  refetch: (
    variables?: Partial<OperationVariables>,
  ) => Promise<ApolloQueryResult<SortedPortfolioBalances>>
}

export type PortfolioTotalValue = {
  balanceUSD: number | undefined
  percentChange: number | undefined
  absoluteChangeUSD: number | undefined
}

export type PortfolioCacheUpdater = (hidden: boolean, portfolioBalance?: PortfolioBalance) => void

export function buildPortfolioBalancesQueryVariables({
  address,
  valueModifiers,
  gqlChains,
}: {
  address: Address
  valueModifiers?: PortfolioValueModifier[]
  gqlChains: Chain[]
}): PortfolioBalancesQueryVariables {
  return {
    ownerAddress: address,
    valueModifiers,
    chains: gqlChains,
  }
}

export function readPortfolioTotalValueFromCache(
  client: ApolloClient<unknown>,
  variables: PortfolioBalancesQueryVariables | undefined,
): PortfolioTotalValue | undefined {
  if (!variables) {
    return undefined
  }
  const portfolio = client.readQuery<PortfolioBalancesQuery>({
    query: PortfolioBalancesDocument,
    variables,
  })?.portfolios?.[0]
  if (!portfolio) {
    return undefined
  }
  return {
    balanceUSD: portfolio.tokensTotalDenominatedValue?.value,
    percentChange: portfolio.tokensTotalDenominatedValueChange?.percentage?.value,
    absoluteChangeUSD: portfolio.tokensTotalDenominatedValueChange?.absolute?.value,
  }
}

const PORTFOLIO_BALANCE_CACHE = new Map<string, PortfolioBalance>()

function buildPortfolioBalance(args: PortfolioBalance): PortfolioBalance {
  const cachedPortfolioBalance = PORTFOLIO_BALANCE_CACHE.get(args.cacheId)

  if (cachedPortfolioBalance && isEqual(cachedPortfolioBalance, args)) {
    // This allows us to better memoize components that use a `portfolioBalance` as a dependency.
    return cachedPortfolioBalance
  }

  PORTFOLIO_BALANCE_CACHE.set(args.cacheId, args)
  return args
}

type PortfolioTokenBalanceRow = NonNullable<
  NonNullable<NonNullable<PortfolioBalancesQuery['portfolios']>[number]>['tokenBalances']
>[number]

/** Formats GraphQL tokenBalances into the app `PortfolioBalance` map (shared by hooks + Adaptive web path). */
export function portfolioBalancesByIdFromTokenBalances(
  balancesForAddress: PortfolioTokenBalanceRow[] | null | undefined,
): Record<CurrencyId, PortfolioBalance> | undefined {
  if (!balancesForAddress) {
    return undefined
  }

  const byId: Record<CurrencyId, PortfolioBalance> = {}
  balancesForAddress.forEach((balance) => {
    if (!balance) {
      return
    }

    const {
      __typename: tokenBalanceType,
      id: tokenBalanceId,
      denominatedValue,
      token,
      tokenProjectMarket,
      quantity,
      isHidden,
    } = balance

    // require all of these fields to be defined
    if (!quantity || !token) {
      return
    }

    const {
      name,
      address: tokenAddress,
      chain,
      decimals,
      symbol,
      project,
      feeData,
      protectionInfo,
    } = token
    const logoUrl = project?.logo?.url
    const { isSpam, safetyLevel, spamCode } = project || {}
    const chainId = fromGraphQLChain(chain)

    const currency = buildCurrency({
      chainId,
      address: tokenAddress,
      decimals,
      symbol,
      name,
      buyFeeBps: feeData?.buyFeeBps,
      sellFeeBps: feeData?.sellFeeBps,
    })

    if (!currency) {
      return
    }

    const id = currencyId(currency)

    const currencyInfo = buildCurrencyInfo({
      currency,
      currencyId: id,
      logoUrl,
      isSpam,
      safetyInfo: getCurrencySafetyInfo(safetyLevel, protectionInfo),
      spamCode,
    })

    const portfolioBalance = buildPortfolioBalance({
      id: tokenBalanceId,
      cacheId: `${tokenBalanceType}:${tokenBalanceId}`,
      quantity,
      balanceUSD: denominatedValue?.value,
      currencyInfo,
      relativeChange24: tokenProjectMarket?.relativeChange24?.value,
      isHidden,
    })

    byId[id] = portfolioBalance
  })

  return byId
}

/**
 * Builds sorted visible/hidden balances from a PortfolioBalances query payload
 * (e.g. AdaptiveTokenBalancesProvider / useTokenBalancesQuery on web).
 */
export function buildSortedPortfolioBalancesFromQueryData(
  data: PortfolioBalancesQuery | undefined,
  isTestnetModeEnabled: boolean,
): SortedPortfolioBalances {
  const balancesById = portfolioBalancesByIdFromTokenBalances(data?.portfolios?.[0]?.tokenBalances)
  if (!balancesById) {
    return { balances: [], hiddenBalances: [] }
  }

  const { shown, hidden } = Object.values(balancesById).reduce<{
    shown: PortfolioBalance[]
    hidden: PortfolioBalance[]
  }>(
    (acc, balance) => {
      const isTokenHidden = isTestnetModeEnabled
        ? (balance.currencyInfo.spamCode || SpamCode.LOW) >= SpamCode.HIGH
        : balance.isHidden

      if (isTokenHidden) {
        acc.hidden.push(balance)
      } else {
        acc.shown.push(balance)
      }
      return acc
    },
    { shown: [], hidden: [] },
  )

  return {
    balances: sortPortfolioBalances({ balances: shown, isTestnetModeEnabled }),
    hiddenBalances: sortPortfolioBalances({ balances: hidden, isTestnetModeEnabled }),
  }
}

/**
 * Returns all balances indexed by checksummed currencyId for a given address
 * @param address
 * @param queryOptions.pollInterval optional `PollingInterval` representing polling frequency.
 *  If undefined, will query once and not poll.
 * NOTE:
 *  on TokenDetails, useBalances relies rely on usePortfolioBalances but don't need polling versions of it.
 *  Including polling was causing multiple polling intervals to be kicked off with usePortfolioBalances.
 *  Same with on Token Selector's TokenSearchResultList, since the home screen has a usePortfolioBalances polling hook,
 *  we don't need to duplicate the polling interval when token selector is open
 * @param queryOptions - QueryHookOptions type for usePortfolioBalancesQuery to be set if not already set internally.
 */
export function usePortfolioBalances({
  address,
  ...queryOptions
}: {
  address?: Address
} & QueryHookOptions<PortfolioBalancesQuery, PortfolioBalancesQueryVariables>): GqlResult<
  Record<CurrencyId, PortfolioBalance>
> & { networkStatus: NetworkStatus } {
  const { fetchPolicy: internalFetchPolicy, pollInterval: internalPollInterval } =
    usePlatformBasedFetchPolicy({
      fetchPolicy: queryOptions?.fetchPolicy,
      pollInterval: queryOptions?.pollInterval,
    })

  const valueModifiers = usePortfolioValueModifiers(address)
  const { gqlChains } = useEnabledChains()

  const {
    data: balancesData,
    loading,
    networkStatus,
    refetch,
    error,
  } = usePortfolioBalancesQuery({
    ...queryOptions,
    fetchPolicy: internalFetchPolicy,
    notifyOnNetworkStatusChange: true,
    pollInterval: internalPollInterval,
    variables: address ? { ownerAddress: address, valueModifiers, chains: gqlChains } : undefined,
    skip: !address || queryOptions?.skip,
    // Prevents wiping out the cache with partial data on error.
    errorPolicy: 'none',
  })

  const persistedError = usePersistedError(loading, error)
  const balancesForAddress = balancesData?.portfolios?.[0]?.tokenBalances

  const formattedData = useMemo(
    () => portfolioBalancesByIdFromTokenBalances(balancesForAddress),
    [balancesForAddress],
  )

  const retry = useCallback(
    async (
      _variables?: Partial<OperationVariables>,
    ): Promise<ApolloQueryResult<Record<CurrencyId, PortfolioBalance>>> => {
      if (!address) {
        return {
          data: formattedData || {},
          loading: false,
          networkStatus: NetworkStatus.ready,
        } as ApolloQueryResult<Record<CurrencyId, PortfolioBalance>>
      }
      await refetch({ ownerAddress: address, valueModifiers })
      // Return a result that matches the expected type
      return {
        data: formattedData || {},
        loading: false,
        networkStatus: 7, // ready
      } as ApolloQueryResult<Record<CurrencyId, PortfolioBalance>>
    },
    [address, valueModifiers, refetch, formattedData],
  )

  return {
    data: formattedData,
    loading,
    networkStatus,
    refetch: retry,
    error: persistedError,
  }
}

export function usePortfolioTotalValue({
  address,
  pollInterval,
  onCompleted,
  fetchPolicy,
}: {
  address?: Address
  pollInterval?: PollingInterval
  onCompleted?: () => void
  fetchPolicy?: WatchQueryFetchPolicy
}): GqlResult<PortfolioTotalValue> & { networkStatus: NetworkStatus } {
  const { fetchPolicy: internalFetchPolicy, pollInterval: internalPollInterval } =
    usePlatformBasedFetchPolicy({
      fetchPolicy,
      pollInterval,
    })

  const valueModifiers = usePortfolioValueModifiers(address)
  const { gqlChains } = useEnabledChains()

  const {
    data: balancesData,
    loading,
    networkStatus,
    refetch,
    error,
  } = usePortfolioBalancesQuery({
    fetchPolicy: internalFetchPolicy,
    notifyOnNetworkStatusChange: true,
    onCompleted,
    pollInterval: internalPollInterval,
    variables: address ? { ownerAddress: address, valueModifiers, chains: gqlChains } : undefined,
    skip: !address,
    // Prevents wiping out the cache with partial data on error.
    errorPolicy: 'none',
  })

  const persistedError = usePersistedError(loading, error)
  const portfolioForAddress = balancesData?.portfolios?.[0]

  const formattedData = useMemo(() => {
    if (!portfolioForAddress) {
      return undefined
    }

    return {
      balanceUSD: portfolioForAddress?.tokensTotalDenominatedValue?.value,
      percentChange: portfolioForAddress?.tokensTotalDenominatedValueChange?.percentage?.value,
      absoluteChangeUSD: portfolioForAddress?.tokensTotalDenominatedValueChange?.absolute?.value,
    }
  }, [portfolioForAddress])

  const retry = useCallback(
    async (
      _variables?: Partial<OperationVariables>,
    ): Promise<ApolloQueryResult<PortfolioTotalValue>> => {
      if (!address) {
        return {
          data: formattedData || {
            balanceUSD: undefined,
            percentChange: undefined,
            absoluteChangeUSD: undefined,
          },
          loading: false,
          networkStatus: NetworkStatus.ready,
        } as ApolloQueryResult<PortfolioTotalValue>
      }
      await refetch({ ownerAddress: address, valueModifiers })
      // Return a result that matches the expected type
      return {
        data: formattedData || {
          balanceUSD: undefined,
          percentChange: undefined,
          absoluteChangeUSD: undefined,
        },
        loading: false,
        networkStatus: 7, // ready
      } as ApolloQueryResult<PortfolioTotalValue>
    },
    [address, valueModifiers, refetch, formattedData],
  )

  return {
    data: formattedData,
    loading,
    networkStatus,
    refetch: retry,
    error: persistedError,
  }
}

/**
 * Reads cached portfolio total USD for analytics without triggering network fetches.
 * Portfolio screens / updaters own refresh; swap telemetry should reuse cache only
 * (aligned with apps/web `useTotalBalancesUsdForAnalytics` and wallet telemetry hooks).
 */
export function useTotalBalancesUsdForAnalytics(address?: Address): number | undefined {
  const valueModifiers = usePortfolioValueModifiers(address)
  const { gqlChains } = useEnabledChains()

  const { data } = usePortfolioBalancesQuery({
    fetchPolicy: 'cache-only',
    variables: address ? { ownerAddress: address, valueModifiers, chains: gqlChains } : undefined,
    skip: !address,
  })

  return data?.portfolios?.[0]?.tokensTotalDenominatedValue?.value
}

interface TokenOverrides {
  tokenIncludeOverrides: ContractInput[]
  tokenExcludeOverrides: ContractInput[]
}

export function usePortfolioValueModifiers(
  addresses?: Address | Address[],
): PortfolioValueModifier[] | undefined {
  // Memoize array creation if passed a string to avoid recomputing at every render
  const addressArray = useMemo(
    () => (!addresses ? [] : Array.isArray(addresses) ? addresses : [addresses]),
    [addresses],
  )
  const currencyIdToTokenVisibility = useCurrencyIdToVisibility(addressArray)

  const hideSpamTokens = useHideSpamTokensSetting()
  const hideSmallBalances = useHideSmallBalancesSetting()

  const modifiers = useMemo<PortfolioValueModifier[]>(() => {
    const { tokenIncludeOverrides, tokenExcludeOverrides } = Object.entries(
      currencyIdToTokenVisibility,
    ).reduce(
      (acc: TokenOverrides, [key, tokenVisibility]) => {
        const contractInput = currencyIdToContractInput(key)
        if (tokenVisibility.isVisible) {
          acc.tokenIncludeOverrides.push(contractInput)
        } else {
          acc.tokenExcludeOverrides.push(contractInput)
        }
        return acc
      },
      {
        tokenIncludeOverrides: [],
        tokenExcludeOverrides: [],
      },
    )

    return addressArray.map((addr) => ({
      ownerAddress: addr,
      tokenIncludeOverrides,
      tokenExcludeOverrides,
      includeSmallBalances: !hideSmallBalances,
      includeSpamTokens: !hideSpamTokens,
    }))
  }, [addressArray, currencyIdToTokenVisibility, hideSmallBalances, hideSpamTokens])

  return modifiers.length > 0 ? modifiers : undefined
}

/**
 * Returns NativeCurrency with highest balance.
 *
 * @param address to get portfolio balances for
 * @param chainId if present will only return the NativeCurrency with the highest balance for the given chainId
 * @returns CurrencyId of the NativeCurrency with highest balance, or the native address for the given chainId
 *          (or defaultChainId if no chainId is provided) when no highest balance is found
 *
 */
export function useHighestBalanceNativeCurrencyId(
  address: Address,
  chainId?: UniverseChainId,
): CurrencyId {
  const { data } = useSortedPortfolioBalances({ address })
  const { defaultChainId } = useEnabledChains()
  const highestBalance = data.balances.find(
    (balance) =>
      balance.currencyInfo.currency.isNative &&
      (!chainId || balance.currencyInfo.currency.chainId === chainId),
  )?.currencyInfo.currencyId

  if (highestBalance) {
    return highestBalance
  }

  // If no highest balance is found, return native address for the given chainId or defaultChainId
  const targetChainId = chainId ?? defaultChainId
  const nativeCurrency = NativeCurrency.onChain(targetChainId)
  return currencyId(nativeCurrency)
}

/**
 * Custom hook to group Token Balances fetched from API to shown and hidden.
 *
 * @param balancesById - An object where keys are token ids and values are the corresponding balances. May be undefined.
 *
 * @returns {object} An object containing two fields:
 *  - `shownTokens`: shown tokens.
 *  - `hiddenTokens`: hidden tokens.
 *
 * @example
 * const { shownTokens, hiddenTokens } = useTokenBalancesGroupedByVisibility({ balancesById });
 */
export function useTokenBalancesGroupedByVisibility({
  balancesById,
}: {
  balancesById?: Record<string, PortfolioBalance>
}): {
  shownTokens: PortfolioBalance[] | undefined
  hiddenTokens: PortfolioBalance[] | undefined
} {
  const { isTestnetModeEnabled } = useEnabledChains()

  return useMemo(() => {
    if (!balancesById) {
      return { shownTokens: undefined, hiddenTokens: undefined }
    }

    const { shown, hidden } = Object.values(balancesById).reduce<{
      shown: PortfolioBalance[]
      hidden: PortfolioBalance[]
    }>(
      (acc, balance) => {
        const isTokenHidden = isTestnetModeEnabled
          ? (balance.currencyInfo.spamCode || SpamCode.LOW) >= SpamCode.HIGH
          : balance.isHidden

        if (isTokenHidden) {
          acc.hidden.push(balance)
        } else {
          acc.shown.push(balance)
        }
        return acc
      },
      { shown: [], hidden: [] },
    )
    return {
      shownTokens: shown.length ? shown : undefined,
      hiddenTokens: hidden.length ? hidden : undefined,
    }
  }, [balancesById, isTestnetModeEnabled])
}

/**
 * Returns portfolio balances for a given address sorted by USD value.
 *
 * @param address to get portfolio balances for
 * @param pollInterval optional polling interval for auto refresh.
 *    If undefined, query will run only once.
 * @param onCompleted callback
 * @returns SortedPortfolioBalances object with `balances` and `hiddenBalances`
 *   (always defined; both arrays are empty while the first fetch is in flight)
 */
export function useSortedPortfolioBalances({
  address,
  pollInterval,
  onCompleted,
  fetchPolicy,
}: {
  address?: Address
  pollInterval?: PollingInterval
  onCompleted?: () => void
  /**
   * Web Mini Portfolio Tokens tab uses `cache-only` after AdaptiveTokenBalancesProvider hover prefetch
   * so opening the drawer does not issue a duplicate PortfolioBalances network request.
   */
  fetchPolicy?: WatchQueryFetchPolicy
}): UseSortedPortfolioBalancesResult {
  const { isTestnetModeEnabled } = useEnabledChains()

  // Fetch all balances including small balances and spam tokens because we want to return those in separate arrays
  const {
    data: balancesById,
    loading,
    networkStatus,
    refetch,
  } = usePortfolioBalances({
    address,
    pollInterval,
    onCompleted,
    fetchPolicy,
  })

  const { shownTokens, hiddenTokens } = useTokenBalancesGroupedByVisibility({ balancesById })

  // Memoize so consumers (TokensTab virtual list, etc.) keep stable array identities across renders.
  const data = useMemo<SortedPortfolioBalances>(
    () => ({
      balances: sortPortfolioBalances({ balances: shownTokens ?? [], isTestnetModeEnabled }),
      hiddenBalances: sortPortfolioBalances({ balances: hiddenTokens ?? [], isTestnetModeEnabled }),
    }),
    [shownTokens, hiddenTokens, isTestnetModeEnabled],
  )

  const retry = useCallback(
    async (
      _variables?: Partial<OperationVariables>,
    ): Promise<ApolloQueryResult<SortedPortfolioBalances>> => {
      await refetch?.(_variables)
      return {
        data,
        loading: false,
        networkStatus: NetworkStatus.ready,
      } as ApolloQueryResult<SortedPortfolioBalances>
    },
    [refetch, data],
  )

  return {
    data,
    loading,
    networkStatus,
    refetch: retry,
  }
}

/**
 * Helper function to stable sort balances by descending balanceUSD – or native balance tokens in testnet mode –
 * followed by all other tokens sorted alphabetically
 * */
export function sortPortfolioBalances({
  balances,
  isTestnetModeEnabled,
}: {
  balances: PortfolioBalance[]
  isTestnetModeEnabled: boolean
}): PortfolioBalance[] {
  const sortableBalances = balances.filter((balance) => Number.isFinite(balance.quantity))

  if (isTestnetModeEnabled) {
    const sortedNativeBalances = sortableBalances
      .filter((b) => b.currencyInfo.currency.isNative)
      .sort((a, b) => b.quantity - a.quantity)

    const sortedNonNativeBalances = sortByName(
      sortableBalances.filter((b) => !b.currencyInfo.currency.isNative),
    )

    return [...sortedNativeBalances, ...sortedNonNativeBalances]
  }

  const balancesWithUSDValue = sortableBalances.filter((b) => b.balanceUSD)
  const balancesWithoutUSDValue = sortableBalances.filter((b) => !b.balanceUSD)

  return [
    ...balancesWithUSDValue.sort((a, b) => {
      if (!a.balanceUSD) {
        return 1
      }
      if (!b.balanceUSD) {
        return -1
      }
      return b.balanceUSD - a.balanceUSD
    }),
    ...sortByName(balancesWithoutUSDValue),
  ]
}

/**
 * Creates a function to update the Apollo cache when a token is shown or hidden.
 * We manually modify the cache to avoid having to wait for the server's response,
 * so that the change is immediately reflected in the UI.
 *
 * @param address active wallet address
 * @returns a `PortfolioCacheUpdater` function that will update the Apollo cache
 */
export function usePortfolioCacheUpdater(address: string): PortfolioCacheUpdater {
  const apolloClient = useApolloClient()
  const { gqlChains } = useEnabledChains()
  const valueModifiers = usePortfolioValueModifiers(address as Address)

  const updater = useCallback(
    (hidden: boolean, portfolioBalance?: PortfolioBalance) => {
      if (!portfolioBalance) {
        return
      }

      apolloClient.cache.modify({
        id: portfolioBalance.cacheId,
        fields: {
          isHidden() {
            return hidden
          },
        },
      })

      const cachedPortfolio = apolloClient.readQuery<PortfolioBalancesQuery>({
        query: PortfolioBalancesDocument,
        variables: {
          ownerAddress: address,
          chains: gqlChains,
          valueModifiers,
        },
      })?.portfolios?.[0]

      if (!cachedPortfolio) {
        return
      }

      apolloClient.cache.modify({
        id: apolloClient.cache.identify(cachedPortfolio),
        fields: {
          tokensTotalDenominatedValue(amount: Reference | IAmount, { isReference }) {
            if (isReference(amount)) {
              // I don't think this should ever happen, but this is required to keep TS happy after upgrading to @apollo/client > 3.8.
              getLogger().error(
                new Error('Unable to modify cache for `tokensTotalDenominatedValue`'),
                {
                  tags: {
                    file: 'balances.ts',
                    function: 'usePortfolioCacheUpdater',
                  },
                  extra: {
                    portfolioId: apolloClient.cache.identify(cachedPortfolio),
                  },
                },
              )
              return amount
            }

            const newValue = portfolioBalance.balanceUSD
              ? hidden
                ? amount.value - portfolioBalance.balanceUSD
                : amount.value + portfolioBalance.balanceUSD
              : amount.value
            return { ...amount, value: newValue }
          },
        },
      })
    },
    [apolloClient, address, gqlChains, valueModifiers],
  )

  return updater
}
