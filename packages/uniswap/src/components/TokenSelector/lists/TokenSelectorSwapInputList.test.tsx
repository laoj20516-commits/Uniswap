import { Currency } from '@uniswap/sdk-core'
import { OnchainItemListOptionType, TokenOption } from 'uniswap/src/components/lists/items/types'
import { OnchainItemSectionName } from 'uniswap/src/components/lists/OnchainItemList/types'
import { TokenSelectorSwapInputList } from 'uniswap/src/components/TokenSelector/lists/TokenSelectorSwapInputList'
import { DAI, USDC } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { initialFavoritesState } from 'uniswap/src/features/favorites/slice'
import { render } from 'uniswap/src/test/test-utils'
import { currencyId } from 'uniswap/src/utils/currencyId'

/** Mutable: drives `useRecentlySearchedTokens` return value in tests. */
let mockRecentlySearchedTokens: TokenOption[] = []
/** Mutable: drives `isMobileApp` for WEB-3061 + mobile favorites section (Jest allows `mock*` in factories). */
let mockIsMobileApp = false

const mockTokenSelectorList = jest.fn((_props?: unknown) => null)
const mockUsePortfolioTokenOptions = jest.fn()
const mockUseTrendingTokensOptions = jest.fn()
const mockUseFavoriteTokensOptions = jest.fn()
const mockUseCommonTokensOptionsWithFallback = jest.fn()
const mockUseBridgingTokensOptions = jest.fn()
const mockUseEnabledChains = jest.fn()

