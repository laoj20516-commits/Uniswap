/**
 * Integration tests for TokenSelector `refetchAll` orchestration.
 * Locks the production fix: without `activeAccountAddress`, portfolio refetch must not run
 * (avoids PortfolioBalances GraphQL 400 when ownerAddress/chains are missing).
 */
import { act } from '@testing-library/react-native'
import { Currency } from '@uniswap/sdk-core'
import { OnchainItemListOptionType, TokenOption } from 'uniswap/src/components/lists/items/types'
import { useTokenSectionsForSearchResults } from 'uniswap/src/components/TokenSelector/hooks/useTokenSectionsForSearchResults'
import { TokenSelectorSwapInputList } from 'uniswap/src/components/TokenSelector/lists/TokenSelectorSwapInputList'
import { TokenSelectorSwapOutputList } from 'uniswap/src/components/TokenSelector/lists/TokenSelectorSwapOutputList'
import { DAI, USDC } from 'uniswap/src/constants/tokens'
import type { TradeableAsset } from 'uniswap/src/entities/assets'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { initialFavoritesState } from 'uniswap/src/features/favorites/slice'
import { SAMPLE_SEED_ADDRESS_1 } from 'uniswap/src/test/fixtures'
import { render, renderHook } from 'uniswap/src/test/test-utils'
import { currencyId } from 'uniswap/src/utils/currencyId'

const WALLET_ADDRESS = SAMPLE_SEED_ADDRESS_1 as Address
const OPPOSITE_INPUT = DAI as unknown as TradeableAsset

const mockTokenSelectorList = jest.fn((_props?: unknown) => null)
const mockUsePortfolioTokenOptions = jest.fn()
const mockUsePortfolioBalancesForAddressById = jest.fn()
const mockUseTrendingTokensOptions = jest.fn()
const mockUseFavoriteTokensOptions = jest.fn()
const mockUseCommonTokensOptionsWithFallback = jest.fn()
const mockUseBridgingTokensOptions = jest.fn()
const mockUseEnabledChains = jest.fn()
const mockUseSearchTokensGql = jest.fn()
const mockUseSearchTokensRest = jest.fn()
const mockUseFeatureFlag = jest.fn()
const mockUseCurrencyInfosToTokenOptions = jest.fn()
const mockUseOnchainItemListSection = jest.fn()

jest.mock('uniswap/src/components/TokenSelector/TokenSelectorList', () => ({
  TokenSelectorList: (props: unknown): null => mockTokenSelectorList(props),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/usePortfolioTokenOptions', () => ({
  usePortfolioTokenOptions: (...args: unknown[]): unknown => mockUsePortfolioTokenOptions(...args),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById', () => ({
  usePortfolioBalancesForAddressById: (...args: unknown[]): unknown =>
    mockUsePortfolioBalancesForAddressById(...args),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useTrendingTokensOptions', () => ({
  useTrendingTokensOptions: (...args: unknown[]): unknown => mockUseTrendingTokensOptions(...args),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useFavoriteTokensOptions', () => ({
  useFavoriteTokensOptions: (...args: unknown[]): unknown => mockUseFavoriteTokensOptions(...args),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useCommonTokensOptionsWithFallback', () => ({
  useCommonTokensOptionsWithFallback: (...args: unknown[]): unknown =>
    mockUseCommonTokensOptionsWithFallback(...args),
}))
jest.mock('uniswap/src/features/bridging/hooks/tokens', () => ({
  useBridgingTokensOptions: (...args: unknown[]): unknown => mockUseBridgingTokensOptions(...args),
}))
jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: (...args: unknown[]): unknown => mockUseEnabledChains(...args),
}))
jest.mock('uniswap/src/features/bridging/utils/swappableTokensError', () => ({
  getSwappableTokensErrorText: (): undefined => undefined,
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useRecentlySearchedTokens', () => ({
  useRecentlySearchedTokens: (): TokenOption[] => [],
}))
jest.mock('utilities/src/platform', () => ({
  isMobileApp: false,
}))
jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: (...args: unknown[]): unknown => mockUseFeatureFlag(...args),
}))
jest.mock('uniswap/src/features/dataApi/searchTokensGql', () => ({
  useSearchTokensGql: (...args: unknown[]): unknown => mockUseSearchTokensGql(...args),
}))
jest.mock('uniswap/src/features/dataApi/searchTokensRest', () => ({
  useSearchTokensRest: (...args: unknown[]): unknown => mockUseSearchTokensRest(...args),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useCurrencyInfosToTokenOptions', () => ({
  useCurrencyInfosToTokenOptions: (...args: unknown[]): unknown =>
    mockUseCurrencyInfosToTokenOptions(...args),
}))
jest.mock('uniswap/src/components/lists/utils', () => ({
  useOnchainItemListSection: (...args: unknown[]): unknown =>
    mockUseOnchainItemListSection(...args),
}))

