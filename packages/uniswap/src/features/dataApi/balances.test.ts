/* eslint-disable max-lines */
import { ApolloError, ApolloQueryResult, InMemoryCache, NetworkStatus } from '@apollo/client'
import { act, waitFor } from '@testing-library/react-native'
import { Token } from '@uniswap/sdk-core'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import {
  Chain,
  PortfolioBalancesDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ALL_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import { filterChainIdsByFeatureFlag, getEnabledChains } from 'uniswap/src/features/chains/utils'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import {
  buildPortfolioBalancesQueryVariables,
  readPortfolioTotalValueFromCache,
  sortPortfolioBalances,
  useHighestBalanceNativeCurrencyId,
  usePortfolioBalances,
  usePortfolioCacheUpdater,
  usePortfolioTotalValue,
  useSortedPortfolioBalances,
  useTokenBalancesGroupedByVisibility,
  useTotalBalancesUsdForAnalytics,
} from 'uniswap/src/features/dataApi/balances'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import {
  ARBITRUM_CURRENCY,
  BASE_CURRENCY,
  MAINNET_CURRENCY,
  OPTIMISM_CURRENCY,
  POLYGON_CURRENCY,
  SAMPLE_SEED_ADDRESS_1,
  currencyInfo,
  daiToken,
  ethToken,
  portfolio,
  portfolioBalance,
  tokenBalance,
} from 'uniswap/src/test/fixtures'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { mockApolloClient } from 'uniswap/src/test/mocks/gql/provider'
import { renderHookWithProviders, renderHookWithProvidersAndFlush } from 'uniswap/src/test/render'
import {
  createArray,
  portfolioBalancesGraphQLErrorResolvers,
  queryResolvers,
} from 'uniswap/src/test/utils'
import { CurrencyId } from 'uniswap/src/types/currency'
import { currencyId } from 'uniswap/src/utils/currencyId'

/** Apollo hook tests: mount + flush async work before assertions (see apps/web renderHookAndFlush). */
const renderHook = renderHookWithProvidersAndFlush

const daiTokenBalance = tokenBalance({ token: daiToken(), isHidden: true })
const ethTokenBalance = tokenBalance({ token: ethToken(), isHidden: false })
const daiPortfolioBalance = portfolioBalance({ fromBalance: daiTokenBalance })
const ethPortfolioBalance = portfolioBalance({ fromBalance: ethTokenBalance })
const Portfolio = portfolio({
  ownerAddress: SAMPLE_SEED_ADDRESS_1,
  tokenBalances: [daiTokenBalance, ethTokenBalance],
})
const daiCurrencyId = daiPortfolioBalance.currencyInfo.currencyId
const ethCurrencyId = ethPortfolioBalance.currencyInfo.currencyId
const portfolioOwnerAddress = Portfolio.ownerAddress as Address
const PORTFOLIO_BALANCES_GQL_ERROR = 'portfolio balances query failed'

/** Matches default `usePortfolioValueModifiers(address)` under initial user settings (hide small + spam). */
function defaultPortfolioValueModifiers(ownerAddress: Address) {
  return [
    {
      ownerAddress,
      tokenIncludeOverrides: [],
      tokenExcludeOverrides: [],
      includeSmallBalances: false,
      includeSpamTokens: false,
    },
  ]
}

/** Keeps PortfolioBalances in flight so loading assertions are not raced by post-test Apollo updates. */
function pendingPortfolios(): Promise<(typeof Portfolio)[]> {
  return new Promise(() => {})
}

async function unmountHookAndFlush(unmount: () => void): Promise<void> {
  await act(async () => {
    unmount()
    await flushAsyncQueryUpdates()
  })
}

const { resolvers: portfolioResolvers } = queryResolvers({
  portfolios: () => [Portfolio],
})

describe(buildPortfolioBalancesQueryVariables, () => {
  it('should include ownerAddress, valueModifiers, and chains required by PortfolioBalances', () => {
    const valueModifiers = [
      {
        ownerAddress: portfolioOwnerAddress,
        tokenIncludeOverrides: [],
        tokenExcludeOverrides: [],
        includeSmallBalances: false,
        includeSpamTokens: false,
      },
    ]
    const gqlChains = [Chain.Ethereum, Chain.Polygon]
    expect(
      buildPortfolioBalancesQueryVariables({
        address: portfolioOwnerAddress,
        valueModifiers,
        gqlChains,
      }),
    ).toEqual({
      ownerAddress: portfolioOwnerAddress,
      valueModifiers,
      chains: gqlChains,
    })
  })
})

describe(sortPortfolioBalances, () => {
  const balancesWithUSD = createArray(3, portfolioBalance)
  const balancesWithoutUSD: ArrayOfLength<5, PortfolioBalance> = [
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: POLYGON_CURRENCY }),
    }),
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: BASE_CURRENCY }),
    }),
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: ARBITRUM_CURRENCY }),
    }),
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: MAINNET_CURRENCY }),
    }),
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: OPTIMISM_CURRENCY }),
    }),
  ]
  const nativeBalances: ArrayOfLength<2, PortfolioBalance> = [
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: POLYGON_CURRENCY }),
      quantity: 200,
    }),
    portfolioBalance({
      balanceUSD: null,
      currencyInfo: currencyInfo({ nativeCurrency: MAINNET_CURRENCY }),
      quantity: 100,
    }),
  ]
  const tokenBalances: ArrayOfLength<2, PortfolioBalance> = [
    {
      id: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      cacheId: '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      quantity: 100,
      balanceUSD: null,
      relativeChange24: undefined,
      isHidden: undefined,
      currencyInfo: {
        logoUrl: '',
        currencyId: '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        currency: {
          isNative: false,
          isToken: true,
          name: 'USDT',
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Address,
          symbol: 'USDT',
          decimals: 6,
          chainId: 1,
        } as Token,
      },
    },
    {
      id: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48-usdc',
      cacheId: '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48-usdc',
      quantity: 100,
      balanceUSD: null,
      relativeChange24: undefined,
      isHidden: undefined,
      currencyInfo: {
        logoUrl: '',
        currencyId: '1-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48-usdc',
        currency: {
          isNative: false,
          isToken: true,
          name: 'USDC',
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Address,
          symbol: 'USDC',
          decimals: 6,
          chainId: 1,
        } as Token,
      },
    },
  ]

  it('should place balances with USD value before balances without USD value in prod mode', () => {
    const result = sortPortfolioBalances({
      balances: [...balancesWithoutUSD, ...balancesWithUSD],
      isTestnetModeEnabled: false,
    })

    expect(result).toEqual([
      ...createArray(balancesWithUSD.length, () =>
        expect.objectContaining({ balanceUSD: expect.any(Number) }),
      ),
      ...createArray(balancesWithoutUSD.length, () =>
        expect.objectContaining({ balanceUSD: null }),
      ),
    ])
  })

  it('should sort balances with USD value by descending USD in prod mode', () => {
    const result = sortPortfolioBalances({ balances: balancesWithUSD, isTestnetModeEnabled: false })

    expect(result).toEqual(balancesWithUSD.sort((a, b) => b.balanceUSD! - a.balanceUSD!))
  })

  it('should sort balances without USD value alphabetically in prod mode', () => {
    const result = sortPortfolioBalances({
      balances: balancesWithoutUSD,
      isTestnetModeEnabled: false,
    })

    expect(result).toEqual([
      balancesWithoutUSD[2],
      balancesWithoutUSD[1],
      balancesWithoutUSD[3],
      balancesWithoutUSD[4],
      balancesWithoutUSD[0],
    ])
  })

  it('should return native balances before non-native balances in testnet mode', () => {
    const result = sortPortfolioBalances({
      balances: [...tokenBalances, ...nativeBalances],
      isTestnetModeEnabled: true,
    })
    expect(result.map((t) => t.currencyInfo.currency.isNative)).toEqual([true, true, false, false])
    expect(result.map((t) => t.currencyInfo.currencyId)).toEqual(
      [nativeBalances[0], nativeBalances[1], tokenBalances[1], tokenBalances[0]].map(
        (t) => t.currencyInfo.currencyId,
      ),
    )
  })

  it('should sort native balances by quantity descending in testnet mode', () => {
    const result = sortPortfolioBalances({ balances: nativeBalances, isTestnetModeEnabled: true })

    expect(result).toEqual(nativeBalances.sort((a, b) => b.quantity - a.quantity))
  })

  it('should sort token balances by name in testnet mode', () => {
    const result = sortPortfolioBalances({ balances: tokenBalances, isTestnetModeEnabled: true })

    expect(result).toEqual([tokenBalances[1], tokenBalances[0]])
  })

  it('should sort tokens without a name after named tokens in testnet mode', () => {
    const namelessTokenBalance = {
      ...tokenBalances[1],
      currencyInfo: {
        ...tokenBalances[1].currencyInfo,
        currency: { ...tokenBalances[1].currencyInfo.currency, name: undefined },
      },
    } as PortfolioBalance

    const result = sortPortfolioBalances({
      balances: [tokenBalances[0], namelessTokenBalance],
      isTestnetModeEnabled: true,
    })

    expect(result).toEqual([tokenBalances[0], namelessTokenBalance])
  })

  it('should drop malformed portfolio balance rows', () => {
    const malformed = {
      id: 'bad',
      cacheId: 'TokenBalance:bad',
      quantity: Number.NaN,
      balanceUSD: 1,
      currencyInfo: ethPortfolioBalance.currencyInfo,
      relativeChange24: null,
      isHidden: false,
    } as PortfolioBalance

    const result = sortPortfolioBalances({
      balances: [malformed, ethPortfolioBalance],
      isTestnetModeEnabled: false,
    })

    expect(result).toEqual([ethPortfolioBalance])
  })
})