jest.mock('uniswap/src/components/TokenSelector/TokenSelectorList', () => ({
  TokenSelectorList: (props: unknown): null => mockTokenSelectorList(props),
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/usePortfolioTokenOptions', () => ({
  usePortfolioTokenOptions: (...args: unknown[]): unknown => mockUsePortfolioTokenOptions(...args),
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
  getSwappableTokensErrorText: (error: unknown): string | undefined =>
    error ? 'bridging-friendly-error' : undefined,
}))
jest.mock('uniswap/src/components/TokenSelector/hooks/useRecentlySearchedTokens', () => ({
  useRecentlySearchedTokens: (): TokenOption[] => mockRecentlySearchedTokens,
}))
jest.mock('utilities/src/platform', () => ({
  get isMobileApp(): boolean {
    return mockIsMobileApp
  },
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

function sectionKeys(): OnchainItemSectionName[] {
  const lastCall = mockTokenSelectorList.mock.calls[mockTokenSelectorList.mock.calls.length - 1]
  const props =
    (lastCall?.[0] as unknown as { sections?: { sectionKey: OnchainItemSectionName }[] }) ?? {}
  return props.sections?.map((s) => s.sectionKey) ?? []
}

/** Canonical mainnet ordering (no Recent / no Favorites rows). */
const MAINNET_CORE_ORDER = [
  OnchainItemSectionName.SuggestedTokens,
  OnchainItemSectionName.BridgingTokens,
  OnchainItemSectionName.YourTokens,
] as const

describe('TokenSelectorSwapInputList', () => {
  const onSelectCurrency = jest.fn()
  const refetchMocks = {
    portfolio: jest.fn().mockResolvedValue({}),
    trending: jest.fn().mockResolvedValue({}),
    favorite: jest.fn().mockResolvedValue({}),
    common: jest.fn().mockResolvedValue({}),
    bridging: jest.fn().mockResolvedValue({}),
  }

  beforeEach(() => {
    jest.clearAllMocks()
    mockRecentlySearchedTokens = []
    mockIsMobileApp = false
    mockUseEnabledChains.mockReturnValue({
      defaultChainId: UniverseChainId.Mainnet,
      isTestnetModeEnabled: false,
    })
    mockUsePortfolioTokenOptions.mockReturnValue({
      data: [tokenOption(DAI)],
      loading: false,
      error: undefined,
      refetch: refetchMocks.portfolio,
    })
    mockUseTrendingTokensOptions.mockReturnValue({
      data: [tokenOption(USDC)],
      loading: false,
      error: undefined,
      refetch: refetchMocks.trending,
    })
    mockUseFavoriteTokensOptions.mockReturnValue({
      data: [tokenOption(DAI)],
      loading: false,
      error: undefined,
      refetch: refetchMocks.favorite,
    })
    mockUseCommonTokensOptionsWithFallback.mockReturnValue({
      data: [tokenOption(USDC)],
      loading: false,
      error: undefined,
      refetch: refetchMocks.common,
    })
    mockUseBridgingTokensOptions.mockReturnValue({
      data: [tokenOption(DAI)],
      loading: false,
      error: undefined,
      refetch: refetchMocks.bridging,
      shouldNest: false,
    })
  })

  it('hides favorite section when only default favorites exist', () => {
    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: { favorites: initialFavoritesState },
      },
    )

    expect(sectionKeys()).toEqual([...MAINNET_CORE_ORDER, OnchainItemSectionName.TrendingTokens])
  })

  it('shows favorite section after user adds custom favorite token', () => {
    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: {
          favorites: {
            ...initialFavoritesState,
            tokens: [...initialFavoritesState.tokens, currencyId(USDC).toLowerCase()],
          },
        },
      },
    )

    expect(sectionKeys()).toEqual([
      ...MAINNET_CORE_ORDER,
      OnchainItemSectionName.FavoriteTokens,
      OnchainItemSectionName.TrendingTokens,
    ])
  })

  it('shows favorite section on mobile even when favorites are only defaults', () => {
    mockIsMobileApp = true
    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: { favorites: initialFavoritesState },
      },
    )

    expect(sectionKeys()).toEqual([
      ...MAINNET_CORE_ORDER,
      OnchainItemSectionName.FavoriteTokens,
      OnchainItemSectionName.TrendingTokens,
    ])
  })

  it('inserts Recent searches after Your tokens and before Favorites/Trending (full mainnet order)', () => {
    mockRecentlySearchedTokens = [tokenOption(DAI)]
    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: {
          favorites: {
            ...initialFavoritesState,
            tokens: [...initialFavoritesState.tokens, currencyId(USDC).toLowerCase()],
          },
        },
      },
    )

    expect(sectionKeys()).toEqual([
      ...MAINNET_CORE_ORDER,
      OnchainItemSectionName.RecentSearches,
      OnchainItemSectionName.FavoriteTokens,
      OnchainItemSectionName.TrendingTokens,
    ])
  })

  it('omits empty bridging section without changing order of remaining sections', () => {
    mockUseBridgingTokensOptions.mockReturnValue({
      data: [],
      loading: false,
      error: undefined,
      refetch: refetchMocks.bridging,
      shouldNest: false,
    })

    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: { favorites: initialFavoritesState },
      },
    )

    expect(sectionKeys()).toEqual([
      OnchainItemSectionName.SuggestedTokens,
      OnchainItemSectionName.YourTokens,
      OnchainItemSectionName.TrendingTokens,
    ])
  })

  it('omits multiple empty sections and keeps relative order of non-empty sections', () => {
    mockUseBridgingTokensOptions.mockReturnValue({
      data: [],
      loading: false,
      error: undefined,
      refetch: refetchMocks.bridging,
      shouldNest: false,
    })
    mockRecentlySearchedTokens = []
    mockUsePortfolioTokenOptions.mockReturnValue({
      data: [],
      loading: false,
      error: undefined,
      refetch: refetchMocks.portfolio,
    })

    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: { favorites: initialFavoritesState },
      },
    )

    expect(sectionKeys()).toEqual([
      OnchainItemSectionName.SuggestedTokens,
      OnchainItemSectionName.TrendingTokens,
    ])
  })

  it('uses testnet section layout when testnet mode is enabled (order locked)', () => {
    mockUseEnabledChains.mockReturnValue({
      defaultChainId: UniverseChainId.Sepolia,
      isTestnetModeEnabled: true,
    })

    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Sepolia}
        onSelectCurrency={onSelectCurrency}
      />,
      {
        preloadedState: { favorites: initialFavoritesState },
      },
    )

    expect(sectionKeys()).toEqual([
      OnchainItemSectionName.SuggestedTokens,
      OnchainItemSectionName.YourTokens,
    ])
  })

  it('maps bridging query error into explicit error text', () => {
    mockUseBridgingTokensOptions.mockReturnValue({
      data: undefined,
      loading: false,
      error: { status: 404, body: { detail: 'Token not found on-chain' } },
      refetch: refetchMocks.bridging,
      shouldNest: false,
    })

    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
    )
    const lastCall = mockTokenSelectorList.mock.calls[mockTokenSelectorList.mock.calls.length - 1]
    const props = (lastCall?.[0] as unknown as { hasError: boolean; errorText?: string }) ?? {
      hasError: false,
    }

    expect(props.hasError).toBe(true)
    expect(props.errorText).toBe('bridging-friendly-error')
  })

  it('refetch invokes all underlying token option queries when wallet is connected', async () => {
    const wallet = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266' as Address
    render(
      <TokenSelectorSwapInputList
        activeAccountAddress={wallet}
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
    )
    const lastCall = mockTokenSelectorList.mock.calls[mockTokenSelectorList.mock.calls.length - 1]
    const props = (lastCall?.[0] as unknown as { refetch?: () => Promise<unknown> }) ?? {}

    await props.refetch?.()

    expect(refetchMocks.portfolio).toHaveBeenCalledTimes(1)
    expect(refetchMocks.trending).toHaveBeenCalledTimes(1)
    expect(refetchMocks.favorite).toHaveBeenCalledTimes(1)
    expect(refetchMocks.common).toHaveBeenCalledTimes(1)
    expect(refetchMocks.bridging).toHaveBeenCalledTimes(1)
  })

  it('refetch skips portfolio when wallet is disconnected', async () => {
    render(
      <TokenSelectorSwapInputList
        chainFilter={UniverseChainId.Mainnet}
        onSelectCurrency={onSelectCurrency}
      />,
    )
    const lastCall = mockTokenSelectorList.mock.calls[mockTokenSelectorList.mock.calls.length - 1]
    const props = (lastCall?.[0] as unknown as { refetch?: () => Promise<unknown> }) ?? {}

    await props.refetch?.()

    expect(refetchMocks.portfolio).not.toHaveBeenCalled()
    expect(refetchMocks.trending).toHaveBeenCalledTimes(1)
    expect(refetchMocks.favorite).toHaveBeenCalledTimes(1)
    expect(refetchMocks.common).toHaveBeenCalledTimes(1)
    expect(refetchMocks.bridging).toHaveBeenCalledTimes(1)
  })
})