function tokenOption(currency: Currency): TokenOption {
  return {
    type: OnchainItemListOptionType.Token,
    currencyInfo: {
      currency,
      currencyId: currencyId(currency),
      logoUrl: null,
      safetyInfo: null,
    },
    quantity: null,
    balanceUSD: null,
  }
}

function listRefetchFromLastRender(): (() => Promise<unknown>) | undefined {
  const lastCall = mockTokenSelectorList.mock.calls[mockTokenSelectorList.mock.calls.length - 1]
  return (lastCall?.[0] as { refetch?: () => Promise<unknown> } | undefined)?.refetch
}

function defaultSwapListMocks(): {
  portfolio: jest.Mock
  trending: jest.Mock
  favorite: jest.Mock
  common: jest.Mock
  bridging: jest.Mock
} {
  const portfolio = jest.fn().mockResolvedValue({})
  const trending = jest.fn().mockResolvedValue({})
  const favorite = jest.fn().mockResolvedValue({})
  const common = jest.fn().mockResolvedValue({})
  const bridging = jest.fn().mockResolvedValue({})

  mockUseEnabledChains.mockReturnValue({
    defaultChainId: UniverseChainId.Mainnet,
    isTestnetModeEnabled: false,
  })
  mockUsePortfolioTokenOptions.mockReturnValue({
    data: [tokenOption(DAI)],
    loading: false,
    error: undefined,
    refetch: portfolio,
  })
  mockUseTrendingTokensOptions.mockReturnValue({
    data: [tokenOption(USDC)],
    loading: false,
    error: undefined,
    refetch: trending,
  })
  mockUseFavoriteTokensOptions.mockReturnValue({
    data: [tokenOption(DAI)],
    loading: false,
    error: undefined,
    refetch: favorite,
  })
  mockUseCommonTokensOptionsWithFallback.mockReturnValue({
    data: [tokenOption(USDC)],
    loading: false,
    error: undefined,
    refetch: common,
  })
  mockUseBridgingTokensOptions.mockReturnValue({
    data: [tokenOption(DAI)],
    loading: false,
    error: undefined,
    refetch: bridging,
    shouldNest: false,
  })

  return { portfolio, trending, favorite, common, bridging }
}

function defaultSearchMocks(): {
  portfolioBalances: jest.Mock
  portfolioTokens: jest.Mock
  search: jest.Mock
  bridging: jest.Mock
} {
  const portfolioBalances = jest.fn().mockResolvedValue({})
  const portfolioTokens = jest.fn().mockResolvedValue({})
  const search = jest.fn().mockResolvedValue({})
  const bridging = jest.fn().mockResolvedValue({})

  mockUseFeatureFlag.mockReturnValue(false)
  mockUseSearchTokensGql.mockReturnValue({
    data: undefined,
    error: undefined,
    refetch: search,
    loading: false,
  })
  mockUseSearchTokensRest.mockReturnValue({
    data: undefined,
    error: undefined,
    refetch: jest.fn(),
    loading: false,
  })
  mockUsePortfolioBalancesForAddressById.mockReturnValue({
    data: undefined,
    error: undefined,
    refetch: portfolioBalances,
    loading: false,
  })
  mockUsePortfolioTokenOptions.mockReturnValue({
    data: [],
    error: undefined,
    refetch: portfolioTokens,
    loading: false,
  })
  mockUseBridgingTokensOptions.mockReturnValue({
    data: undefined,
    error: undefined,
    refetch: bridging,
    loading: false,
  })
  mockUseCurrencyInfosToTokenOptions.mockReturnValue([])
  mockUseOnchainItemListSection.mockReturnValue(undefined)

  return { portfolioBalances, portfolioTokens, search, bridging }
}