describe(useTokenBalancesGroupedByVisibility, () => {
  it('should return undefined shown and hidden tokens when balancesById is missing', async () => {
    const { result } = await renderHook(() => useTokenBalancesGroupedByVisibility({}))

    expect(result.current).toEqual({
      shownTokens: undefined,
      hiddenTokens: undefined,
    })
  })

  it('should group balances into shown and hidden arrays', async () => {
    const { result } = await renderHook(() =>
      useTokenBalancesGroupedByVisibility({
        balancesById: {
          [daiPortfolioBalance.cacheId]: daiPortfolioBalance,
          [ethPortfolioBalance.cacheId]: ethPortfolioBalance,
        },
      }),
    )

    expect(result.current).toEqual({
      shownTokens: [ethPortfolioBalance],
      hiddenTokens: [daiPortfolioBalance],
    })
  })
})

describe(usePortfolioBalances, () => {
  it('should return empty results when no address is specified', async () => {
    const { result } = await renderHook(() => usePortfolioBalances({}))

    expect(result.current).toEqual({
      data: undefined,
      loading: false,
      networkStatus: NetworkStatus.ready,
      refetch: expect.any(Function),
      error: undefined,
    })
  })

  it('should not call portfolios resolver when refetch runs without address', async () => {
    const portfolios = jest.fn(() => [])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = await renderHook(() => usePortfolioBalances({}), { resolvers })

    const callsBeforeRefetch = portfolios.mock.calls.length
    await act(async () => {
      const refetchFn = result.current.refetch
      expect(refetchFn).toBeDefined()
      const refetchResult = (await refetchFn!()) as ApolloQueryResult<
        Record<CurrencyId, PortfolioBalance>
      >
      expect(refetchResult.networkStatus).toBe(NetworkStatus.ready)
      expect(refetchResult.loading).toBe(false)
    })
    expect(portfolios.mock.calls.length).toBe(callsBeforeRefetch)
  })

  it('should return loading while portfolio balances are fetching', async () => {
    const { resolvers } = queryResolvers({ portfolios: pendingPortfolios })
    const { result, unmount } = renderHookWithProviders(
      () => usePortfolioBalances({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    expect(result.current).toEqual({
      data: undefined,
      loading: true,
      networkStatus: NetworkStatus.loading,
      refetch: expect.any(Function),
      error: undefined,
    })
    await unmountHookAndFlush(unmount)
  })

  it('should return undefined when no balances exist for the address', async () => {
    const { resolvers } = queryResolvers({
      portfolios: () => [],
    })
    const { result } = await renderHook(
      () => usePortfolioBalances({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual({
        data: undefined,
        loading: false,
        networkStatus: NetworkStatus.ready,
        refetch: expect.any(Function),
        error: undefined,
      })
    })
  })

  it('should return balances indexed by currencyId when address is provided', async () => {
    const { result } = await renderHook(
      () => usePortfolioBalances({ address: portfolioOwnerAddress }),
      {
        resolvers: portfolioResolvers,
      },
    )

    await waitFor(() => {
      expect(result.current).toEqual({
        data: {
          [daiCurrencyId]: daiPortfolioBalance,
          [ethCurrencyId]: ethPortfolioBalance,
        },
        loading: false,
        networkStatus: NetworkStatus.ready,
        refetch: expect.any(Function),
        error: undefined,
      })
    })
  })

  it('should pass ownerAddress and chains to portfolios on refetch', async () => {
    const portfolios = jest.fn(() => [Portfolio])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = await renderHook(
      () => usePortfolioBalances({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    portfolios.mockClear()
    await act(async () => {
      const refetchFn = result.current.refetch
      expect(refetchFn).toBeDefined()
      await refetchFn!()
    })

    expect(portfolios).toHaveBeenCalled()
    const lastCall = portfolios.mock.calls.at(-1) as [unknown, Record<string, unknown>] | undefined
    expect(lastCall).toBeDefined()
    expect(lastCall![1]).toEqual(
      expect.objectContaining({
        ownerAddresses: [portfolioOwnerAddress],
        chains: expect.arrayContaining(['ETHEREUM']),
        valueModifiers: expect.arrayContaining([
          expect.objectContaining({ ownerAddress: portfolioOwnerAddress }),
        ]),
      }),
    )
  })

  it('should invoke onCompleted when the query completes', async () => {
    const onCompleted = jest.fn()
    const { result } = await renderHook(
      () => usePortfolioBalances({ address: portfolioOwnerAddress, onCompleted }),
      { resolvers: portfolioResolvers },
    )

    await waitFor(() => {
      expect(result.current.loading).toEqual(false)
      expect(onCompleted).toHaveBeenCalledTimes(1)
    })
  })

  it('should return error when PortfolioBalances returns GraphQL errors (production Apollo path)', async () => {
    const { result } = await renderHook(
      () => usePortfolioBalances({ address: portfolioOwnerAddress }),
      { resolvers: portfolioBalancesGraphQLErrorResolvers(PORTFOLIO_BALANCES_GQL_ERROR) },
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.networkStatus).toBe(NetworkStatus.error)
      expect(result.current.error).toBeInstanceOf(ApolloError)
    })

    expect(result.current.data).toBeUndefined()
    const apolloError = result.current.error as ApolloError
    expect(apolloError.graphQLErrors[0]?.message).toBe(PORTFOLIO_BALANCES_GQL_ERROR)
    expect(result.current.refetch).toEqual(expect.any(Function))
  })
})

describe(readPortfolioTotalValueFromCache, () => {
  it('should return undefined when query variables are undefined', () => {
    expect(readPortfolioTotalValueFromCache(mockApolloClient, undefined)).toBeUndefined()
  })

  it('should return undefined when portfolio data is not in the Apollo cache', () => {
    const variables = buildPortfolioBalancesQueryVariables({
      address: SAMPLE_SEED_ADDRESS_1,
      valueModifiers: undefined,
      gqlChains: getEnabledChains({ isTestnetModeEnabled: false, featureFlaggedChainIds: [] })
        .gqlChains,
    })

    expect(readPortfolioTotalValueFromCache(mockApolloClient, variables)).toBeUndefined()
  })
})

describe(useTotalBalancesUsdForAnalytics, () => {
  it('should return undefined when no address is specified', async () => {
    const { result } = await renderHook(() => useTotalBalancesUsdForAnalytics())

    expect(result.current).toBeUndefined()
  })

  it('should not fetch portfolios when cache is empty', async () => {
    const portfolios = jest.fn(() => [Portfolio])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = await renderHook(
      () => useTotalBalancesUsdForAnalytics(portfolioOwnerAddress),
      { resolvers },
    )

    expect(result.current).toBeUndefined()
    expect(portfolios).not.toHaveBeenCalled()
  })

  it('should read total USD from Apollo cache without fetching', async () => {
    const cache = setupSharedApolloCache() as unknown as InMemoryCache
    const {
      result: { current: enabledChains },
    } = await renderHook(() => useEnabledChains())
    const variables = buildPortfolioBalancesQueryVariables({
      address: portfolioOwnerAddress,
      valueModifiers: defaultPortfolioValueModifiers(portfolioOwnerAddress),
      gqlChains: enabledChains.gqlChains,
    })

    cache.writeQuery({
      query: PortfolioBalancesDocument,
      data: { portfolios: [Portfolio] },
      variables,
    })

    const portfolios = jest.fn(() => [Portfolio])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = await renderHook(
      () => useTotalBalancesUsdForAnalytics(portfolioOwnerAddress),
      { cache, resolvers },
    )

    expect(result.current).toBe(Portfolio.tokensTotalDenominatedValue?.value)
    expect(portfolios).not.toHaveBeenCalled()
  })
})

describe(usePortfolioTotalValue, () => {
  it('should return empty results when no address is specified', async () => {
    const { result } = await renderHook(() => usePortfolioTotalValue({}))

    expect(result.current).toEqual({
      data: undefined,
      loading: false,
      networkStatus: NetworkStatus.ready,
      refetch: expect.any(Function),
      error: undefined,
    })
  })

  it('should not call portfolios resolver when refetch runs without address', async () => {
    const portfolios = jest.fn(() => [])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = await renderHook(() => usePortfolioTotalValue({}), { resolvers })

    const callsBeforeRefetch = portfolios.mock.calls.length
    await act(async () => {
      const refetchFn = result.current.refetch
      expect(refetchFn).toBeDefined()
      await refetchFn!()
    })
    expect(portfolios.mock.calls.length).toBe(callsBeforeRefetch)
  })

  it('should return loading while total value is fetching', async () => {
    const { resolvers } = queryResolvers({ portfolios: pendingPortfolios })
    const { result, unmount } = renderHookWithProviders(
      () => usePortfolioTotalValue({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    expect(result.current).toEqual({
      data: undefined,
      loading: true,
      networkStatus: NetworkStatus.loading,
      refetch: expect.any(Function),
      error: undefined,
    })
    await unmountHookAndFlush(unmount)
  })

  it('should return undefined when no portfolio exists for the address', async () => {
    const { resolvers } = queryResolvers({
      portfolios: () => [],
    })
    const { result } = await renderHook(
      () => usePortfolioTotalValue({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual({
        data: undefined,
        loading: false,
        networkStatus: NetworkStatus.ready,
        refetch: expect.any(Function),
        error: undefined,
      })
    })
  })

  it('should return error when PortfolioBalances returns GraphQL errors (production Apollo path)', async () => {
    const { result } = await renderHook(
      () => usePortfolioTotalValue({ address: portfolioOwnerAddress }),
      { resolvers: portfolioBalancesGraphQLErrorResolvers(PORTFOLIO_BALANCES_GQL_ERROR) },
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.networkStatus).toBe(NetworkStatus.error)
      expect(result.current.error).toBeInstanceOf(ApolloError)
    })

    expect(result.current.data).toBeUndefined()
    const apolloError = result.current.error as ApolloError
    expect(apolloError.graphQLErrors[0]?.message).toBe(PORTFOLIO_BALANCES_GQL_ERROR)
    expect(result.current.refetch).toEqual(expect.any(Function))
  })

  it('should return total portfolio value for the specified address', async () => {
    const { result } = await renderHook(
      () => usePortfolioTotalValue({ address: portfolioOwnerAddress }),
      {
        resolvers: portfolioResolvers,
      },
    )

    await waitFor(() => {
      expect(result.current).toEqual({
        data: {
          balanceUSD: Portfolio.tokensTotalDenominatedValue?.value,
          percentChange: Portfolio.tokensTotalDenominatedValueChange?.percentage?.value,
          absoluteChangeUSD: Portfolio.tokensTotalDenominatedValueChange?.absolute?.value,
        },
        loading: false,
        networkStatus: NetworkStatus.ready,
        refetch: expect.any(Function),
        error: undefined,
      })
    })
  })

  it('should pass ownerAddress and chains to portfolios on refetch', async () => {
    const portfolios = jest.fn(() => [Portfolio])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = await renderHook(
      () => usePortfolioTotalValue({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    portfolios.mockClear()
    await act(async () => {
      const refetchFn = result.current.refetch
      expect(refetchFn).toBeDefined()
      await refetchFn!()
    })

    const lastCall = portfolios.mock.calls.at(-1) as [unknown, Record<string, unknown>] | undefined
    expect(lastCall).toBeDefined()
    expect(lastCall![1]).toEqual(
      expect.objectContaining({
        ownerAddresses: [portfolioOwnerAddress],
        chains: expect.arrayContaining(['ETHEREUM']),
        valueModifiers: expect.arrayContaining([
          expect.objectContaining({ ownerAddress: portfolioOwnerAddress }),
        ]),
      }),
    )
  })
})

describe(useHighestBalanceNativeCurrencyId, () => {
  it('should return ETH currency id when no native balance exists', async () => {
    const { resolvers } = queryResolvers({
      portfolios: () => [
        portfolio({ ownerAddress: SAMPLE_SEED_ADDRESS_1, tokenBalances: [daiTokenBalance] }),
      ],
    })
    const { result } = await renderHook(
      () => useHighestBalanceNativeCurrencyId(SAMPLE_SEED_ADDRESS_1),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual(ethCurrencyId)
    })
  })

  it('should return native currency id with the highest balance', async () => {
    const { result } = await renderHook(
      () => useHighestBalanceNativeCurrencyId(SAMPLE_SEED_ADDRESS_1),
      {
        resolvers: portfolioResolvers,
      },
    )

    await waitFor(() => {
      expect(result.current).toEqual(ethCurrencyId)
    })
  })

  it('should return chain native currency when chainId is provided and no balance is found', async () => {
    const polygonNativeId = currencyId(POLYGON_CURRENCY)
    const { resolvers } = queryResolvers({
      portfolios: () => [
        portfolio({ ownerAddress: SAMPLE_SEED_ADDRESS_1, tokenBalances: [daiTokenBalance] }),
      ],
    })
    const { result } = await renderHook(
      () => useHighestBalanceNativeCurrencyId(SAMPLE_SEED_ADDRESS_1, UniverseChainId.Polygon),
      { resolvers },
    )

    await waitFor(() => {
      expect(result.current).toEqual(polygonNativeId)
    })
  })
})

describe(useSortedPortfolioBalances, () => {
  it('should return empty balance arrays while portfolio balances are fetching (data always defined)', async () => {
    const { resolvers } = queryResolvers({ portfolios: pendingPortfolios })
    const { result, unmount } = renderHookWithProviders(
      () => useSortedPortfolioBalances({ address: portfolioOwnerAddress }),
      { resolvers },
    )

    // Production contract: never omit `data` — TokensTab must not treat it as optional / use `?? []`.
    expect(result.current.data).toEqual({
      balances: [],
      hiddenBalances: [],
    })
    expect(result.current).toEqual({
      data: {
        balances: [],
        hiddenBalances: [],
      },
      loading: true,
      networkStatus: NetworkStatus.loading,
      refetch: expect.any(Function),
    })
    await unmountHookAndFlush(unmount)
  })

  it('should return balances grouped by visibility when data is fetched', async () => {
    const { result } = await renderHook(
      () => useSortedPortfolioBalances({ address: portfolioOwnerAddress }),
      {
        resolvers: portfolioResolvers,
      },
    )

    await waitFor(() => {
      expect(result.current).toEqual({
        data: {
          balances: [ethPortfolioBalance],
          hiddenBalances: [daiPortfolioBalance],
        },
        loading: false,
        networkStatus: NetworkStatus.ready,
        refetch: expect.any(Function),
      })
    })
  })
})

describe(usePortfolioCacheUpdater, () => {
  const cache = setupSharedApolloCache() as unknown as InMemoryCache
  const modifyMock = jest.spyOn(cache, 'modify')
  const balance = portfolioBalance()

  beforeEach(async () => {
    await cache.reset()
    modifyMock.mockClear()

    const {
      result: { current: enabledChains },
    } = await renderHook(() => useEnabledChains())

    cache.writeQuery({
      query: PortfolioBalancesDocument,
      data: { portfolios: [Portfolio] },
      variables: {
        ownerAddress: SAMPLE_SEED_ADDRESS_1,
        chains: enabledChains.gqlChains,
        valueModifiers: defaultPortfolioValueModifiers(SAMPLE_SEED_ADDRESS_1),
      },
    })
  })

  it('should update the isHidden field in the cache', async () => {
    const { result } = await renderHook(() => usePortfolioCacheUpdater(SAMPLE_SEED_ADDRESS_1), {
      cache,
      resolvers: portfolioResolvers,
    })

    result.current(true, balance)

    expect(modifyMock).toHaveBeenCalledWith({
      id: balance.cacheId,
      fields: {
        isHidden: expect.any(Function),
      },
    })
  })

  it('should update tokensTotalDenominatedValue in the cache', async () => {
    const { result } = await renderHook(() => usePortfolioCacheUpdater(SAMPLE_SEED_ADDRESS_1), {
      cache,
      resolvers: portfolioResolvers,
    })

    result.current(true, balance)

    expect(modifyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: {
          tokensTotalDenominatedValue: expect.any(Function),
        },
      }),
    )
  })
})