describe('TokenSelector refetchAll integration', () => {
  const onSelectCurrency = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    mockTokenSelectorList.mockImplementation(() => null)
  })

  describe.each([
    ['TokenSelectorSwapInputList', TokenSelectorSwapInputList],
    ['TokenSelectorSwapOutputList', TokenSelectorSwapOutputList],
  ] as const)('%s', (_label, ListComponent) => {
    const renderList = async (activeAccountAddress?: Address): Promise<void> => {
      if (ListComponent === TokenSelectorSwapOutputList) {
        await render(
          <ListComponent
            chainFilter={UniverseChainId.Mainnet}
            oppositeSelectedToken={OPPOSITE_INPUT}
            activeAccountAddress={activeAccountAddress}
            onSelectCurrency={onSelectCurrency}
          />,
          { preloadedState: { favorites: initialFavoritesState } },
        )
        return
      }
      await render(
        <ListComponent
          chainFilter={UniverseChainId.Mainnet}
          activeAccountAddress={activeAccountAddress}
          onSelectCurrency={onSelectCurrency}
        />,
        { preloadedState: { favorites: initialFavoritesState } },
      )
    }

    it('should skip portfolio refetch when wallet is disconnected', async () => {
      const refetchMocks = defaultSwapListMocks()

      await renderList(undefined)

      await act(async () => {
        await listRefetchFromLastRender()?.()
      })

      expect(refetchMocks.portfolio).not.toHaveBeenCalled()
      expect(refetchMocks.trending).toHaveBeenCalledTimes(1)
      expect(refetchMocks.favorite).toHaveBeenCalledTimes(1)
      expect(refetchMocks.common).toHaveBeenCalledTimes(1)
      expect(refetchMocks.bridging).toHaveBeenCalledTimes(1)
    })

    it('should include portfolio refetch when activeAccountAddress is set', async () => {
      const refetchMocks = defaultSwapListMocks()

      await renderList(WALLET_ADDRESS)

      await act(async () => {
        await listRefetchFromLastRender()?.()
      })

      expect(refetchMocks.portfolio).toHaveBeenCalledTimes(1)
      expect(refetchMocks.trending).toHaveBeenCalledTimes(1)
      expect(refetchMocks.favorite).toHaveBeenCalledTimes(1)
      expect(refetchMocks.common).toHaveBeenCalledTimes(1)
      expect(refetchMocks.bridging).toHaveBeenCalledTimes(1)
    })

    it('should not call usePortfolioTokenOptions with an address when wallet is disconnected', async () => {
      defaultSwapListMocks()
      await renderList(undefined)
      expect(mockUsePortfolioTokenOptions).toHaveBeenCalledWith(undefined, UniverseChainId.Mainnet)
    })
  })

  describe('useTokenSectionsForSearchResults', () => {
    it('should skip portfolio refetch helpers when address is undefined', async () => {
      const refetchMocks = defaultSearchMocks()
      const { result } = await renderHook(() =>
        useTokenSectionsForSearchResults(undefined, null, 'usdc', false, undefined),
      )

      await act(async () => {
        await result.current.refetch?.()
      })

      expect(refetchMocks.portfolioBalances).not.toHaveBeenCalled()
      expect(refetchMocks.portfolioTokens).not.toHaveBeenCalled()
      expect(refetchMocks.search).toHaveBeenCalledTimes(1)
      expect(refetchMocks.bridging).toHaveBeenCalledTimes(1)
    })

    it('should refetch portfolio balances and token options when address is set', async () => {
      const refetchMocks = defaultSearchMocks()
      const { result } = await renderHook(() =>
        useTokenSectionsForSearchResults(WALLET_ADDRESS, null, 'usdc', false, undefined),
      )

      await act(async () => {
        await result.current.refetch?.()
      })

      expect(refetchMocks.portfolioBalances).toHaveBeenCalledTimes(1)
      expect(refetchMocks.portfolioTokens).toHaveBeenCalledTimes(1)
      expect(refetchMocks.search).toHaveBeenCalledTimes(1)
      expect(refetchMocks.bridging).toHaveBeenCalledTimes(1)
    })
  })
})
